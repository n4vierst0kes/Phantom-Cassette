Sumber PDF "Proposal_Phantom_Cassette_Revisi1.pdf" (5 Desember 2026).

Isi:
- proposal.src.html : isi proposal (HTML + CSS cetak A4). Daftar isi diisi otomatis.
- arch.svg          : Gambar 1 (arsitektur), sudah tertanam di proposal.src.html.
- img/              : logo sampul, skematik (Gambar 2), simulasi Wokwi (Gambar 3).
- tools/render.js   : render HTML ke PDF dengan Playwright/Chromium.
- tools/build.py    : dua kali render agar nomor halaman daftar isi benar, lalu
                      menambah nomor halaman, bookmark, dan metadata.

Cara build (butuh Node + playwright, Python + pdfplumber, pypdf, reportlab):
  cd proposal-revisi1-src
  python3 tools/build.py proposal.src.html . Proposal_Phantom_Cassette_Revisi1.pdf tools/render.js
