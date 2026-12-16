# Dashboard Simulasi PhantomCassette

Salinan terpisah dari dashboard monitoring PhantomCassette (versi 1.0.1) khusus untuk simulasi. Halaman, tampilan, aturan skor, dan alurnya sama dengan dashboard utama. Bedanya, semua data berasal dari probe virtual di browser, dan hampir semua perilaku simulasi bisa diatur: ambang probe virtual, peluang anomali per reason code, parameter fisik tiap probe, data demo, serta tempo skenario uji. Kejadian untuk video bisa ditulis sebagai [skenario JSON](#skenario-json-untuk-video), dan [mode video](#mode-video) menyembunyikan semua penanda simulasi di layar. Dashboard utama di `../dashboard/` tidak diubah.

Versi 1.1.0, 8 Desember 2026: menambah skenario JSON dan mode video. Versi 1.0.0 (hari yang sama) dibuat dari dashboard 1.0.1. Status: **alat simulasi dan demo**. Dashboard ini tidak tersambung ke broker MQTT dan tidak berkomunikasi dengan probe fisik. Semua angka di dalamnya data contoh, bukan pengukuran (lihat [Status verifikasi](#status-verifikasi)).

![Ringkasan, tema terang](docs/tangkapan-layar/ringkasan-terang.png)

## Mulai cepat

**Tanpa instalasi:** buka `dist/index.html` dengan Chrome (klik dua kali). JS, CSS, dan font sudah ada di dalam file (±1 MB), jadi tidak perlu server atau internet. Dashboard mulai dengan 12 probe virtual dan riwayat 30 hari.

Dashboard terbuka dalam **mode video**: tampilannya seperti dashboard utama yang tersambung ke broker, tanpa kata "simulasi". Tekan <kbd>V</kbd> lalu <kbd>V</kbd> untuk pindah ke tampilan edisi simulasi (panel Simulator, Pengaturan › Simulator, dan Ambang probe hanya ada di tampilan itu), dan sekali lagi untuk kembali.

**Merekam video skenario:** buka Pantauan langsung › probe01, mulai rekam layar, lalu tekan <kbd>V</kbd> lalu <kbd>P</kbd>. Contoh bawaan ([`contoh-skenario/skenario-video.json`](contoh-skenario/skenario-video.json)) menjalankan gerakan, tutup kaset dibuka, isi berkurang 350 g, tutup ditutup, lalu kabel daya probe dicabut. Selesai ±2 menit dengan skor 100 dan alert Tinggi. Isi skenario diubah di Pengaturan › Skenario.

Dashboard ini boleh dibuka bersamaan dengan dashboard utama di tab lain. Data, pengaturan, dan tema keduanya terpisah (diuji, lihat [Dua dashboard berdampingan](#dua-dashboard-berdampingan)).

**Untuk pengembangan** (Node.js 20.19+ atau 22.12+):

```bash
npm install
npm run dev      # http://localhost:5174 (dashboard utama memakai 5173, jadi keduanya bisa jalan bersamaan)
npm run build    # menghasilkan dist/index.html
```

## Bedanya dengan dashboard utama

| | Dashboard utama (`../dashboard/`) | Edisi simulasi (folder ini) |
|---|---|---|
| Sumber data | Simulator bawaan atau broker MQTT (ESP32 asli, Wokwi) | Hanya simulator bawaan |
| Penyimpanan browser | `pc-dashboard:*`, JSON biasa (±4,9 MB) | `pc-simulasi:*`, data terkompresi (±0,3 MB) |
| Penanda | Judul tab "… · PhantomCassette" | Mode video (bawaan): sama dengan dashboard utama. Tanpa mode video: judul tab "… · PhantomCassette Simulasi", label "Edisi simulasi" di sidebar, chip "Mode simulasi", titik oranye di ikon tab |
| Pengaturan | Aturan skor, Koneksi, Simulator, Preferensi, Data | Aturan skor, **Simulator** (diperluas), **Ambang probe** (baru), **Skenario** (baru), Preferensi, Data. Koneksi dihapus |
| Skenario JSON dan mode video | Tidak ada | Ada (Pengaturan › Skenario, pintasan <kbd>V</kbd> lalu <kbd>V</kbd>/<kbd>P</kbd>/<kbd>L</kbd>) |
| Panel Simulator di Pantauan langsung | Kendali fisik, Skenario, Serial | Ditambah tab **Parameter**; skenario punya tempo dan langkah manual |
| Port pengembangan | 5173 / 4173 | 5174 / 4174 |
| Alat uji MQTT (`broker-lokal`, `probe-tiruan`, `test:mqtt`) | Ada | Dihapus |

MQTT sengaja dihapus. Dashboard utama mengirim perintah ke `pc/{id}/cmd` dan konteks zona ke `pc/ctx/zone` (retained). Bila edisi simulasi juga tersambung ke broker yang sama, perintah atau zona dari simulasi bisa sampai ke probe asli. Untuk alat asli, pakai dashboard utama.

## Yang bisa diatur

### Pengaturan › Simulator

![Pengaturan simulator](docs/tangkapan-layar/pengaturan-simulator-terang.png)

| Pengaturan | Pilihan | Kapan berlaku |
|---|---|---|
| Autopilot armada | nyala / mati | Langsung |
| Kecepatan autopilot | 1×, 2×, 5×, 10×, 20× | Langsung. Jadwal trip dipercepat, telemetri dan sensor tetap waktu nyata |
| Tingkat anomali | Rendah (×0,5), Normal (×1), Tinggi (×2,4), Kustom (0–100 % per kode) | Trip autopilot berikutnya, dan riwayat saat data demo dibuat ulang |
| Probe virtual | Autopilot per probe, Matikan semua, Nyalakan semua | Langsung |
| Skenario uji | Tempo Normal, Lambat 2×, Sangat lambat 4× (jeda antar-langkah diperpanjang); Langkah manual (menunggu tombol Lanjut) | Langsung, juga di tengah skenario |
| Data demo | Jumlah probe 1–24 (probe13 dst. dibuat otomatis dengan autopilot), lama riwayat 7/14/30/60 hari, seed (tombol Acak), insiden contoh nyala/mati | Saat **Buat ulang data demo** |
| Konfigurasi simulasi | Unduh konfigurasi (JSON), Muat konfigurasi…, Kembalikan bawaan | Langsung |

Peluang dasar per trip pada tingkat Normal: C1 5 %, C2 2,5 %, C3 5 %, C4 10 %, C5 8 %, C7 2 %, C8 3,5 %, C9 3 %. Angka ini asumsi untuk demo, bukan data lapangan. Peluang mengatur seberapa sering autopilot menyisipkan kejadian itu ke trip (C3: kaset tertahan di Transit melewati batas ATM, C8: Wi-Fi putus di zona ATM). Terdeteksi atau tidaknya tetap ditentukan ambang probe virtual. Contohnya, autopilot mengubah isi 35–70 g untuk C2, dan perubahan itu bisa berada di bawah ambang C2.

File konfigurasi berisi pengaturan simulator, peluang anomali, ambang probe virtual, parameter data demo, tempo skenario, dan aturan skor. File dari format lain ditolak. Aturan skor yang tidak valid membatalkan seluruh impor. Nilai ambang di luar rentang dan kunci yang tidak dikenal diabaikan dan disebutkan di notifikasi.

### Pengaturan › Ambang probe

![Ambang probe virtual](docs/tangkapan-layar/ambang-probe-terang.png)

Ambang yang dipakai probe virtual. Nilai bawaan sama dengan konstanta di `firmware/phantomcassette_probe/phantomcassette_probe.ino` (hw-v1.0) dan `wokwi/sketch.ino` (sim-v1.0).

| Konstanta firmware | Arti | Bawaan | Rentang di dashboard |
|---|---|---|---|
| `LUX_OPEN_LX` | Cahaya di atas nilai ini = tutup terbuka (selain reed) | 20 lx | 1–1000 lx |
| `LUX_HYST_LX` | Histeresis cahaya | 5 lx | 0–100 lx, harus < ambang cahaya |
| `C2_PERSEN` | Ambang berat relatif terhadap baseline | 3 % | 0,5–50 % |
| `C2_KALI_NOISE` | Ambang berat dalam kelipatan noise saat Seal | 5× | 1–20× |
| `C2_MIN_GRAM` | Batas bawah absolut ambang C2 | 10 g | 1–500 g |
| `DIAM_MS` | C2 hanya dinilai setelah kaset diam dan berat stabil selama | 2 dtk | 0,4–30 dtk |
| `GERAK_G` | Perubahan akselerasi yang dianggap gerakan (MOTION, C4) | 0,1 g | 0,02–2 g |
| `JEDA_EVENT_GERAK_MS` | Jeda minimum antar-event MOTION | 10 dtk | 1–120 dtk |
| `GUNCANG_G` | Puncak \|a\| yang dihitung sebagai guncangan (C5) | 1,8 g | 1,1–8 g |
| `GUNCANG_REARM_G` | \|a\| harus turun di bawah nilai ini sebelum puncak berikutnya | 1,5 g | 1–7,9 g, harus < ambang guncangan |
| `GUNCANG_N` | Jumlah puncak untuk satu SHOCK | 3 | 1–10 |
| `GUNCANG_JENDELA_MS` | Jendela waktu puncak | 60 dtk | 5–600 dtk |
| `GAGAL_N` | Gagal baca berturut-turut sebelum SENSOR_FAIL (C9) | 3 | 1–50 |
| `TELEMETRI_MS` | Periode telemetri mode Live | 2 dtk | 0,4–60 dtk |
| `HEARTBEAT_S` | Timer bangun mode Armed, juga dasar C8 heartbeat hilang | 5 menit | 1–60 menit |
| keepalive esp-mqtt | Last Will dikirim 1,5 × keepalive setelah paket terakhir | 30 dtk | 5–300 dtk |
| `EVQ_LEN` | Kapasitas antrean event di RTC | 32 | 1–256 |

- Perubahan berlaku seketika untuk semua probe virtual. Trip yang sedang ter-seal ikut memakai ambang C2 yang baru, dan perubahannya dicatat di log trip. Trip yang sudah selesai tetap memakai ambang yang berlaku saat Seal.
- Tanda "disesuaikan" muncul di Pengaturan › Aturan skor bila ada ambang yang berbeda dari firmware.
- Rentang di atas adalah batas yang saya pilih agar simulasi tetap masuk akal, **bukan dari datasheet**. Satu-satunya yang mengikuti hardware adalah batas atas `GUNCANG_G` 8 g, sesuai rentang ±8 g MPU6050 yang dipakai firmware.
- Firmware alat dan Wokwi tidak ikut berubah. Untuk memakai nilai hasil percobaan di alat, ubah konstantanya di file .ino lalu flash ulang.

### Pantauan langsung › Simulator › Parameter (per probe)

![Panel Parameter, tema gelap](docs/tangkapan-layar/pantauan-parameter-gelap.png)

| Parameter | Bawaan | Rentang |
|---|---|---|
| Cahaya ruangan saat tutup dibuka | 260 lx | 0–2000 lx |
| Bocor cahaya (tombol Bocor cahaya) | 45 lx | 5–300 lx |
| Kekuatan goyangan (tombol Goyang) | 0,35 g | 0,05–1,5 g |
| Puncak guncangan \|a\| (tombol Guncang, variasi −0,15/+0,2 g) | 2,1 g | 1,2–7,5 g |
| Jumlah puncak per guncang | 3 | 1–8 |
| Noise load cell (σ) | probe01 0,9 g, probe contoh 1,1–2,1 g | 0–20 g |
| Timbangan sudah dikalibrasi | nyala | nyala / mati |
| Baterai terpasang | sesuai data armada contoh | nyala / mati (mati = daya USB, telemetri `bat` 0) |
| Tegangan baterai | sesuai probe | 3300–4200 mV |
| RSSI dasar Wi-Fi | sesuai probe | −95 sampai −30 dBm |

Keterangan di bawah tiap slider membandingkan nilainya dengan ambang probe virtual, misalnya apakah bocor cahaya akan memicu LID_OPEN. Mematikan "Timbangan sudah dikalibrasi" meniru firmware alat fisik hw-v1.0 yang baru di-flash: telemetri berisi `"g": null` dan `"cal": 0`, tile berat menampilkan "Belum kalibrasi" (bukan "HX711 gagal dibaca"), perintah Seal ditolak dengan pesan Serial yang sama dengan firmware (`[DITOLAK] timbangan belum dikalibrasi: tare lalu cal <gram>`), dan C2 tidak dinilai. Menyalakannya lagi sama dengan perintah Serial `cal <gram>`: seal lama dihapus. Parameter tersimpan bersama data simulasi. Tombol **Kembalikan parameter awal** memulihkan nilai bawaan probe itu.

### Aturan skor

Sama dengan dashboard utama dan bisa diubah di Pengaturan › Aturan skor.

| Kode | Arti | Bobot | Sumber data |
|---|---|---|---|
| C1 | Tutup dibuka di luar zona Preparasi | 60 | Reed + BH1750 |
| C2 | Berat isi berubah melebihi ambang di luar Preparasi | 50 | Load cell + HX711 |
| C3 | Zona tidak tercatat sampai batas checkpoint + toleransi 5 menit | 25 | Jadwal server |
| C4 | Bergerak saat jendela beku aktif | 30 | MPU6050 + jadwal |
| C5 | Guncangan berulang (dihitung maks. 2× per trip) | 15 | MPU6050 |
| C6 | Dicadangkan, menunggu definisi tim | – | – |
| C7 | Kompartemen probe dibuka (tamper) | 60, usulan | Saklar tamper |
| C8 | Offline tidak terjadwal (Last Will, atau heartbeat hilang > 2 × interval heartbeat) | 30, usulan | Last Will + heartbeat |
| C9 | Sensor gagal dibaca | 30, usulan | Firmware |

Skor = jumlah bobot kode unik, maksimal 100. Tier: Rendah < 30, Sedang ≥ 30, Tinggi ≥ 60 (alert dibuat). Sumber: Proposal Revisi 2 (4.3.1, 4.6); bobot C7–C9 masih usulan.

## Skenario uji A–D

![Skenario dengan langkah manual](docs/tangkapan-layar/skenario-langkah-manual-terang.png)

Skenario sama dengan dashboard utama (A trip normal, B trip mencurigakan, C mode Armed, D sabotase probe) dan dijalankan di probe01 lewat tab Skenario pada panel Simulator. Panel itu hanya tampil di luar mode video (<kbd>V</kbd> lalu <kbd>V</kbd>). Untuk rekaman, pakai [skenario JSON](#skenario-json-untuk-video). Tambahan di edisi ini:

- **Tempo** memperpanjang jeda antar-langkah 2× atau 4×. Jeda tidak bisa dipercepat karena sensor virtual butuh waktu stabil (rata-rata HX711, diam 2 detik).
- **Langkah manual** menahan skenario setelah tiap langkah sampai tombol **Lanjut** ditekan, cocok untuk menjelaskan tiap langkah saat presentasi.
- Bobot di keterangan langkah (misalnya "C1 (+60)") dan waktu tunggu Last Will di skenario D mengikuti aturan skor dan keepalive yang sedang dipakai.
- Teks hasil dihitung dari trip yang sebenarnya. Bila hasilnya berbeda dari hasil acuan dengan nilai bawaan (misalnya C2 tidak muncul karena `C2_MIN_GRAM` dinaikkan ke 300 g), teks hasil menyebut acuannya.

## Skenario JSON untuk video

![Pengaturan › Skenario](docs/tangkapan-layar/skenario-json-terang.png)

Skenario JSON adalah daftar kejadian fisik pada satu probe, masing-masing dengan jeda dalam detik. Kejadian dijalankan pada probe virtual dengan logika firmware yang sama, jadi event, skor, alert, dan status offline muncul lewat jalur yang sama dengan probe sungguhan, bukan disisipkan langsung ke data.

1. Buka **Pengaturan › Skenario**. Editor berisi contoh bawaan. Ubah langsung di editor atau pakai **Muat file…** untuk file `.json`. Isi editor tersimpan otomatis di browser ini. Galat ditampilkan per langkah, dan galat penulisan JSON menyebut baris dan kolomnya.
2. Periksa tabel **Perkiraan hasil**: tiap langkah, waktunya sejak persiapan selesai, apa yang akan tercatat (event, kode, bobot), dan skor akhir. Perkiraan memakai aturan skor dan ambang yang sedang dipakai.
3. Jalankan dengan tombol **Jalankan**, atau tanpa tombol yang terlihat di rekaman: <kbd>V</kbd> lalu <kbd>P</kbd> dari halaman mana pun. Tekan lagi untuk menghentikan.

Dengan `"trip_baru": true` (bawaan), skenario lebih dulu menyiapkan trip seperti operator sungguhan selama ±20 detik: trip yang sedang berjalan di probe itu ditutup, probe dinyalakan dan di-tare, trip baru dimulai di Vault, pindah ke Preparasi, tutup dibuka, kaset diisi, tutup ditutup, Seal, lalu pindah ke zona awal. Agar bagian persiapan tidak ikut terekam, beri `"tunggu_tombol": true` pada langkah pertama, tekan V lalu P sebelum merekam, mulai rekam, lalu tekan <kbd>V</kbd> lalu <kbd>L</kbd>.

### Contoh bawaan

```json
{
  "format": "phantomcassette/skenario",
  "versi": 1,
  "nama": "Kaset dibobol saat kendaraan berhenti",
  "keterangan": "Trip Vault Kemayoran ke ATM Sudirman 04. Saat kendaraan berhenti kaset digerakkan, tutup dibuka, isi diambil 350 g, lalu tutup ditutup lagi. Setiba di ATM, kabel daya probe dicabut.",
  "probe": "probe01",
  "awal": {
    "nama_probe": "Kaset KD-01",
    "depo": "Depo Kemayoran",
    "trip_baru": true,
    "rute": "R01",
    "operator": "Rina Wulandari",
    "isi_gram": 1000,
    "zona": "TRANSIT"
  },
  "langkah": [
    { "jeda": 5, "aksi": "jendela_beku", "aktif": true, "ket": "Kendaraan berhenti, jendela beku aktif" },
    { "jeda": 4, "aksi": "gerak", "detik": 2, "ket": "Kaset digerakkan" },
    { "jeda": 8, "aksi": "lid_terbuka", "ket": "Tutup kaset dibuka" },
    { "jeda": 4, "aksi": "berat", "gram": -350, "ket": "Isi kaset diambil 350 g" },
    { "jeda": 8, "aksi": "lid_tertutup", "ket": "Tutup kaset ditutup lagi" },
    { "jeda": 6, "aksi": "jendela_beku", "aktif": false, "ket": "Kendaraan jalan lagi" },
    { "jeda": 8, "aksi": "zona", "ke": "ATM", "ket": "Kaset tiba di ATM" },
    { "jeda": 5, "aksi": "power_mati", "ket": "Kabel daya probe dicabut" }
  ]
}
```

Hasil yang diharapkan dengan aturan bawaan: C4 (gerakan saat jendela beku, +30), C1 (tutup dibuka di Transit, +60), C2 (isi berkurang 350 g, +50), C8 (offline di zona ATM, +30). Jumlahnya 170, dibatasi 100, tier Tinggi. Alert muncul saat C1 tercatat (skor 90), ±38 detik setelah V lalu P. Probe offline ±114 detik setelah V lalu P. Hasil ini diuji otomatis di Chrome (lihat [Status verifikasi](#status-verifikasi)).

### Format

| Kunci | Wajib | Isi |
|---|---|---|
| `format` | tidak | `"phantomcassette/skenario"` |
| `versi` | tidak | `1` |
| `nama` | tidak | judul skenario, maks. 80 karakter |
| `keterangan` | tidak | penjelasan, maks. 400 karakter |
| `probe` | ya | ID probe di armada, misalnya `"probe01"` |
| `manual` | tidak | `true`: setiap langkah menunggu <kbd>V</kbd> lalu <kbd>L</kbd> (atau tombol Lanjut) |
| `awal` | tidak | persiapan trip, lihat tabel berikut |
| `langkah` | ya | daftar 1–200 langkah |

| `awal` | Bawaan | Isi |
|---|---|---|
| `trip_baru` | `true` | siapkan trip baru (±20 dtk). `false`: langkah memakai trip yang sedang berjalan di probe itu |
| `rute` | rute pertama probe | `R01`–`R09` (daftar di `src/data/fleet.js`) |
| `operator` | `"Rina Wulandari"` | nama di log trip |
| `isi_gram` | `1000` | isi kaset saat Seal, gram, di luar wadah 150 g |
| `zona` | `"TRANSIT"` | zona setelah persiapan: `VAULT`, `PREPARASI`, `TRANSIT`, `ATM` |
| `seal` | `true` | Seal di Preparasi (baseline berat untuk C2) |
| `jendela_beku` | `false` | jendela beku aktif sejak awal |
| `nama_probe` | – | mengganti nama probe |
| `depo` | – | mengganti depo probe |

Setiap langkah berisi `jeda` (detik sebelum langkah ini, 0–3.600, bawaan 3), `aksi`, parameter aksi, `ket` (keterangan, maks. 120 karakter), dan `tunggu_tombol` (`true`: tunggu <kbd>V</kbd> lalu <kbd>L</kbd>).

| Aksi | Nama lain | Parameter | Yang tercatat (aturan dan ambang bawaan) |
|---|---|---|---|
| `gerak` | `movement`, `motion`, `gerakan` | `detik` 0,2–60 (bawaan 2), `kuat_g` 0,05–1,5 (bawaan 0,35) | MOTION bila di atas ambang gerakan 0,1 g; C4 (+30) hanya saat jendela beku aktif |
| `guncang` | `shock`, `shake`, `guncangan` | `kali` 1–10 (bawaan 3) | SHOCK dan C5 (+15) bila ≥ 3 puncak |
| `lid_terbuka` | `lid_open`, `lid_buka`, `tutup_dibuka`, `tutup_terbuka` | – | LID_OPEN; C1 (+60) kecuali di Preparasi |
| `lid_tertutup` | `lid_close`, `lid_closed`, `lid_tutup`, `tutup_ditutup`, `tutup_tertutup` | – | LID_CLOSE |
| `berat` | `weight`, `weight_change`, `perubahan_berat`, `perubahan_weight` | `gram` (selisih, boleh negatif) atau `isi_gram` (isi baru), salah satu | WEIGHT_DELTA setelah diam 2 dtk; C2 (+50) bila trip sudah Seal, di luar Preparasi, dan selisihnya melewati ambang C2 (bawaan nilai terbesar dari 3 % baseline, 5 × noise, 10 g) |
| `power_mati` | `power_off`, `power_dicabut`, `daya_mati`, `daya_dicabut`, `cabut_daya` | – | status offline setelah Last Will; C8 (+30), kecuali di Transit sebelum batas waktu transit |
| `power_nyala` | `power_on`, `daya_nyala`, `daya_disambung` | – | probe boot lalu online lagi |
| `wifi_putus`, `wifi_nyala` | `wifi_off`, `wifi_mati`, `wifi_on`, `wifi_sambung` | – | seperti daya; event yang tertahan dikirim saat tersambung lagi |
| `tamper_terbuka`, `tamper_tertutup` | `tamper`, `tamper_open`, `tamper_buka`, `tamper_close`, `tamper_tutup` | – | TAMPER dan C7 (+60) saat dibuka |
| `sensor_gagal`, `sensor_pulih` | `sensor_fail`, `sensor_ok` | `sensor`: `mpu6050`, `hx711`, atau `lux` (`bh1750`) | SENSOR_FAIL setelah 3 kali gagal baca, C9 (+30) |
| `zona` | `zone` | `ke`: `VAULT`, `PREPARASI`, `TRANSIT`, `ATM` | zona diubah operator |
| `jendela_beku` | `freeze` | `aktif` (bawaan `true`) | jendela beku nyala/mati |
| `tutup_trip` | `close_trip`, `trip_selesai`, `selesai_trip` | – | trip ditutup, skor akhir tercatat |
| `tunggu` | `wait` | – | tidak ada, hanya jeda |

Nama aksi tidak membedakan huruf besar-kecil, dan spasi atau tanda minus dibaca sebagai garis bawah (`"Lid Open"` sama dengan `lid_open`). Kunci yang tidak dikenal diabaikan dengan peringatan.

Hal yang perlu diperhatikan:

- **C8 tidak dihitung di zona Transit** sebelum batas waktu transit, karena probe boleh kehilangan sinyal di jalan. Contoh bawaan pindah ke zona ATM dulu sebelum daya dicabut.
- **Status offline butuh ±45 detik** setelah paket terakhir (Last Will dikirim broker setelah 1,5 × keepalive 30 dtk), seperti broker sungguhan. Skenario menunggu status itu sebelum selesai. Untuk video yang lebih singkat, perkecil Keepalive MQTT di Pengaturan › Ambang probe (matikan mode video dulu), misalnya 10 dtk menjadi Last Will ±15 dtk.
- **Probe lain tetap berjalan** dengan autopilot dan bisa memunculkan alert sendiri saat merekam. Agar rekaman hanya berisi kejadian skenario, atur Tingkat anomali di Pengaturan › Simulator ke Kustom 0 % atau matikan autopilot armada.
- `nama_probe` dan `depo` mengubah data probe di browser ini secara permanen. Ubah lagi lewat laci probe bila perlu.
- Tabel Perkiraan hasil hanya perkiraan. Hasil sebenarnya ditentukan probe virtual (noise sensor, waktu diam, batas waktu transit).

## Mode video

![Pantauan langsung di mode video setelah skenario contoh](docs/tangkapan-layar/mode-video-pantauan-terang.png)

Mode video aktif sejak dashboard pertama kali dibuka. Data, aturan skor, dan cara kerjanya tidak berubah. Yang berubah hanya tampilannya:

- Judul dan ikon tab sama dengan dashboard utama ("… · PhantomCassette", titik biru). Sidebar menampilkan "Konsol pemantauan" dan status "Broker MQTT · Tersambung".
- Chip "Mode simulasi", panel Simulator di Pantauan langsung, Pengaturan › Simulator, Pengaturan › Ambang probe, serta perintah simulator di palet perintah dan daftar pintasan disembunyikan.
- Nama data contoh yang menandai simulasi diganti saat ditampilkan, tanpa mengubah data tersimpan: "Lab IoT (meja demo)" menjadi "Lab IoT", rute meja demo menjadi "Vault Lab IoT" dan "ATM Lab IoT", "Autopilot simulasi" menjadi "Petugas lapangan", "Operator Demo" menjadi "Operator Jaga", firmware `sim-v1.0` tampil sebagai `hw-v1.0`.
- Pesan mulai dan selesai skenario tidak muncul. Galat tetap muncul.

| Pintasan | Fungsi |
|---|---|
| <kbd>V</kbd> lalu <kbd>V</kbd> | mode video nyala/mati (juga di Pengaturan › Skenario) |
| <kbd>V</kbd> lalu <kbd>P</kbd> | jalankan skenario JSON, atau hentikan bila sedang berjalan |
| <kbd>V</kbd> lalu <kbd>L</kbd> | lanjutkan langkah yang menunggu tombol |

Pintasan tidak aktif saat kursor berada di kolom isian. Pengaturan › Skenario tetap tampil di mode video karena dipakai untuk memuat dan menjalankan skenario. Halaman itu tidak memuat kata "simulasi", tetapi menjelaskan mode video, jadi sebaiknya tidak dibuka saat merekam.

## Dua dashboard berdampingan

- Di Chrome, semua halaman `file://` memakai **satu localStorage yang sama**, walaupun filenya berada di folder berbeda. Ini sudah diuji: penanda yang ditulis tab simulasi terbaca dari tab dashboard utama. Karena itu kedua dashboard memakai awalan kunci berbeda (`pc-dashboard:` dan `pc-simulasi:`), dan tombol Hapus semua di masing-masing dashboard hanya menghapus kuncinya sendiri.
- **Kuotanya juga satu.** Di Chrome 158 batasnya terukur 5.242.880 karakter untuk semua kunci (10 MiB, dihitung 2 byte per karakter). Dashboard utama menyimpan ±4,9 MB. Edisi simulasi tanpa kompresi juga ±4,8 MB, jadi berdua ±9,8 MB, hampir penuh. Begitu data bertambah, penyimpanan salah satunya bisa ditolak browser, dan dashboard utama lalu hanya menyimpan versi ringkas atau tidak menyimpan sama sekali. Karena itu edisi simulasi menyimpan datanya **terkompresi** (±16× lebih kecil, ±290 KB). Dengan kedua dashboard terbuka, total terpakai ±5,1 MB.
- `npm run test:terpisah` membuka kedua dashboard di dua tab dalam satu profil browser lalu memeriksa: judul tab berbeda, kunci penyimpanan terpisah, dashboard utama tetap bisa menyimpan snapshot terbarunya saat edisi simulasi terbuka, tema gelap di simulasi tidak mengubah dashboard utama, data demo simulasi dengan 4 probe tidak mengubah 12 probe di dashboard utama, ambang probe virtual hanya tersimpan di simulasi, dan Hapus semua di salah satu dashboard tidak menyentuh data dashboard lain. Semua lulus.

## Topik dan payload

Probe virtual tetap memakai topik dan format JSON yang sama dengan firmware (`pc/{id}/status`, `pc/{id}/telemetry`, `pc/{id}/event`, `pc/{id}/cmd`, `pc/ctx/zone`, `pc/ctx/freeze`), dan payload-nya bisa dilihat di laci event. Pesan ini hanya berpindah di dalam browser, tidak ada yang dikirim ke jaringan. Daftar topik lengkap dan cara menyambungkan ESP32 asli ada di `../dashboard/README.md` dan `../firmware/PANDUAN.md`.

## Status verifikasi

**Sudah diuji** (lingkungan pengembangan, Chrome 158, Node 22, 8 Desember 2026):

- `npm run build` sukses, `dist/index.html` ±1 MB (978 KB).
- `npm test`: 118 cek logika tanpa browser, semua lulus. 19 cek dari dashboard utama (riwayat, skenario A–D, acknowledge, penundaan Last Will, field `cal`) dan 99 cek fitur simulasi: ambang cahaya 100 lx mencegah LID_OPEN dari bocor 60 lx; ambang C2 yang diubah saat trip ter-seal (perubahan 120 g tidak memicu C2 dengan ambang 200 g, lalu langsung memicu saat ambang kembali ke bawaan); keepalive 10 dtk menghasilkan Last Will ±15 dtk setelah paket terakhir; timbangan belum dikalibrasi; parameter per probe; tiap kode C1, C3, C4, C5, C7, C8, C9 muncul di semua trip autopilot bila peluangnya 100 % (kecepatan 20×); peluang 0 % menghasilkan trip tanpa kode di kecepatan 5× dan 20×; tempo dan langkah manual skenario; hasil skenario B dengan `C2_MIN_GRAM` 300 g; simpan, muat, dan tolak file konfigurasi; data demo 4 dan 16 probe, seed yang sama menghasilkan riwayat yang sama; data terkompresi kembali utuh (snapshot 1,7 juta karakter menjadi 108 ribu karakter) dan data terpotong ditolak. Skenario JSON (27 cek): contoh bawaan valid dan berisi kelima kejadian, `contoh-skenario/skenario-video.json` sama persis dengan contoh di dashboard, nama lain aksi, galat per langkah, galat JSON dengan baris dan kolom, peringatan kunci tak dikenal, perkiraan C1 + C2 + C4 + C8 skor 100, menjalankan contoh dengan jam tiruan (event MOTION, LID_OPEN, WEIGHT_DELTA, LID_CLOSE, probe offline, skor 100 tier Tinggi, satu alert, nama probe, depo, operator, dan rute dari `awal`), `tunggu_tombol`, dan probe yang tidak ada ditolak.
- `npm run test:e2e`: 71 langkah interaksi di browser, termasuk ambang probe, tab Parameter, langkah manual, buat ulang data demo, unduh dan muat konfigurasi, data yang tersimpan terkompresi (±304 KB, sekali simpan 74 ms) dan pulih setelah halaman dimuat ulang. Tambahan v1.1.0: mode video (tanpa kata simulasi, simulator, virtual, autopilot, demo, atau tiruan di 9 halaman, detail trip, laci probe, palet perintah, dan daftar pintasan), editor skenario JSON (galat dengan baris dan kolom, muat file), dan contoh bawaan dijalankan lewat <kbd>V</kbd> lalu <kbd>P</kbd> di mode video sampai selesai: alert Tinggi ±39 dtk, probe offline ±113 dtk, hasil skor 100 · C1 + C2 + C4 + C8. Semua lulus, 0 error atau peringatan konsol. Di putaran penuh satu langkah grup shell sempat gagal karena grup video baru berakhir di halaman lain; urutannya diperbaiki, lalu grup video dan shell diulang dan lulus.
- `npm run test:terpisah`: 8 langkah dengan dashboard utama 1.0.1 di tab sebelah, termasuk judul tab mode video yang sama dengan dashboard utama dan pilihan mode video yang hanya tersimpan di edisi ini. Semua lulus.
- Tangkapan layar di lebar 1440, 1024, 768, dan 390 px, tema terang dan gelap, dengan dan tanpa mode video: tidak ada overflow horizontal halaman dan tidak ada error konsol. Di mode video tidak ada kata penanda simulasi di 7 halaman yang diperiksa (Ringkasan, Pantauan langsung, Perangkat, Trip, detail trip, Kejadian, Aturan skor). Tabel Trip di 1024 px bisa bergulir ±8 px di dalam kotaknya, tergantung data hari itu (sama di v1.0.0).

**Perbaikan simulator yang hanya ada di edisi ini.** Uji di atas menemukan kelemahan autopilot yang juga ada di mode simulasi dashboard utama. Dashboard utama tidak diubah, jadi kelemahan ini masih ada di sana:

- Trip yang direncanakan terlambat (C3) sering tidak benar-benar melewati batas ATM (sebelumnya 2 dari 16 trip dengan peluang 100 %).
- Tiga puncak guncangan kadang terlalu berdekatan sehingga terbaca dua puncak dan SHOCK (C5) tidak terkirim.
- Di kecepatan tinggi, sensor gagal (C9) dan Wi-Fi putus (C8) terlalu singkat dalam waktu nyata sehingga tidak terdeteksi, dan goyangan sesaat sebelum jendela beku kadang menghasilkan C4 yang tidak direncanakan.
- Probe yang masih ter-seal dari trip yang ditutup di tengah perjalanan, lalu autopilotnya dinyalakan lagi, menghasilkan C2 palsu di zona Vault pada trip berikutnya.

Kompresi data juga hanya ada di edisi ini. Dashboard utama tetap menyimpan ±4,9 MB tanpa kompresi, hampir separuh kuota bersama, jadi bila nanti ada halaman `file://` lain yang menyimpan banyak data, dashboard utama yang lebih dulu kehabisan ruang. Perbaikan autopilot dan kompresi bisa dipindahkan ke dashboard utama bila diperlukan.

**Belum diverifikasi:**

- Probe virtual adalah model buatan dashboard yang meniru logika firmware, **bukan firmware itu sendiri**. Ambang dan parameter yang dicoba di sini belum tentu menghasilkan perilaku yang sama di alat. Debounce reed/tamper 50 ms dan kirim ulang event QoS 1 setiap 10 dtk tidak dimodelkan.
- Rentang ambang dan parameter, peluang anomali dasar, serta kurva baterai dan batas bar sinyal adalah pilihan untuk simulasi, bukan dari datasheet atau data lapangan.
- Di kecepatan 10× dan 20× jadwal trip dipadatkan, sedangkan sensor berjalan di waktu nyata. Anomali yang butuh waktu diam bisa tidak terdeteksi sebelum trip ditutup. Contohnya, C2 dengan peluang 100 % terdeteksi di 21–22 dari 22 trip pada 1×, tetapi sekitar 80–95 % trip pada 20×.
- Hanya diuji di Chrome. Edge, Firefox, dan Safari belum dicek, termasuk apakah browser itu juga berbagi localStorage antar-file `file://` dan berapa batasnya.
- Mode video hanya mengganti teks yang sudah dikenal (daftar di `src/lib/presentation.js`). Teks yang diketik sendiri, misalnya nama probe atau catatan acknowledge yang memuat kata "demo", tetap tampil apa adanya. Snapshot JSON yang diunduh berisi data tersimpan, jadi masih memuat penanda seperti firmware `sim-v1.0` atau depo "Lab IoT (meja demo)". Ekspor CSV memakai nama yang tampil.
- Skenario JSON hanya diuji dengan tab dashboard terlihat (rekaman layar). Chrome memperlambat timer di tab latar belakang, jadi jeda dan waktu deteksi bisa bergeser bila tab disembunyikan saat skenario berjalan. Belum diuji.
- Waktu di tabel Perkiraan hasil dan hasil akhir yang disebut di atas berasal dari uji otomatis dengan nilai bawaan. Dengan ambang, aturan skor, atau parameter probe lain, hasilnya bisa berbeda (perkiraan di Pengaturan › Skenario mengikuti nilai yang sedang dipakai).

## Pengujian

```bash
npm test                    # 118 cek logika, tanpa browser
npm i -D playwright         # sekali, untuk uji browser
npx playwright install chromium
npm run build
npm run test:e2e            # 71 langkah di dist/index.html (±10 menit; grup tertentu: node tests/e2e.mjs video,skenario-json)
npm run test:terpisah       # butuh ../dashboard/dist/index.html, atau atur DASHBOARD_ASLI=/path/ke/index.html
npm run shots               # tangkapan layar semua halaman, dengan dan tanpa mode video + cek overflow (MODE=biasa|video untuk satu putaran)
```

Uji browser memakai Chrome sistem bila ada (atau `CHROME_PATH`), selain itu Chromium dari Playwright. Hasil (screenshot langkah gagal, tangkapan layar) ada di folder temp `pc-simulasi-uji/`.

## Struktur kode

```
src/
  domain/       konstanta (zona, kode, ambang firmware yang bisa diatur), aturan skor, logika trip, parsing payload
  stores/       fleet (penerima pesan, watchdog server, aksi operator, kendali simulator), settings, scenario (skenario JSON), ui, viewState
  sim/          VirtualProbe (model firmware + parameter fisik), Simulator (autopilot), anomaly.js (peluang anomali), skenario A–D,
                jsonScenario.js (pembaca, validator, perkiraan, dan langkah skenario JSON), contohSkenario.js (contoh bawaan)
  lib/          presentation.js (mode video: teks yang diganti saat tampil), storage.js (localStorage + kompresi), format, csv
  data/         armada contoh (probe13 dst. dibuat otomatis) dan generator riwayat
  views/        halaman; views/settings/ = bagian Pengaturan (ThresholdsSection.vue = Ambang probe, ScenarioSection.vue = Skenario)
  components/   ui/ (komponen dasar), domain/ (komponen PhantomCassette), charts/ (grafik SVG), layout/
  styles/       tokens.css (warna, jarak, tipografi tema terang dan gelap), base.css, components.css
tests/          core.test.mjs, simulasi.test.mjs, e2e.mjs, terpisah.mjs, shots.mjs, harness.mjs
contoh-skenario/skenario-video.json   contoh skenario JSON (sama persis dengan contoh di dashboard, diperiksa npm test)
```

Ambang bawaan, rentang, dan bobot ada di `src/domain/constants.js`; peluang anomali dasar di `src/sim/anomaly.js`; parameter per probe di `PROBE_PARAMS` dalam `src/sim/VirtualProbe.js`.

## Data di browser

- Disimpan di localStorage dengan kunci `pc-simulasi:settings` (pengaturan, ambang, preferensi termasuk mode video; JSON biasa), `pc-simulasi:skenario` (teks editor skenario JSON apa adanya, termasuk draf yang belum valid), dan `pc-simulasi:data:sim` (armada, trip, event, alert, keadaan probe virtual). Batas 6.000 event; telemetri 30 menit terakhir di memori, 15 menit yang disimpan. Disimpan ulang tiap 8 detik bila ada perubahan dan saat tab ditutup.
- `pc-simulasi:data:sim` terkompresi: JSON dikompresi deflate (pustaka fflate), lalu tiap 15 bit dijadikan satu karakter (`src/lib/storage.js`, awalan `z1:`). Data lama berupa JSON biasa tetap terbaca. Bila data rusak atau terpotong, dashboard membuat data demo baru.
- Pengaturan › Data: lihat ukuran data edisi ini, data lain di penyimpanan yang sama (misalnya dashboard utama, tidak ditampilkan di mode video), dan totalnya terhadap batas ±10 MB; unduh snapshot JSON (tidak terkompresi); atau hapus semua data edisi simulasi, termasuk teks skenario JSON.
- File konfigurasi (Pengaturan › Simulator) hanya berisi pengaturan, bukan data trip. Snapshot JSON (Pengaturan › Data) berisi data, bukan pengaturan.

## Lisensi pihak ketiga

Vue, Vue Router, Pinia, Reka UI, Vite, vite-plugin-singlefile, fflate: MIT. Lucide: ISC. Font Geist dan Geist Mono: SIL OFL 1.1.
