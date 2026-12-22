# AutoSpec

Architect A. Keddeh / KEDDEH Systems.

AutoSpec integrates the owner's supplied KEX compiler/32-bit VM, OBD/UDS/DoIP diagnostic stack, block VFS/kernel and Android native I/O bridge. The original supplied transcript and every extracted carrier remain under `source-material/keddeh-obd-autospec/`. Repaired descendants are under `public/obd/modules/`; no original was overwritten.

## Build and portable HTML

`python3 scripts/build-autospec.py` generates `public/obd/AutoSpec.html` and `index.html`, each self-contained. All six runtime modules and an embedded ZIP containing the original variants, native sources and web sources are inside the HTML. `npm run build` regenerates the HTML before the Site build. Direct download path: `/obd/AutoSpec.html`.

The application is available at `/apps`, `/automotive` and the project root; existing platform home is preserved at `/platform`. The requested canonical route is `https://keddeh.com/apps`. That domain's existing project is `appgprj_6aa52748b7788191afe0f7f86fc78833`: source credential request returned HTTP 404, `Sites could not find the requested resource. Check its ID.` This does not authorize moving its domain onto this project. The domain route remains an integration dependency.

## Real execution paths

- KEX source -> supplied lexer/parser -> IR -> assembler -> 32-bit VM -> displayed actual state.
- Imported response -> supplied PID/DTC decoder -> source-marked result -> VFS -> IndexedDB (or native atomic file) -> automatic readback.
- Source-cited JSON specification -> validated ranges -> unit/name-matched comparison.
- BLE GATT service/notify/write profile -> ELM framing -> correlated read-only diagnostic responses.
- Native `window.KsIo` SPP -> same ELM driver; native TCP -> supplied DoIP framing and activation -> bounded read-only requests.
- Monitoring serializes requests and persists actual responses. Connection failures close the transport and trigger bounded reconnection; no response is manufactured.
- Native USB/control, UDP, Bluetooth and random-access file operations are included in the Android bridge source. USB bulk access alone is not a vendor-specific Autel VCMI framing implementation.

Autel VCMI is the intended device. Its proprietary USB/Bluetooth protocol is not documented by the supplied source. Generic ELM BLE/SPP and standard DoIP are not claimed to be vendor-qualified VCMI drivers. No physical VCMI or vehicle is connected to the development environment. No APK binary is claimed built or device-tested; Gradle project source is included.

## Repairs made to supplied descendants

Removed transcript UI text accidentally embedded in JS; restored missing template-string delimiters, missing coordinate defaults and a missing origin array; made semicolons statement delimiters rather than lexer comments; corrected constant-shift stack handling; reject truncated DoIP/PID payloads; restore VFS inode sequence; add transaction rollback around failed VFS writes; bound transport buffers and retries. Originals and parent hashes are retained.

## Server connection boundary

The connected KEDDEH owner runtime accepts authenticated requests but reports BROKER_ONLY and zero enrolled execution nodes. A server has not been invented or substituted. The HTML contains native TCP/UDP transport contracts, profile restoration and reconnection. A browser download cannot be called server-connected before an actual endpoint, owner authorization and working transport are established. Physical execution and canonical-domain activation remain separate from source and browser qualification.

## Qualification

See `tests/autospec.test.mjs`. Browser iteration executed the compiler/VM (result 42), decoded an explicit test vector as an imported capture (1726 RPM), and verified the record survived page reload through IndexedDB. Test vectors are not live vehicle readings. A parser defect was discovered in the launched browser and corrected before retest.

Bluetooth implementation reference: https://developer.chrome.com/docs/capabilities/bluetooth . Web Bluetooth accesses compatible GATT devices with browser consent; native SPP handles the supplied Android serial path. No browser security flags are disabled.
