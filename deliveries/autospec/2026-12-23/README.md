# AutoSpec — complete website and software release

Architect A. Keddeh / KEDDEH Systems.

This delivery backs the existing Site's complete source tree, binary carriers and new AutoSpec software in GitHub. The 275-path source snapshot is split into base64 parts to fit the connected GitHub contents API. It is not a stub or an external download pointer. Editable runtime files are also under `editable/`.

Restore the exact release from this directory:

```sh
python3 restore.py /path/to/empty/site
python3 apply-overlay.py /path/to/empty/site
cd /path/to/empty/site
python3 scripts/build-autospec.py
node --test tests/autospec.test.mjs
```

The base snapshot and final overlay each have a SHA-256 manifest. Final AutoSpec.html contains every web runtime, driver, UI and an embedded source ZIP, with no external script dependency. Rebuilding the portable HTML is deterministic.

Android host: `native/autospec`. The workflow builds a development APK through the actual Android toolchain and uploads the HTML/APK artifacts. Physical Autel VCMI execution is a separate qualification. BLE GATT/ELM, native SPP/ELM and standard DoIP paths are implemented; vendor-specific VCMI USB/Bluetooth framing is not fabricated.

Canonical address requested: `https://keddeh.com/apps`. That domain's existing project denied this chat's source credential with HTTP 404; its routing was not overwritten or moved. The selected project preserves existing APIs and routes, with AutoSpec at `/apps` and `/automotive`.
