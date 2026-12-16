# Simulasi Wokwi PhantomCassette (desain final v1)

Paket ini mensimulasikan probe PhantomCassette di Wokwi dengan pin map final v1: ESP32-DevKitC, MPU6050, HX711 + load cell, reed, tamper, monitor baterai, LED debug, dan MQTT. Firmware yang sama dipakai untuk alat fisik dengan mengganti satu saklar kompilasi.

## Isi paket

| File | Fungsi |
|---|---|
| `sketch.ino` | Firmware probe. Mode simulasi aktif (`SIMULASI_WOKWI 1`) |
| `diagram.json` | Rangkaian Wokwi: 11 komponen, 2 label teks, 29 koneksi, label komponen pengganti |
| `libraries.txt` | Library tambahan: `HX711 Arduino Library@0.7.5` |
| `wokwi-diagram.png` | Gambar rangkaian untuk dicek tanpa membuka Wokwi |
| `hasil-kompilasi.txt` | Ringkasan kompilasi dengan toolchain resmi Espressif (3 versi core, 15 varian) |
| `uji-host/` | Opsional: uji logika firmware di PC dengan g++ (lihat bagian terakhir) |

## Cara membuka di wokwi.com

1. Buka https://wokwi.com/projects/new/esp32 (template Arduino-ESP32). Login bila ingin menyimpan proyek.
2. Tab `sketch.ino`: hapus semua isinya, lalu tempel isi `sketch.ino` dari paket ini.
3. Tab `diagram.json`: hapus semua isinya, lalu tempel isi `diagram.json`. Rangkaian langsung berganti.
4. Pasang library HX711 dengan salah satu cara:
   - Tab **Library Manager**, tekan tombol biru **+**, cari `HX711 Arduino Library`, klik namanya. Wokwi membuat `libraries.txt` sendiri.
   - Atau buat file baru bernama `libraries.txt` dan tempel isi `libraries.txt` dari paket (versi 0.7.5 dikunci).
5. Tekan tombol **Play** (segitiga hijau). Wokwi mengompilasi lalu menjalankan. Serial Monitor selalu tampil di bawah (diatur di `diagram.json`).
6. Tunggu `[NET] MQTT tersambung`. Ketik perintah di kotak input Serial Monitor lalu Enter.
7. Tekan **Save** bila ingin menyimpan proyek di akun Wokwi.

Output awal yang diharapkan:

```text
=== PhantomCassette probe - desain final v1 ===
MODE SIMULASI WOKWI: LDR menggantikan BH1750, slide switch = reed/tamper,
POT1 = VBAT/2, load cell 5 kg menggantikan 1 kg, deep sleep diemulasikan.
versi sim-v1.0 | id probe01 | MPU6050 ok | seq terakhir 0
...
[NET] Wi-Fi tersambung, IP ...
[NET] MQTT tersambung (mqtt://broker.hivemq.com:1883)
[T] lux 2.0 | berat 0.0 g | |a| 1.00 g | tutup tertutup | tamper ok | bat 4128 mV | MQTT ok
```

## Komponen pengganti (khusus simulasi, tidak dibeli untuk alat fisik)

| Desain fisik | Di Wokwi | Catatan |
|---|---|---|
| U2 BH1750 (I2C 0x23) | LDR1 modul photoresistor, AO ke GPIO34 | Wokwi tidak punya BH1750. Lux dihitung dari ADC dengan rumus di dokumentasi part Wokwi (gamma 0,7, RL10 50 kΩ). Ambang C1 sama: 20 lx |
| S1 reed tutup | Slide switch S1 (switch kanan) + R1 100 kΩ ke 3V3, GPIO25 | Tuas kiri = tertutup (LOW), kanan = terbuka (HIGH) |
| S2 tamper | Slide switch S2 (switch kiri) + R2 100 kΩ ke 3V3, GPIO26 | Tuas kiri = tertekan (LOW), kanan = terbuka (HIGH) |
| R3/R4 pembagi baterai | POT1 ke GPIO33 (mewakili VBAT/2) | 0 sampai 3,3 V di GPIO33 = VBAT 0 sampai 6,6 V. Nilai awal 640 ≈ 4,1 V |
| Load cell 1 kg + HX711 | HX711 Wokwi tipe 5 kg | Raw 0 sampai 2100 untuk 0 sampai 5 kg, jadi 0,42 count/g (resolusi sekitar 2,4 g) |
| Deep sleep ESP32 | Diemulasikan dengan polling | Wokwi hanya mensimulasikan sebagian RTC ESP32 |
| C101 sampai C107, AP2112K, TP4056, baterai | Tidak disimulasikan | Tidak ada part-nya di Wokwi |

