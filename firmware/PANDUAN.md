# PhantomCassette: firmware alat fisik (hw-v1.0)

Firmware ini khusus untuk ESP32 yang sudah dirakit dengan sensor asli. Mode simulasi Wokwi sudah dihapus, jadi
BH1750 dibaca lewat I2C, deep sleep benar-benar dipakai, dan mode bawaan adalah **LIVE** (Wi-Fi terus menyala,
telemetri tiap 2 detik). Kalau `SIMULASI_WOKWI=1` ikut terdefinisi, kompilasi sengaja dihentikan. Untuk simulasi
Wokwi tetap pakai `wokwi/sketch.ino`, dan file itu jangan di-upload ke alat fisik.

| File | Isi |
|---|---|
| `phantomcassette_probe/phantomcassette_probe.ino` | firmware alat fisik |
| `phantomcassette_probe/secrets.h.example` | contoh isi `secrets.h` (Wi-Fi dan broker) |
| `PANDUAN.md` | panduan ini |
| `hasil-kompilasi.txt` | hasil kompilasi dengan toolchain resmi Espressif dan hasil uji logika |
| `uji-host/` | uji logika firmware di PC (g++, sensor dan broker tiruan) |

## Ringkasnya

1. Pasang board **esp32 by Espressif Systems** dan library **HX711 Arduino Library** 0.7.5 di Arduino IDE (bagian 2).
2. Buat tab `secrets.h`, isi SSID dan password hotspot serta IP laptop (bagian 3).
3. Board **ESP32 Dev Module**, pilih port COM, lalu Upload.
4. Serial Monitor 115200 baud, akhir baris **New Line**. Periksa baris awal (bagian 4).
5. Jalankan Mosquitto di laptop dengan `listener 1883` dan `listener 9001` (bagian 7).
6. Wadah kosong, ketik `tare`. Taruh beban acuan, ketik `cal <gram>` (bagian 5).
7. Isi kaset, tutup (magnet di dekat reed, BH1750 gelap), ketik `seal`.
8. Buka dashboard: **Pengaturan → Koneksi data → Broker MQTT**, URL `ws://localhost:9001` (bagian 8).

## 1. Kenapa log kemarin terlihat salah

Log yang dikirim berasal dari firmware Wokwi (`SIMULASI_WOKWI = 1`) yang di-upload ke alat fisik. Semua gejala
cocok dengan itu:

| Gejala di log | Penyebab | Di firmware ini |
|---|---|---|
| `lux 100000.0`, `tutup TERBUKA` terus | Mode simulasi membaca modul LDR di GPIO34, bukan BH1750. Di alat tidak ada LDR, pin terbaca hampir 0, dan rumus LDR mengubahnya menjadi 100000 lx. Akibatnya tutup selalu dianggap terbuka. | BH1750 dibaca lewat I2C (alamat 0x23, atau 0x5C bila ADDR ke 3V3). |
| `berat 60989.3 g` sampai `85225.6 g` | Mode simulasi membagi kode mentah HX711 dengan 0,42, faktor load cell 5 kg tiruan Wokwi, dan belum ada tare. 60.990 g × 0,42 ≈ 25.600 count, jadi angka itu hanya kode mentah yang dibagi faktor yang salah. | Selama belum dikalibrasi, berat dikirim `null` dan Serial menulis `belum cal (raw ...)`. |
| `bat 1670 mV` | Baterai belum terpasang, jadi GPIO33 mengambang dan angkanya acak. | `HAS_BATTERY_SENSE 0`: baterai tidak diukur, Serial menulis `USB`, telemetri `bat: 0`. |
| `MQTT putus` | Mode simulasi memakai Wi-Fi `Wokwi-GUEST` dan broker publik. SSID dan password yang Anda tulis ada di cabang yang tidak pernah dipakai. | SSID, password, dan alamat broker diambil dari `secrets.h`. |

Yang sudah benar: `|a| 1.03–1.05 g` saat diam berarti MPU6050 terbaca, `tamper ok` berarti saklar tamper tertekan,
dan event `MOTION` seq 14 dan 15 tertahan di antrean karena belum ada broker. Saat diam, angka berat hanya bergeser
puluhan count, dan angkanya naik sekitar 10.000 count lalu kembali. Itu tanda HX711 dan load cell merespons beban,
tetapi kepastiannya baru ada setelah tare dan kalibrasi.

## 2. Persiapan Arduino IDE (sekali saja)

