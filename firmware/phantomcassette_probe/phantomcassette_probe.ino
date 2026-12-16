/*
 * PhantomCassette - firmware probe untuk ALAT FISIK (desain final v1)
 * -------------------------------------------------------------------
 * Board   : ESP32 DOIT DevKit V1 30-pin / ESP32-DevKitC (ESP32-WROOM-32).
 *           Arduino IDE: board "ESP32 Dev Module", paket "esp32" by Espressif 2.0.x, 3.x atau 4.x.
 * Library : "HX711 Arduino Library" (bogde) 0.7.5.
 *           MQTT memakai esp-mqtt bawaan core (mqtt_client.h), bukan PubSubClient,
 *           karena event harus QoS 1 dan status memakai retained + Last Will.
 *           MPU6050 dan BH1750 diakses langsung lewat register I2C (tanpa library).
 *
 * Diturunkan dari sketch Wokwi sim-v1.0. Semua bagian simulasi sudah dihapus:
 *  - cahaya dibaca dari BH1750 (GY-302) lewat I2C, bukan modul LDR di GPIO34;
 *  - deep sleep asli di mode Armed (ext1 + timer), bukan emulasi;
 *  - tidak ada SSID/password bawaan: kredensial WAJIB di secrets.h (salin dari
 *    secrets.h.example); tanpa file itu kompilasi berhenti dengan pesan error;
 *  - faktor kalibrasi awal 0 (= belum dikalibrasi): jalankan "tare" lalu "cal <gram>";
 *  - pratinjau skor mati: skor, zona, C3 dan C8 dihitung dashboard/server, bukan probe.
 *
 * Mode bawaan LIVE: Wi-Fi terus menyala, telemetri tiap 2 detik. Mode tersimpan di NVS,
 * jadi ketik "mode live" bila "status" menunjukkan ARMED. Cara pakai: lihat PANDUAN.md.
 * Semua ambang di bagian 4 adalah NILAI AWAL; nilai akhir ditetapkan dari uji alat.
 */

#include <Arduino.h>
#include <WiFi.h>
#include <Wire.h>
#include <Preferences.h>
#include <HX711.h>
#include <math.h>
#include <string.h>
#include <strings.h>
#include <sys/time.h>
#include <errno.h>
#include "esp_idf_version.h"
#include "esp_sleep.h"
#include "driver/rtc_io.h"
#include "mqtt_client.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"

// ============================ 1. SAKLAR KOMPILASI ============================
#if defined(SIMULASI_WOKWI) && SIMULASI_WOKWI
#error "Firmware ini khusus alat fisik. Untuk simulasi Wokwi pakai wokwi/sketch.ino."
#endif
#ifndef HAS_BATTERY_SENSE
#define HAS_BATTERY_SENSE 0  // 0 = demo dengan USB 5 V, baterai belum dipasang (Q13); 1 = baca VBAT/2 dari R3/R4 di GPIO33
#endif
#ifndef DEBUG_LED
#define DEBUG_LED 1          // 1 = LED D1 menyala saat tutup terbuka dan berkedip saat event (mode Live)
#endif
#ifndef MQTT_AKTIF
#define MQTT_AKTIF 1         // 1 = kirim ke broker MQTT; 0 = hanya Serial Monitor
#endif
#ifndef PRATINJAU_SKOR
#define PRATINJAU_SKOR 0     // 1 = pratinjau skor di Serial (demo saja; skor resmi dihitung dashboard)
#endif
#define FW_VERSI "hw-v1.0"

// ============================ 2. JARINGAN ============================
static const char *DEVICE_ID = "probe01";  // unik per probe; dengan contoh ACL di README harus sama dengan user MQTT
static const char *TOPIC_ROOT = "pc";      // harus sama dengan "topik dasar" di dashboard
// Kredensial disimpan di secrets.h (satu folder dengan sketch; jangan dibagikan atau di-commit).
// Sengaja TIDAK ada SSID/password bawaan di sketch ini. Buat secrets.h dari secrets.h.example.
#if defined(__has_include)
#if __has_include("secrets.h")
#include "secrets.h"
#else
#error "secrets.h belum ada. Arduino IDE: tombol ... di kanan baris tab > New Tab > ketik secrets.h, lalu salin isi secrets.h.example dan isi nilainya."
#endif
#else
#include "secrets.h"
#endif
#if !defined(SECRET_WIFI_SSID) || !defined(SECRET_WIFI_PASS) || !defined(SECRET_MQTT_URI) || !defined(SECRET_MQTT_USER) || !defined(SECRET_MQTT_PASS)
#error "secrets.h harus berisi SECRET_WIFI_SSID, SECRET_WIFI_PASS, SECRET_MQTT_URI, SECRET_MQTT_USER dan SECRET_MQTT_PASS (lihat secrets.h.example)."
#endif
static const char *WIFI_SSID = SECRET_WIFI_SSID;
static const char *WIFI_PASS = SECRET_WIFI_PASS;
static const int WIFI_CHANNEL = 0;                        // 0 = pindai semua kanal
static const char *MQTT_URI_BAWAAN = SECRET_MQTT_URI;     // bisa diganti tanpa upload ulang: perintah "broker"
static const char *MQTT_USER = SECRET_MQTT_USER[0] ? SECRET_MQTT_USER : nullptr;   // "" = broker tanpa login
static const char *MQTT_PASS = SECRET_MQTT_PASS[0] ? SECRET_MQTT_PASS : nullptr;

// ============================ 3. PIN MAP FINAL V1 ============================
static const int PIN_SDA = 21;       // I2C bersama: BH1750 0x23, MPU6050 0x68
static const int PIN_SCL = 22;
static const int PIN_MPU_INT = 27;   // MPU6050 INT: aktif HIGH, push-pull, latched (RTC_GPIO17)
static const int PIN_HX_DT = 19;     // HX711 DOUT
static const int PIN_HX_SCK = 4;     // HX711 PD_SCK (RTC_GPIO10), HIGH > 60 us = power-down
static const int PIN_REED = 25;      // S1 reed: LOW = tutup tertutup, HIGH = terbuka (R1 100k ke 3V3)
static const int PIN_TAMPER = 26;    // S2 tamper: LOW = tertekan, HIGH = terbuka (R2 100k ke 3V3)
static const int PIN_VBAT = 33;      // VBAT/2 dari R3/R4 2x100k (ADC1_CH5), dipakai bila HAS_BATTERY_SENSE = 1
static const int PIN_LED = 13;       // D1 lewat R5 330 ohm

// ============================ 4. AMBANG (NILAI AWAL) ============================
static const uint32_t DEBOUNCE_MS = 50;         // C1 dan C7: stabil minimal 50 ms
static const float LUX_OPEN_LX = 20.0f;         // C1 konfirmasi cahaya: di atas kondisi tertutup
static const float LUX_HYST_LX = 5.0f;
static const float C2_PERSEN = 0.03f;           // C2: minimal 3% baseline
static const float C2_KALI_NOISE = 5.0f;        //     dan minimal 5x noise terukur
static const float C2_MIN_GRAM = 10.0f;         //     batas bawah absolut (usulan, agar noise 0 tidak memicu)
static const uint32_t DIAM_MS = 2000;           // C2 diukur saat diam minimal 2 detik
static const float GERAK_G = 0.10f;             // perubahan vektor akselerasi yang dianggap gerakan
static const uint32_t JEDA_EVENT_GERAK_MS = 10000;  // MOTION dikirim paling sering tiap 10 s
static const float GUNCANG_G = 1.8f;            // C5: puncak |a| (rentang MPU6050 +-8 g)
static const float GUNCANG_REARM_G = 1.5f;
static const uint32_t GUNCANG_JENDELA_MS = 60000;  // C5: minimal 3 puncak dalam 60 detik
static const uint8_t GUNCANG_N = 3;
static const uint8_t GAGAL_N = 3;               // C9: gagal baca 3 kali berturut-turut
static const uint32_t TELEMETRI_MS = 2000;      // mode Live: telemetri tiap 2 detik
static const uint32_t HEARTBEAT_S = 300;        // mode Armed: timer bangun 5 menit
static const uint32_t MAKS_BANGUN_MS = 20000;   // mode Armed: batas menunggu broker sebelum tidur lagi
static const uint32_t MIN_BANGUN_MS = 3000;
static const uint32_t JENDELA_BOOT_ARMED_MS = 30000;  // mode Armed setelah reset/daya nyala: tunda tidur 30 s
                                                      // agar sempat mengetik "mode live" (deep sleep mematikan Serial)
static const uint8_t MPU_MOT_THR = 20;          // register 0x1F; satuan belum terverifikasi, tetapkan dari uji
static const uint8_t MPU_ACCEL_FS = 2;          // +-8 g
static const float HX_CAL_DEFAULT = 0.0f;       // 0 = belum dikalibrasi: "tare" (wadah kosong) lalu "cal <gram>"
static const long HX_KODE_MAKS = 8388607L;      // kode HX711 maksimum 7FFFFFh; minimum 800000h = -8388608 (jenuh)

