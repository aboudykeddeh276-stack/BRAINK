const KexZcgKernel = (() => {
  'use strict';

  // ===========================================================================
  // 1. DETERMINISTIC CRC32 INTEGRITY ENGINE
  // ===========================================================================
  const CRC_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      tbl[i] = c >>> 0;
    }
    return tbl;
  })();

  function crc32(u8) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) {
      crc = CRC_TABLE[(crc ^ u8[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  // ===========================================================================
  // 2. ZCG 1-BASED BLOCK VIRTUAL FILE SYSTEM (ORIGIN (1,1,1))
  // ===========================================================================
  class ZcgBlockVFS {
    constructor(blockCount = 256, blockSize = 4096) {
      this.blockCount = blockCount; // 1-based blocks: 1..256
      this.blockSize = blockSize;   // 4096 bytes/block = 1MB deterministic volume
      this.storage = new Uint8Array(blockCount * blockSize);
      this.bitmap = new Uint8Array(blockCount + 1); // Index 1..blockCount (0 unused)
      this.inodes = new Map(); // path -> { id, coord:[x,y,z], blocks:[1..N], size, crc, mtime }
      this.journal = [];
      this.nextInodeId = 1;
    }

    // Strict 1-based coordinate validation (no zero components permitted)
    validateCoord(x, y, z) {
      if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z) || x < 1 || y < 1 || z < 1) {
        throw new RangeError(`[ZCG-VFS] Invalid coordinate (${x},${y},${z}): 1-based origin (1,1,1) enforced.`);
      }
      return `(${x},${y},${z})`;
    }

    coordToLinearBlock(x, y, z, gridWidth = 8) {
      this.validateCoord(x, y, z);
      if (x > gridWidth || y > gridWidth) throw new RangeError('Coordinate exceeds grid width.');
      const linear = ((z - 1) * gridWidth * gridWidth) + ((y - 1) * gridWidth) + x;
      if (linear > this.blockCount) throw new RangeError(`[ZCG-VFS] Coordinate (${x},${y},${z}) exceeds volume capacity.`);
      return linear;
    }

    allocateBlock(preferredBlock = 1) {
      if (preferredBlock >= 1 && preferredBlock <= this.blockCount && this.bitmap[preferredBlock] === 0) {
        this.bitmap[preferredBlock] = 1;
        return preferredBlock;
      }
      for (let b = 1; b <= this.blockCount; b++) {
        if (this.bitmap[b] === 0) {
          this.bitmap[b] = 1;
          return b;
        }
      }
      throw new Error('[ZCG-VFS] ENOSPC: Block volume exhausted.');
    }

    freeBlocks(blockList) {
      for (const b of blockList) {
        if (b >= 1 && b <= this.blockCount) {
          this.bitmap[b] = 0;
          const physOffset = (b - 1) * this.blockSize;
          this.storage.fill(0, physOffset, physOffset + this.blockSize);
        }
      }
    }

    writeFile(path, dataInput, coord = [1, 1, 1]) {
      const coordStr = this.validateCoord(coord[0], coord[1], coord[2]);
      const bytes = (dataInput instanceof Uint8Array)
        ? dataInput
        : new TextEncoder().encode(String(dataInput));

      // Free existing allocation if overwriting
      if (this.inodes.has(path)) {
        this.freeBlocks(this.inodes.get(path).blocks);
      }

      const neededBlocks = Math.max(1, Math.ceil(bytes.length / this.blockSize));
      const allocated = [];
      const primaryBlock = this.coordToLinearBlock(coord[0], coord[1], coord[2]);

      for (let i = 0; i < neededBlocks; i++) {
        const blk = this.allocateBlock(i === 0 ? primaryBlock : 1);
        allocated.push(blk);
        const physOff = (blk - 1) * this.blockSize;
        const srcOff = i * this.blockSize;
        const slice = bytes.subarray(srcOff, Math.min(bytes.length, srcOff + this.blockSize));
        this.storage.set(slice, physOff);
      }

      const checksum = crc32(bytes);
      const inode = {
        id: this.inodes.has(path) ? this.inodes.get(path).id : this.nextInodeId++,
        path,
        coord: coordStr,
        blocks: allocated,
        size: bytes.length,
        crc32: checksum,
        mtime: Date.now()
      };
      this.inodes.set(path, inode);
      this.journal.push({ ts: Date.now(), op: 'WRITE', path, coord: coordStr, blocks: allocated, crc32: checksum });
      return inode;
    }

    readFileBytes(path) {
      const inode = this.inodes.get(path);
      if (!inode) throw new Error(`[ZCG-VFS] ENOENT: '${path}'`);
      const out = new Uint8Array(inode.size);
      let written = 0;
      for (const blk of inode.blocks) {
        const physOff = (blk - 1) * this.blockSize;
        const take = Math.min(this.blockSize, inode.size - written);
        out.set(this.storage.subarray(physOff, physOff + take), written);
        written += take;
      }
      const actualCrc = crc32(out);
      if (actualCrc !== inode.crc32) {
        throw new Error(`[ZCG-VFS] EIO: CRC32 mismatch on '${path}' (expected 0x${inode.crc32.toString(16)}, got 0x${actualCrc.toString(16)})`);
      }
      return out;
    }

    readFileText(path) {
      return new TextDecoder().decode(this.readFileBytes(path));
    }

    deleteFile(path) {
      const inode = this.inodes.get(path);
      if (!inode) return false;
      this.freeBlocks(inode.blocks);
      this.inodes.delete(path);
      this.journal.push({ ts: Date.now(), op: 'UNLINK', path });
      return true;
    }

    // Export entire block volume + inode table into deterministic binary snapshot
    serializeVolume() {
      const meta = JSON.stringify({
        magic: 'ZCG_VFS_1BASED',
        origin: [1, 1, 1],
        blockCount: this.blockCount,
        blockSize: this.blockSize,
        bitmap: Array.from(this.bitmap),
        inodes: Array.from(this.inodes.entries()),
        journal: this.journal.slice(-64)
      });
      const metaBytes = new TextEncoder().encode(meta);
      const packet = new Uint8Array(4 + metaBytes.length + this.storage.length);
      const view = new DataView(packet.buffer);
      view.setUint32(0, metaBytes.length, false);
      packet.set(metaBytes, 4);
      packet.set(this.storage, 4 + metaBytes.length);
      return packet;
    }

    restoreVolume(packetU8) {
      const view = new DataView(packetU8.buffer, packetU8.byteOffset, packetU8.byteLength);
      const metaLen = view.getUint32(0, false);
      const meta = JSON.parse(new TextDecoder().decode(packetU8.subarray(4, 4 + metaLen)));
      if (meta.magic !== 'ZCG_VFS_1BASED') throw new Error('[ZCG-VFS] Invalid volume superblock.');
      this.blockCount = meta.blockCount;
      this.blockSize = meta.blockSize;
      this.bitmap = new Uint8Array(meta.bitmap);
      this.inodes = new Map(meta.inodes);
      this.nextInodeId = Math.max(0, ...Array.from(this.inodes.values(), n => n.id)) + 1;
      this.journal = meta.journal || [];
      this.storage = new Uint8Array(packetU8.subarray(4 + metaLen));
    }
  }

  // ===========================================================================
  // 3. DETERMINISTIC KERNEL TASK SCHEDULER & WINDOW MANAGER
  // ===========================================================================
  class KernelRuntime {
    constructor(vfs) {
      this.vfs = vfs;
      this.tasks = new Map();
      this.nextPid = 1;
      this.windows = new Map();
      this.zIndexCounter = 100;
      this.dmesgLog = [];
    }

    log(msg) {
      const line = `[${(performance.now() / 1000).toFixed(4)}] ${msg}`;
      this.dmesgLog.push(line);
      if (this.dmesgLog.length > 500) this.dmesgLog.shift();
    }

    spawnTask(name, intervalMs, fn) {
      const pid = this.nextPid++;
      const timer = setInterval(() => {
        const t0 = performance.now();
        try {
          fn();
          const task = this.tasks.get(pid);
          if (task) {
            task.runs++;
            task.lastDurationMs = +(performance.now() - t0).toFixed(3);
          }
        } catch (err) {
          this.log(`TASK FAULT [PID=${pid} ${name}]: ${err.message}`);
        }
      }, intervalMs);

      const descriptor = { pid, name, intervalMs, timer, runs: 0, lastDurationMs: 0, state: 'RUNNING' };
      this.tasks.set(pid, descriptor);
      this.log(`Spawned kernel task PID=${pid} (${name}) @ ${intervalMs}ms`);
      return pid;
    }

    killTask(pid) {
      const task = this.tasks.get(pid);
      if (!task) return false;
      clearInterval(task.timer);
      this.tasks.delete(pid);
      this.log(`Terminated task PID=${pid} (${task.name})`);
      return true;
    }

    // Controlled Floating/Tiled Window Controller for Desktop Container
    registerWindow(winId, element) {
      const hdr = element.querySelector('.win-hdr');
      this.windows.set(winId, { id: winId, el: element, minimized: false });

      element.addEventListener('mousedown', () => {
        element.style.zIndex = ++this.zIndexCounter;
      });

      if (hdr) {
        let dragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        hdr.addEventListener('mousedown', (e) => {
          if (e.target.tagName === 'BUTTON') return;
          dragging = true;
          startX = e.clientX;
          startY = e.clientY;
          origLeft = element.offsetLeft;
          origTop = element.offsetTop;
          element.style.zIndex = ++this.zIndexCounter;
        });
        window.addEventListener('mousemove', (e) => {
          if (!dragging) return;
          element.style.left = Math.max(0, origLeft + (e.clientX - startX)) + 'px';
          element.style.top = Math.max(36, origTop + (e.clientY - startY)) + 'px';
        });
window.addEventListener('mouseup', () => { dragging = false; });
}
}
}
return { crc32, ZcgBlockVFS, KernelRuntime };
})();