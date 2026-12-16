Sumber PDF "Proposal_Phantom_Cassette_Revisi2.pdf" (5 Desember 2026).
Revisi 2 = Revisi 1 yang disesuaikan dengan daftar komponen tim (17 item, Rp 659.000).
File Revisi 1 dan folder proposal-revisi1-src tidak diubah.

Isi:
- proposal.src.html    : isi proposal (HTML + CSS cetak A4). Daftar isi diisi otomatis.
                         Gambar 1 (arsitektur) tertanam sebagai SVG di dalamnya.
- skematik-r2.src.html : sumber SVG Gambar 2 (skematik dengan komponen daftar tim).
- img/                 : logo sampul, skematik-r2.png (Gambar 2), wokwi.png (Gambar 3).
- tools/render.js      : render HTML ke PDF dengan Playwright/Chromium.
- tools/render_sch.js  : render skematik-r2.src.html ke img/skematik-r2.png dan
                         memeriksa label yang keluar kotak atau bertumpuk.
- tools/build.py       : render berulang agar nomor halaman daftar isi benar, lalu
                         menambah nomor halaman, bookmark, dan metadata.

Cara build (butuh Node + playwright, Python + pdfplumber, pypdf, reportlab):
  cd proposal-revisi2-src
  node tools/render_sch.js skematik-r2.src.html img/skematik-r2.png   (bila skematik diubah)
  python3 tools/build.py proposal.src.html . Proposal_Phantom_Cassette_Revisi2.pdf tools/render.js