// ============================ 5. TIPE DATA ============================
enum Mode : uint8_t { MODE_LIVE = 0, MODE_ARMED = 1 };
enum EvType : uint8_t { EV_LID_OPEN, EV_LID_CLOSE, EV_WEIGHT_DELTA, EV_MOTION, EV_SHOCK, EV_TAMPER, EV_SENSOR_FAIL };
static const char *const EV_NAMA[] = {"LID_OPEN", "LID_CLOSE", "WEIGHT_DELTA", "MOTION", "SHOCK", "TAMPER", "SENSOR_FAIL"};
enum SensorId : uint8_t { SEN_MPU = 0, SEN_HX711 = 1, SEN_LUX = 2 };
static const char *const SEN_NAMA[] = {"mpu6050", "hx711", "lux"};
enum Zona : uint8_t { Z_VAULT, Z_PREPARASI, Z_TRANSIT, Z_ATM };
static const char *const ZONA_NAMA[] = {"VAULT", "PREPARASI", "TRANSIT", "ATM"};

struct Event {
  uint32_t seq;    // nomor urut event (tersimpan di NVS, tidak mengulang setelah reset)
  uint32_t up;     // uptime detik
  int32_t value;   // nilai utama (lihat README)
  int32_t a;       // field tambahan per tipe
  int32_t b;
  uint8_t type;
  uint8_t src;     // LID_OPEN: 0 = reed, 1 = cahaya
};

struct Debounce {
  bool stable;
  bool last;
  uint32_t since;
};

struct InMsg {
  char topic[64];
  char data[64];
};

// ============================ 6. STATE ============================
// Disimpan di memori RTC: bertahan selama deep sleep, hilang saat reset/catu daya putus.
#define EVQ_LEN 32
RTC_DATA_ATTR Event evq[EVQ_LEN];
RTC_DATA_ATTR uint8_t evqHead = 0;
RTC_DATA_ATTR uint8_t evqCount = 0;
RTC_DATA_ATTR uint32_t evqDibuang = 0;
RTC_DATA_ATTR uint32_t telSeq = 0;
RTC_DATA_ATTR int64_t bootEpochUs = 0;
RTC_DATA_ATTR bool rtcValid = false;
RTC_DATA_ATTR bool rtcLidOpen = false;
RTC_DATA_ATTR bool rtcReedOpen = false;
RTC_DATA_ATTR bool rtcTamperOpen = false;

Preferences prefs;
HX711 scale;

Mode mode = MODE_LIVE;
uint32_t evSeq = 0;
float hxCal = HX_CAL_DEFAULT;
long hxTare = 0;
bool sealed = false;
float baselineG = 0.0f;
float noiseG = 0.0f;
Zona zona = Z_PREPARASI;
bool freezeOn = false;
bool logTelemetri = true;

Debounce dReed = {false, false, 0};
Debounce dTamper = {false, false, 0};
bool lidOpen = false;
bool luxTinggi = false;
bool luxKandidat = false;
uint32_t luxKandidatSejak = 0;
float lux = 0.0f;
bool luxOk = true;

bool mpuOk = false;
float ax = 0.0f, ay = 0.0f, az = 1.0f, amag = 1.0f;
float gfx = 0.0f, gfy = 0.0f, gfz = 1.0f;
bool gInit = false;
uint32_t lastMotionMs = 0;
uint32_t lastMotionEvtMs = 0;
bool pernahGerak = false;
bool guncangSiap = true;
uint32_t guncangWaktu[GUNCANG_N + 1];
uint8_t guncangJumlah = 0;
float guncangPuncak = 0.0f;
uint32_t mpuCobaLagiMs = 0;
uint32_t luxCobaLagiMs = 0;

#define HX_AVG_N 8
long hxBuf[HX_AVG_N];
uint8_t hxN = 0, hxIdx = 0;
long hxRawLast = 0;
float grams = NAN;
uint32_t lastHxOkMs = 0;
float stabilRefG = NAN;
uint32_t beratStabilSejak = 0;
bool c2Aktif = false;

uint8_t gagal[3] = {0, 0, 0};
bool gagalDilapor[3] = {false, false, false};
uint32_t batMv = 0;

uint32_t ledKedipSampai = 0;
uint32_t lastTelemetriMs = 0;
uint32_t lastMpuMs = 0, lastLuxMs = 0, lastBatMs = 0;
uint32_t bangunSejak = 0;
uint32_t aktivitasTerakhirMs = 0;
bool heartbeatTerkirim = false;
bool bootDingin = true;      // true = menyala karena reset/daya, bukan bangun dari deep sleep

esp_mqtt_client_handle_t mqtt = nullptr;
volatile bool mqttTersambung = false;
volatile int ackRing[8] = {-1, -1, -1, -1, -1, -1, -1, -1};
volatile uint8_t ackTulis = 0;
QueueHandle_t inbox = nullptr;
bool mqttBerjalan = false;
bool mqttTadi = false;
bool wifiMulai = false;
bool wifiTadi = false;
int inflightId = -1;
uint32_t inflightSejak = 0;
char clientId[40];
char tStatus[48], tTelemetri[48], tEvent[48], tCmd[48], tZona[48], tFreeze[48];
String serialBuf;
char mqttUri[100];
bool uriDariNvs = false;

// Diagnosis jaringan: diisi task Wi-Fi/MQTT, dicetak dari loop()
volatile uint16_t wifiAlasan = 0;   // kode alasan terputus terakhir (wifi_err_reason_t)
volatile uint32_t wifiPutusN = 0;
volatile uint32_t wifiPutusMs = 0;
uint32_t wifiMulaiMs = 0, wifiInfoMs = 0, wifiCobaMs = 0;
volatile uint32_t mqttErrN = 0;
volatile int mqttErrTipe = 0, mqttErrRc = 0, mqttErrErrno = 0;
volatile int32_t mqttErrTls = 0;
uint32_t mqttErrDicetak = 0, mqttErrCetakMs = 0, mqttTungguMs = 0;
uint32_t jenuhCetakMs = 0;

#if PRATINJAU_SKOR
uint16_t kodeTrip = 0;      // bit n = kode Cn sudah tercatat di trip ini
uint8_t c5Jumlah = 0;
#endif

// ============================ 7. UTILITAS ============================
int64_t nowUs() {
  struct timeval tv;
  gettimeofday(&tv, NULL);
  return (int64_t)tv.tv_sec * 1000000LL + (int64_t)tv.tv_usec;
}

uint32_t uptimeS() {
  return (uint32_t)((nowUs() - bootEpochUs) / 1000000LL);
}

bool debounceUpdate(Debounce &d, bool raw, uint32_t now) {
  if (raw != d.last) {
    d.last = raw;
    d.since = now;
  } else if (raw != d.stable && now - d.since >= DEBOUNCE_MS) {
    d.stable = raw;
    return true;
  }
  return false;
}

// Saran singkat untuk kode alasan Wi-Fi terputus (wifi_err_reason_t ESP-IDF).
const char *saranWifi(uint16_t r) {
  switch (r) {
    case 201:   // NO_AP_FOUND
    case 212:   // NO_AP_FOUND_IN_RSSI_THRESHOLD
      return "SSID tidak ditemukan: cek ejaan SSID (huruf besar/kecil), hotspot harus 2,4 GHz, dekatkan ESP32";
    case 210:   // NO_AP_FOUND_W_COMPATIBLE_SECURITY
    case 211:   // NO_AP_FOUND_IN_AUTHMODE_THRESHOLD
      return "keamanan hotspot tidak cocok: coba set hotspot ke WPA2-Personal";
    case 15:    // 4WAY_HANDSHAKE_TIMEOUT
    case 202:   // AUTH_FAIL
    case 204:   // HANDSHAKE_TIMEOUT
      return "kemungkinan password Wi-Fi salah: cek SECRET_WIFI_PASS di secrets.h";
    case 2:     // AUTH_EXPIRE
    case 4:     // ASSOC_EXPIRE / DISASSOC_DUE_TO_INACTIVITY
    case 200:   // BEACON_TIMEOUT
      return "sinyal lemah atau hotspot memutus koneksi: dekatkan ESP32 ke hotspot";
    default:
      return "cek SSID, password, dan hotspot 2,4 GHz";
  }
}

bool ackDiterima(int id) {
  for (int i = 0; i < 8; i++) {
    if (ackRing[i] == id) return true;
  }
  return false;
}

int eventJson(const Event &e, char *buf, size_t n) {
  int k = snprintf(buf, n, "{\"seq\":%lu,\"type\":\"%s\",\"value\":%ld", (unsigned long)e.seq, EV_NAMA[e.type], (long)e.value);
  switch (e.type) {
    case EV_LID_OPEN:
    case EV_LID_CLOSE:
      k += snprintf(buf + k, n - k, ",\"reed\":%ld,\"lux\":%ld,\"src\":\"%s\"", (long)e.a, (long)e.b, e.src ? "lux" : "reed");
      break;
    case EV_WEIGHT_DELTA:
      k += snprintf(buf + k, n - k, ",\"g\":%ld,\"base\":%ld", (long)e.a, (long)e.b);
      break;
    case EV_MOTION:
      k += snprintf(buf + k, n - k, ",\"int\":%ld", (long)e.a);   // 1 = dipicu pin INT MPU6050
      break;
    case EV_SHOCK:
      k += snprintf(buf + k, n - k, ",\"peak_mg\":%ld", (long)e.a);
      break;
    case EV_SENSOR_FAIL:
      k += snprintf(buf + k, n - k, ",\"sensor\":\"%s\"", SEN_NAMA[e.a % 3]);
      break;
    default:
      break;
  }
  k += snprintf(buf + k, n - k, ",\"up\":%lu}", (unsigned long)e.up);
  return k;
}

