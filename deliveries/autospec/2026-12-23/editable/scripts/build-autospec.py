from pathlib import Path
import zipfile,io,base64,hashlib,json
root=Path(__file__).resolve().parent.parent;public=root/'public/obd';source=root/'source-material/keddeh-obd-autospec'
files=['modules/kex_compiler_vm.js','modules/kex_obd_uds_doip.js','modules/kex_zcg_vfs_kernel.js','core.js','bluetooth.js','app.js']
records=[]
for file in files:
 b=(public/file).read_bytes();records.append({'path':file,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()})
manifest={'product':'AutoSpec','architect':'A. Keddeh','runtime':'SELF_CONTAINED_HTML','native_bridge':'window.KsIo','files':records,'original_source_preserved':True}
(public/'manifest.json').write_text(json.dumps(manifest,indent=2))
buffer=io.BytesIO()
with zipfile.ZipFile(buffer,'w',zipfile.ZIP_DEFLATED) as archive:
 for f in sorted(source.rglob('*')):
  if f.is_file():archive.write(f,'original/'+str(f.relative_to(source)))
 for f in sorted((root/'native/autospec').rglob('*')):
  if f.is_file():archive.write(f,'native/'+str(f.relative_to(root/'native/autospec')))
 for f in files+['ui-template.html','manifest.json']:archive.write(public/f,'web/'+f)
 archive.write(Path(__file__),'build/build-autospec.py')
bundle=buffer.getvalue();(public/'AutoSpec-source.zip').write_bytes(bundle)
scripts='\n'.join('<script>\n'+(public/f).read_text().replace('</script','<\\/script')+'\n</script>' for f in files)
scripts='<script type="application/octet-stream" id="autospec-source-bundle">'+base64.b64encode(bundle).decode()+'</script>\n'+scripts
html=(public/'ui-template.html').read_text().replace('<!-- AUTOSPEC_EMBEDDED_SCRIPTS -->',scripts)
(public/'index.html').write_text(html);(public/'AutoSpec.html').write_text(html)
print(json.dumps({'html_bytes':len(html.encode()),'html_sha256':hashlib.sha256(html.encode()).hexdigest(),'source_zip_bytes':len(bundle),'runtime_modules':len(files)}))
