from pathlib import Path
import json,base64,hashlib,tarfile,io,sys
base=Path(__file__).resolve().parent;m=json.loads((base/'overlay-manifest.json').read_text());data=base64.b64decode(''.join((base/n).read_text() for n in m['parts']),validate=True)
if hashlib.sha256(data).hexdigest()!=m['archive_sha256']:raise SystemExit('Overlay hash mismatch')
with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as archive:archive.extractall(sys.argv[1],filter='data')
html=Path(sys.argv[1])/'public/obd/AutoSpec.html'
if hashlib.sha256(html.read_bytes()).hexdigest()!=m['html_sha256']:raise SystemExit('Final HTML hash mismatch')
print('Final release overlay verified')

device_manifest=base/'device-overlay-manifest.json'
if device_manifest.exists():
 d=json.loads(device_manifest.read_text());raw=base64.b64decode(''.join((base/n).read_text() for n in d['parts']),validate=True)
 if hashlib.sha256(raw).hexdigest()!=d['archive_sha256']:raise SystemExit('Device overlay mismatch')
 with tarfile.open(fileobj=io.BytesIO(raw),mode='r:gz') as archive:archive.extractall(sys.argv[1],filter='data')
 if hashlib.sha256(html.read_bytes()).hexdigest()!=d['html_sha256']:raise SystemExit('Device HTML mismatch')
 print('Device download and import overlay verified')

compute_manifest=base/'compute-overlay-manifest.json'
if compute_manifest.exists():
 c=json.loads(compute_manifest.read_text());raw=base64.b64decode(''.join((base/n).read_text() for n in c['parts']),validate=True)
 if hashlib.sha256(raw).hexdigest()!=c['archive_sha256']:raise SystemExit('Compute overlay mismatch')
 with tarfile.open(fileobj=io.BytesIO(raw),mode='r:gz') as archive:archive.extractall(sys.argv[1],filter='data')
 if hashlib.sha256(html.read_bytes()).hexdigest()!=c['html_sha256']:raise SystemExit('Compute HTML mismatch')
 print('Keddeh1 compute source overlay verified; run scripts/build-owner-host.py to rebuild the owner delivery ZIP')