// ============================ 8. PRATINJAU SKOR (DEMO) ============================
#if PRATINJAU_SKOR
int skorPratinjau() {
  int s = 0;
  if (kodeTrip & (1 << 1)) s += 60;   // C1
  if (kodeTrip & (1 << 2)) s += 50;   // C2
  if (kodeTrip & (1 << 4)) s += 30;   // C4
  s += 15 * c5Jumlah;                 // C5, maksimal 2 kali per trip
  if (kodeTrip & (1 << 7)) s += 60;   // C7
  if (kodeTrip & (1 << 9)) s += 30;   // C9
  return s > 100 ? 100 : s;
}

const char *tier(int s) {
  if (s >= 60) return "MERAH";
  if (s >= 30) return "KUNING";
  return "HIJAU";
}

void cetakSkor(const char *alasan) {
  int s = skorPratinjau();
  Serial.printf("[PRATINJAU SKOR] %s -> skor %d (%s), kode:", alasan, s, tier(s));
  for (int c = 1; c <= 9; c++) {
    if (c == 5 && c5Jumlah) Serial.printf(" C5x%u", c5Jumlah);
    else if (c != 5 && (kodeTrip & (1 << c))) Serial.printf(" C%d", c);
  }
  if (!kodeTrip && !c5Jumlah) Serial.print(" -");
  Serial.println();
}

void pratinjauEvent(const Event &e) {
  char alasan[96];
  int kode = 0;
  bool luarPreparasi = (zona != Z_PREPARASI);
  switch (e.type) {
    case EV_LID_OPEN:
      if (luarPreparasi) kode = 1;
      else { cetakSkor("LID_OPEN di zona PREPARASI: diizinkan"); return; }
      break;
    case EV_WEIGHT_DELTA:
      if (luarPreparasi) kode = 2;
      else { cetakSkor("WEIGHT_DELTA di zona PREPARASI: diizinkan"); return; }
      break;
    case EV_MOTION:
      if (freezeOn) kode = 4;
      else return;   // gerakan di luar jendela beku tidak menambah skor
      break;
    case EV_SHOCK:
      kode = 5;
      break;
    case EV_TAMPER:
      if (e.value == 1) kode = 7;
      else return;
      break;
    case EV_SENSOR_FAIL:
      kode = 9;
      break;
    default:
      return;
  }
  if (kode == 5) {
    if (c5Jumlah < 2) c5Jumlah++;
    else { cetakSkor("SHOCK: C5 sudah 2 kali di trip ini"); return; }
  } else if (kodeTrip & (1 << kode)) {
    snprintf(alasan, sizeof alasan, "%s: C%d sudah tercatat di trip ini", EV_NAMA[e.type], kode);
    cetakSkor(alasan);
    return;
  } else {
    kodeTrip |= (1 << kode);
  }
  snprintf(alasan, sizeof alasan, "%s di zona %s%s => C%d", EV_NAMA[e.type], ZONA_NAMA[zona], freezeOn ? " (beku)" : "", kode);
  cetakSkor(alasan);
}
#endif

// ============================ 9. ANTRIAN EVENT ============================
void pushEvent(uint8_t type, int32_t value, int32_t a, int32_t b, uint8_t src) {
  Event e;
  e.seq = ++evSeq;
  prefs.putUInt("seq", evSeq);
  e.up = uptimeS();
  e.type = type;
  e.value = value;
  e.a = a;
  e.b = b;
  e.src = src;
  if (evqCount == EVQ_LEN) {   // antrian penuh: buang yang paling lama
    evqHead = (evqHead + 1) % EVQ_LEN;
    evqCount--;
    evqDibuang++;
    inflightId = -1;
  }
  evq[(evqHead + evqCount) % EVQ_LEN] = e;
  evqCount++;
  char js[200];
  eventJson(e, js, sizeof js);
  Serial.printf("[EVENT] %s (antrian %u)\n", js, (unsigned)evqCount);
  ledKedipSampai = millis() + 150;
  aktivitasTerakhirMs = millis();
#if PRATINJAU_SKOR
  pratinjauEvent(e);
#endif
}

void sensorGagal(uint8_t id) {
  if (gagal[id] < 255) gagal[id]++;
  if (gagal[id] >= GAGAL_N && !gagalDilapor[id]) {
    gagalDilapor[id] = true;
    pushEvent(EV_SENSOR_FAIL, gagal[id], id, 0, 0);
  }
}

void sensorPulih(uint8_t id) {
  if (gagalDilapor[id]) Serial.printf("[INFO] sensor %s terbaca lagi\n", SEN_NAMA[id]);
  gagal[id] = 0;
  gagalDilapor[id] = false;
}

// ============================ 10. I2C: MPU6050 DAN BH1750 ============================
// Alamat desain: MPU6050 0x68 (AD0 ke GND), BH1750 0x23 (ADDR ke GND). Alamat alternatif
// 0x69 / 0x5C (pin AD0/ADDR ke 3V3) dicoba otomatis bila alamat desain tidak menjawab.
uint8_t mpuAddr = 0x68;
uint8_t bhAddr = 0x23;

bool i2cTulis(uint8_t addr, uint8_t reg, uint8_t val) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.write(val);
  return Wire.endTransmission() == 0;
}

bool i2cBaca(uint8_t addr, uint8_t reg, uint8_t *buf, uint8_t n) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(addr, n) != n) return false;
  for (uint8_t i = 0; i < n; i++) buf[i] = (uint8_t)Wire.read();
  return true;
}

bool mpuBegin() {
  uint8_t who = 0;
  if (!i2cBaca(mpuAddr, 0x75, &who, 1)) {                 // WHO_AM_I
    uint8_t alt = (mpuAddr == 0x68) ? 0x69 : 0x68;
    if (!i2cBaca(alt, 0x75, &who, 1)) return false;
    mpuAddr = alt;
  }
  if (who != 0x68) Serial.printf("[PERINGATAN] WHO_AM_I MPU6050 = 0x%02X (diharapkan 0x68), mungkin modul klon\n", who);
  bool ok = i2cTulis(mpuAddr, 0x6B, 0x01);                // PWR_MGMT_1: bangun, clock PLL gyro X
  ok &= i2cTulis(mpuAddr, 0x6C, 0x00);                    // PWR_MGMT_2: semua sumbu aktif
  ok &= i2cTulis(mpuAddr, 0x1A, 0x03);                    // CONFIG: DLPF sekitar 44 Hz
  ok &= i2cTulis(mpuAddr, 0x1C, (uint8_t)(MPU_ACCEL_FS << 3));  // ACCEL_CONFIG: rentang
  ok &= i2cTulis(mpuAddr, 0x1F, MPU_MOT_THR);             // MOT_THR (nilai awal)
  ok &= i2cTulis(mpuAddr, 0x20, 1);                       // MOT_DUR
  ok &= i2cTulis(mpuAddr, 0x37, 0x20);                    // INT_PIN_CFG: aktif HIGH, push-pull, latched
  ok &= i2cTulis(mpuAddr, 0x38, 0x40);                    // INT_ENABLE: motion interrupt
  uint8_t st;
  i2cBaca(mpuAddr, 0x3A, &st, 1);                         // baca INT_STATUS = hapus latch
  return ok;
}

bool mpuBacaAkselerasi(float &x, float &y, float &z) {
  uint8_t b[6];
  if (!i2cBaca(mpuAddr, 0x3B, b, 6)) return false;
  const float lsbPerG = 16384.0f / (float)(1 << MPU_ACCEL_FS);
  x = (int16_t)((b[0] << 8) | b[1]) / lsbPerG;
  y = (int16_t)((b[2] << 8) | b[3]) / lsbPerG;
  z = (int16_t)((b[4] << 8) | b[5]) / lsbPerG;
  return true;
}

void mpuHapusInt() {
  uint8_t st;
  i2cBaca(mpuAddr, 0x3A, &st, 1);
}

// Mengembalikan besar perubahan vektor akselerasi (g) terhadap rata-rata lambat, -1 bila gagal.
float mpuDeviasi() {
  float x, y, z;
  if (!mpuBacaAkselerasi(x, y, z)) return -1.0f;
  ax = x; ay = y; az = z;
  amag = sqrtf(x * x + y * y + z * z);
  if (!gInit) {
    gfx = x; gfy = y; gfz = z;
    gInit = true;
  }
  float dx = x - gfx, dy = y - gfy, dz = z - gfz;
  gfx += 0.05f * dx; gfy += 0.05f * dy; gfz += 0.05f * dz;
  return sqrtf(dx * dx + dy * dy + dz * dz);
}

bool bh1750Kirim(uint8_t addr, uint8_t opcode) {
  Wire.beginTransmission(addr);
  Wire.write(opcode);
  return Wire.endTransmission() == 0;
}

bool bh1750Begin() {
  if (!bh1750Kirim(bhAddr, 0x01)) {       // power on
    uint8_t alt = (bhAddr == 0x23) ? 0x5C : 0x23;
    if (!bh1750Kirim(alt, 0x01)) return false;
    bhAddr = alt;
  }
  return bh1750Kirim(bhAddr, 0x10);       // continuous H-resolution (1 lx, 120 ms)
}

bool bh1750Baca(float &lx) {
  if (Wire.requestFrom(bhAddr, (uint8_t)2) != 2) return false;
  uint16_t v = (uint16_t)(Wire.read() << 8);
  v |= (uint16_t)Wire.read();
  lx = v / 1.2f;
  return true;
}

void bh1750PowerDown() {
  bh1750Kirim(bhAddr, 0x00);
}

