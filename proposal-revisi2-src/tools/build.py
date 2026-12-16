"""Build the revised proposal PDF: TOC page numbers (two-pass) + page-number overlay."""
import html, io, re, subprocess, sys
import pdfplumber
from pypdf import PdfReader, PdfWriter
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4

SRC, OUTDIR, FINAL, RENDER = sys.argv[1:5]

src = open(SRC, encoding="utf-8").read()

def strip_tags(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s)).strip()

# collect TOC entries in document order
entries = []  # (level, text, id, search_lines)
pat = re.compile(r'<h1 class="bab[^"]*" id="([^"]+)" data-toc-bab="([^"]+)"(?: data-toc-title="([^"]+)")?[^>]*>|<h([23]) id="([^"]+)" data-toc="[23]"[^>]*>(.*?)</h\4>', re.S)
for m in pat.finditer(src):
    if m.group(1):
        hid, bab, title = m.group(1), html.unescape(m.group(2)), m.group(3)
        title = html.unescape(title) if title else None
        entries.append({"level": 1, "text": bab, "id": hid, "match": bab})
        if title:
            entries.append({"level": 1, "text": title, "id": hid, "match": title})
    else:
        lvl, hid, inner = int(m.group(4)), m.group(5), m.group(6)
        t = strip_tags(inner)
        entries.append({"level": lvl, "text": t, "id": hid, "match": t})

def toc_html(pages):
    rows = []
    for e, p in zip(entries, pages):
        rows.append('<a class="l%d" href="#%s"><span class="t">%s</span><span class="d"></span><span class="p">%s</span></a>'
                    % (e["level"], e["id"], html.escape(e["text"]), p))
    return "\n".join(rows)

def page_lines(pdf_path):
    out = []
    with pdfplumber.open(pdf_path) as pdf:
        for pg in pdf.pages:
            words = pg.extract_words(extra_attrs=["fontname", "size"], keep_blank_chars=False, use_text_flow=False)
            lines = {}
            for w in words:
                key = round(w["top"] / 2.0)
                lines.setdefault(key, []).append(w)
            res = []
            for key in sorted(lines):
                ws = sorted(lines[key], key=lambda w: w["x0"])
                text = " ".join(w["text"] for w in ws)
                fonts = {w["fontname"] for w in ws}
                res.append((text, fonts))
            out.append(res)
    return out

def norm(s):
    return re.sub(r"\s+", "", s)

def find_pages(pdf_path):
    pl = page_lines(pdf_path)
    pages, ptr = [], 0
    for e in entries:
        target = norm(e["match"])
        found = None
        for pi in range(ptr, len(pl)):
            for text, fonts in pl[pi]:
                if norm(text) == target and all(("Serif" in f and "Bold" in f) for f in fonts):
                    found = pi
                    break
            if found is not None:
                break
        if found is None:
            raise SystemExit("heading not found: %r (from page %d)" % (target, ptr + 1))
        pages.append(found + 1)
        ptr = found
    return pages, len(pl)

pages = ["00"] * len(entries)
for it in range(4):
    html_out = src.replace("<!--TOC-->", toc_html(pages))
    hp = f"{OUTDIR}/proposal.html"
    open(hp, "w", encoding="utf-8").write(html_out)
    pdf_pass = f"{OUTDIR}/pass{it}.pdf"
    subprocess.run(["node", RENDER, hp, pdf_pass], check=True)
    new_pages, npages = find_pages(pdf_pass)
    print(f"pass {it}: {npages} pages")
    if [str(p) for p in new_pages] == [str(p) for p in pages]:
        break
    pages = new_pages
else:
    raise SystemExit("TOC did not converge")

for e, p in zip(entries, pages):
    print(f"  {'  '*(e['level']-1)}{e['text']} .... {p}")

# page-number overlay (cover = page 1 has no number)
reader = PdfReader(pdf_pass)
buf = io.BytesIO()
c = canvas.Canvas(buf, pagesize=A4)
w, h = A4
for i in range(len(reader.pages)):
    if i > 0:
        c.setFont("Times-Roman", 10)
        c.drawCentredString(w / 2, 1.25 * 28.3465, str(i + 1))
    c.showPage()
c.save()
overlay = PdfReader(io.BytesIO(buf.getvalue()))
writer = PdfWriter(clone_from=reader)
for i, page in enumerate(writer.pages):
    page.merge_page(overlay.pages[i])
# fix chapter bookmark titles ("BAB IPENDAHULUAN" -> "BAB I PENDAHULUAN")
from pypdf.generic import NameObject, TextStringObject
def fix_outline(node):
    while node is not None:
        node = node.get_object()
        t = str(node.get("/Title", ""))
        m = re.match(r"^(BAB [IVX]+)(?=[A-Z][A-Z])(.*)$", t)
        if m:
            node[NameObject("/Title")] = TextStringObject(m.group(1) + " " + m.group(2))
        if "/First" in node:
            fix_outline(node["/First"])
        node = node.get("/Next")
root = writer._root_object
if "/Outlines" in root and "/First" in root["/Outlines"].get_object():
    fix_outline(root["/Outlines"].get_object()["/First"])
writer.add_metadata({"/Title": "Proposal PhantomCassette (Revisi 2)",
                     "/Author": "PPTI 22",
                     "/Subject": "Proposal Proyek Embedded Systems, versi revisi 2, 5 Desember 2026"})
with open(FINAL, "wb") as f:
    writer.write(f)
print("written", FINAL, len(writer.pages), "pages")
