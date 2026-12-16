import sys, zipfile, re
src, out = sys.argv[1], sys.argv[2]
zin = zipfile.ZipFile(src)
rels = zin.read('ppt/_rels/presentation.xml.rels').decode('utf-8')
m = re.search(r'Id="(rId\d+)"[^>]*Type="[^"]*/notesMaster"', rels) or re.search(r'Type="[^"]*/notesMaster"[^>]*Id="(rId\d+)"', rels)
rid = m.group(1)
pres = zin.read('ppt/presentation.xml').decode('utf-8')
assert 'notesMasterIdLst' not in pres and '</p:sldMasterIdLst>' in pres
pres = pres.replace('</p:sldMasterIdLst>', '</p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="%s"/></p:notesMasterIdLst>' % rid, 1)
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as zout:
    for info in zin.infolist():
        data = pres.encode('utf-8') if info.filename == 'ppt/presentation.xml' else zin.read(info.filename)
        zout.writestr(info, data, compress_type=info.compress_type)
print('ok', rid)
