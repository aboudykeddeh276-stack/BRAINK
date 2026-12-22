from pathlib import Path
import json,base64,hashlib,tarfile,io,sys
base=Path(__file__).resolve().parent;m=json.loads((base/'snapshot-manifest.json').read_text());data=base64.b64decode(''.join((base/n).read_text() for n in m['parts']),validate=True)
if hashlib.sha256(data).hexdigest()!=m['archive_sha256']:raise SystemExit('Snapshot hash mismatch')
destination=Path(sys.argv[1] if len(sys.argv)>1 else 'autospec-site-source');destination.mkdir(parents=True,exist_ok=True)
if any(destination.iterdir()):raise SystemExit('Use an empty destination')
with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as archive:archive.extractall(destination,filter='data')
print(f'Restored {m["files"]} source paths to {destination}')