MPU6050 (U3) dan HX711 (U4) memakai part Wokwi asli dengan pin map yang sama dengan desain: SDA 21, SCL 22, INT 27, AD0 ke GND, DT 19, SCK 4, LED D1 lewat R5 330 Ω di GPIO13.

## Mengubah kondisi sensor saat simulasi berjalan

Klik part untuk membuka pengaturannya:

| Part | Yang diubah | Arti |
|---|---|---|
| LDR1 | Slider lux | 2 lx = kaset tertutup. Di atas 20 lx = tutup terbuka (C1). Turun di bawah 15 lx = tertutup lagi |
| S1, S2 | Klik tuas | Buka/tutup tutup kaset, buka/tutup kompartemen probe |
| U4 HX711 | Slider beban | Isi kaset dalam gram |
| U3 MPU6050 | Slider akselerasi X/Y/Z (g) | Diam = X 0, Y 0, Z 1. Mengubah salah satu = gerakan. Z di atas 1,8 g = puncak guncangan |
| POT1 | Putar | Tegangan baterai |

## Perintah Serial Monitor

| Perintah | Fungsi |
|---|---|
| `help` | Daftar perintah |
| `status` | Ringkasan sensor, mode, zona, antrian event dan pratinjau skor |
| `zone VAULT`, `zone PREPARASI`, `zone TRANSIT`, `zone ATM` | Ganti zona (pengganti tombol zona dashboard / `pc/ctx/zone`) |
| `freeze on`, `freeze off` | Jendela beku (pengganti `pc/ctx/freeze`) |
| `seal` | Ambil baseline berat. Tutup harus tertutup |
| `tare` | Nol-kan timbangan dengan wadah kosong |
| `cal <gram>` | Kalibrasi dengan beban acuan, contoh `cal 500` |
| `mode live`, `mode armed` | Ganti mode operasi |
| `trip` | Mulai trip baru (reset pratinjau skor) |
| `log off`, `log on` | Sembunyikan / tampilkan baris telemetri `[T]` |
| `reboot` | Restart ESP32 |

Zona awal setelah boot adalah PREPARASI.

## Skenario demo

**Pratinjau skor hanya alat bantu demo.** Di sistem nyata skor, zona, jadwal, C3 dan C8 dihitung server Node-RED. Probe hanya mengirim event mentah.

### A. Skenario normal (uji T10): hasil skor 0, HIJAU

1. `zone VAULT`, lalu `trip`.
2. `zone PREPARASI`. Geser S1 ke kanan (tutup dibuka), set beban HX711 ke 1000 g, geser S1 ke kiri (tutup ditutup).
3. `seal`. Muncul `[OK] seal: baseline 1000.0 g, noise 0.00 g, ambang C2 30.0 g`.
4. `zone TRANSIT`. Geser akselerasi X MPU6050 ke 0,3 lalu kembali ke 0. Muncul MOTION, tetapi tanpa jendela beku tidak menambah skor.
5. `zone ATM`, lalu `status`. Hasil: `skor 0 (HIJAU), kode: -`.

### B. Skenario mencurigakan (uji T11): hasil skor 100, MERAH, kode C1 C2 C4

1. Set beban HX711 ke 1000 g, lalu `seal` (zona masih PREPARASI).
2. `zone TRANSIT`.
3. Buka tutup: S1 ke kanan, atau naikkan lux LDR di atas 20. Muncul `LID_OPEN`, pratinjau C1 = 60 (MERAH).
4. Turunkan beban ke 800 g dan diamkan. Setelah berat stabil minimal 2 detik (sekitar 3 detik di uji PC) muncul `WEIGHT_DELTA` dengan nilai -200, pratinjau C2.
5. `freeze on`, lalu ubah akselerasi X MPU6050. Muncul `MOTION`, pratinjau C4.
6. `status`. Hasil: `skor 100 (MERAH), kode: C1 C2 C4` (140 dibatasi menjadi 100).

### C. Mode Armed (decoy)