// Cetak semua alamat yang menjawab di bus I2C (SDA GPIO21, SCL GPIO22).
void pindaiI2C() {
  uint8_t n = 0;
  Serial.print("[I2C] perangkat:");
  for (uint8_t a = 0x08; a <= 0x77; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) {
      n++;
      const char *nama = (a == 0x23 || a == 0x5C) ? " (BH1750)" : (a == 0x68 || a == 0x69) ? " (MPU6050)" : "";
      Serial.printf(" 0x%02X%s", a, nama);
    }
  }
  if (n == 0) Serial.print(" TIDAK ADA -> cek kabel SDA GPIO21, SCL GPIO22, VCC 3V3 dan GND modul");
  Serial.println();
}

// ============================ 11. SAMPLING SENSOR ============================
void sampleCahaya(uint32_t now) {
  float v;
  if (bh1750Baca(v)) {
    if (!luxOk) bh1750Begin();   // BH1750 yang ter-reset mulai dari Power Down: kirim ulang power on + mode
    lux = v;
    luxOk = true;
    sensorPulih(SEN_LUX);
  } else {
    luxOk = false;
    sensorGagal(SEN_LUX);
    if (now - luxCobaLagiMs > 5000) {
      luxCobaLagiMs = now;
      bh1750Begin();
    }
  }
}

void sampleBerat(uint32_t now) {
  if (scale.is_ready()) {
    long raw = scale.read();
    hxRawLast = raw;
    lastHxOkMs = now;
    if ((raw >= HX_KODE_MAKS || raw <= -HX_KODE_MAKS - 1) && now - jenuhCetakMs > 10000) {
      jenuhCetakMs = now;
      Serial.printf("[PERINGATAN] HX711 jenuh (raw %ld): sinyal load cell di luar rentang. Cek kabel E+, E-, A+, A- "
                    "dan sambungan load cell ke modul HX711.\n", raw);
    }
    sensorPulih(SEN_HX711);
    hxBuf[hxIdx] = raw;
    hxIdx = (hxIdx + 1) % HX_AVG_N;
    if (hxN < HX_AVG_N) hxN++;
    long sum = 0;
    for (uint8_t i = 0; i < hxN; i++) sum += hxBuf[i];
    float rata = (float)sum / (float)hxN;
    grams = (hxCal != 0.0f) ? (rata - (float)hxTare) / hxCal : NAN;   // faktor negatif = kabel A+/A- terbalik
  } else if (now - lastHxOkMs > 400) {   // HX711 10 SPS: 400 ms tanpa data = satu kegagalan
    lastHxOkMs = now;
    sensorGagal(SEN_HX711);
  }
}

void sampleBaterai() {
#if HAS_BATTERY_SENSE
  int32_t mv = (int32_t)analogReadMilliVolts(PIN_VBAT);            // core 4.x: int32_t
  batMv = mv > 0 ? (uint32_t)mv * 2UL : 0;                          // R3/R4 2x100k, baterai 1S
#else
  batMv = 0;                                                        // tanpa baterai: dashboard menampilkan "USB"
#endif
}

// ============================ 12. ATURAN EDGE ============================
void evalTutupDanTamper(uint32_t now) {
  debounceUpdate(dReed, digitalRead(PIN_REED) == HIGH, now);
  bool ingin = luxTinggi ? (lux > LUX_OPEN_LX - LUX_HYST_LX) : (lux > LUX_OPEN_LX);
  if (ingin != luxKandidat) {
    luxKandidat = ingin;
    luxKandidatSejak = now;
  } else if (ingin != luxTinggi && now - luxKandidatSejak >= DEBOUNCE_MS) {
    luxTinggi = ingin;
  }
  bool buka = dReed.stable || luxTinggi;   // C1: reed terbuka ATAU cahaya di atas ambang
  if (buka != lidOpen) {
    lidOpen = buka;
    pushEvent(buka ? EV_LID_OPEN : EV_LID_CLOSE, buka ? 1 : 0, dReed.stable ? 1 : 0, lroundf(lux),
              (buka && !dReed.stable) ? 1 : 0);
  }
  if (debounceUpdate(dTamper, digitalRead(PIN_TAMPER) == HIGH, now)) {
    pushEvent(EV_TAMPER, dTamper.stable ? 1 : 0, 0, 0, 0);   // C7 saat terbuka (value 1)
  }
}

void evalGerak(uint32_t now) {
  float dev = mpuOk ? mpuDeviasi() : -1.0f;
  if (dev < 0.0f) {
    sensorGagal(SEN_MPU);
    if (now - mpuCobaLagiMs > 5000) {
      mpuCobaLagiMs = now;
      mpuOk = mpuBegin();
    }
    return;
  }
  sensorPulih(SEN_MPU);
  bool intTinggi = digitalRead(PIN_MPU_INT) == HIGH;
  if (intTinggi) mpuHapusInt();
  if (dev > GERAK_G || intTinggi) {
    lastMotionMs = now;
    if (!pernahGerak || now - lastMotionEvtMs >= JEDA_EVENT_GERAK_MS) {
      pernahGerak = true;
      lastMotionEvtMs = now;
      pushEvent(EV_MOTION, lroundf(dev * 1000.0f), intTinggi ? 1 : 0, 0, 0);   // dipakai server untuk C4
    }
  }
  // C5: hitung puncak |a| di atas ambang, minimal 3 dalam 60 detik
  if (guncangSiap && amag >= GUNCANG_G) {
    guncangSiap = false;
    if (guncangJumlah < GUNCANG_N) guncangWaktu[guncangJumlah++] = now;
  } else if (!guncangSiap && amag < GUNCANG_REARM_G) {
    guncangSiap = true;
  }
  if (!guncangSiap && amag > guncangPuncak) guncangPuncak = amag;
  while (guncangJumlah > 0 && now - guncangWaktu[0] > GUNCANG_JENDELA_MS) {
    for (uint8_t i = 1; i < guncangJumlah; i++) guncangWaktu[i - 1] = guncangWaktu[i];
    guncangJumlah--;
    if (guncangJumlah == 0 && guncangSiap) guncangPuncak = 0.0f;
  }
  if (guncangJumlah >= GUNCANG_N && guncangSiap) {
    pushEvent(EV_SHOCK, guncangJumlah, lroundf(guncangPuncak * 1000.0f), 0, 0);
    guncangJumlah = 0;
    guncangPuncak = 0.0f;
  }
}

void evalBerat(uint32_t now) {
  if (isnan(grams)) return;
  float pita = fmaxf(2.0f * noiseG, 1.5f / fabsf(hxCal));   // perubahan kecil dianggap stabil
  if (isnan(stabilRefG) || fabsf(grams - stabilRefG) > pita) {
    stabilRefG = grams;
    beratStabilSejak = now;
  }
  if (!sealed) return;
  bool diam = (now - lastMotionMs >= DIAM_MS) && (now - beratStabilSejak >= DIAM_MS);
  float ambang = fmaxf(fmaxf(C2_PERSEN * fabsf(baselineG), C2_KALI_NOISE * noiseG), C2_MIN_GRAM);
  float selisih = grams - baselineG;
  if (!c2Aktif && diam && fabsf(selisih) >= ambang) {
    c2Aktif = true;
    pushEvent(EV_WEIGHT_DELTA, lroundf(selisih), lroundf(grams), lroundf(baselineG), 0);
  } else if (c2Aktif && diam && fabsf(selisih) < 0.5f * ambang) {
    c2Aktif = false;
    Serial.println("[INFO] berat kembali mendekati baseline");
  }
}

// ============================ 13. KALIBRASI ============================
bool hxKumpulkan(int n, float &rata, float &sd) {
  double s = 0.0, s2 = 0.0;
  for (int i = 0; i < n; i++) {
    if (!scale.wait_ready_timeout(300)) return false;
    long v = scale.read();
    s += v;
    s2 += (double)v * (double)v;
  }
  rata = (float)(s / n);
  double var = s2 / n - (s / n) * (s / n);
  sd = (float)sqrt(var > 0.0 ? var : 0.0);
  return true;
}

void perintahTare() {
  float rata, sd;
  if (!hxKumpulkan(16, rata, sd)) { Serial.println("[GAGAL] HX711 tidak merespons"); return; }
  hxTare = lroundf(rata);
  prefs.putLong("tare", hxTare);
  sealed = false;
  prefs.putBool("sealed", false);
  hxN = 0;                        // rata-rata bergerak dimulai lagi dari sampel baru
  grams = (hxCal != 0.0f) ? (rata - (float)hxTare) / hxCal : NAN;
  Serial.printf("[OK] tare = %ld count (sebaran %.0f count). Seal dihapus.\n", hxTare, sd);
  if (hxCal == 0.0f) Serial.println("     Berikutnya: taruh beban acuan yang beratnya diketahui, lalu ketik cal <gram>.");
  else Serial.println("     Berat sekarang seharusnya mendekati 0 g. Jalankan seal lagi setelah isi kaset siap.");
}