1. Pasang Arduino IDE 2.x.
2. **File → Preferences → Additional boards manager URLs**, isi
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json` (alamat dari dokumentasi Espressif).
3. **Tools → Board → Boards Manager**, cari `esp32`, pasang **esp32 by Espressif Systems**. Firmware ini lolos
   kompilasi di versi 2.0.17, 3.3.13, dan 4.0.0. Kalau ragu, pilih 3.3.x.
4. **Sketch → Include Library → Manage Libraries**, cari `HX711`, pasang **HX711 Arduino Library** oleh Bogdan
   Necula (bogde), versi 0.7.5. MQTT, MPU6050, dan BH1750 tidak butuh library tambahan.
5. Pakai kabel USB data (bukan kabel khusus cas). Kalau port COM tidak muncul di Windows, pasang driver CH340 dari
   situs WCH (chip USB di DOIT DevKit V1 versi tim).

## 3. Isi `secrets.h` lalu upload

1. Salin folder `phantomcassette_probe` ke komputer, lalu buka `phantomcassette_probe.ino`. Nama folder harus sama
   dengan nama file `.ino`.
2. Buat `secrets.h`: klik tombol **⋯** di ujung kanan baris tab → **New Tab** → ketik `secrets.h` → OK. Salin isi
   `secrets.h.example` ke tab baru itu, lalu isi nilainya. Kalau lewat Windows Explorer, nyalakan dulu
   **View → File name extensions**, karena tanpa itu file mudah tersimpan sebagai `secrets.h.example`.
3. Isi nilainya:

   | Baris | Isi |
   |---|---|
   | `SECRET_WIFI_SSID`, `SECRET_WIFI_PASS` | hotspot **2,4 GHz**, keamanan WPA2-Personal. ESP32 tidak bisa memakai 5 GHz. |
   | `SECRET_MQTT_URI` | `"mqtt://<IP laptop>:1883"`. IP laptop dilihat dengan `ipconfig` saat laptop tersambung ke hotspot yang sama (baris IPv4 Address pada adaptor Wi-Fi). Jangan `localhost`, karena bagi ESP32 itu berarti dirinya sendiri. |
   | `SECRET_MQTT_USER`, `SECRET_MQTT_PASS` | `""` dan `""` untuk Mosquitto tanpa login (Tingkat A). `"probe01"` dan passwordnya untuk Mosquitto dengan akun (Tingkat B). |

   `secrets.h` jangan dibagikan atau di-commit (sudah tercantum di `.gitignore`).
4. **Tools → Board → esp32 → ESP32 Dev Module**, lalu **Tools → Port** pilih COM milik ESP32. Menu lain biarkan
   bawaan.
5. Klik **Upload**. Kalau macet di `Connecting.....`, tahan tombol **BOOT** sampai muncul `Writing at ...`. Kalau
   upload gagal di tengah, turunkan **Tools → Upload Speed** ke 115200.

Kalau `secrets.h` belum ada, kompilasi berhenti dengan pesan yang menjelaskan cara membuatnya.

## 4. Membaca Serial Monitor

**Tools → Serial Monitor**, pilih **115200 baud** dan **New Line** (atau Both NL & CR). Tekan tombol **EN** untuk
melihat dari awal. Contoh di bawah dari uji di PC, dengan IP dan angka sebagai ilustrasi:

```
=== PhantomCassette probe hw-v1.0 - alat fisik ===
[I2C] perangkat: 0x23 (BH1750) 0x68 (MPU6050)
id probe01 | mode LIVE | seq terakhir 15 | MPU6050 ok | BH1750 ok | HX711 ok
broker mqtt://192.168.1.10:1883 (dari secrets.h) | user MQTT (tanpa login) | client ID pc-probe01-f6e5d4
[PERINGATAN] timbangan belum dikalibrasi: kosongkan wadah > tare > beban acuan > cal <gram>
Perintah (ketik di Serial Monitor lalu Enter): ...
[NET] menghubungkan Wi-Fi "NamaHotspot"...
[NET] Wi-Fi tersambung, IP 192.168.1.23, RSSI -55 dBm. Menghubungi broker mqtt://192.168.1.10:1883 ...
[NET] MQTT tersambung (mqtt://192.168.1.10:1883)
[T] lux 1.7 | berat belum cal (raw 25604) | |a| 1.00 g | tutup tertutup | tamper ok | USB | MQTT ok
```

- Baris `[I2C]` harus memuat 0x23 dan 0x68. Bila tertulis `TIDAK ADA`, periksa SDA GPIO21, SCL GPIO22, VCC 3V3, dan
  GND modul.
- `HX711 ok` berarti HX711 mengirim data. `TIDAK SIAP` berarti periksa DT GPIO19, SCK GPIO4, VCC, dan GND.
- `[T]` muncul tiap 2 detik di mode LIVE. `lux` kecil (sekitar 0–2) saat kaset tertutup gelap. Tutup dianggap
  terbuka bila reed terbuka **atau** cahaya di atas 20 lx.
- `seq terakhir` melanjutkan nomor dari firmware lama yang tersimpan di NVS. Itu normal. Event lama yang tertahan
  di antrean (seq 14 dan 15 di log kemarin) hilang saat upload, karena antrean ada di memori RTC.
- Ketik `status` kapan saja untuk ringkasan sensor, kalibrasi, Wi-Fi, dan MQTT.

## 5. Tare, kalibrasi, dan seal

Nilai tare, faktor kalibrasi, dan baseline disimpan di NVS, jadi tetap ada setelah daya dimatikan.

1. **Wadah kosong** terpasang di atas load cell, tanpa isi. Tunggu beberapa menit setelah menyala supaya stabil,
   lalu ketik `tare`. Hasilnya `[OK] tare = ... count (sebaran N count)`. Sebaran kecil (puluhan count) berarti
   bacaan tenang.
2. Taruh **beban acuan** yang beratnya diketahui, sebaiknya 200–1000 g, misalnya kemasan yang sudah ditimbang di
   timbangan dapur. Tunggu 2–3 detik, lalu ketik `cal <gram>`, misalnya `cal 500`. Hasilnya
   `[OK] faktor kalibrasi = X count/gram`.
   - Perkiraan saya untuk load cell 20 kg (1–2 mV/V) dengan HX711 gain 128 adalah sekitar 100–220 count/gram. Ini
     hitungan sendiri dari rentang input HX711, bukan angka datasheet load cell Anda.
   - Faktor negatif berarti kabel A+ dan A- tertukar. Faktor ini tetap bisa dipakai.
   - Faktor di bawah 20 memunculkan peringatan. Periksa pemasangan load cell (bagian 10).
3. Cek: angkat beban, berat harus kembali sekitar 0 g. Taruh lagi, berat harus sesuai. Kalau ada beban lain yang
   beratnya diketahui, coba juga.
4. Masukkan isi kaset, **tutup kaset** (magnet dekat reed, BH1750 gelap), lalu ketik `seal`. Hasilnya
   `[OK] seal: baseline ... g, noise ... g, ambang C2 ... g`. Mulai saat itu, perubahan berat di atas ambang C2
   memicu event `WEIGHT_DELTA`.

Catatan:
- `seal` ditolak bila tutup terbaca terbuka, misalnya `[DITOLAK] tutup terbaca TERBUKA (reed tertutup, cahaya
  230.0 lx ...)`. Di meja kerja yang terang, BH1750 harus ditutup dulu.
- `tare` dan `cal` menghapus seal, karena baseline lama dihitung dengan angka lama. Jalankan `seal` lagi setelahnya.
- Ulangi `tare` bila wadah diganti, dan ulangi `cal` bila load cell dibongkar pasang.
- Kalau dulu pernah menjalankan `cal` di firmware Wokwi, faktor itu masih tersimpan di NVS. Ulangi `tare` lalu `cal`
  di firmware ini.
- Dashboard bisa mengirim `tare` dan `seal`. Perintah `cal` hanya lewat Serial Monitor.

## 6. Mode LIVE dan ARMED

| | LIVE (bawaan) | ARMED |
|---|---|---|
| Wi-Fi | terus menyala | hanya saat bangun |
| Telemetri | tiap 2 s | sekali per bangun (heartbeat) |
| Tidur | tidak | deep sleep. Bangun karena tutup, tamper, gerakan (INT MPU6050), atau timer 5 menit |
| LED GPIO13 | menyala saat tutup terbuka, berkedip saat ada event | selalu mati (decoy) |

- Pindah mode dengan `mode armed` atau `mode live`. Mode disimpan di NVS.
- Selama deep sleep, Serial Monitor tidak menerima ketikan. Untuk kembali ke LIVE, tekan **EN**, lalu ketik
  `mode live` dalam 30 detik. Setelah reset di mode ARMED, probe menunggu 30 detik sebelum tidur, dan Serial
  menulis `[INFO] mode ARMED: probe mulai tidur 30 s lagi`.
- Cara lain: kirim `mode live` dari dashboard. Perintah itu diterima saat probe bangun berikutnya (paling lama
  5 menit), karena sesi MQTT probe persisten. Ini sesuai desain, tetapi belum diuji di alat.

## 7. Broker Mosquitto di laptop (Windows)

Pasang Mosquitto 2.x dari mosquitto.org. Mosquitto 2.x tanpa konfigurasi hanya mendengar di localhost, jadi ESP32
tidak bisa masuk. Karena itu perlu file konfigurasi sendiri.

### Tingkat A: tanpa login (paling cepat untuk uji pertama)

1. Buat folder tanpa spasi, misalnya `C:\phantomcassette`, lalu buat file `C:\phantomcassette\mosquitto.conf`:

   ```conf
   listener 1883
   protocol mqtt

   listener 9001
   protocol websockets

   allow_anonymous true
   ```

2. Hentikan service Mosquitto bawaan supaya port 1883 tidak bentrok. Buka **Command Prompt (Run as
   administrator)** lalu jalankan `sc stop mosquitto`, atau lewat aplikasi Services pada **Mosquitto Broker** →
   Stop.
3. Izinkan port 1883 di firewall Windows (sekali saja, Command Prompt administrator):

   ```bat
   netsh advfirewall firewall add rule name="Mosquitto 1883" dir=in action=allow protocol=TCP localport=1883
   ```

   Port 9001 hanya perlu dibuka bila dashboard dibuka dari komputer lain.
4. Jalankan broker dan biarkan jendelanya terbuka:

   ```bat
   "C:\Program Files\mosquitto\mosquitto.exe" -v -c C:\phantomcassette\mosquitto.conf
   ```

5. Di `secrets.h` isi `SECRET_MQTT_USER ""` dan `SECRET_MQTT_PASS ""`.

Di jendela Mosquitto, sambungan ESP32 terlihat sebagai `New client connected from <IP ESP32> ... as
pc-probe01-xxxxxx`. Pakai tingkat A hanya di hotspot sendiri, karena siapa pun di jaringan yang sama bisa membaca
dan mengirim pesan.

### Tingkat B: dengan akun dan ACL

Ikuti bagian **Contoh Mosquitto 2.x untuk laptop tim** di README dashboard, dengan path Windows, misalnya:

```conf
listener 1883
protocol mqtt
listener 9001
protocol websockets
allow_anonymous false
password_file C:\phantomcassette\passwd
acl_file C:\phantomcassette\acl
```

```bat
"C:\Program Files\mosquitto\mosquitto_passwd.exe" -c C:\phantomcassette\passwd dashboard
"C:\Program Files\mosquitto\mosquitto_passwd.exe" C:\phantomcassette\passwd probe01
```

Opsi `-c` membuat file baru dan menimpa file lama, jadi hanya dipakai untuk akun pertama. Di `secrets.h` isi
`SECRET_MQTT_USER "probe01"` dan passwordnya. User probe harus sama dengan `DEVICE_ID` (`probe01`), karena ACL
contoh memakai pola `pc/%u/...`. Bila tidak sama, Mosquitto menolak pesan probe dan log `-v` menulis
`Denied PUBLISH`. Setelah mengubah akun atau ACL, hentikan Mosquitto (Ctrl+C) lalu jalankan lagi.

### Alternatif tanpa Mosquitto

Di folder dashboard (butuh Node.js): `npm install`, lalu `npm run broker`. Broker uji ini (Aedes) mendengar di
semua alamat pada port 1883 dan 9001 tanpa login, dan menampilkan alamat yang bisa dipakai ESP32. Firewall tetap
harus mengizinkan port 1883. Broker ini hanya untuk uji, tanpa TLS dan tanpa ACL.

### Mengganti IP broker tanpa upload ulang

IP laptop bisa berubah setiap kali tersambung ke hotspot. Ketik `broker mqtt://<IP baru>:1883` di Serial Monitor.
Alamat itu disimpan di NVS lalu ESP32 restart. `broker` menampilkan alamat yang dipakai, dan `broker reset` kembali
ke alamat dari `secrets.h`.

## 8. Dashboard

1. Buka `dashboard/dist/index.html` (klik dua kali) di laptop yang menjalankan Mosquitto.
2. **Pengaturan → Koneksi data**, pada **Sumber data** pilih **Broker MQTT**.
3. **URL broker** `ws://localhost:9001` (dari komputer lain: `ws://<IP laptop>:9001`). Username dan Password
   dikosongkan untuk tingkat A, atau diisi akun `dashboard` untuk tingkat B. **Topik root** `pc`.
4. Tekan **Uji koneksi**, lalu **Simpan & sambungkan**. probe01 muncul di halaman Perangkat setelah pesan
   pertamanya masuk.

Sebelum dikalibrasi, kartu berat menulis **Belum kalibrasi** (telemetri `g: null`, `cal: 0`). Itu bukan error.
Topik dan isi pesan sama dengan tabel di README dashboard (`pc/probe01/status`, `telemetry`, `event`, `cmd`).
Firmware ini menambah field `cal` (1 = sudah dikalibrasi) di telemetri.

## 9. Pesan di Serial Monitor dan artinya

| Pesan | Arti dan tindakan |
|---|---|
| `Wi-Fi "..." gagal (...): alasan 201 NO_AP_FOUND` | SSID tidak ditemukan. Cek ejaan dan huruf besar/kecil, pastikan hotspot 2,4 GHz, dekatkan ESP32. |
| `alasan 15`, `202` atau `204` | Kemungkinan besar password Wi-Fi salah. Cek `SECRET_WIFI_PASS`. |
| `alasan 210` atau `211` | Keamanan hotspot tidak cocok. Set hotspot ke WPA2-Personal. |
| `alasan 2`, `4` atau `200` | Sinyal lemah atau putus. Dekatkan ESP32 ke hotspot. |
| `tidak bisa membuka koneksi ... errno 104` atau `111` | Laptop menjawab tetapi port ditolak: Mosquitto belum jalan, port salah, atau config tanpa `listener 1883`. |
| `tidak bisa membuka koneksi ... CONNECTION_TIMEOUT` | Laptop tidak menjawab: IP salah, firewall menutup 1883, atau hotspot memakai isolasi klien. |
| `tidak bisa membuka koneksi ... CANNOT_RESOLVE_HOSTNAME` | Nama host tidak dikenal. Pakai alamat IP. |
| `MENOLAK koneksi (kode CONNACK 5)` atau `4` | Login ditolak. Cek user dan password di `secrets.h` dan `mosquitto_passwd`, lalu restart Mosquitto. |
| `[NET] masih menunggu broker ...` | Belum tersambung. Lihat jendela `mosquitto -v`: tidak ada `New connection` berarti masalah jaringan. |
| `[PERINGATAN] secrets.h masih berisi contoh` | Nilai `ISI_...` belum diganti. |
| `[PERINGATAN] HX711 jenuh (raw 8388607)` | Sinyal load cell di luar rentang. Cek kabel E+, E-, A+, A- (bagian 10). |
| `[DITOLAK] tutup terbaca TERBUKA` | Saat `seal`, reed tidak dekat magnet atau BH1750 terkena cahaya. |
| `[PERINGATAN] faktor sangat kecil` | Hasil `cal` terlalu kecil. Cek pemasangan load cell, beban acuan, dan urutan tare lalu cal. |
| Event `SENSOR_FAIL` | Sensor gagal dibaca 3 kali berturut-turut. Cek kabel sensor yang disebut. |

Kalau ESP32 tetap tidak bisa masuk ke broker padahal IP dan firewall benar, hotspot HP mungkin memisahkan antar
perangkat (isolasi klien). Coba hotspot lain, atau jadikan laptop sebagai hotspot. Di Windows Mobile hotspot, laptop
biasanya memakai IP 192.168.137.1, tetapi cara ini belum saya uji.

## 10. Bila berat masih liar setelah kalibrasi

Penyebabnya hampir selalu mekanik atau kabel, bukan firmware:

1. **Pemasangan load cell.** Load cell batang dipasang menggantung: satu ujung dibaut ke dasar, ujung lain menopang
   pelat atau wadah, dengan spacer sehingga bagian tengah (lokasi strain gauge) bebas melengkung. Arah panah di
   load cell searah gaya berat. Bila kedua ujung terjepit, load cell ditumpu di tengah, atau wadah menyentuh dinding
   kaset, bacaan melompat atau melayang.
2. **Kabel load cell ke HX711.** Warna umum: merah E+, hitam E-, hijau A+, putih A-. Cek label load cell Anda,
   karena warnanya bisa berbeda.
3. **Sambungan.** Kabel jumper Dupont dan breadboard sering longgar dan menyebabkan lompatan ribuan count. Solder
   atau pakai terminal sekrup, pendekkan kabel, dan jangan biarkan kabel menarik pelat.
4. **Daya.** HX711 VCC ke 3V3 sesuai desain (E4), GND bersama dengan ESP32. Jumper tegangan di shield harus di 3,3 V.
5. **Laju sampel.** Modul HX711 biasa memakai 10 SPS (pin RATE ke GND). Firmware menunggu data dengan anggapan itu.
6. **Batas load cell 20 kg.** Perkiraan di tinjauan komponen: ketelitian sekitar 6–10 g (0,03–0,05 % dari 20 kg)
   dan pergeseran nol sekitar 4 g per °C. Untuk isi sekitar 800 g, selisih beberapa gram itu wajar. Hindari angin,
   sentuhan pada kabel, dan sinar matahari langsung. Bila tetap kurang teliti, load cell 1 kg atau 5 kg lebih cocok.
7. **Uji cepat.** Ketik `status`, tekan pelat perlahan lalu lepas. Raw harus naik lalu kembali ke angka semula
   (selisih puluhan count). Bila tidak kembali, masalahnya mekanik.

## 11. Daftar perintah Serial Monitor

| Perintah | Fungsi |
|---|---|
| `status` | ringkasan sensor, kalibrasi, Wi-Fi, MQTT, antrean event |
| `tare` | nol-kan timbangan dengan wadah kosong |
| `cal <gram>` | kalibrasi dengan beban acuan, contoh `cal 500` |
| `seal` | ambil baseline berat (tutup harus tertutup) |
| `mode live` / `mode armed` | ganti mode (disimpan) |
| `i2c` | pindai ulang bus I2C |
| `broker` / `broker mqtt://IP:1883` / `broker reset` | lihat, ganti, atau kembalikan alamat broker |
| `log on` / `log off` | tampilkan atau sembunyikan baris `[T]` |
| `reboot` | restart ESP32 |
| `help` | daftar perintah |

Dari dashboard (topik `pc/probe01/cmd`) hanya `tare`, `seal`, `mode live`, `mode armed`, dan `reboot` yang
diterima.

## 12. Pengaturan di awal sketch

| Flag | Bawaan | Arti |
|---|---|---|
| `HAS_BATTERY_SENSE` | 0 | 1 = baca baterai 1S lewat pembagi 2×100k di GPIO33. Nyalakan hanya bila baterai dan pembagi sudah dipasang. |
| `PRATINJAU_SKOR` | 0 | 1 = pratinjau skor di Serial plus perintah `zone`, `freeze`, `trip`. Skor resmi tetap dihitung dashboard. |
| `DEBUG_LED` | 1 | LED GPIO13 di mode LIVE |
| `MQTT_AKTIF` | 1 | 0 = hanya Serial Monitor |

`DEVICE_ID` (`probe01`) dan `TOPIC_ROOT` (`pc`) ada di bagian 2 sketch. Bila diubah, sesuaikan juga dashboard dan
akun Mosquitto.

## 13. Status verifikasi

Sudah diperiksa:
- Kompilasi dan link untuk ESP32 Dev Module dengan toolchain resmi Espressif di core Arduino-ESP32 2.0.17, 3.3.13,
  dan 4.0.0, termasuk varian flag, dengan 0 peringatan dari sketch (`hasil-kompilasi.txt`). Kompilasi memakai skrip
  saya sendiri yang menjalankan resep `platform.txt` seperti arduino-cli, **bukan** Arduino IDE itu sendiri.
- Uji logika di PC (`uji-host/`): 31 skenario, 226 cek, semuanya lulus dengan header dari ketiga core. Sensor,
  Wi-Fi, NVS, deep sleep, dan broker diganti tiruan.

Belum diuji:
- Firmware ini di ESP32 dan sensor asli Anda.
- Mosquitto di Windows dengan konfigurasi di atas (uji otomatis memakai broker Aedes), hotspot HP, WPA3,
  Windows Mobile hotspot.
- Arus deep sleep, satuan ambang gerak MPU6050 (`MOT_THR`), perintah dari dashboard yang diterima saat bangun.
- Perkiraan 100–220 count/gram (hitungan sendiri).