1. `mode armed`. Sekitar 3 detik kemudian probe mengirim status `sleeping`, memutus MQTT secara bersih, mematikan Wi-Fi, lalu mencetak `[TIDUR] mask ext1 0x0e000000` (GPIO25, 26, 27). LED tetap mati.
2. Geser S1 ke kanan. Probe bangun (`[SIM] bangun: ext1 GPIO25 (reed)`), menyambung lagi, mengirim `LID_OPEN`, lalu tidur lagi. Mask berikutnya `0x0c000000` karena GPIO25 sudah HIGH.
3. Tanpa kejadian, probe bangun sendiri tiap 5 menit dan mengirim heartbeat telemetri.
4. Ketik apa saja di Serial Monitor untuk membangunkan, lalu `mode live` untuk kembali.

### D. Kode lain

- **C5 guncangan:** naikkan akselerasi Z ke 1,9 g lalu kembali ke 1 g, tiga kali dalam 60 detik. Muncul `SHOCK` dengan nilai 3. Dihitung maksimal 2 kali per trip.
- **C7 tamper:** geser S2 ke kanan. Muncul `TAMPER` nilai 1, pratinjau 60 (MERAH).
- **C9 sensor gagal:** hentikan simulasi, hapus kabel SDA MPU6050 (U3:SDA ke GPIO21) di diagram, lalu Play lagi. Setelah tiga kali gagal baca I2C muncul `SENSOR_FAIL` dengan `"sensor":"mpu6050"`. Cara ini belum dicoba di Wokwi; di uji PC kegagalan I2C dan HX711 terdeteksi.

## MQTT

Simulasi tersambung ke broker publik `broker.hivemq.com:1883` lewat Wi-Fi virtual `Wokwi-GUEST`. Untuk melihat pesan dari laptop:

```bash
mosquitto_sub -h broker.hivemq.com -t 'pc/probe01/#' -v
mosquitto_pub -h broker.hivemq.com -q 1 -t pc/probe01/cmd -m seal
mosquitto_pub -h broker.hivemq.com -q 1 -t pc/ctx/zone -m TRANSIT
```

MQTT Explorer juga bisa dipakai (host `broker.hivemq.com`, port 1883, tanpa password). Di sistem nyata dashboard mengirim `pc/ctx/zone` sebagai retained; di broker publik sebaiknya tanpa `-r` agar tidak meninggalkan pesan untuk pengguna lain.

| Topik | Arah | QoS / retain | Isi dari firmware ini |
|---|---|---|---|
| `pc/probe01/status` | probe | QoS 1, retained, juga Last Will | `online`, `sleeping`; broker mengirim `offline` bila koneksi putus tidak normal |
| `pc/probe01/telemetry` | probe | QoS 0 | Tiap 2 s di mode Live, sekali per bangun di mode Armed |
| `pc/probe01/event` | probe | QoS 1 | Satu event per pesan, lihat contoh di bawah |
| `pc/probe01/cmd` | ke probe | QoS 1 | `tare`, `seal`, `mode live`, `mode armed`, `reboot`. Perintah lain ditolak |
| `pc/ctx/zone` | ke probe | QoS 1, retained | `VAULT`, `PREPARASI`, `TRANSIT`, `ATM` (dibaca hanya untuk pratinjau) |
| `pc/ctx/freeze` | ke probe | QoS 1, retained | `true` / `false` (dibaca hanya untuk pratinjau) |

Contoh payload:

```json
{"seq":6,"lux":2.0,"g":0.0,"ax":0.000,"ay":0.000,"az":1.000,"lid":0,"reed":0,"tamper":0,"bat":4128,"rssi":-55,"up":11,"mode":"live","sealed":0}
{"seq":1,"type":"LID_OPEN","value":1,"reed":1,"lux":2,"src":"reed","up":3}
{"seq":1,"type":"WEIGHT_DELTA","value":-50,"g":950,"base":1000,"up":17}
{"seq":2,"type":"SHOCK","value":3,"peak_mg":1900,"up":5}
{"seq":1,"type":"MOTION","value":500,"int":0,"up":3}
{"seq":1,"type":"SENSOR_FAIL","value":3,"sensor":"hx711","up":4}
```

Event `TAMPER` memakai `value` 1 saat dibuka dan 0 saat ditutup. `LID_CLOSE` memakai field yang sama dengan `LID_OPEN` dengan `value` 0.

