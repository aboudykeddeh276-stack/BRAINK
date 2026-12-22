from pathlib import Path
import json,base64,hashlib,tarfile,io,sys
base=Path(__file__).resolve().parent;m=json.loads((base/'overlay-manifest.json').read_text());data=base64.b64decode(''.join((base/n).read_text() for n in m['parts']),validate=True)
if hashlib.sha256(data).hexdigest()!=m['archive_sha256']:raise SystemExit('Overlay hash mismatch')
with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as archive:archive.extractall(sys.argv[1],filter='data')
html=Path(sys.argv[1])/'public/obd/AutoSpec.html'
if hashlib.sha256(html.read_bytes()).hexdigest()!=m['html_sha256']:raise SystemExit('Final HTML hash mismatch')
print('Final release overlay verified')