void perintahCal(float gramAcuan) {
  float rata, sd;
  if (gramAcuan <= 0.0f) { Serial.println("Format: cal <gram>, contoh: cal 500"); return; }
  if (hxTare == 0) Serial.println("[PERINGATAN] tare belum pernah dijalankan: kosongkan wadah, ketik tare, lalu ulangi cal.");
  if (!hxKumpulkan(16, rata, sd)) { Serial.println("[GAGAL] HX711 tidak merespons"); return; }
  float selisih = rata - (float)hxTare;
  float f = selisih / gramAcuan;
  if (fabsf(f) < 1e-6f) { Serial.println("[GAGAL] tidak ada perubahan count; cek beban dan kabel"); return; }
  hxCal = f;
  prefs.putFloat("cal", hxCal);
  hxN = 0;
  grams = gramAcuan;              // nilai langsung, agar telemetri berikutnya tidak null sebelum sampel baru masuk
  sealed = false;                 // baseline lama dihitung dengan faktor lama
  prefs.putBool("sealed", false);
  Serial.printf("[OK] faktor kalibrasi = %.3f count/gram (%.0f count untuk %.1f g). Seal dihapus.\n", hxCal, selisih, gramAcuan);
  if (f < 0.0f) Serial.println("[INFO] faktor negatif: kabel A+ dan A- tertukar. Tetap bisa dipakai apa adanya.");
  if (fabsf(f) < 20.0f)
    Serial.println("[PERINGATAN] faktor sangat kecil. Perkiraan untuk load cell 20 kg (1-2 mV/V, HX711 gain 128) sekitar "
                   "100-220 count/gram: cek pemasangan load cell, beban acuan, dan urutan tare lalu cal.");
}

void perintahSeal() {
  if (lidOpen) {
    Serial.printf("[DITOLAK] tutup terbaca TERBUKA (reed %s, cahaya %.1f lx, ambang %.0f lx). Tutup kaset: magnet di dekat "
                  "reed dan BH1750 dalam keadaan gelap.\n", dReed.stable ? "terbuka" : "tertutup", lux, LUX_OPEN_LX);
    return;
  }
  if (hxCal == 0.0f) { Serial.println("[DITOLAK] timbangan belum dikalibrasi: tare lalu cal <gram>"); return; }
  float rata, sd;
  if (!hxKumpulkan(16, rata, sd)) { Serial.println("[GAGAL] HX711 tidak merespons"); return; }
  baselineG = (rata - (float)hxTare) / hxCal;
  noiseG = fabsf(sd / hxCal);
  sealed = true;
  c2Aktif = false;
  prefs.putFloat("base", baselineG);
  prefs.putFloat("noise", noiseG);
  prefs.putBool("sealed", true);
  float ambang = fmaxf(fmaxf(C2_PERSEN * fabsf(baselineG), C2_KALI_NOISE * noiseG), C2_MIN_GRAM);
  Serial.printf("[OK] seal: baseline %.1f g, noise %.2f g, ambang C2 %.1f g\n", baselineG, noiseG, ambang);
}

// ============================ 14. PERINTAH ============================
void cetakBantuan() {
  Serial.println(F("Perintah (ketik di Serial Monitor lalu Enter):"));
  Serial.println(F("  status                 ringkasan sensor, kalibrasi dan jaringan"));
  Serial.println(F("  tare                   nol-kan timbangan dengan wadah kosong"));
  Serial.println(F("  cal <gram>             kalibrasi dengan beban acuan, contoh: cal 500"));
  Serial.println(F("  seal                   ambil baseline berat (tutup harus tertutup)"));
  Serial.println(F("  mode <live|armed>      ganti mode operasi"));
  Serial.println(F("  i2c                    pindai ulang bus I2C"));
  Serial.println(F("  broker                 lihat alamat broker MQTT"));
  Serial.println(F("  broker mqtt://IP:1883  ganti alamat broker tanpa upload ulang (broker reset = kembali ke secrets.h)"));
  Serial.println(F("  log <on|off>           tampilkan atau sembunyikan baris telemetri [T]"));
#if PRATINJAU_SKOR
  Serial.println(F("  zone <VAULT|PREPARASI|TRANSIT|ATM>  zona (pengganti pc/ctx/zone)"));
  Serial.println(F("  freeze <on|off>        jendela beku (pengganti pc/ctx/freeze)"));
  Serial.println(F("  trip                   mulai trip baru (reset pratinjau skor)"));
#endif
  Serial.println(F("  reboot                 restart ESP32"));
}

void cetakStatus() {
  Serial.printf("--- status %s | id %s | mode %s\n", FW_VERSI, DEVICE_ID, mode == MODE_LIVE ? "LIVE" : "ARMED");
#if PRATINJAU_SKOR
  Serial.printf("zona %s | beku %s\n", ZONA_NAMA[zona], freezeOn ? "ya" : "tidak");
#endif
  Serial.printf("tutup %s (reed %s, cahaya %.1f lx, BH1750 0x%02X %s) | tamper %s\n", lidOpen ? "TERBUKA" : "tertutup",
                dReed.stable ? "terbuka" : "tertutup", lux, bhAddr, luxOk ? "ok" : "GAGAL", dTamper.stable ? "TERBUKA" : "tertekan");
  if (hxCal == 0.0f) {
    Serial.printf("berat BELUM DIKALIBRASI (raw %ld, tare %ld): kosongkan wadah > tare > beban acuan > cal <gram>\n",
                  hxRawLast, hxTare);
  } else {
    Serial.printf("berat %.1f g (raw %ld, tare %ld, cal %.3f count/g) | seal %s, baseline %.1f g, noise %.2f g\n",
                  isnan(grams) ? 0.0f : grams, hxRawLast, hxTare, hxCal, sealed ? "ya" : "belum", baselineG, noiseG);
  }
  Serial.printf("akselerasi %.2f %.2f %.2f g (|a| %.2f) MPU6050 0x%02X %s", ax, ay, az, amag, mpuAddr, mpuOk ? "ok" : "GAGAL");
#if HAS_BATTERY_SENSE
  Serial.printf(" | baterai %lu mV\n", (unsigned long)batMv);
#else
  Serial.println(" | baterai tidak diukur (USB)");
#endif
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("Wi-Fi ok \"%s\", IP %s, RSSI %d dBm", WIFI_SSID, WiFi.localIP().toString().c_str(), (int)WiFi.RSSI());
  } else {
    uint16_t r = wifiAlasan;
    Serial.printf("Wi-Fi PUTUS \"%s\" (alasan terakhir %u %s)", WIFI_SSID, (unsigned)r,
                  r ? WiFi.disconnectReasonName((wifi_err_reason_t)r) : "-");
  }
  Serial.printf(" | MQTT %s %s, user %s, client %s\n", mqttTersambung ? "ok" : "PUTUS", mqttUri, MQTT_USER ? MQTT_USER : "(tanpa login)",
                clientId);
  Serial.printf("antrian event %u (dibuang %lu) | seq %lu | topik %s/%s/...\n", (unsigned)evqCount, (unsigned long)evqDibuang,
                (unsigned long)evSeq, TOPIC_ROOT, DEVICE_ID);
#if PRATINJAU_SKOR
  cetakSkor("status");
#endif
}

void setZona(const char *z) {
  for (uint8_t i = 0; i < 4; i++) {
    if (strcasecmp(z, ZONA_NAMA[i]) == 0) {
      zona = (Zona)i;
      Serial.printf("[INFO] zona = %s\n", ZONA_NAMA[zona]);
      return;
    }
  }
  Serial.printf("[INFO] zona tidak dikenal: %s\n", z);
}

// Simpan alamat broker baru di NVS lalu restart (dipakai saat IP laptop berubah).
void setBroker(String u) {
  u.trim();
  if (!u.startsWith("mqtt://") || u.length() < 12 || u.length() >= sizeof(mqttUri)) {
    Serial.println("Format: broker mqtt://<IP laptop>:1883, contoh: broker mqtt://192.168.1.10:1883");
    return;
  }
  prefs.putString("uri", u);
  Serial.printf("[OK] broker = %s (tersimpan di NVS), restart...\n", u.c_str());
  delay(200);
  ESP.restart();
}

void setMode(Mode m) {
  mode = m;
  prefs.putUChar("mode", (uint8_t)m);
  Serial.printf("[OK] mode %s\n", m == MODE_LIVE ? "LIVE (Wi-Fi terus menyala, telemetri 2 s)"
                                                 : "ARMED (tidur, bangun karena tutup/tamper/gerakan/timer 5 menit)");
  if (m == MODE_ARMED) {
    Serial.println(F("     Selama tidur Serial Monitor tidak menerima ketikan. Kembali ke Live: tekan tombol EN lalu ketik"));
    Serial.println(F("     mode live dalam 30 s, atau kirim mode live dari dashboard (diterima saat probe bangun berikutnya)."));
    bootDingin = false;   // diminta tidur sekarang: tanpa jendela 30 s
  }
  bangunSejak = millis();
}

// dariMqtt = true membatasi perintah ke daftar di desain: tare, seal, mode live/armed, reboot
void jalankanPerintah(String cmd, bool dariMqtt) {
  cmd.trim();
  String lc = cmd;
  lc.toLowerCase();
  if (lc.length() == 0) return;
  aktivitasTerakhirMs = millis();
  if (lc == "tare") perintahTare();
  else if (lc == "seal") perintahSeal();
  else if (lc == "mode live") setMode(MODE_LIVE);
  else if (lc == "mode armed") setMode(MODE_ARMED);
  else if (lc == "reboot") { Serial.println("[OK] restart..."); delay(200); ESP.restart(); }
  else if (dariMqtt) Serial.printf("[MQTT] perintah tidak dikenal: %s\n", cmd.c_str());
  else if (lc == "help" || lc == "?") cetakBantuan();
  else if (lc == "status") cetakStatus();
  else if (lc.startsWith("cal ")) perintahCal(lc.substring(4).toFloat());
  else if (lc == "i2c") pindaiI2C();
  else if (lc == "broker") Serial.printf("broker %s (%s)\n", mqttUri, uriDariNvs ? "diset dengan perintah broker" : "dari secrets.h");
  else if (lc == "broker reset") { prefs.remove("uri"); Serial.println("[OK] broker kembali ke secrets.h, restart..."); delay(200); ESP.restart(); }
  else if (lc.startsWith("broker ")) setBroker(cmd.substring(7));
  else if (lc == "log on") logTelemetri = true;
  else if (lc == "log off") logTelemetri = false;
#if PRATINJAU_SKOR
  else if (lc.startsWith("zone ")) setZona(cmd.substring(5).c_str());
  else if (lc == "freeze on") { freezeOn = true; Serial.println("[INFO] jendela beku AKTIF"); }
  else if (lc == "freeze off") { freezeOn = false; Serial.println("[INFO] jendela beku nonaktif"); }
  else if (lc == "trip") { kodeTrip = 0; c5Jumlah = 0; cetakSkor("trip baru"); }
#endif
  else Serial.printf("Perintah tidak dikenal: %s (ketik help)\n", cmd.c_str());
}