**Perhatian broker publik.** Gateway publik Wokwi dipantau dan broker HiveMQ publik bisa dibaca dan ditulis siapa saja. Jangan kirim data sensitif. Agar tidak bentrok dengan orang lain, ganti `DEVICE_ID` dan `TOPIC_ROOT` di bagian 2 `sketch.ino`. Bila MQTT tidak diperlukan, set `MQTT_AKTIF` ke 0.

## Perilaku firmware yang perlu diketahui server

- Nomor `seq` event disimpan di NVS sehingga tidak mengulang setelah reset. Telemetri memakai nomor urut sendiri.
- Event dikirim satu per satu dengan QoS 1 dari antrian 32 event di memori RTC (bertahan selama deep sleep). Bila PUBACK tidak datang dalam 10 detik, event dikirim ulang dengan `seq` yang sama. Server wajib menolak `seq` ganda, sesuai desain.
- Bila antrian penuh saat offline lama, event terlama dibuang dan jumlahnya tampil di `status` (`dibuang N`).
- Sesi MQTT persisten (clean session off) sehingga perintah QoS 1 yang dikirim saat probe tidur ditahan broker. Ini pilihan implementasi, belum tertulis di dokumen desain.
- Field `value`, `src`, `g`, `base`, `peak_mg`, `int` dan `sensor` adalah tambahan di luar contoh payload desain. Flow Node-RED perlu membaca field ini.
- JSON disusun dengan `snprintf` tanpa ArduinoJson (yang tercantum di daftar library desain), agar simulasi tidak memerlukan library tambahan.

## Yang sudah diverifikasi dan yang belum

Sudah diverifikasi:

- Part, pin, atribut, Wi-Fi `Wokwi-GUEST`, format `libraries.txt` dan newline Serial Monitor sesuai dokumentasi resmi Wokwi.
- `sketch.ino` dikompilasi dan di-link dengan toolchain resmi Espressif untuk board ESP32 Dev Module (opsi menu bawaan, partisi default). Core, library dan toolchain diambil dari package index Arduino-ESP32 dengan checksum SHA-256 cocok. Rincian per varian ada di `hasil-kompilasi.txt`.

  | Core (ESP-IDF) | Toolchain | Mode simulasi | Mode alat fisik | Warning sketch (`-Wall -Wextra`) |
  |---|---|---|---|---|
  | 2.0.17 (4.4.7) | GCC 8.4.0 | OK, 915.337 B (70%) | OK, 919.257 B (70%) | 0 |
  | 3.3.13 (5.5.6) | GCC 14.4.0 | OK, 1.078.881 B (82%) | OK, 1.085.521 B (83%) | 0 |
  | 4.0.0 (6.1.1) | GCC 15.2.0 | OK, 1.132.897 B (86%) | OK, 1.142.240 B (87%) | 1 (lihat di bawah) |

  Persentase adalah ukuran program terhadap partisi app default 1.310.720 B. RAM global 14 sampai 16%. Antrean event (768 B) masuk memori RTC slow.
- Mode alat fisik juga lolos dengan `secrets.h` di folder sketch, dan penyisipan prototipe otomatis ala Arduino IDE diuji dalam bentuk yang lebih ketat (prototipe untuk semua 46 sampai 48 fungsi disisipkan di baris fungsi pertama). Proses build memakai resep `platform.txt` core yang sama dengan arduino-cli, tetapi tidak dijalankan lewat Arduino IDE atau arduino-cli itu sendiri.
- Warning satu-satunya (core 4.0.0): `esp_sleep_get_wakeup_cause()` ditandai deprecated di ESP-IDF 6.1. Fungsinya masih ada dan masih dipakai contoh DeepSleep bawaan core 4.0.0. Dampaknya hanya pada baris log `[BANGUN]` bila ext1 dan timer terjadi bersamaan. Library HX711 0.7.5 memunculkan warning `-Wexpansion-to-defined` dari kodenya sendiri, hanya terlihat bila tingkat warning diset "All".
- Dari library ESP-IDF yang sudah dikompilasi (ketiga versi): `pinMode()` memanggil `gpio_config()`, yang memanggil `rtc_gpio_deinit()`. Jadi pin reed, tamper dan INT kembali ke mode digital setelah bangun, baik karena ext1 maupun timer.
- Uji g++ di PC terhadap header esp-mqtt asli ketiga versi core, mode simulasi dan alat fisik (6 varian), tanpa warning dengan `-Wall -Wextra`.
- Tanda tangan API yang dipakai (WiFi.begin, Wire.requestFrom, Preferences, analogReadMilliVolts, esp_sleep, rtc_gpio, HX711) dicocokkan dengan header asli ketiga versi core dan library HX711 0.7.5.
- 126 cek logika per versi core di 15 skenario (14 mode simulasi, 1 mode alat fisik; termasuk uji T2, T3, T8 sampai T12) memakai sensor, Wi-Fi, NVS dan broker tiruan. Semua lulus.
- `esp_mqtt_client_stop()` mengirim DISCONNECT bila masih tersambung (dari kode sumber esp-mqtt terbaru), sehingga Last Will tidak terkirim saat probe tidur.

