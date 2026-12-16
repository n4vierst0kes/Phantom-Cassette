# Source code PhantomCassette

Paket ini berisi semua source code proyek PhantomCassette yang tersimpan di folder proyek per 14 Desember 2026.
Susunan foldernya sama dengan folder proyek, jadi tautan antarfolder di README masing-masing tetap berlaku
(misalnya `dashboard/README.md` menunjuk ke `../firmware/PANDUAN.md`). Cara memakai, menguji, dan status
verifikasi tiap bagian ada di README atau PANDUAN foldernya.

## Isi

### Sistem IoT

| Folder | Isi | Versi | Panduan |
|---|---|---|---|
| `firmware/` | Firmware ESP32 untuk alat fisik (`phantomcassette_probe/phantomcassette_probe.ino`), contoh `secrets.h`, uji logika firmware di PC (`uji-host/`), hasil kompilasi | hw-v1.0 | `firmware/PANDUAN.md` |
| `wokwi/` | Firmware versi simulasi Wokwi (`sketch.ino`), rangkaian Wokwi (`diagram.json`), daftar library, uji logika di PC | sim-v1.0 | `wokwi/PANDUAN.md` |
| `dashboard/` | Dashboard monitoring web (Vue 3 + Vite): data simulasi bawaan atau broker MQTT over WebSocket, broker lokal dan probe tiruan untuk uji (`tools/`), pengujian (`tests/`) | 1.0.1 | `dashboard/README.md` |
| `dashboard-simulasi/` | Salinan dashboard khusus simulasi: probe virtual yang bisa diatur, skenario JSON, mode video, tanpa MQTT | 1.1.0 | `dashboard-simulasi/README.md` |

### Pembuat dokumen

| Folder | Menghasilkan | Panduan |
|---|---|---|
| `proposal-revisi1-src/` | `Proposal_Phantom_Cassette_Revisi1.pdf` (HTML ke PDF) | `README.txt` |
| `proposal-revisi2-src/` | `Proposal_Phantom_Cassette_Revisi2.pdf` dan gambar skematik Revisi 2 | `README.txt` |
| `presentasi-src/` | `Presentasi_PhantomCassette.pptx` (20 slide, pptxgenjs) | `README.md` |
| `presentasi-final/skrip-src/` | Skrip presentasi 10 menit dan salinan deck final dengan speaker notes | `README.txt` |

## Mulai cepat

- **Alat fisik:** Arduino IDE 2, board **esp32 by Espressif Systems**, library **HX711 Arduino Library** 0.7.5.
  Buka `firmware/phantomcassette_probe/phantomcassette_probe.ino`, buat tab `secrets.h` dari `secrets.h.example`,
  pilih board **ESP32 Dev Module**, lalu upload. Versi core yang sudah dicoba ada di `firmware/hasil-kompilasi.txt`.
  Jangan upload `wokwi/sketch.ino` ke alat fisik.
- **Wokwi:** buka https://wokwi.com/projects/new/esp32, tempel isi `wokwi/sketch.ino` dan `wokwi/diagram.json`,
  lalu tambahkan library HX711 (langkah lengkap di `wokwi/PANDUAN.md`).
- **Dashboard tanpa instalasi:** buka `dashboard/dist/index.html` atau `dashboard-simulasi/dist/index.html` dengan
  Chrome (klik dua kali). Tidak perlu server atau internet.
- **Dashboard untuk pengembangan** (Node.js 20.19+ atau 22.12+): di folder dashboard, jalankan `npm ci`, lalu
  `npm run dev` atau `npm run build`.

## Tidak disertakan

- `node_modules/`: diunduh ulang dengan `npm ci` (versi dikunci di `package-lock.json`).
- `secrets.h` dengan password Wi-Fi atau MQTT asli: memang tidak pernah disimpan di folder proyek. Buat sendiri dari
  `secrets.h.example`. File `firmware/uji-host/secrets-uji/secrets.h` hanya berisi kredensial palsu untuk uji di PC.
- File hasil yang bukan source code: PDF proposal Revisi 1 dan 2, PDF paket desain vendor, presentasi PPTX 20 slide,
  serta deck final tim dan salinannya yang berisi skrip. Karena itu file seperti `../Presentasi_PhantomCassette.pptx`
  yang disebut di README folder tidak ada di paket ini, dan `presentasi-final/skrip-src/add_notes.py` butuh PPTX deck
  final sebagai masukan.
- Duplikat: ZIP lama di dalam folder (`phantomcassette-dashboard-v1.0.1.zip`, `phantomcassette-dashboard-simulasi-v1.1.0.zip`,
  `phantomcassette-firmware-hw-v1.0.zip`, `phantom-cassette-wokwi.zip`) berisi file yang sama dengan foldernya, dan
  `Skematik-PhantomCassette-v1.png` sama persis dengan `proposal-revisi1-src/img/skematik.png`.

## Catatan

- `dist/index.html` di kedua dashboard adalah hasil build yang sengaja ikut disertakan supaya dashboard bisa dibuka
  tanpa instalasi.
- `presentasi-src/build.js` memakai `apply_theme.js` dari skill pptx yang tidak ada di paket ini (atur lewat variabel
  `APPLY_THEME`), dan `render_mock.js` memanggil Playwright dari path `/opt/node-tools/...`. Keduanya perlu
  disesuaikan sebelum dijalankan di komputer lain.
- Pembuat PDF proposal butuh Node.js + Playwright serta Python + pdfplumber, pypdf, dan reportlab.
