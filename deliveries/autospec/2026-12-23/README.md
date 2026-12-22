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

## Owner compute integration — release 13

Source commit: 3a6485cdd63c6a118f6b7dd1219a93a121cb497d.
The compute overlay preserves all 109 exact source blobs from Keddeh1/BRAINK-BETA-TEST at 74b6daa350a8c3264718a22a4413bb7f96ee5463 and the owner-family 0.3.2 wheel from 6b3ff8a62f005707f36e899315df9985f1691d24.
It adds an actual owner-host AutoSpec service, bounded compiler/VM execution, recovered BRAINK VFS result persistence, stable request reconciliation and a systemd recovery unit. The four application-sector wheels are built and included.

After restoring and applying overlays:
```sh
python3 scripts/build-autospec.py
python3 scripts/build-owner-host.py
python3 -m unittest discover -s tests -p test_autospec_host.py -v
python3 runtime/autospec-host.py --root /private/autospec --port 8799
```

The generated ZIP includes the entire website source plus the recovered compute components. Every input is backed by the snapshot and overlays; it does not depend on an external archive. Read docs/AUTOSPEC_OWNER_COMPUTE.md for the private token, API, state location and deployment boundaries.

Qualification: 52 recovered source tests; four clean-built installed wheels qualified; 44 website/AutoSpec tests; 5 new host HTTP/execution/restart tests. Execution was local to the build workspace. No owner machine enrollment, canonical-domain routing or physical VCMI result is asserted. GitHub Actions remains billing-blocked; these builds used the recovered own-runtime build scripts.