void bacaSerial() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (serialBuf.length()) {
        String s = serialBuf;
        serialBuf = "";
        Serial.printf("> %s\n", s.c_str());
        jalankanPerintah(s, false);
      }
    } else if (serialBuf.length() < 120) {
      serialBuf += c;
    }
  }
}

// ============================ 15. MQTT (esp-mqtt) ============================
void mqttHandler(void *arg, esp_event_base_t base, int32_t id, void *data) {
  (void)arg;
  (void)base;
  esp_mqtt_event_handle_t ev = (esp_mqtt_event_handle_t)data;
  switch ((esp_mqtt_event_id_t)id) {
    case MQTT_EVENT_CONNECTED:
      mqttTersambung = true;
      esp_mqtt_client_publish(ev->client, tStatus, "online", 0, 1, 1);
      esp_mqtt_client_subscribe(ev->client, tCmd, 1);
#if PRATINJAU_SKOR
      // Zona dan jendela beku dipakai server untuk skor; probe membacanya hanya untuk pratinjau demo.
      esp_mqtt_client_subscribe(ev->client, tZona, 1);
      esp_mqtt_client_subscribe(ev->client, tFreeze, 1);
#endif
      break;
    case MQTT_EVENT_DISCONNECTED:
      mqttTersambung = false;
      break;
    case MQTT_EVENT_PUBLISHED:
      ackRing[ackTulis & 7] = ev->msg_id;
      ackTulis = (uint8_t)(ackTulis + 1);
      break;
    case MQTT_EVENT_ERROR:   // dicatat saja; loop() mencetak penjelasannya
      if (ev->error_handle) {
        mqttErrTipe = (int)ev->error_handle->error_type;
        mqttErrRc = (int)ev->error_handle->connect_return_code;
        mqttErrErrno = (int)ev->error_handle->esp_transport_sock_errno;
        mqttErrTls = (int32_t)ev->error_handle->esp_tls_last_esp_err;
        mqttErrN = mqttErrN + 1;
      }
      break;
    case MQTT_EVENT_DATA:
      if (ev->current_data_offset == 0 && inbox) {
        InMsg m;
        int tl = ev->topic_len < 63 ? ev->topic_len : 63;
        int dl = ev->data_len < 63 ? ev->data_len : 63;
        memcpy(m.topic, ev->topic, tl);
        m.topic[tl] = 0;
        memcpy(m.data, ev->data, dl);
        m.data[dl] = 0;
        xQueueSend(inbox, &m, 0);
      }
      break;
    default:
      break;
  }
}

void mqttMulai() {
#if MQTT_AKTIF
  if (mqtt) {
    if (!mqttBerjalan) {
      esp_mqtt_client_start(mqtt);
      mqttBerjalan = true;
    }
    return;
  }
  esp_mqtt_client_config_t cfg = {};
#if ESP_IDF_VERSION_MAJOR >= 5
  cfg.broker.address.uri = mqttUri;
  cfg.credentials.client_id = clientId;
  cfg.credentials.username = MQTT_USER;
  cfg.credentials.authentication.password = MQTT_PASS;
  cfg.session.last_will.topic = tStatus;
  cfg.session.last_will.msg = "offline";
  cfg.session.last_will.qos = 1;
  cfg.session.last_will.retain = 1;
  cfg.session.keepalive = 30;
  cfg.session.disable_clean_session = true;   // sesi persisten: perintah QoS 1 ditahan broker saat probe tidur
#else
  cfg.uri = mqttUri;
  cfg.client_id = clientId;
  cfg.username = MQTT_USER;
  cfg.password = MQTT_PASS;
  cfg.lwt_topic = tStatus;
  cfg.lwt_msg = "offline";
  cfg.lwt_qos = 1;
  cfg.lwt_retain = 1;
  cfg.keepalive = 30;
  cfg.disable_clean_session = 1;
#endif
  mqtt = esp_mqtt_client_init(&cfg);
  if (!mqtt) {
    Serial.println("[NET] gagal membuat klien MQTT");
    return;
  }
  esp_mqtt_client_register_event(mqtt, MQTT_EVENT_ANY, mqttHandler, NULL);
  esp_mqtt_client_start(mqtt);
  mqttBerjalan = true;
#endif
}

// Dipanggil task event Wi-Fi (bukan loop): hanya mencatat alasan terputus.
void wifiEvent(arduino_event_id_t e, arduino_event_info_t info) {
  if (e == ARDUINO_EVENT_WIFI_STA_DISCONNECTED) {
    wifiAlasan = (uint16_t)info.wifi_sta_disconnected.reason;
    wifiPutusN = wifiPutusN + 1;
    wifiPutusMs = millis();
  }
}

void wifiStart() {
#if MQTT_AKTIF
  static bool eventTerdaftar = false;
  if (!eventTerdaftar) {
    WiFi.onEvent(wifiEvent);
    eventTerdaftar = true;
  }
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS, WIFI_CHANNEL);
  wifiMulai = true;
  wifiMulaiMs = wifiInfoMs = wifiCobaMs = millis();
  wifiPutusN = 0;
  mqttTungguMs = millis();
  Serial.printf("[NET] menghubungkan Wi-Fi \"%s\"...\n", WIFI_SSID);
#endif
}

void wifiStop() {
#if MQTT_AKTIF
  if (mqtt && mqttBerjalan) {
    esp_mqtt_client_stop(mqtt);
    mqttBerjalan = false;
  }
  mqttTersambung = false;
  mqttTadi = false;      // agar tidak tercetak "MQTT terputus" setelah bangun
  WiFi.disconnect(true);
  WiFi.mode(WIFI_OFF);   // wajib mematikan Wi-Fi sebelum deep sleep
  wifiMulai = false;
  wifiTadi = false;
  inflightId = -1;
#endif
}

void kirimTertunda(uint32_t now) {
  if (inflightId >= 0) {
    if (ackDiterima(inflightId)) {      // PUBACK diterima: hapus dari antrian
      evqHead = (evqHead + 1) % EVQ_LEN;
      evqCount--;
      inflightId = -1;
    } else if (now - inflightSejak > 10000) {
      inflightId = -1;                  // kirim ulang; server menolak seq ganda
    } else {
      return;
    }
  }
  if (evqCount == 0) return;
  char js[200];
  eventJson(evq[evqHead], js, sizeof js);
  int id = esp_mqtt_client_publish(mqtt, tEvent, js, 0, 1, 0);
  if (id > 0) {
    inflightId = id;
    inflightSejak = now;
  }
}

void kirimTelemetri() {
  char g[16], js[320];
  if (isnan(grams)) strcpy(g, "null");
  else snprintf(g, sizeof g, "%.1f", grams);
  snprintf(js, sizeof js,
           "{\"seq\":%lu,\"lux\":%.1f,\"g\":%s,\"ax\":%.3f,\"ay\":%.3f,\"az\":%.3f,\"lid\":%d,\"reed\":%d,"
           "\"tamper\":%d,\"bat\":%lu,\"rssi\":%d,\"up\":%lu,\"mode\":\"%s\",\"sealed\":%d,\"cal\":%d}",
           (unsigned long)++telSeq, lux, g, ax, ay, az, lidOpen ? 1 : 0, dReed.stable ? 1 : 0,
           dTamper.stable ? 1 : 0, (unsigned long)batMv, WiFi.status() == WL_CONNECTED ? (int)WiFi.RSSI() : 0,
           (unsigned long)uptimeS(), mode == MODE_LIVE ? "live" : "armed", sealed ? 1 : 0, hxCal != 0.0f ? 1 : 0);
#if MQTT_AKTIF
  if (mqtt && mqttTersambung) esp_mqtt_client_publish(mqtt, tTelemetri, js, 0, 0, 0);
#endif
  if (logTelemetri) {
    char berat[40], daya[24];
    if (hxCal == 0.0f) snprintf(berat, sizeof berat, "belum cal (raw %ld)", hxRawLast);
    else if (isnan(grams)) strcpy(berat, "- (HX711 tidak terbaca)");
    else snprintf(berat, sizeof berat, "%s g", g);
#if HAS_BATTERY_SENSE
    snprintf(daya, sizeof daya, "bat %lu mV", (unsigned long)batMv);
#else
    strcpy(daya, "USB");
#endif
    Serial.printf("[T] lux %.1f | berat %s | |a| %.2f g | tutup %s | tamper %s | %s | %s\n", lux, berat, amag,
                  lidOpen ? "TERBUKA" : "tertutup", dTamper.stable ? "TERBUKA" : "ok", daya,
                  mqttTersambung ? "MQTT ok" : "MQTT putus");
  }
}

