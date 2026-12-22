const KexDiagEngine = (() => {
  'use strict';

  // ===========================================================================
  // 1. ISO 13400-2 DoIP (DIAGNOSTICS OVER IP) FRAMING ENGINE
  // ===========================================================================
  const DOIP_TYPES = Object.freeze({
    GENERIC_NACK:            0x0000,
    VEHICLE_ID_REQ:          0x0001,
    VEHICLE_ID_REQ_EID:      0x0002,
    VEHICLE_ID_REQ_VIN:      0x0003,
    VEHICLE_ANNOUNCEMENT:    0x0004,
    ROUTING_ACTIVATION_REQ:  0x0005,
    ROUTING_ACTIVATION_RESP: 0x0006,
    ALIVE_CHECK_REQ:         0x0007,
    ALIVE_CHECK_RESP:        0x0008,
    ENTITY_STATUS_REQ:       0x4001,
    ENTITY_STATUS_RESP:      0x4002,
    POWER_MODE_REQ:          0x4003,
    POWER_MODE_RESP:         0x4004,
    DIAGNOSTIC_MESSAGE:      0x8001,
    DIAGNOSTIC_MESSAGE_ACK:  0x8002,
    DIAGNOSTIC_MESSAGE_NACK: 0x8003
  });

  class DoIPTransport {
    constructor(testerAddr = 0x0E80, targetEcuAddr = 0x0010) {
      this.protocolVersion = 0x02; // ISO 13400-2:2012
      this.testerAddr = testerAddr;
      this.targetEcuAddr = targetEcuAddr;
      this.routingActive = false;
    }

    encodeHeader(payloadType, payloadLen) {
      const hdr = new Uint8Array(8);
      hdr[0] = this.protocolVersion;
      hdr[1] = (~this.protocolVersion) & 0xFF;
      hdr[2] = (payloadType >>> 8) & 0xFF;
      hdr[3] = payloadType & 0xFF;
      hdr[4] = (payloadLen >>> 24) & 0xFF;
      hdr[5] = (payloadLen >>> 16) & 0xFF;
      hdr[6] = (payloadLen >>> 8) & 0xFF;
      hdr[7] = payloadLen & 0xFF;
      return hdr;
    }

    buildRoutingActivation(activationType = 0x00) {
      const body = new Uint8Array(7);
      body[0] = (this.testerAddr >>> 8) & 0xFF;
      body[1] = this.testerAddr & 0xFF;
      body[2] = activationType;
      // Bytes 3..6 reserved 0x00000000
      const pkt = new Uint8Array(8 + body.length);
      pkt.set(this.encodeHeader(DOIP_TYPES.ROUTING_ACTIVATION_REQ, body.length), 0);
      pkt.set(body, 8);
      return pkt;
    }

    buildDiagnosticMessage(udsPayloadU8) {
      const bodyLen = 4 + udsPayloadU8.length;
      const pkt = new Uint8Array(8 + bodyLen);
      pkt.set(this.encodeHeader(DOIP_TYPES.DIAGNOSTIC_MESSAGE, bodyLen), 0);
      pkt[8]  = (this.testerAddr >>> 8) & 0xFF;
      pkt[9]  = this.testerAddr & 0xFF;
      pkt[10] = (this.targetEcuAddr >>> 8) & 0xFF;
      pkt[11] = this.targetEcuAddr & 0xFF;
      pkt.set(udsPayloadU8, 12);
      return pkt;
    }

    parseFrame(rawU8) {
      if (!rawU8 || rawU8.length < 8) return null;
      const ver = rawU8[0];
      const invVer = rawU8[1];
      if (((ver ^ invVer) & 0xFF) !== 0xFF) return { error: 'DOIP_INVALID_SYNC_PATTERN' };
      const type = (rawU8[2] << 8) | rawU8[3];
      const len = ((rawU8[4] << 24) | (rawU8[5] << 16) | (rawU8[6] << 8) | rawU8[7]) >>> 0;
      if (len > 65536 || rawU8.length !== 8 + len) return { error: 'DOIP_LENGTH_MISMATCH' };
      const payload = rawU8.slice(8, 8 + len);

      if (type === DOIP_TYPES.ROUTING_ACTIVATION_RESP && payload.length >= 5) {
        this.routingActive = (payload[4] === 0x10);
        return { type, routingActive: this.routingActive, responseCode: payload[4], payload };
      }
      if (type === DOIP_TYPES.DIAGNOSTIC_MESSAGE && payload.length >= 4) {
        const srcAddr = (payload[0] << 8) | payload[1];
        const dstAddr = (payload[2] << 8) | payload[3];
        return { type, srcAddr, dstAddr, udsData: payload.slice(4) };
      }
      return { type, payload };
    }
  }

  // ===========================================================================
  // 2. SAE J1979 / ISO 15031-5 COMPLETE MODE $01 PID DEFINITIONS
  // ===========================================================================
  const J1979_MODE01_PIDS = Object.freeze({
    0x00: { name: 'PIDs Supported [01-20]', unit: 'bitmask', bytes: 4, fn: d => '0x' + Array.from(d.slice(0,4)).map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase() },
    0x01: { name: 'Monitor Status Since DTCs Cleared', unit: 'status', bytes: 4, fn: d => `MIL:${(d[0]&0x80)?'ON':'OFF'} DTC_CNT:${d[0]&0x7F}` },
    0x03: { name: 'Fuel System Status', unit: 'state', bytes: 2, fn: d => `Sys1:0x${d[0].toString(16)} Sys2:0x${d[1].toString(16)}` },
    0x04: { name: 'Calculated Engine Load', unit: '%', bytes: 1, fn: d => ((d[0] * 100) / 255).toFixed(1) },
    0x05: { name: 'Engine Coolant Temperature', unit: '°C', bytes: 1, fn: d => (d[0] - 40).toString() },
    0x06: { name: 'Short Term Fuel Trim — Bank 1', unit: '%', bytes: 1, fn: d => (((d[0] - 128) * 100) / 128).toFixed(2) },
    0x07: { name: 'Long Term Fuel Trim — Bank 1', unit: '%', bytes: 1, fn: d => (((d[0] - 128) * 100) / 128).toFixed(2) },
    0x08: { name: 'Short Term Fuel Trim — Bank 2', unit: '%', bytes: 1, fn: d => (((d[0] - 128) * 100) / 128).toFixed(2) },
    0x09: { name: 'Long Term Fuel Trim — Bank 2', unit: '%', bytes: 1, fn: d => (((d[0] - 128) * 100) / 128).toFixed(2) },
    0x0A: { name: 'Fuel Pressure (Gauge)', unit: 'kPa', bytes: 1, fn: d => (d[0] * 3).toString() },
    0x0B: { name: 'Intake Manifold Absolute Pressure', unit: 'kPa', bytes: 1, fn: d => d[0].toString() },
    0x0C: { name: 'Engine Speed (RPM)', unit: 'RPM', bytes: 2, fn: d => (((d[0] * 256) + d[1]) / 4).toFixed(0) },
    0x0D: { name: 'Vehicle Speed', unit: 'km/h', bytes: 1, fn: d => d[0].toString() },
    0x0E: { name: 'Timing Advance', unit: '°', bytes: 1, fn: d => ((d[0] / 2) - 64).toFixed(1) },
    0x0F: { name: 'Intake Air Temperature', unit: '°C', bytes: 1, fn: d => (d[0] - 40).toString() },
    0x10: { name: 'Mass Air Flow (MAF) Rate', unit: 'g/s', bytes: 2, fn: d => (((d[0] * 256) + d[1]) / 100).toFixed(2) },
    0x11: { name: 'Throttle Position', unit: '%', bytes: 1, fn: d => ((d[0] * 100) / 255).toFixed(1) },
    0x14: { name: 'O2 Sensor 1 Voltage & STFT', unit: 'V/%', bytes: 2, fn: d => `${(d[0]/200).toFixed(3)}V / ${(((d[1]-128)*100)/128).toFixed(1)}%` },
    0x15: { name: 'O2 Sensor 2 Voltage & STFT', unit: 'V/%', bytes: 2, fn: d => `${(d[0]/200).toFixed(3)}V / ${(((d[1]-128)*100)/128).toFixed(1)}%` },
    0x1C: { name: 'OBD Standards Conformance', unit: 'code', bytes: 1, fn: d => `OBD-ID:0x${d[0].toString(16).toUpperCase()}` },
    0x1F: { name: 'Run Time Since Engine Start', unit: 'sec', bytes: 2, fn: d => ((d[0] * 256) + d[1]).toString() },
    0x20: { name: 'PIDs Supported [21-40]', unit: 'bitmask', bytes: 4, fn: d => '0x' + Array.from(d.slice(0,4)).map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase() },
    0x21: { name: 'Distance Traveled With MIL On', unit: 'km', bytes: 2, fn: d => ((d[0] * 256) + d[1]).toString() },
    0x22: { name: 'Fuel Rail Pressure (Rel. to Manifold)', unit: 'kPa', bytes: 2, fn: d => (((d[0] * 256) + d[1]) * 0.079).toFixed(1) },
    0x23: { name: 'Fuel Rail Gauge Pressure (Diesel/GDI)', unit: 'kPa', bytes: 2, fn: d => (((d[0] * 256) + d[1]) * 10).toString() },
    0x2C: { name: 'Commanded EGR', unit: '%', bytes: 1, fn: d => ((d[0] * 100) / 255).toFixed(1) },
    0x2D: { name: 'EGR Error', unit: '%', bytes: 1, fn: d => (((d[0] - 128) * 100) / 128).toFixed(1) },
    0x2E: { name: 'Commanded Evaporative Purge', unit: '%', bytes: 1, fn: d => ((d[0] * 100) / 255).toFixed(1) },
    0x2F: { name: 'Fuel Tank Level Input', unit: '%', bytes: 1, fn: d => ((d[0] * 100) / 255).toFixed(1) },
    0x30: { name: 'Warm-ups Since Codes Cleared', unit: 'count', bytes: 1, fn: d => d[0].toString() },
    0x31: { name: 'Distance Traveled Since Codes Cleared', unit: 'km', bytes: 2, fn: d => ((d[0] * 256) + d[1]).toString() },
    0x33: { name: 'Absolute Barometric Pressure', unit: 'kPa', bytes: 1, fn: d => d[0].toString() },
    0x40: { name: 'PIDs Supported [41-60]', unit: 'bitmask', bytes: 4, fn: d => '0x' + Array.from(d.slice(0,4)).map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase() },
    0x42: { name: 'Control Module Voltage', unit: 'V', bytes: 2, fn: d => (((d[0] * 256) + d[1]) / 1000).toFixed(3) },
    0x43: { name: 'Absolute Load Value', unit: '%', bytes: 2, fn: d => (((d[0] * 256) + d[1]) * 100 / 255).toFixed(1) },
    0x44: { name: 'Commanded Air-Fuel Equivalence Ratio', unit: 'lambda', bytes: 2, fn: d => (((d[0] * 256) + d[1]) / 32768).toFixed(3) },
    0x45: { name: 'Relative Throttle Position', unit: '%', bytes: 1, fn: d => ((d[0] * 100) / 255).toFixed(1) },
    0x46: { name: 'Ambient Air Temperature', unit: '°C', bytes: 1, fn: d => (d[0] - 40).toString() },
    0x49: { name: 'Accelerator Pedal Position D', unit: '%', bytes: 1, fn: d => ((d[0] * 100) / 255).toFixed(1) },
    0x4A: { name: 'Accelerator Pedal Position E', unit: '%', bytes: 1, fn: d => ((d[0] * 100) / 255).toFixed(1) },
    0x4C: { name: 'Commanded Throttle Actuator', unit: '%', bytes: 1, fn: d => ((d[0] * 100) / 255).toFixed(1) },
    0x51: { name: 'Fuel Type', unit: 'enum', bytes: 1, fn: d => ({1:'Gasoline',2:'Methanol',3:'Ethanol',4:'Diesel',5:'LPG',6:'CNG',8:'Electric'}[d[0]] || `Type(${d[0]})`) },
    0x5C: { name: 'Engine Oil Temperature', unit: '°C', bytes: 1, fn: d => (d[0] - 40).toString() },
    0x5E: { name: 'Engine Fuel Rate', unit: 'L/h', bytes: 2, fn: d => (((d[0] * 256) + d[1]) / 20).toFixed(2) }
  });

  // ===========================================================================
  // 3. ISO 14229-1 UDS SERVICE & NRC TABLES
  // ===========================================================================
  const UDS_NRC = Object.freeze({
    0x10: 'generalReject',
    0x11: 'serviceNotSupported',
    0x12: 'subFunctionNotSupported',
    0x13: 'incorrectMessageLengthOrInvalidFormat',
0x14: 'responseTooLong',
0x21: 'busyRepeatRequest',
0x22: 'conditionsNotCorrect',
0x24: 'requestSequenceError',
0x31: 'requestOutOfRange',
0x33: 'securityAccessDenied',
0x35: 'invalidKey',
0x36: 'exceededNumberOfAttempts',
0x37: 'requiredTimeDelayNotExpired',
0x70: 'uploadDownloadNotAccepted',
0x71: 'transferDataSuspended',
0x72: 'generalProgrammingFailure',
0x73: 'wrongBlockSequenceCounter',
0x78: 'requestCorrectlyReceived-ResponsePending',
0x7E: 'subFunctionNotSupportedInActiveSession',
0x7F: 'serviceNotSupportedInActiveSession'
});
// ===========================================================================
// 4. DIAGNOSTIC SESSION & PROTOCOL CONTROLLER
// ===========================================================================
class DiagnosticSession {
constructor(busExchangeFn) {
this.busExchange = busExchangeFn; // Bound to ISO-TP or DoIP transport
this.doip = new DoIPTransport();
this.activeSession = 0x01;
this.securityUnlocked = false;
this.blockSeqCounter = 1;
}
decodeDtc(b1, b2) {
const prefix = ['P', 'C', 'B', 'U'][(b1 >> 6) & 0x03];
const d1 = (b1 >> 4) & 0x03;
const d2 = (b1 & 0x0F).toString(16).toUpperCase();
const d3 = ((b2 >> 4) & 0x0F).toString(16).toUpperCase();
const d4 = (b2 & 0x0F).toString(16).toUpperCase();
return `${prefix}${d1}${d2}${d3}${d4}`;
}
parseResponse(reqSid, rxU8) {
if (!rxU8 || rxU8.length === 0) return { ok: false, error: 'TIMEOUT_NO_RESPONSE' };
if (rxU8[0] === 0x7F) {
const failedSid = rxU8[1];
const nrc = rxU8[2] || 0x10;
return { ok: false, nrc, error: `NRC 0x${nrc.toString(16).toUpperCase()} (${UDS_NRC[nrc] || 'unknown'}) on SID 0x${failedSid.toString(16)}` };
}
if (rxU8[0] !== ((reqSid + 0x40) & 0xFF)) {
return { ok: false, error: `UNEXPECTED_SID_0x${rxU8[0].toString(16)}` };
}
return { ok: true, data: rxU8.slice(1) };
}
// SAE J1979 Mode $01: Read Current Powertrain Data
readMode01(pid) {
const rx = this.busExchange(new Uint8Array([0x01, pid & 0xFF]));
const res = this.parseResponse(0x01, rx);
if (!res.ok) return res;
const respPid = res.data[0];
const payload = res.data.slice(1);
if (respPid !== pid) return { ok: false, error: 'PID_MISMATCH' };
const spec = J1979_MODE01_PIDS[respPid];
if (spec && payload.length < spec.bytes) return { ok: false, error: 'TRUNCATED_PID' };
return {
ok: true,
pid: respPid,
name: spec ? spec.name : `PID_0x${respPid.toString(16)}`,
unit: spec ? spec.unit : 'raw',
value: spec ? spec.fn(payload) : Array.from(payload).map(b => b.toString(16).padStart(2, '0')).join(' '),
raw: payload
};
}
// SAE J1979 Mode $02: Read Freeze Frame Data
readMode02(pid, frameNum = 0x00) {
const rx = this.busExchange(new Uint8Array([0x02, pid & 0xFF, frameNum & 0xFF]));
const res = this.parseResponse(0x02, rx);
if (!res.ok) return res;
const respPid = res.data[0];
const payload = res.data.slice(2);
if (respPid !== pid) return { ok: false, error: 'PID_MISMATCH' };
const spec = J1979_MODE01_PIDS[respPid];
if (spec && payload.length < spec.bytes) return { ok: false, error: 'TRUNCATED_PID' };
return {
ok: true,
pid: respPid,
frame: res.data[1],
value: spec ? spec.fn(payload) : payload,
raw: payload
};
}
// SAE J1979 Modes $03 (Stored), $07 (Pending), $0A (Permanent)
readDtcs(mode = 0x03) {
const rx = this.busExchange(new Uint8Array([mode & 0xFF]));
const res = this.parseResponse(mode, rx);
if (!res.ok) return res;
const count = res.data[0];
const codes = [];
for (let i = 0; i < count; i++) {
const idx = 1 + (i * 2);
if (idx + 1 >= res.data.length) break;
const code = this.decodeDtc(res.data[idx], res.data[idx + 1]);
if (code !== 'P0000') codes.push(code);
}
return { ok: true, mode, count: codes.length, codes };
}
// SAE J1979 Mode $04: Clear/Reset Emission-Related Diagnostic Info
clearDtcs() {
const rx = this.busExchange(new Uint8Array([0x04]));
return this.parseResponse(0x04, rx);
}
// SAE J1979 Mode $06: On-Board Monitoring Test Results
readMode06(mid = 0x00) {
const rx = this.busExchange(new Uint8Array([0x06, mid & 0xFF]));
return this.parseResponse(0x06, rx);
}
// SAE J1979 Mode $08: Control Operation of On-Board System/Component
controlMode08(tid = 0x01, dataBytes = []) {
const rx = this.busExchange(new Uint8Array([0x08, tid & 0xFF, ...dataBytes]));
return this.parseResponse(0x08, rx);
}
// SAE J1979 Mode $09: Request Vehicle Information (VIN=0x02, CalID=0x04, CVN=0x06)
readMode09(infoType = 0x02) {
const rx = this.busExchange(new Uint8Array([0x09, infoType & 0xFF]));
const res = this.parseResponse(0x09, rx);
if (!res.ok) return res;
const text = String.fromCharCode.apply(null, res.data.slice(2)).replace(/[^\x20-\x7E]/g, '');
return { ok: true, infoType: res.data[0], count: res.data[1], text, raw: res.data };
}
// ISO 14229-1 UDS $10: DiagnosticSessionControl
udsDiagnosticSessionControl(sessionType = 0x03) {
const rx = this.busExchange(new Uint8Array([0x10, sessionType & 0xFF]));
const res = this.parseResponse(0x10, rx);
if (res.ok) {
this.activeSession = sessionType;
this.securityUnlocked = false;
}
return res;
}
// ISO 14229-1 UDS $11: ECUReset
udsEcuReset(resetType = 0x01) {
const rx = this.busExchange(new Uint8Array([0x11, resetType & 0xFF]));
return this.parseResponse(0x11, rx);
}
// ISO 14229-1 UDS $14: ClearDiagnosticInformation (3-byte groupOfDTC, 0xFFFFFF = all)
udsClearDiagnosticInformation(groupOfDtc = 0xFFFFFF) {
const rx = this.busExchange(new Uint8Array([
0x14, (groupOfDtc >>> 16) & 0xFF, (groupOfDtc >>> 8) & 0xFF, groupOfDtc & 0xFF
]));
return this.parseResponse(0x14, rx);
}
// ISO 14229-1 UDS $19: ReadDTCInformation
udsReadDtcInformation(subFunc = 0x02, statusMask = 0xFF) {
const rx = this.busExchange(new Uint8Array([0x19, subFunc & 0xFF, statusMask & 0xFF]));
const res = this.parseResponse(0x19, rx);
if (!res.ok) return res;
const records = [];
for (let i = 2; i + 3 < res.data.length; i += 4) {
const dtc = this.decodeDtc(res.data[i], res.data[i + 1]);
const failureType = res.data[i + 2];
const status = res.data[i + 3];
records.push({ dtc, failureType, status });
}
return { ok: true, statusAvailabilityMask: res.data[1], records };
}
// ISO 14229-1 UDS $22: ReadDataByIdentifier
udsReadDataByIdentifier(did16) {
const rx = this.busExchange(new Uint8Array([0x22, (did16 >>> 8) & 0xFF, did16 & 0xFF]));
const res = this.parseResponse(0x22, rx);
if (!res.ok) return res;
return { ok: true, did: (res.data[0] << 8) | res.data[1], payload: res.data.slice(2) };
}
// ISO 14229-1 UDS $2E: WriteDataByIdentifier
udsWriteDataByIdentifier(did16, dataBytes) {
const rx = this.busExchange(new Uint8Array([0x2E, (did16 >>> 8) & 0xFF, did16 & 0xFF, ...dataBytes]));
return this.parseResponse(0x2E, rx);
}
// ISO 14229-1 UDS $27: SecurityAccess (Request Seed + Send Key)
udsSecurityAccess(level = 0x01, keyCalcFn) {
const seedRx = this.busExchange(new Uint8Array([0x27, level & 0xFF]));
const seedRes = this.parseResponse(0x27, seedRx);
if (!seedRes.ok) return seedRes;
const seed = seedRes.data.slice(1);
if (!keyCalcFn) return { ok: true, stage: 'SEED_RECEIVED', seed };
const keyBytes = keyCalcFn(seed);
const keyRx = this.busExchange(new Uint8Array([0x27, (level + 1) & 0xFF, ...keyBytes]));
const keyRes = this.parseResponse(0x27, keyRx);
if (keyRes.ok) this.securityUnlocked = true;
return keyRes;
}
// ISO 14229-1 UDS $31: RoutineControl (0x01=Start, 0x02=Stop, 0x03=RequestResults)
udsRoutineControl(subFunc, routineId16, optionBytes = []) {
const rx = this.busExchange(new Uint8Array([
0x31, subFunc & 0xFF, (routineId16 >>> 8) & 0xFF, routineId16 & 0xFF, ...optionBytes
]));
return this.parseResponse(0x31, rx);
}
// ISO 14229-1 UDS $34 / $36 / $37: RequestDownload -> TransferData -> RequestTransferExit
udsRequestDownload(memAddr32, memSize32, dataFormatId = 0x00) {
this.blockSeqCounter = 1;
const rx = this.busExchange(new Uint8Array([
0x34, dataFormatId, 0x44,
(memAddr32 >>> 24) & 0xFF, (memAddr32 >>> 16) & 0xFF, (memAddr32 >>> 8) & 0xFF, memAddr32 & 0xFF,
(memSize32 >>> 24) & 0xFF, (memSize32 >>> 16) & 0xFF, (memSize32 >>> 8) & 0xFF, memSize32 & 0xFF
]));
return this.parseResponse(0x34, rx);
}
udsTransferData(chunkBytes) {
const rx = this.busExchange(new Uint8Array([0x36, this.blockSeqCounter & 0xFF, ...chunkBytes]));
const res = this.parseResponse(0x36, rx);
if (res.ok) this.blockSeqCounter = (this.blockSeqCounter + 1) & 0xFF;
return res;
}
udsRequestTransferExit(params = []) {
const rx = this.busExchange(new Uint8Array([0x37, ...params]));
return this.parseResponse(0x37, rx);
}
// ISO 14229-1 UDS $3E: TesterPresent
udsTesterPresent(suppressResponse = false) {
const sub = suppressResponse ? 0x80 : 0x00;
const rx = this.busExchange(new Uint8Array([0x3E, sub]));
return suppressResponse ? { ok: true } : this.parseResponse(0x3E, rx);
}
}
return { DOIP_TYPES, DoIPTransport, J1979_MODE01_PIDS, UDS_NRC, DiagnosticSession };
})();