Belum diverifikasi:

- Berjalan di Wokwi sungguhan, termasuk versi core Arduino-ESP32 yang dipakai Wokwi.
- Berjalan di ESP32 fisik (belum ada perangkat untuk diuji).
- Apakah MPU6050 Wokwi mengeluarkan motion interrupt di pin INT dan mengikuti register ACCEL_CONFIG. Firmware tetap mendeteksi gerak dari perubahan vektor akselerasi.
- Skala ADC Wokwi untuk LDR dan POT1 di 3,3 V, sehingga angka lux dan mV bisa sedikit berbeda.
- Faktor 0,42 count/g (diturunkan dari dokumentasi Wokwi, belum diukur).
- Satuan register MOT_THR MPU6050 (nilai awal 20, tetapkan dari uji).
- Ketersediaan `broker.hivemq.com` dari gateway Wokwi.
- Posisi pin part yang diputar (MPU6050, resistor) bisa bergeser beberapa piksel di tampilan Wokwi. Koneksinya tetap sama.

## Catatan untuk alat fisik

1. Set `#define SIMULASI_WOKWI 0`. BH1750 asli, MPU6050 ±8 g dan deep sleep nyata (ext1 ANY_HIGH di GPIO25/26/27 + timer 5 menit) otomatis aktif. Pratinjau skor dan langganan topik konteks otomatis mati.
2. Buat `secrets.h` di folder sketch (jangan di-commit):

   ```cpp
   #define SECRET_WIFI_SSID "..."
   #define SECRET_WIFI_PASS "..."
   #define SECRET_MQTT_URI  "mqtt://192.168.1.10:1883"
   #define SECRET_MQTT_USER "probe01"
   #define SECRET_MQTT_PASS "..."
   ```

3. Kalibrasi lewat Serial Monitor: `tare` dengan pelat kosong, `cal 500` dengan beban acuan 500 g, verifikasi dengan beban kedua, lalu `seal`.
4. Semua ambang di bagian 4 `sketch.ino` adalah nilai awal. Nilai akhir ditetapkan dari uji minggu 4.
5. Batasan yang diketahui: bila tutup dibuka lalu ditutup lagi lebih cepat daripada waktu boot setelah bangun dari deep sleep, perubahan itu bisa tidak menjadi event. Penyebab bangun tetap tercetak di Serial. Waktu boot belum diukur.
6. Ukuran program 70 sampai 87% dari partisi app default (tergantung versi core, lihat tabel di atas). Bila firmware nanti bertambah besar, pilih **Tools > Partition Scheme > Minimal SPIFFS (1.9MB APP with OTA/...)**. Ukuran SPIFFS di labelnya 190KB di core 2.x dan 128KB di core 3.x/4.x. Skema ini tetap mendukung OTA.

## Uji logika di PC (opsional)

Folder `uji-host/` berisi tiruan (mock) sensor, Wi-Fi, NVS dan broker MQTT untuk menjalankan `sketch.ino` di PC Linux atau macOS dengan g++. Salin `mqtt_client.h` dan `esp_idf_version.h` dari instalasi core Arduino-ESP32 ke satu folder (cari dengan `find ~/.arduino15 -name mqtt_client.h`), lalu jalankan:

```bash
cd uji-host
./jalankan.sh <folder_header> 3
```

Angka terakhir adalah versi mayor core (2, 3 atau 4). Skrip mengompilasi mode simulasi dan alat fisik, lalu menjalankan semua skenario.