void prosesInbox() {
  InMsg m;
  while (inbox && xQueueReceive(inbox, &m, 0) == pdTRUE) {
    if (strcmp(m.topic, tCmd) == 0) {
      Serial.printf("[MQTT] perintah: %s\n", m.data);
      jalankanPerintah(String(m.data), true);
    } else if (strcmp(m.topic, tZona) == 0) {
      setZona(m.data);
    } else if (strcmp(m.topic, tFreeze) == 0) {
      freezeOn = (strcasecmp(m.data, "true") == 0 || strcmp(m.data, "1") == 0);
      Serial.printf("[INFO] jendela beku %s (dari MQTT)\n", freezeOn ? "AKTIF" : "nonaktif");
    }
  }
}

// Jelaskan error MQTT terakhir dalam bahasa Indonesia (dipanggil dari loop, dibatasi tiap 5 s).
void cetakErrorMqtt() {
  int tipe = mqttErrTipe, rc = mqttErrRc, en = mqttErrErrno;
  esp_err_t tls = (esp_err_t)mqttErrTls;
  if (tipe == MQTT_ERROR_TYPE_CONNECTION_REFUSED) {
    Serial.printf("[NET] broker %s MENOLAK koneksi (kode CONNACK %d)", mqttUri, rc);
    if (rc == 4 || rc == 5) {
      Serial.println(" -> login ditolak: cek SECRET_MQTT_USER/PASS sama dengan akun di mosquitto_passwd, "
                     "dan Mosquitto sudah di-restart setelah file password diubah.");
    } else if (rc == 2) {
      Serial.println(" -> client ID ditolak broker.");
    } else {
      Serial.println(".");
    }
    return;
  }
  if (tipe == MQTT_ERROR_TYPE_TCP_TRANSPORT) {
    const char *nama = esp_err_to_name(tls);
    if (en) Serial.printf("[NET] tidak bisa membuka koneksi ke %s (esp-tls %s, errno %d %s)", mqttUri, nama, en, strerror(en));
    else Serial.printf("[NET] tidak bisa membuka koneksi ke %s (esp-tls %s)", mqttUri, nama);
    if (en == ECONNREFUSED || en == ECONNRESET) {
      Serial.println(" -> laptop menjawab tetapi port ditolak: Mosquitto belum jalan, port salah, atau Mosquitto hanya "
                     "mendengar localhost (perlu 'listener 1883' di mosquitto.conf).");
    } else if (strstr(nama, "RESOLVE") != nullptr) {
      Serial.println(" -> nama host tidak dikenal: pakai alamat IP laptop, contoh mqtt://192.168.1.10:1883.");
    } else {
      Serial.println(" -> laptop tidak menjawab: cek IP laptop (ipconfig), ESP32 dan laptop di Wi-Fi yang sama, "
                     "firewall Windows mengizinkan port 1883, hotspot tidak memakai isolasi klien.");
    }
    return;
  }
  Serial.printf("[NET] error MQTT tipe %d (errno %d)\n", tipe, en);
}

void tugasJaringan(uint32_t now) {
#if MQTT_AKTIF
  if (!wifiMulai) return;
  bool up = WiFi.status() == WL_CONNECTED;
  if (up && !wifiTadi) {
    Serial.printf("[NET] Wi-Fi tersambung, IP %s, RSSI %d dBm. Menghubungi broker %s ...\n",
                  WiFi.localIP().toString().c_str(), (int)WiFi.RSSI(), mqttUri);
    mqttTungguMs = now;
    mqttMulai();
  } else if (!up && wifiTadi) {
    Serial.println("[NET] Wi-Fi terputus, mencoba lagi...");
    wifiMulaiMs = wifiInfoMs = now;
  }
  wifiTadi = up;
  if (!up) {
    if (now - wifiInfoMs >= 10000) {   // laporan tiap 10 s selama belum tersambung
      wifiInfoMs = now;
      uint16_t r = wifiAlasan;
      unsigned long dtk = (unsigned long)((now - wifiMulaiMs) / 1000);
      if (wifiPutusN == 0) {
        Serial.printf("[NET] Wi-Fi \"%s\" belum tersambung (%lu s)...\n", WIFI_SSID, dtk);
      } else {
        Serial.printf("[NET] Wi-Fi \"%s\" gagal (%lu s): alasan %u %s -> %s\n", WIFI_SSID, dtk, (unsigned)r,
                      WiFi.disconnectReasonName((wifi_err_reason_t)r), saranWifi(r));
      }
    }
    // Core Arduino mengulang sendiri untuk sebagian besar alasan. Bila tidak ada percobaan
    // (tidak ada event putus) selama 10 s, minta sambung ulang paling sering tiap 15 s.
    if ((int32_t)(now - wifiPutusMs) > 10000 && now - wifiCobaMs > 15000) {
      wifiCobaMs = now;
      WiFi.reconnect();
    }
    mqttErrDicetak = mqttErrN;   // error MQTT saat Wi-Fi putus tidak informatif
    mqttTungguMs = now;
  } else if (!mqttTersambung) {
    if (mqttErrN != mqttErrDicetak && now - mqttErrCetakMs >= 5000) {
      mqttErrDicetak = mqttErrN;
      mqttErrCetakMs = now;
      mqttTungguMs = now;
      cetakErrorMqtt();
    } else if (now - mqttTungguMs >= 15000) {
      mqttTungguMs = now;
      Serial.printf("[NET] masih menunggu broker %s ...\n", mqttUri);
    }
  }
  if (mqttTersambung != mqttTadi) {
    mqttTadi = mqttTersambung;
    Serial.printf("[NET] MQTT %s (%s)\n", mqttTadi ? "tersambung" : "terputus", mqttUri);
    if (!mqttTadi) inflightId = -1;
  }
  if (mqttTersambung) kirimTertunda(now);
#else
  (void)now;
#endif
}

// ============================ 16. TIDUR (MODE ARMED) ============================
uint64_t maskBangun() {
  uint64_t mask = 0;
  // ext1 ANY_HIGH: pin yang sudah HIGH tidak dimasukkan agar probe tidak langsung bangun lagi
  if (digitalRead(PIN_REED) == LOW) mask |= (1ULL << PIN_REED);
  if (digitalRead(PIN_TAMPER) == LOW) mask |= (1ULL << PIN_TAMPER);
  if (mpuOk) mpuHapusInt();
  if (digitalRead(PIN_MPU_INT) == LOW) mask |= (1ULL << PIN_MPU_INT);
  return mask;
}

void masukTidur() {
  uint64_t mask = maskBangun();
  rtcLidOpen = lidOpen;
  rtcReedOpen = dReed.stable;
  rtcTamperOpen = dTamper.stable;
#if MQTT_AKTIF
  if (mqtt && mqttTersambung) {
    int id = esp_mqtt_client_publish(mqtt, tStatus, "sleeping", 0, 1, 1);
    uint32_t t0 = millis();
    while (id > 0 && !ackDiterima(id) && millis() - t0 < 1500) delay(10);
  }
#endif
  wifiStop();
  Serial.printf("[TIDUR] mask ext1 0x%08lx, timer %lu s\n", (unsigned long)mask, (unsigned long)HEARTBEAT_S);   // pin <= 27, muat 32 bit
  scale.power_down();                              // SCK HIGH = HX711 power-down
  rtc_gpio_hold_en((gpio_num_t)PIN_HX_SCK);        // tahan HIGH selama deep sleep
  bh1750PowerDown();
  i2cTulis(mpuAddr, 0x6B, 0x00);                   // clock internal
  i2cTulis(mpuAddr, 0x6C, 0x07);                   // gyro standby, akselerometer tetap untuk motion interrupt
  digitalWrite(PIN_LED, LOW);
  esp_sleep_enable_timer_wakeup((uint64_t)HEARTBEAT_S * 1000000ULL);
  if (mask) esp_sleep_enable_ext1_wakeup(mask, ESP_EXT1_WAKEUP_ANY_HIGH);
  Serial.flush();
  esp_deep_sleep_start();
}

void tugasArmed(uint32_t now) {
  if (mode != MODE_ARMED) return;
#if MQTT_AKTIF
  bool batasHabis = now - bangunSejak > MAKS_BANGUN_MS;
  if (mqttTersambung && !heartbeatTerkirim && now - bangunSejak > 1500) {
    kirimTelemetri();   // heartbeat sekali per bangun
    heartbeatTerkirim = true;
  }
  bool selesai = (evqCount == 0 && heartbeatTerkirim) || batasHabis;
#else
  bool selesai = true;
#endif
  bool tenang = now - aktivitasTerakhirMs >= DIAM_MS;
  bool jendelaBoot = bootDingin && now - bangunSejak < JENDELA_BOOT_ARMED_MS;
  if (now - bangunSejak >= MIN_BANGUN_MS && selesai && tenang && !jendelaBoot) masukTidur();
}

// ============================ 17. SETUP DAN LOOP ============================
// Sebab bangun dari deep sleep. IDF 6 (core 4.x) menandai esp_sleep_get_wakeup_cause() usang dan
// menggantinya dengan bitmap esp_sleep_get_wakeup_causes(); EXT1 didahulukan seperti perilaku lama.
esp_sleep_wakeup_cause_t sebabBangun() {
#if ESP_IDF_VERSION_MAJOR >= 6
  uint32_t m = esp_sleep_get_wakeup_causes();
  if (m & (1UL << ESP_SLEEP_WAKEUP_EXT1)) return ESP_SLEEP_WAKEUP_EXT1;
  if (m & (1UL << ESP_SLEEP_WAKEUP_TIMER)) return ESP_SLEEP_WAKEUP_TIMER;
  return ESP_SLEEP_WAKEUP_UNDEFINED;
#else
  return esp_sleep_get_wakeup_cause();
#endif
}

