# Dashboard Monitoring PhantomCassette

Dashboard web untuk memantau probe PhantomCassette (kaset ATM umpan): status dan telemetri probe, trip per zona (Vault → Preparasi → Transit → ATM), skor risiko dari reason code C1–C9, dan alert yang wajib di-acknowledge. Dibangun dengan Vue 3 + Vite, hasil build berupa **satu file HTML** yang bisa dibuka tanpa server dan tanpa internet.

Versi 1.0.1, 7 Desember 2026 (1.0.1: membaca field `cal` dari firmware alat fisik hw-v1.0, sehingga timbangan yang belum dikalibrasi tampil "Belum kalibrasi", bukan "HX711 gagal dibaca"; "Terakhir terlihat" untuk pesan yang baru masuk kini "baru saja", bukan "sebentar lagi"). Status: **purwarupa demo**. Data bawaan adalah simulasi. Mode MQTT sudah diuji dengan broker lokal dan probe tiruan, **belum dengan ESP32 asli atau Wokwi** (lihat [Status verifikasi](#status-verifikasi)).

![Ringkasan, tema terang](docs/tangkapan-layar/ringkasan-terang.png)

## Mulai cepat

**Tanpa instalasi:** buka `dist/index.html` dengan Chrome (klik dua kali). JS, CSS, dan font sudah ada di dalam file (±1,25 MB). Dashboard mulai di mode simulasi dengan 12 probe virtual dan riwayat 30 hari.

**Untuk pengembangan** (Node.js 20.19+ atau 22.12+):

```bash
npm install
npm run dev      # http://localhost:5173, bisa juga dibuka dari HP di jaringan yang sama
npm run build    # menghasilkan dist/index.html
```

## Halaman

| Halaman | Isi |
|---|---|
| Ringkasan | KPI armada, trip berjalan (urut skor tertinggi), kejadian terbaru, tier risiko per hari, reason code paling sering, kesehatan armada |
| Pantauan langsung | Satu probe: kontrol trip (zona, Seal, jendela beku, tutup trip), grafik berat/cahaya/akselerasi dengan ambang firmware, status sensor, menu perintah. Di mode simulasi ada panel kendali fisik, skenario A–D, dan serial |
| Perangkat | Daftar probe (tabel atau kartu), filter, tambah/ubah/hapus probe, laci detail |
| Trip | Riwayat trip dengan filter dan ekspor CSV; detail trip berisi linimasa zona, rincian skor, jadwal checkpoint, event, dan log operator |
| Kejadian & alert | Semua event probe dan server, grafik volume (klik batang untuk menyaring), payload JSON asli; tab Alert dengan acknowledge massal dan ekspor CSV |
| Pengaturan | Aturan skor, Koneksi (simulator atau broker MQTT), Simulator, Preferensi (tema, kepadatan, nama operator, bunyi, notifikasi desktop), Data (ukuran, unduh JSON, hapus) |

Pintasan: `Ctrl+K` palet perintah, `/` cari, `N` trip baru, `[` ciutkan sidebar, `G` lalu `O` `L` `P` `T` `K` `S` untuk pindah halaman, `?` daftar pintasan. Semua jam ditampilkan dalam WIB.

| | |
|---|---|
| ![Pantauan langsung, tema gelap](docs/tangkapan-layar/pantauan-gelap.png) | ![Detail trip](docs/tangkapan-layar/detail-trip-terang.png) |
| ![Kejadian](docs/tangkapan-layar/kejadian-terang.png) | ![Ringkasan di ponsel](docs/tangkapan-layar/ringkasan-ponsel.png) |

## Sumber data

### 1. Simulator bawaan (default)

`src/sim/VirtualProbe.js` meniru `wokwi/sketch.ino` (sim-v1.0): topik, format JSON, ambang (tutup terbuka 20 lx, C2 = maks(3 % baseline, 5σ, 10 g), gerak 0,1 g, guncangan 1,8 g tiga kali dalam 60 s), antrean event 32, mode Live/Armed, deep sleep, dan Last Will. probe01 dikendalikan manual dari panel Simulator (termasuk skenario A–D dari PANDUAN.md); probe02–probe12 berjalan otomatis. Nama depo, rute, dan operator fiktif. **Semua angka di mode ini data contoh, bukan pengukuran.**

### 2. Broker MQTT

Browser hanya bisa memakai MQTT over WebSocket (`ws://` atau `wss://`). Atur di **Pengaturan → Koneksi**. Probe baru terdeteksi otomatis dari topiknya.

| Topik | Arah | QoS | Retain | Isi |
|---|---|---|---|---|
| `pc/{id}/status` | probe → dashboard | 1 | ya | `online`, `sleeping`, `offline` (Last Will) |
| `pc/{id}/telemetry` | probe → dashboard | 0 | tidak | JSON tiap 2 s di mode Live, sekali per bangun di mode Armed |
| `pc/{id}/event` | probe → dashboard | 1 | tidak | JSON event (`seq`, `type`, `value`, `up`, dan field per tipe) |
| `pc/{id}/cmd` | dashboard → probe | 1 | tidak | `tare`, `seal`, `mode live`, `mode armed`, `reboot` |
| `pc/ctx/zone` | dashboard → probe | 1 | ya* | `VAULT`, `PREPARASI`, `TRANSIT`, `ATM` |
| `pc/ctx/freeze` | dashboard → probe | 1 | ya* | `true`, `false` |

\* Retain konteks bisa dimatikan dan otomatis mati di broker publik. Root `pc` bisa diganti.

Telemetri firmware alat fisik (`firmware/phantomcassette_probe`, hw-v1.0) memuat field yang sama dengan firmware Wokwi ditambah `cal`: `1` berarti timbangan sudah dikalibrasi, `0` berarti belum (`g` bernilai `null`). Bila `g` null dan `cal` 0, dashboard menulis "Belum kalibrasi" dan tidak mencatat HX711 gagal. Bila `g` null tanpa `cal` atau dengan `cal` 1, tetap dianggap HX711 gagal dibaca. `bat: 0` ditampilkan sebagai daya USB.

Skor, zona, checkpoint (C3), dan offline (C8) dihitung **di browser**, sebagai pengganti sementara flow Node-RED di desain. Akibatnya penilaian hanya berjalan selama dashboard terbuka, dan event yang dikirim saat dashboard tertutup tidak diterima (dashboard memakai sesi bersih). Untuk operasi sungguhan logika ini tetap perlu dipindah ke server sesuai desain.

Last Will yang tiba ketika probe baru saja mengirim data (kurang dari 10 s) ditahan 5 detik. Bila dalam 5 detik itu probe masih mengirim data, Last Will dianggap berasal dari sesi lama (misalnya setelah reboot) dan diabaikan. Bila tidak, status offline diterapkan dengan waktu Last Will.

## Mencoba mode MQTT tanpa hardware

```bash
npm install
npm run broker          # terminal 1: broker lokal, TCP 1883 + WebSocket 9001
npm run probe-tiruan    # terminal 2: probe01 tiruan ke mqtt://localhost:1883
```

Lalu di dashboard: **Pengaturan → Koneksi → Broker MQTT**, isi URL `ws://localhost:9001`, tekan **Uji koneksi**, lalu **Simpan & sambungkan**. probe01 muncul di halaman Perangkat.

Probe tiruan memakai model yang sama dengan simulator, tetapi lewat broker sungguhan dengan pengaturan sesi seperti firmware: client ID tetap, sesi persisten, keepalive 30 s, Last Will `offline` QoS 1 retain. Kendalikan dengan mengetik di terminal 2, atau kirim teks yang sama ke topik `sim/probe01/aksi`:

| Perintah | Efek |
|---|---|
| `buka` / `tutup` | tutup kaset dibuka/ditutup (reed) |
| `bocor 40` | cahaya bocor 40 lx tanpa reed terbuka (`bocor 0` = hilang) |
| `berat 800`, `ambil 150`, `tambah 50` | ubah isi di atas load cell (gram) |
| `angkat`, `guncang` | gerakan singkat, tiga guncangan |
| `tamper buka` / `tamper tutup` | kompartemen probe |
| `sensor hx711 rusak` / `sensor hx711 pulih` | sensor gagal dibaca (juga `mpu6050`, `lux`) |
| `wifi mati` / `wifi nyala` | Wi-Fi hilang tanpa menutup TCP; event mengantre lalu terkirim |
| `putus` | TCP ditutup paksa: broker langsung mengirim Last Will, probe tersambung lagi 10 s kemudian |
| `daya mati` / `daya nyala` | daya putus: broker mengirim Last Will setelah 1,5 × keepalive (45 s) |
| `status`, `bantuan`, `keluar` | keadaan probe, daftar perintah, berhenti |

Opsi tambahan: `npm run probe-tiruan -- --id probe02 --url mqtt://192.168.1.10:1883 --user probe02 --pass <password>` (juga `--root`, `--berat`, `--keepalive`, `--baterai`, `--log-telemetri`, `--reset-nvs`). Seq event disimpan di file "NVS tiruan" di folder temp supaya tidak berulang setelah program dijalankan ulang. Broker lokal bisa mewajibkan login dengan `npm run broker -- --user dashboard --pass <password>`.

`broker-lokal` (Aedes) hanya untuk uji coba di jaringan sendiri: tanpa TLS, tanpa ACL, dan data retain serta sesi hilang saat dihentikan.

## Menyambungkan ESP32 asli atau Wokwi

- **ESP32 asli:** pakai firmware alat fisik di `../firmware/phantomcassette_probe/`, bukan `wokwi/sketch.ino`. Cara upload, tare/kalibrasi, Mosquitto di Windows, dan daftar pesan error ada di `../firmware/PANDUAN.md`.
- **Broker di laptop tim (disarankan, Mosquitto):** di firmware isi `secrets.h` dengan `SECRET_MQTT_URI "mqtt://<IP laptop>:1883"` dan akun probe. Di dashboard pakai `ws://<IP laptop>:9001` dengan akun dashboard. Probe dan laptop harus di jaringan yang sama, dan firewall laptop harus mengizinkan port 1883 dan 9001.
- **Wokwi:** firmware simulasi memakai `mqtt://broker.hivemq.com:1883`. Dashboard bisa membaca broker yang sama lewat `wss://broker.hivemq.com:8884/mqtt`. Port 8884 (WebSocket TLS) tercantum di halaman HiveMQ, tetapi path `/mqtt` **belum diverifikasi**. Broker ini terbuka untuk siapa saja dan menurut HiveMQ tidak boleh dipakai untuk produksi, jadi pakai `DEVICE_ID` dan root topik yang unik dan jangan kirim data asli.

## Contoh Mosquitto 2.x untuk laptop tim

`/etc/mosquitto/conf.d/phantomcassette.conf` (di Windows: tulis baris yang sama di `mosquitto.conf` pada folder instalasi dan sesuaikan path file):

```conf
listener 1883
protocol mqtt

listener 9001
protocol websockets

allow_anonymous false
password_file /etc/mosquitto/passwd
acl_file /etc/mosquitto/acl
```

Akun. Opsi `-c` membuat file baru dan **menimpa** file lama, jadi hanya dipakai untuk akun pertama:

```bash
mosquitto_passwd -c /etc/mosquitto/passwd dashboard
mosquitto_passwd /etc/mosquitto/passwd probe01
```

`/etc/mosquitto/acl`:

```conf
# Dashboard: baca data semua probe, kirim perintah dan konteks
user dashboard
topic read pc/+/status
topic read pc/+/telemetry
topic read pc/+/event
topic write pc/+/cmd
topic write pc/ctx/#

# Probe: username = DEVICE_ID (mis. probe01); %u diganti username.
# Menurut manual, baris pattern berlaku untuk SEMUA user, termasuk dashboard.
pattern write pc/%u/status
pattern write pc/%u/telemetry
pattern write pc/%u/event
pattern read pc/%u/cmd
pattern read pc/ctx/#
```

Restart Mosquitto setelah mengubah konfigurasi. Opsi di atas mengikuti manual `mosquitto.conf` dan `mosquitto_passwd`, tetapi **belum dijalankan di laptop tim**. Uji otomatis di proyek ini memakai broker Aedes.

## Aturan skor bawaan

| Kode | Arti | Bobot | Sumber data |
|---|---|---|---|
| C1 | Tutup dibuka di luar zona Preparasi | 60 | Reed + BH1750 |
| C2 | Berat isi berubah melebihi ambang di luar Preparasi | 50 | Load cell + HX711 |
| C3 | Zona tidak tercatat sampai batas checkpoint + toleransi 5 menit | 25 | Jadwal server |
| C4 | Bergerak saat jendela beku aktif | 30 | MPU6050 + jadwal |
| C5 | Guncangan berulang (dihitung maks. 2× per trip) | 15 | MPU6050 |
| C6 | Dicadangkan, menunggu definisi tim | – | – |
| C7 | Kompartemen probe dibuka (tamper) | 60, usulan | Saklar tamper |
| C8 | Offline tidak terjadwal (Last Will, atau heartbeat hilang > 2 × 300 s) | 30, usulan | Last Will + heartbeat |
| C9 | Sensor gagal dibaca | 30, usulan | Firmware |

Skor = jumlah bobot kode unik, maksimal 100. Tier: Rendah < 30, Sedang ≥ 30, Tinggi ≥ 60 (alert dibuat). Semua nilai bisa diubah di **Pengaturan → Aturan skor** dan tersimpan di browser. Sumber: Proposal Revisi 2 (4.3.1, 4.6); bobot C7–C9 masih usulan. Ambang firmware ditampilkan read-only karena nilainya diubah di firmware (`phantomcassette_probe.ino` untuk alat, `sketch.ino` untuk Wokwi).

## Status verifikasi

**Sudah diuji** (lingkungan pengembangan, Chrome 158, 7 Desember 2026):

- `npm run build` sukses, `dist/index.html` 1,25 MB.
- `npm test`: uji logika tanpa browser (riwayat, skenario A–D, acknowledge, penundaan Last Will, field `cal`). Semua lulus.
- `npm run test:e2e`: 54 langkah interaksi di browser (navigasi, palet perintah, filter, tabel, ekspor CSV, trip baru, skenario, acknowledge, aturan skor, koneksi, preferensi, data). Semua lulus, 0 error atau peringatan konsol.
- `npm run test:mqtt`: 20 langkah mode MQTT dengan broker Aedes dan probe tiruan: uji koneksi (berhasil dan gagal), deteksi probe otomatis, konteks zona, Seal dikonfirmasi lewat telemetri, C1 dan C2 sampai alert, payload JSON asli, reboot (Last Will sesi lama diabaikan), putus paksa (offline setelah 5 s lalu online lagi), daya mati (Last Will 45 s setelah pesan terakhir, C8 di zona ATM), mode Armed dengan tare yang ditahan broker, dan pindah sumber data. Semua lulus.
- Tangkapan layar di lebar 1440, 1280, 1024, 768, dan 390 px, tema terang dan gelap: tidak ada overflow horizontal. Satu-satunya tabel yang perlu digeser di 390 px adalah tabel topik di Pengaturan → Koneksi.

**Belum diverifikasi:**

- ESP32 asli dan Wokwi belum pernah tersambung ke dashboard ini. Probe tiruan memakai model firmware buatan dashboard, bukan `sketch.ino` itu sendiri.
- Mosquitto dengan konfigurasi di atas (uji memakai Aedes).
- Path `/mqtt` pada `wss://broker.hivemq.com:8884`.
- Ambang firmware (lux, C2, gerak, guncangan) belum diuji pada hardware (rencana uji T4/T5 di proposal).
- Batas bar sinyal (−60/−67/−75 dBm) dan persentase baterai (kurva Li-ion 1S) hanya konvensi tampilan, bukan dari datasheet. Baterai belum dikalibrasi dan jenis baterai (Q13) masih terbuka.
- Hanya diuji di Chrome. Edge, Firefox, dan Safari belum dicek.
- Jeda 5 detik untuk Last Will adalah pilihan desain dashboard (2,5 × periode telemetri), bukan bagian proposal.

## Pengujian

```bash
npm test                    # logika, tanpa browser
npm i -D playwright         # sekali, untuk uji browser
npx playwright install chromium
npm run build
npm run test:e2e            # 54 langkah di dist/index.html
npm run test:mqtt           # 20 langkah, memakai port 18830 dan 19001
npm run shots               # tangkapan layar semua halaman + cek overflow
```

Uji browser memakai Chrome sistem bila ada (atau `CHROME_PATH`), selain itu Chromium dari Playwright. Hasil (screenshot langkah gagal, log broker dan probe) ada di folder temp `pc-dashboard-uji/`.

## Struktur kode

```
src/
  domain/       konstanta (zona, kode, ambang firmware), aturan skor, logika trip, parsing payload
  stores/       fleet (penerima pesan, watchdog server, aksi operator), settings, ui, viewState
  sim/          VirtualProbe (model firmware), Simulator (autopilot), skenario A–D
  transport/    MQTT over WebSocket (mqtt.js)
  data/         armada contoh dan generator riwayat 30 hari
  views/        halaman; views/settings/ = bagian Pengaturan
  components/   ui/ (komponen dasar), domain/ (komponen PhantomCassette), charts/ (grafik SVG), layout/
  styles/       tokens.css (warna, jarak, tipografi untuk tema terang dan gelap), base.css, components.css
tools/          broker-lokal.mjs, probe-tiruan.mjs
tests/          core.test.mjs, e2e.mjs, mqtt-e2e.mjs, shots.mjs, harness.mjs
```

Ambang dan bobot ada di satu tempat: `src/domain/constants.js`.

## Data di browser

- Disimpan di localStorage (kunci `pc-dashboard:*`), terpisah untuk simulasi dan MQTT. Data simulasi ±2,4 MB. Batas 6.000 event; telemetri 30 menit terakhir di memori, 15 menit yang disimpan.
- Password broker hanya disimpan bila "Ingat password di browser ini" dicentang, dan disimpan tanpa enkripsi.
- Pengaturan → Data: lihat ukuran, unduh snapshot JSON, kosongkan data MQTT, atau hapus semua.

## Lisensi pihak ketiga

Vue, Vue Router, Pinia, Reka UI, mqtt.js, Aedes, ws, Vite: MIT. Lucide: ISC. Font Geist dan Geist Mono: SIL OFL 1.1.
