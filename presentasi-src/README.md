# Sumber presentasi PhantomCassette

Hasil: `../Presentasi_PhantomCassette.pptx` (20 slide, 16:9, catatan pembicara di setiap slide).

## Isi folder
- `build.js` : skrip pptxgenjs yang membangun seluruh deck (tema, layout, 20 slide, catatan pembicara).
- `img/skematik-main.png` : potongan skematik dari `../proposal-revisi2-src/img/skematik-r2.png`.
- `img/wokwi-pad.png` : potongan gambar Wokwi dari `../proposal-revisi2-src/img/wokwi.png` (legenda lama "desain memakai 1 kg" sengaja dipotong).
- `img/dashboard.png` : mockup dashboard, dirender dari `mock/dashboard.html`. Ini MOCKUP, bukan tangkapan layar Node-RED; angkanya contoh skenario B.
- `render_mock.js` : merender `mock/dashboard.html` ke PNG dengan Playwright (1600x900, skala 2).
- Logo BINUS diambil dari `../proposal-revisi2-src/img/logo.png`.

## Membangun ulang
1. `npm install` di folder ini (pptxgenjs, react, react-dom, react-icons, sharp).
2. `node build.js` (hasil ke `out/Presentasi_PhantomCassette.pptx`) atau `node build.js <file.pptx>`.
3. Warna tema ditulis oleh `apply_theme.js` dari skill pptx; set `APPLY_THEME=/path/ke/apply_theme.js` bila lokasinya berbeda.
4. Mockup: `node render_mock.js $(pwd)/mock/dashboard.html img/dashboard.png` (perlu Playwright).

## Sumber data di slide
- Nama dan NIM: halaman judul Proposal Revisi 2.
- Data kompilasi: `../wokwi/hasil-kompilasi.txt` (30 Nov 2026).
- Uji logika di PC: `../wokwi/uji-host/` (126/126 lulus; diulang 5 Des 2026 dengan hasil sama).
- Wokwi dan alat fisik: BELUM diuji; skenario Wokwi di slide adalah hasil yang diharapkan menurut `../wokwi/PANDUAN.md`.