// Peringatan untuk kesalahan konfigurasi yang sering terjadi (dicetak saat boot).
void cekKonfigurasi() {
  if (strncmp(WIFI_SSID, "ISI_", 4) == 0 || strncmp(WIFI_PASS, "ISI_", 4) == 0)
    Serial.println(F("[PERINGATAN] secrets.h masih berisi contoh: isi SECRET_WIFI_SSID dan SECRET_WIFI_PASS."));
  if (MQTT_PASS && strncmp(MQTT_PASS, "ISI_", 4) == 0)
    Serial.println(F("[PERINGATAN] SECRET_MQTT_PASS masih contoh."));
  if (strstr(mqttUri, "ISI_") != nullptr)
    Serial.printf("[PERINGATAN] alamat broker %s masih contoh: isi IP laptop, atau ketik broker mqtt://<IP>:1883\n", mqttUri);
  if (strncmp(mqttUri, "mqtt://", 7) != 0)
    Serial.printf("[PERINGATAN] alamat broker %s harus diawali mqtt://\n", mqttUri);
  if (strstr(mqttUri, "localhost") != nullptr || strstr(mqttUri, "127.0.0.1") != nullptr)
    Serial.println(F("[PERINGATAN] localhost di ESP32 berarti ESP32 itu sendiri: pakai IP laptop yang menjalankan Mosquitto."));
  if (MQTT_USER && strcmp(MQTT_USER, DEVICE_ID) != 0)
    Serial.printf("[INFO] user MQTT \"%s\" berbeda dengan DEVICE_ID \"%s\": contoh ACL di README (pola pc/%%u/...) "
                  "tidak akan mengizinkan topik probe ini.\n", MQTT_USER, DEVICE_ID);
}

void setup() {
  Serial.begin(115200);
  delay(100);
  esp_sleep_wakeup_cause_t sebab = sebabBangun();
  bool dariTidur = rtcValid && (sebab == ESP_SLEEP_WAKEUP_EXT1 || sebab == ESP_SLEEP_WAKEUP_TIMER);
  bootDingin = !dariTidur;
  if (!dariTidur) {
    bootEpochUs = nowUs();
    evqHead = 0;
    evqCount = 0;
    telSeq = 0;
    rtcValid = true;
  }
  rtc_gpio_hold_dis((gpio_num_t)PIN_HX_SCK);
  if (sebab == ESP_SLEEP_WAKEUP_EXT1) {
    rtc_gpio_deinit((gpio_num_t)PIN_REED);
    rtc_gpio_deinit((gpio_num_t)PIN_TAMPER);
    rtc_gpio_deinit((gpio_num_t)PIN_MPU_INT);
  }
  pinMode(PIN_REED, INPUT);         // pull-up eksternal R1
  pinMode(PIN_TAMPER, INPUT);       // pull-up eksternal R2
  pinMode(PIN_MPU_INT, INPUT_PULLDOWN);
  pinMode(PIN_LED, OUTPUT);
  digitalWrite(PIN_LED, LOW);

  prefs.begin("pc", false);
  evSeq = prefs.getUInt("seq", 0);
  hxCal = prefs.getFloat("cal", HX_CAL_DEFAULT);
  hxTare = prefs.getLong("tare", 0);
  sealed = prefs.getBool("sealed", false);
  baselineG = prefs.getFloat("base", 0.0f);
  noiseG = prefs.getFloat("noise", 0.0f);
  mode = (Mode)prefs.getUChar("mode", MODE_LIVE);
  String uriNvs = prefs.getString("uri", "");
  uriDariNvs = uriNvs.length() > 0;
  strlcpy(mqttUri, uriDariNvs ? uriNvs.c_str() : MQTT_URI_BAWAAN, sizeof mqttUri);

  Serial.println();
  Serial.printf("=== PhantomCassette probe %s - alat fisik ===\n", FW_VERSI);
  Wire.begin(PIN_SDA, PIN_SCL, 400000);
  if (!dariTidur) pindaiI2C();
  mpuOk = mpuBegin();
  luxOk = bh1750Begin();
  scale.begin(PIN_HX_DT, PIN_HX_SCK);
  scale.power_up();

  uint32_t now = millis();
  bool reedSkrg = digitalRead(PIN_REED) == HIGH;
  bool tamperSkrg = digitalRead(PIN_TAMPER) == HIGH;
  // Setelah bangun dari tidur, mulai dari status terakhir yang dilaporkan sehingga
  // perubahan selama tidur menjadi event. Setelah boot dingin, mulai dari kondisi sekarang.
  dReed.stable = dariTidur ? rtcReedOpen : reedSkrg;
  dReed.last = reedSkrg;
  dReed.since = now;
  dTamper.stable = dariTidur ? rtcTamperOpen : tamperSkrg;
  dTamper.last = tamperSkrg;
  dTamper.since = now;
  lidOpen = dariTidur ? rtcLidOpen : dReed.stable;

  snprintf(tStatus, sizeof tStatus, "%s/%s/status", TOPIC_ROOT, DEVICE_ID);
  snprintf(tTelemetri, sizeof tTelemetri, "%s/%s/telemetry", TOPIC_ROOT, DEVICE_ID);
  snprintf(tEvent, sizeof tEvent, "%s/%s/event", TOPIC_ROOT, DEVICE_ID);
  snprintf(tCmd, sizeof tCmd, "%s/%s/cmd", TOPIC_ROOT, DEVICE_ID);
  snprintf(tZona, sizeof tZona, "%s/ctx/zone", TOPIC_ROOT);
  snprintf(tFreeze, sizeof tFreeze, "%s/ctx/freeze", TOPIC_ROOT);
  uint64_t mac = ESP.getEfuseMac();   // client ID tetap per papan: sesi MQTT persisten bisa dilanjutkan
  snprintf(clientId, sizeof clientId, "pc-%s-%06lx", DEVICE_ID, (unsigned long)((mac >> 24) & 0xFFFFFF));
  inbox = xQueueCreate(8, sizeof(InMsg));

  // HX711 10 SPS butuh sekitar 400 ms setelah power-up untuk data pertama (datasheet: settling time)
  const char *hxStatus = dariTidur ? "-" : (scale.wait_ready_timeout(1000) ? "ok" : "TIDAK SIAP (cek DT GPIO19, SCK GPIO4, VCC, GND)");
  Serial.printf("id %s | mode %s | seq terakhir %lu | MPU6050 %s | BH1750 %s | HX711 %s\n", DEVICE_ID,
                mode == MODE_LIVE ? "LIVE" : "ARMED (ketik: mode live)", (unsigned long)evSeq,
                mpuOk ? "ok" : "TIDAK TERDETEKSI", luxOk ? "ok" : "TIDAK TERDETEKSI", hxStatus);
  Serial.printf("broker %s (%s) | user MQTT %s | client ID %s\n", mqttUri, uriDariNvs ? "dari perintah broker" : "dari secrets.h",
                MQTT_USER ? MQTT_USER : "(tanpa login)", clientId);
  if (hxCal == 0.0f) Serial.println(F("[PERINGATAN] timbangan belum dikalibrasi: kosongkan wadah > tare > beban acuan > cal <gram>"));
  if (!luxOk) Serial.println(F("[PERINGATAN] BH1750 tidak menjawab di 0x23/0x5C: cek SDA/SCL/VCC/GND. Tutup hanya dideteksi reed."));
  if (!mpuOk) Serial.println(F("[PERINGATAN] MPU6050 tidak menjawab di 0x68/0x69: cek SDA/SCL/VCC/GND."));
  cekKonfigurasi();
  if (mode == MODE_ARMED && bootDingin) {
    Serial.printf("[INFO] mode ARMED: probe mulai tidur %lu s lagi. Ketik mode live untuk tetap menyala.\n",
                  (unsigned long)(JENDELA_BOOT_ARMED_MS / 1000));
  }
  if (dariTidur) {
    if (sebab == ESP_SLEEP_WAKEUP_EXT1) {
      Serial.printf("[BANGUN] ext1, pin 0x%08lx\n", (unsigned long)esp_sleep_get_ext1_wakeup_status());
    } else {
      Serial.println(F("[BANGUN] timer heartbeat"));
    }
  } else {
    cetakBantuan();
  }
  bangunSejak = millis();
  aktivitasTerakhirMs = millis();
  wifiStart();
}

void loop() {
  uint32_t now = millis();
  bacaSerial();
  prosesInbox();

  if (now - lastLuxMs >= 100) {
    lastLuxMs = now;
    sampleCahaya(now);
  }
  sampleBerat(now);
  if (now - lastMpuMs >= 20) {
    lastMpuMs = now;
    evalGerak(now);
  }
  if (now - lastBatMs >= 2000) {
    lastBatMs = now;
    sampleBaterai();
  }
  evalTutupDanTamper(now);
  evalBerat(now);

  tugasJaringan(now);
  if (mode == MODE_LIVE && now - lastTelemetriMs >= TELEMETRI_MS) {
    lastTelemetriMs = now;
    kirimTelemetri();
  }
#if DEBUG_LED
  bool nyala = (mode == MODE_LIVE) && (lidOpen || (int32_t)(ledKedipSampai - now) > 0);   // mati di mode decoy
  digitalWrite(PIN_LED, nyala ? HIGH : LOW);
#endif
  tugasArmed(now);
  delay(5);
}
