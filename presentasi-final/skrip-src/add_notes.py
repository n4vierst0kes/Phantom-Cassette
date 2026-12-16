import re, sys
from pptx import Presentation
# Durasi resmi per slide diambil dari kepala skrip.txt: @@nomor|judul|detik
# (sama dengan tabel "Pembagian waktu" di Claude Doc). "Selesai di menit" dihitung kumulatif.
src, skrip, out = sys.argv[1], sys.argv[2], sys.argv[3]
SPK = {n:('P1' if n<=4 else 'P2' if n<=7 else 'P3' if n<=11 else 'P4') for n in range(1,15)}
mmss = lambda s: f"{s//60}:{s%60:02d}"
text = open(skrip, encoding='utf-8').read()
parts = re.split(r'^@@', text, flags=re.M)[1:]
body, dur = {}, {}
for p in parts:
    head, b = p.split('\n', 1)
    no, _judul, detik = head.split('|')
    body[int(no)] = re.sub(r'\*\(([^)]*)\)\*', r'(\1)', b.strip())
    dur[int(no)] = int(detik)
prs = Presentation(src)
assert len(prs.slides) == 14 and sorted(body) == list(range(1, 15)), (len(prs.slides), sorted(body))
selesai = 0
for i, slide in enumerate(prs.slides, start=1):
    selesai += dur[i]
    tf = slide.notes_slide.notes_text_frame
    tf.text = f"[{mmss(dur[i])} · {SPK[i]} · selesai di menit {mmss(selesai)}]\n{body[i]}"
prs.save(out)
print('ok', out, 'total', mmss(selesai))
