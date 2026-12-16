// Scenario tests for phantomcassette_probe.ino (firmware alat fisik hw-v1.0) on the host (own code).
// One scenario per process. Diturunkan dari uji-host paket Wokwi; skenario emulasi tidur Wokwi (armed) diganti
// skenario tidur asli (hw), dan ditambah skenario diagnosis jaringan, perintah broker, alamat I2C alternatif.
#include "world.h"
#include <cstdio>
#include <cstring>
#include <cstdlib>
#include <string>
#include <vector>
#include <set>
#include <algorithm>
#include <cmath>
#include <cerrno>

#ifndef PRATINJAU_SKOR
#define PRATINJAU_SKOR 0
#endif
#ifndef HAS_BATTERY_SENSE
#define HAS_BATTERY_SENSE 0
#endif

void setup();
void loop();
std::string mock_wifi_ssid();
int mock_wifi_channel();

using namespace world;
static const int L = 0, H = 1;
static int g_fail = 0, g_pass = 0;

#define CHECK(cond, ...)                                       \
  do {                                                         \
    bool ok_ = (cond);                                         \
    if (ok_) g_pass++; else g_fail++;                          \
    printf("  %s  ", ok_ ? "PASS" : "FAIL");                   \
    printf(__VA_ARGS__);                                       \
    printf("\n");                                              \
  } while (0)

static void run_ms(uint64_t ms) {
  uint64_t end = now_ms + ms;
  while (now_ms < end) loop();
}
static void cmd(const char *s) { serial_input(s); run_ms(80); }
static size_t mark() { return serial_lines.size(); }
static size_t pmark() { return published.size(); }

static std::vector<std::string> lines_with(const std::string &needle, size_t from = 0) {
  std::vector<std::string> r;
  for (size_t i = from; i < serial_lines.size(); i++)
    if (serial_lines[i].second.find(needle) != std::string::npos) r.push_back(serial_lines[i].second);
  return r;
}
static int count_lines(const std::string &needle, size_t from = 0) { return (int)lines_with(needle, from).size(); }
static std::string last_line(const std::string &needle, size_t from = 0) {
  auto v = lines_with(needle, from);
  return v.empty() ? std::string("<tidak ada>") : v.back();
}
static std::vector<std::string> events(size_t from = 0, const char *type = nullptr) {
  std::vector<std::string> r;
  for (auto &l : lines_with("[EVENT] ", from)) {
    size_t a = l.find('{'), b = l.rfind('}');
    std::string js = l.substr(a, b - a + 1);
    if (!type || js.find(std::string("\"type\":\"") + type + "\"") != std::string::npos) r.push_back(js);
  }
  return r;
}
static std::vector<Msg> pubs(const std::string &topic, size_t from = 0) {
  std::vector<Msg> r;
  for (size_t i = from; i < published.size(); i++)
    if (published[i].topic == topic) r.push_back(published[i]);
  return r;
}
static std::string jraw(const std::string &js, const char *key) {
  std::string k = std::string("\"") + key + "\":";
  size_t p = js.find(k);
  if (p == std::string::npos) return "<none>";
  p += k.size();
  size_t e = p;
  if (js[p] == '"') { e = js.find('"', p + 1); return js.substr(p + 1, e - p - 1); }
  while (e < js.size() && js[e] != ',' && js[e] != '}') e++;
  return js.substr(p, e - p);
}
static double jnum(const std::string &js, const char *key) { return atof(jraw(js, key).c_str()); }
static bool led_high_between(uint64_t t0, uint64_t t1) {
  int level = 0;
  for (auto &e : led_log) {
    if (e.first <= t0) level = e.second;
  }
  if (level) return true;
  for (auto &e : led_log)
    if (e.first > t0 && e.first <= t1 && e.second) return true;
  return false;
}
static bool has_log(const std::string &needle) {
  for (auto &l : broker_log) if (l.find(needle) != std::string::npos) return true;
  return false;
}

static void boot() {
  pin_level[25] = L;  // reed tertutup
  pin_level[26] = L;  // tamper tertekan
  pin_level[27] = L;
  lux = 2.0;
  weight_g = 0;
  ax = 0; ay = 0; az = 1.0;
#ifdef MOCK_PRELOAD_CAL
  nvs_set("cal", 0.42);   // timbangan sudah dikalibrasi (faktor sama dengan load cell tiruan)
#endif
  setup();
  run_ms(3000);
}

// ---------------------------------------------------------------------------------- scenarios
static void s_boot() {
  boot();
  CHECK(count_lines("=== PhantomCassette probe hw-v1.0 - alat fisik ===") == 1, "banner tercetak");
  CHECK(count_lines("[I2C] perangkat: 0x23 (BH1750) 0x68 (MPU6050)") == 1, "pindai I2C saat boot: %s", last_line("[I2C]").c_str());
  CHECK(count_lines("MPU6050 ok") == 1, "MPU6050 terdeteksi");
  CHECK(has_log("lwt=pc/probe01/status:offline qos=1 retain=1 keepalive=30 persistent=1"), "Last Will offline QoS1 retained, keepalive 30, sesi persisten");
  auto st = pubs("pc/probe01/status");
  CHECK(!st.empty() && st[0].payload == "online" && st[0].qos == 1 && st[0].retain, "status online QoS1 retained setelah tersambung");
  std::set<std::string> subs(subscriptions.begin(), subscriptions.end());
  CHECK(subs.count("pc/probe01/cmd") == 1, "subscribe pc/probe01/cmd");
#if PRATINJAU_SKOR
  CHECK(subs.count("pc/ctx/zone") && subs.count("pc/ctx/freeze"), "subscribe pc/ctx/zone dan pc/ctx/freeze (pratinjau)");
#else
  CHECK(!subs.count("pc/ctx/zone") && !subs.count("pc/ctx/freeze"), "alat fisik: tidak subscribe konteks (skor di server)");
#endif
  size_t p0 = pmark();
  run_ms(10000);
  auto tel = pubs("pc/probe01/telemetry", p0);
  CHECK(tel.size() >= 4 && tel.size() <= 6, "telemetri tiap 2 s (%zu pesan dalam 10 s)", tel.size());
  if (!tel.empty()) {
    const std::string &js = tel.back().payload;
    printf("        contoh telemetri: %s\n", js.c_str());
    const char *keys[] = {"seq", "lux", "g", "ax", "ay", "az", "lid", "reed", "tamper", "bat", "rssi", "up", "mode", "sealed", "cal"};
    bool all = true;
    for (auto k : keys) all &= jraw(js, k) != "<none>";
    CHECK(all, "telemetri memuat semua field desain (lux, berat, akselerasi, tutup, tamper, baterai, RSSI, uptime, seq)");
    CHECK(tel.back().qos == 0 && !tel.back().retain, "telemetri QoS0 tanpa retain");
    CHECK(fabs(jnum(js, "az") - 1.0) < 0.01 && jnum(js, "lid") == 0 && jnum(js, "tamper") == 0, "akselerasi diam 1 g, tutup tertutup, tamper tertekan");
#if HAS_BATTERY_SENSE
    CHECK(fabs(jnum(js, "bat") - 4130) < 25, "baterai ~4130 mV (%s)", jraw(js, "bat").c_str());
#else
    CHECK(jraw(js, "bat") == "0", "tanpa baterai: bat 0 (dashboard menampilkan USB)");
#endif
    CHECK(fabs(jnum(js, "lux") - 1.7) < 0.1, "lux dari BH1750 ~1,7 lx saat tertutup (resolusi 1 count = 0,83 lx) (%s)", jraw(js, "lux").c_str());
    CHECK(jraw(js, "cal") == "1", "timbangan terkalibrasi: cal 1");
  }
  CHECK(events().empty(), "tidak ada event saat boot normal");
  bool cfg = false;
  for (auto &w : mpu_writes) if (w.first == 0x37 && w.second == 0x20) cfg = true;
  CHECK(cfg && mpu_regs[0x38] == 0x40 && mpu_regs[0x6B] == 0x01, "MPU: INT aktif HIGH push-pull latched, motion interrupt, bangun");
  CHECK(!led_high_between(0, now_ms), "LED mati selama tidak ada event");
}

static void s_reed() {
  boot();
  size_t m = mark(), p = pmark();
  pin_level[25] = H; run_ms(30); pin_level[25] = L; run_ms(500);
  CHECK(events(m).empty(), "pantulan reed 30 ms diabaikan (< 50 ms)");
  pin_level[25] = H; run_ms(200);
  auto ev = events(m, "LID_OPEN");
  CHECK(ev.size() == 1 && jraw(ev[0], "reed") == "1" && jraw(ev[0], "src") == "reed" && jraw(ev[0], "value") == "1", "satu LID_OPEN dari reed: %s", ev.empty() ? "-" : ev[0].c_str());
  uint64_t t = now_ms;
  run_ms(500);
  CHECK(led_high_between(t, now_ms), "LED menyala saat tutup terbuka (mode Live)");
  pin_level[25] = L; run_ms(20); pin_level[25] = H; run_ms(10); pin_level[25] = L; run_ms(300);
  CHECK(events(m, "LID_CLOSE").size() == 1, "satu LID_CLOSE meski ada pantulan saat menutup");
  run_ms(1000);
  auto pe = pubs("pc/probe01/event", p);
  CHECK(pe.size() == 2 && pe[0].qos == 1 && jnum(pe[1].payload, "seq") == jnum(pe[0].payload, "seq") + 1, "2 event terkirim QoS1 dengan seq berurutan");
  // T2: 20 kali buka-tutup
  size_t m2 = mark();
  for (int i = 0; i < 20; i++) { pin_level[25] = H; run_ms(400); pin_level[25] = L; run_ms(400); }
  run_ms(1000);
  CHECK(events(m2, "LID_OPEN").size() == 20 && events(m2, "LID_CLOSE").size() == 20, "uji T2: 20 pasang LID_OPEN/LID_CLOSE tanpa event ganda");
}

static void s_lux() {
  boot();
  size_t m = mark();
  lux = 200; run_ms(300);
  auto ev = events(m, "LID_OPEN");
  CHECK(ev.size() == 1 && jraw(ev[0], "src") == "lux" && jraw(ev[0], "reed") == "0", "LID_OPEN dari cahaya saja: %s", ev.empty() ? "-" : ev[0].c_str());
  if (!ev.empty()) CHECK(fabs(jnum(ev[0], "lux") - 200) < 15, "nilai lux ~200 (%s)", jraw(ev[0], "lux").c_str());
  lux = 18; run_ms(500);
  CHECK(events(m, "LID_CLOSE").empty(), "histeresis: 18 lx tetap dianggap terbuka (tutup < 15 lx)");
  lux = 10; run_ms(400);
  CHECK(events(m, "LID_CLOSE").size() == 1, "10 lx -> LID_CLOSE");
  size_t m2 = mark();
  pin_level[25] = H; lux = 300; run_ms(600);
  pin_level[25] = L; lux = 2; run_ms(600);
  CHECK(events(m2, "LID_OPEN").size() == 1 && events(m2, "LID_CLOSE").size() == 1, "reed + cahaya bersamaan -> hanya satu pasang event");
}

static void s_tamper() {
  boot();
  size_t m = mark();
  pin_level[26] = H; run_ms(30); pin_level[26] = L; run_ms(300);
  CHECK(events(m, "TAMPER").empty(), "pantulan tamper 30 ms diabaikan");
  pin_level[26] = H; run_ms(200);
  auto ev = events(m, "TAMPER");
  CHECK(ev.size() == 1 && jraw(ev[0], "value") == "1", "TAMPER value 1 saat kompartemen dibuka");
#if PRATINJAU_SKOR
  CHECK(last_line("[PRATINJAU SKOR]", m).find("skor 60 (MERAH), kode: C7") != std::string::npos, "pratinjau: C7 -> 60 MERAH | %s", last_line("[PRATINJAU SKOR]", m).c_str());
#endif
  pin_level[26] = L; run_ms(200);
  ev = events(m, "TAMPER");
  CHECK(ev.size() == 2 && jraw(ev[1], "value") == "0", "TAMPER value 0 saat ditutup lagi");
  size_t m2 = mark();
  for (int i = 0; i < 10; i++) { pin_level[26] = H; run_ms(300); pin_level[26] = L; run_ms(300); }
  CHECK(events(m2, "TAMPER").size() == 20, "uji T3: 10 kali buka-tutup -> 10 TAMPER buka (+10 tutup)");
}

static void s_weight() {
  boot();
  weight_g = 1000; run_ms(2000);
  size_t m = mark();
  cmd("seal");
  run_ms(2000);
  CHECK(count_lines("[OK] seal: baseline 1000.0 g, noise 0.00 g, ambang C2 30.0 g", m) == 1, "seal: %s", last_line("seal", m).c_str());
  cmd("zone TRANSIT");
  size_t m1 = mark();
  weight_g = 990; run_ms(6000);
  CHECK(events(m1, "WEIGHT_DELTA").empty(), "selisih 10 g < ambang 30 g -> tidak ada event");
  size_t m2 = mark();
  uint64_t t0 = now_ms;
  weight_g = 950;
  run_ms(1500);
  CHECK(events(m2, "WEIGHT_DELTA").empty(), "belum stabil 2 s -> belum ada event");
  run_ms(3000);
  auto ev = events(m2, "WEIGHT_DELTA");
  CHECK(ev.size() == 1 && jraw(ev[0], "value") == "-50" && jraw(ev[0], "g") == "950" && jraw(ev[0], "base") == "1000", "WEIGHT_DELTA -50 g: %s", ev.empty() ? "-" : ev[0].c_str());
  uint64_t tev = 0;
  for (auto &l : serial_lines) if (l.first >= t0 && l.second.find("WEIGHT_DELTA") != std::string::npos) { tev = l.first; break; }
  printf("        event muncul %.1f s setelah berat berubah\n", (tev - t0) / 1000.0);
#if PRATINJAU_SKOR
  CHECK(last_line("[PRATINJAU SKOR]", m2).find("skor 50 (KUNING), kode: C2") != std::string::npos, "pratinjau: C2 di TRANSIT -> 50 KUNING");
#endif
  weight_g = 1000; run_ms(4000);
  CHECK(count_lines("berat kembali mendekati baseline", m2) == 1, "berat kembali ke baseline terdeteksi");
  // C2 hanya dievaluasi saat diam
  size_t m3 = mark();
  for (int i = 0; i < 40; i++) {  // 4 s bergerak sambil berat berubah
    ax = (i % 2) ? 0.4 : 0.0;
    if (i == 5) weight_g = 900;
    run_ms(100);
  }
  ax = 0;
  uint64_t tstop = now_ms;
  run_ms(1500);
  CHECK(events(m3, "WEIGHT_DELTA").empty(), "selama bergerak dan < 2 s setelahnya tidak ada WEIGHT_DELTA");
  run_ms(2500);
  ev = events(m3, "WEIGHT_DELTA");
  uint64_t tw = 0;
  for (size_t i = m3; i < serial_lines.size(); i++) if (serial_lines[i].second.find("WEIGHT_DELTA") != std::string::npos && serial_lines[i].second.find("[EVENT]") != std::string::npos) { tw = serial_lines[i].first; break; }
  CHECK(ev.size() == 1 && tw >= tstop + 2000, "WEIGHT_DELTA -100 g baru muncul >= 2 s setelah diam (%.1f s)", (tw - tstop) / 1000.0);
  // seal ditolak bila tutup terbuka
  pin_level[25] = H; run_ms(200);
  size_t m4 = mark();
  cmd("seal");
  CHECK(count_lines("[DITOLAK] tutup terbaca TERBUKA (reed terbuka", m4) == 1, "seal ditolak saat tutup terbuka: %s", last_line("[DITOLAK]", m4).c_str());
}

static void s_shock() {
  boot();
  cmd("zone TRANSIT");
  size_t m = mark();
  auto pulses = [](int n, uint64_t gap) {
    for (int i = 0; i < n; i++) { az = 1.9; run_ms(100); az = 1.0; run_ms(gap); }
  };
  pulses(3, 1000);
  run_ms(500);
  auto ev = events(m, "SHOCK");
  CHECK(ev.size() == 1 && jraw(ev[0], "value") == "3" && fabs(jnum(ev[0], "peak_mg") - 1900) < 30, "3 puncak 1,9 g dalam 60 s -> SHOCK: %s", ev.empty() ? "-" : ev[0].c_str());
  CHECK(!events(m, "MOTION").empty(), "guncangan juga tercatat sebagai MOTION");
#if PRATINJAU_SKOR
  CHECK(last_line("[PRATINJAU SKOR]", m).find("skor 15 (HIJAU)") != std::string::npos, "pratinjau: C5 pertama -> 15");
  pulses(3, 1000); run_ms(500);
  CHECK(last_line("[PRATINJAU SKOR]", m).find("skor 30 (KUNING), kode: C5x2") != std::string::npos, "pratinjau: C5 kedua -> 30 KUNING");
  pulses(3, 1000); run_ms(500);
  CHECK(last_line("[PRATINJAU SKOR]", m).find("C5 sudah 2 kali") != std::string::npos, "pratinjau: C5 ketiga tidak menambah skor");
  CHECK(lines_with("[PRATINJAU SKOR]", m).size() >= 3 && last_line("[PRATINJAU SKOR]", m).find("skor 30") != std::string::npos, "skor tetap 30");
  CHECK(count_lines("=> C4", m) == 0, "MOTION tanpa jendela beku tidak menambah skor");
#endif
  size_t m2 = mark();
  pulses(3, 40000);
  run_ms(1000);
  CHECK(events(m2, "SHOCK").empty(), "3 puncak tersebar > 60 s -> tidak ada SHOCK");
}

static void s_freeze() {
  boot();
  cmd("zone TRANSIT");
  cmd("freeze on");
  size_t m = mark();
  ax = 0.5; run_ms(300);
  auto ev = events(m, "MOTION");
  CHECK(ev.size() == 1 && jnum(ev[0], "value") >= 400 && jraw(ev[0], "int") == "0", "MOTION dari perubahan vektor: %s", ev.empty() ? "-" : ev[0].c_str());
#if PRATINJAU_SKOR
  CHECK(last_line("[PRATINJAU SKOR]", m).find("skor 30 (KUNING), kode: C4") != std::string::npos, "pratinjau: gerak saat beku -> C4 30");
#endif
  ax = 0; run_ms(3000);
  CHECK(events(m, "MOTION").size() == 1, "MOTION dibatasi maksimal 1 per 10 s");
  run_ms(8000);
  size_t m2 = mark();
  mpu_raise_int();
  run_ms(100);
  ev = events(m2, "MOTION");
  CHECK(ev.size() == 1 && jraw(ev[0], "int") == "1", "MOTION dari pin INT MPU6050 (int 1)");
  CHECK(pin_level[27] == L, "INT dibersihkan dengan membaca INT_STATUS");
}

static void s_suspicious() {
  boot();
  weight_g = 1000; run_ms(2000);
  cmd("seal"); run_ms(2000);
  cmd("zone TRANSIT");
  size_t m = mark();
  pin_level[25] = H; run_ms(300);
  weight_g = 800; run_ms(4500);
  cmd("freeze on");
  ax = 0.5; run_ms(500);
  ax = 0; run_ms(500);
  cmd("status");
  CHECK(events(m, "LID_OPEN").size() == 1 && events(m, "WEIGHT_DELTA").size() == 1 && events(m, "MOTION").size() >= 1, "uji T11: LID_OPEN, WEIGHT_DELTA dan MOTION terkirim");
#if PRATINJAU_SKOR
  std::string s = last_line("[PRATINJAU SKOR] status", m);
  printf("        %s\n", s.c_str());
  CHECK(s.find("skor 100 (MERAH), kode: C1 C2 C4") != std::string::npos, "uji T11: skor 100 MERAH, kode C1 C2 C4 (140 dibatasi 100)");
#endif
}

static void s_normal() {
  boot();
  cmd("zone VAULT");
  cmd("trip");
  cmd("zone PREPARASI");
  size_t m = mark();
  pin_level[25] = H; lux = 250; run_ms(1000);
  weight_g = 600; run_ms(1000);
  weight_g = 1000; run_ms(1500);
  pin_level[25] = L; lux = 2; run_ms(1000);
  cmd("seal"); run_ms(2000);
  cmd("zone TRANSIT");
  for (int i = 0; i < 20; i++) {  // T12: angkat, bawa, taruh tanpa membuka
    ax = 0.4; weight_g = 1150; run_ms(500);
    ax = 0.0; weight_g = 1000; run_ms(3000);
  }
  cmd("zone ATM");
  cmd("status");
  CHECK(events(m, "LID_OPEN").size() == 1 && events(m, "LID_CLOSE").size() == 1, "buka-tutup hanya di PREPARASI");
  size_t mt = 0;
  for (size_t i = m; i < serial_lines.size(); i++) if (serial_lines[i].second.find("zona = TRANSIT") != std::string::npos) mt = i;
  CHECK(events(mt, "WEIGHT_DELTA").empty() && events(mt, "LID_OPEN").empty(), "uji T12: 20x angkat-bawa-taruh di TRANSIT tanpa C1/C2");
#if PRATINJAU_SKOR
  std::string s = last_line("[PRATINJAU SKOR] status", m);
  printf("        %s\n", s.c_str());
  CHECK(s.find("skor 0 (HIJAU)") != std::string::npos, "uji T10: skenario normal -> skor 0 HIJAU");
#endif
}

static void s_sensorfail() {
  boot();
  size_t m = mark();
  hx_ok = false; run_ms(1500);
  auto ev = events(m, "SENSOR_FAIL");
  CHECK(ev.size() == 1 && jraw(ev[0], "sensor") == "hx711" && jraw(ev[0], "value") == "3", "HX711 gagal 3x -> SENSOR_FAIL hx711: %s", ev.empty() ? "-" : ev[0].c_str());
  run_ms(3000);
  CHECK(events(m, "SENSOR_FAIL").size() == 1, "SENSOR_FAIL hanya sekali selama masih gagal");
  hx_ok = true; run_ms(500);
  CHECK(count_lines("sensor hx711 terbaca lagi", m) == 1, "HX711 pulih tercatat");
  size_t m2 = mark();
  mpu_ok = false; run_ms(200);
  ev = events(m2, "SENSOR_FAIL");
  CHECK(ev.size() == 1 && jraw(ev[0], "sensor") == "mpu6050", "MPU6050 gagal 3x -> SENSOR_FAIL mpu6050");
  mpu_ok = true; run_ms(6000);
  CHECK(count_lines("sensor mpu6050 terbaca lagi", m2) == 1, "MPU6050 diinisialisasi ulang dan pulih");
#if PRATINJAU_SKOR
  CHECK(count_lines("=> C9", m) == 1 && count_lines("C9 sudah tercatat", m) == 1, "pratinjau: C9 dihitung sekali per trip");
#endif
}

static void s_offline() {
  boot();
  size_t m = mark(), p = pmark();
  ap_available = false;
  run_ms(3000);
  CHECK(has_log("CONNECTION LOST") && retained["pc/probe01/status"] == "offline", "uji T8/T9: koneksi putus -> broker mengirim Last Will offline (retained)");
  for (int i = 0; i < 3; i++) { pin_level[25] = H; run_ms(2000); pin_level[25] = L; run_ms(2000); }
  auto local = events(m);
  CHECK(local.size() == 6 && pubs("pc/probe01/event", p).empty(), "6 event tersimpan di antrian selama offline");
  run_ms(45000);
  ap_available = true;
  run_ms(25000);
  auto sent = pubs("pc/probe01/event", p);
  std::vector<long> seqs;
  for (auto &s : sent) seqs.push_back((long)jnum(s.payload, "seq"));
  bool inc = true;
  for (size_t i = 1; i < seqs.size(); i++) inc &= seqs[i] == seqs[i - 1] + 1;
  CHECK(sent.size() == 6 && inc && seqs[0] == (long)jnum(local[0], "seq"), "setelah tersambung lagi 6 event terkirim berurutan, tanpa duplikat");
  CHECK(retained["pc/probe01/status"] == "online", "status kembali online");
  CHECK(count_lines("[NET] MQTT tersambung", m) == 1, "MQTT tersambung ulang otomatis");
  // PUBACK hilang -> kirim ulang dengan seq sama
  size_t p2 = pmark();
  drop_acks = true;
  pin_level[25] = H; run_ms(11500);
  auto dup = pubs("pc/probe01/event", p2);
  CHECK(dup.size() == 2 && dup[0].payload == dup[1].payload, "PUBACK tidak datang 10 s -> dikirim ulang dengan seq sama (server dedup)");
  drop_acks = false;
  run_ms(11000);
  size_t p3 = pmark();
  run_ms(12000);
  CHECK(pubs("pc/probe01/event", p3).empty(), "setelah PUBACK diterima antrian kosong");
  // antrian penuh
  pin_level[25] = L; run_ms(500);
  ap_available = false; run_ms(3000);
  size_t m4 = mark(), p4 = pmark();
  for (int i = 0; i < 20; i++) { pin_level[25] = H; run_ms(150); pin_level[25] = L; run_ms(150); }
  auto loc = events(m4);
  cmd("status");
  CHECK(loc.size() == 40 && count_lines("antrian event 32 (dibuang 8)", m4) == 1, "antrian penuh: 32 disimpan, 8 terlama dibuang | %s", last_line("antrian event", m4).c_str());
  ap_available = true; run_ms(40000);
  auto s4 = pubs("pc/probe01/event", p4);
  CHECK(s4.size() == 32 && jnum(s4[0].payload, "seq") == jnum(loc[8], "seq"), "32 event terbaru terkirim setelah online (pertama seq %s)", s4.empty() ? "-" : jraw(s4[0].payload, "seq").c_str());
}

static void s_mqttcmd() {
  retained["pc/ctx/zone"] = "ATM";
  boot();
  size_t m = mark();
#if PRATINJAU_SKOR
  CHECK(count_lines("[INFO] zona = ATM", 0) == 1, "zona retained diterima saat tersambung");
#endif
  weight_g = 500; run_ms(1500);
  broker_inject("pc/probe01/cmd", "seal", false); run_ms(2500);
  CHECK(count_lines("[MQTT] perintah: seal", m) == 1 && count_lines("[OK] seal: baseline 500.0 g", m) == 1, "perintah MQTT seal dijalankan");
  broker_inject("pc/probe01/cmd", "zone TRANSIT", false); run_ms(200);
  CHECK(count_lines("[MQTT] perintah tidak dikenal: zone TRANSIT", m) == 1, "perintah di luar daftar desain ditolak dari MQTT");
#if PRATINJAU_SKOR
  broker_inject("pc/ctx/zone", "TRANSIT", true); run_ms(200);
  CHECK(count_lines("[INFO] zona = TRANSIT", m) == 1, "pc/ctx/zone mengubah zona");
  broker_inject("pc/ctx/freeze", "true", true); run_ms(200);
  CHECK(count_lines("jendela beku AKTIF (dari MQTT)", m) == 1, "pc/ctx/freeze true mengaktifkan jendela beku");
#endif
  broker_inject("pc/probe01/cmd", "mode armed", false); run_ms(200);
  CHECK(count_lines("[OK] mode ARMED", m) == 1, "perintah MQTT mode armed");
  broker_inject("pc/probe01/cmd", "mode live", false); run_ms(200);
  bool restarted = false;
  try {
    broker_inject("pc/probe01/cmd", "reboot", false);
    run_ms(1000);
  } catch (RestartSignal &) {
    restarted = true;
  }
  CHECK(restarted && restarts == 1, "perintah MQTT reboot memanggil ESP.restart()");
}

static uint64_t line_time(const std::string &needle, size_t from = 0) {
  for (size_t i = from; i < serial_lines.size(); i++)
    if (serial_lines[i].second.find(needle) != std::string::npos) return serial_lines[i].first;
  return 0;
}

static void s_commands() {
  boot();
  size_t m = mark();
  cmd("help");
  CHECK(count_lines("Perintah (ketik di Serial Monitor lalu Enter):", m) == 1, "help");
  cmd("status");
  CHECK(count_lines("--- status hw-v1.0 | id probe01 | mode LIVE", m) == 1, "status: %s", last_line("--- status", m).c_str());
#if PRATINJAU_SKOR
  CHECK(count_lines("zona PREPARASI | beku tidak", m) == 1, "status: zona dan jendela beku (pratinjau)");
#endif
  cmd("zone xyz");
  CHECK(count_lines("[INFO] zona tidak dikenal: xyz", m) == 1, "zona tidak dikenal ditolak");
  cmd("zone transit");
  CHECK(count_lines("[INFO] zona = TRANSIT", m) == 1, "zona tidak peka huruf besar/kecil");
  cmd("log off");
  size_t m1 = mark();
  run_ms(5000);
  CHECK(count_lines("[T] ", m1) == 0, "log off menyembunyikan baris telemetri");
  cmd("log on");
  size_t m2 = mark();
  run_ms(5000);
  CHECK(count_lines("[T] ", m2) >= 2, "log on menampilkan lagi");
  weight_g = 500; run_ms(1000);
  cmd("cal 500");
  run_ms(2000);
  CHECK(count_lines("[OK] faktor kalibrasi = 0.420 count/gram", m) == 1, "cal 500 -> 0.420 count/gram: %s", last_line("faktor kalibrasi", m).c_str());
  weight_g = 0; run_ms(1000);
  cmd("tare");
  run_ms(2000);
  CHECK(count_lines("[OK] tare = 0 count", m) == 1, "tare");
  cmd("cal abc");
  CHECK(count_lines("Format: cal <gram>", m) == 1, "cal tanpa angka ditolak");
  cmd("foo");
  CHECK(count_lines("Perintah tidak dikenal: foo (ketik help)", m) == 1, "perintah tidak dikenal");
}

static void s_hw() {
  boot();
  CHECK(bh1750_cmds.size() >= 2 && bh1750_cmds[0] == 0x01 && bh1750_cmds[1] == 0x10, "BH1750: power on lalu continuous H-resolution");
  CHECK(mock_wifi_ssid() == "UjiWifi" && mock_wifi_channel() == 0, "SSID dari secrets.h, pindai semua kanal");
  CHECK(has_log("INIT uri=mqtt://192.168.1.10:1883 client_id=pc-probe01-f6e5d4 user=probe01"), "broker dari secrets.h, user probe01, client id dari MAC");
  CHECK(count_lines("broker mqtt://192.168.1.10:1883 (dari secrets.h) | user MQTT probe01 | client ID pc-probe01-f6e5d4") == 1, "boot mencetak broker, user dan client ID");
  CHECK(count_lines("[PERINGATAN] timbangan belum dikalibrasi") == 1, "boot memperingatkan timbangan belum dikalibrasi");
  CHECK(count_lines("[PERINGATAN] secrets.h masih berisi contoh") == 0, "kredensial uji bukan contoh: tanpa peringatan");
  CHECK(count_lines("[PRATINJAU SKOR]") == 0, "alat fisik: tanpa pratinjau skor");
  CHECK(mpu_regs[0x1C] == (2 << 3), "alat fisik: MPU6050 rentang +-8 g");
  size_t p = pmark();
  run_ms(4000);
  auto tel = pubs("pc/probe01/telemetry", p);
#if HAS_BATTERY_SENSE
  CHECK(!tel.empty() && fabs(jnum(tel.back().payload, "bat") - 4130) < 5, "telemetri: baterai dari analogReadMilliVolts x2");
#else
  CHECK(!tel.empty() && jraw(tel.back().payload, "bat") == "0", "telemetri: bat 0 tanpa baterai (HAS_BATTERY_SENSE 0)");
#endif
  CHECK(!tel.empty() && fabs(jnum(tel.back().payload, "lux") - 1.7) < 0.1, "telemetri: lux dari BH1750 (%s)", tel.empty() ? "-" : tel.back().payload.c_str());
  CHECK(jraw(tel.back().payload, "g") == "null" && jraw(tel.back().payload, "cal") == "0", "berat null dan cal 0 sebelum kalibrasi");
  CHECK(count_lines("berat belum cal (raw ") >= 1 && count_lines("| USB |") >= 1, "baris [T]: berat belum cal + raw, daya USB: %s", last_line("[T] ").c_str());
  size_t m = mark();
  size_t c0 = bh1750_cmds.size();
  bh1750_ok = false; run_ms(12000);
  CHECK(events(m, "SENSOR_FAIL").size() == 1 && jraw(events(m, "SENSOR_FAIL")[0], "sensor") == "lux", "BH1750 gagal -> SENSOR_FAIL lux");
  bh1750_ok = true; bh1750_on = false;  // modul kembali, tetapi mulai dari Power Down (habis reset)
  size_t pp = pmark();
  run_ms(6000);
  size_t reinit = 0;
  for (size_t i = c0; i < bh1750_cmds.size(); i++) if (bh1750_cmds[i] == 0x01) reinit++;
  auto t2 = pubs("pc/probe01/telemetry", pp);
  CHECK(reinit == 1 && count_lines("sensor lux terbaca lagi", m) == 1 && !t2.empty() && fabs(jnum(t2.back().payload, "lux") - 1.7) < 0.1,
        "BH1750 kembali: diinisialisasi ulang sekali, lux normal lagi (%zu kali)", reinit);
  size_t p2 = pmark(), m2 = mark();
  bool slept = false;
  try {
    cmd("mode armed");
    run_ms(10000);
  } catch (DeepSleepSignal &) {
    slept = true;
  }
  CHECK(slept, "mode Armed masuk esp_deep_sleep_start()");
  auto st = pubs("pc/probe01/status", p2);
  CHECK(!st.empty() && st.back().payload == "sleeping" && has_log("DISCONNECT clean"), "sleeping terkirim lalu disconnect bersih");
  CHECK(sleep_timer_us == 300000000ULL && sleep_ext1_mask == 0x0E000000ULL && sleep_ext1_mode == 1, "wake: timer 300 s + ext1 ANY_HIGH GPIO25/26/27");
  bool hold = false;
  for (auto &r : rtc_log) if (r == "hold_en 4 level 1") hold = true;
  CHECK(hx_power_downs >= 1 && hold, "HX711 power-down (SCK HIGH) dan GPIO4 ditahan");
  CHECK(!bh1750_cmds.empty() && bh1750_cmds.back() == 0x00, "BH1750 Power Down (0x00)");
  bool w6b = false, w6c = false;
  for (auto &w : mpu_writes) { if (w.first == 0x6B && w.second == 0x00) w6b = true; if (w.first == 0x6C && w.second == 0x07) w6c = true; }
  CHECK(w6b && w6c, "MPU6050: gyro standby, akselerometer tetap aktif untuk INT");
  (void)m2;
  // bangun dari ext1 (reed)
  rtc_log.clear();
  wake_cause = 3;  // ESP_SLEEP_WAKEUP_EXT1
  ext1_status = 1ULL << 25;
  pin_level[25] = H;
  size_t m3 = mark();
  setup();
  run_ms(300);
  bool hd = false, d25 = false, d26 = false, d27 = false;
  for (auto &r : rtc_log) { hd |= r == "hold_dis 4"; d25 |= r == "deinit 25"; d26 |= r == "deinit 26"; d27 |= r == "deinit 27"; }
  CHECK(hd && d25 && d26 && d27, "setelah bangun: hold GPIO4 dilepas, pin RTC dikembalikan ke GPIO");
  CHECK(count_lines("[BANGUN] ext1, pin 0x02000000", m3) == 1, "penyebab bangun ext1 GPIO25 tercetak");
  CHECK(events(m3, "LID_OPEN").size() == 1, "LID_OPEN dari perubahan selama tidur");
  // event terkirim + heartbeat -> tidur lagi; GPIO25 yang sudah HIGH dikeluarkan dari mask agar tidak langsung bangun
  bool slept2 = false;
  try { run_ms(30000); } catch (DeepSleepSignal &) { slept2 = true; }
  auto ev2 = pubs("pc/probe01/event", p2);
  CHECK(!ev2.empty() && jraw(ev2.back().payload, "type") == "LID_OPEN", "LID_OPEN terkirim ke broker sebelum tidur lagi");
  CHECK(slept2 && sleep_ext1_mask == 0x0C000000ULL, "tidur berikutnya: mask ext1 0x0c000000 (GPIO25 yang HIGH dikeluarkan) (%s)", last_line("[TIDUR]", m3).c_str());
}


// Diagnosis jaringan di Serial Monitor: alasan Wi-Fi gagal, sambung ulang manual, error MQTT, login ditolak.
static void s_diag() {
  ap_available = false;               // hotspot mati saat boot
  boot();
  run_ms(9000);
  CHECK(count_lines("[NET] Wi-Fi \"UjiWifi\" gagal (") >= 1 && count_lines("alasan 201 NO_AP_FOUND -> SSID tidak ditemukan") >= 1,
        "Wi-Fi gagal: alasan 201 + saran dicetak: %s", last_line("[NET] Wi-Fi").c_str());
  size_t m0 = mark();
  wifi_fail_reason = 15;
  run_ms(11000);
  CHECK(count_lines("alasan 15 4WAY_HANDSHAKE_TIMEOUT -> kemungkinan password Wi-Fi salah", m0) >= 1, "alasan 15 -> saran cek password");
  size_t nNet = (size_t)count_lines("[NET] Wi-Fi \"UjiWifi\" gagal", m0);
  CHECK(nNet >= 1 && nNet <= 2, "laporan Wi-Fi gagal dibatasi tiap 10 s (%zu dalam 11 s)", nNet);
  CHECK(count_lines("[NET] tidak bisa membuka koneksi", 0) == 0 && count_lines("MENOLAK", 0) == 0, "selama Wi-Fi putus tidak ada pesan error MQTT yang menyesatkan");
  // driver berhenti mencoba -> firmware meminta sambung ulang sendiri
  int r0 = wifi_reconnects;
  wifi_autoretry = false;
  run_ms(40000);
  CHECK(wifi_reconnects - r0 >= 1 && wifi_reconnects - r0 <= 3, "driver diam > 10 s -> WiFi.reconnect() dipanggil, paling sering tiap 15 s (%d kali dalam 40 s)", wifi_reconnects - r0);
  // Wi-Fi kembali, broker menolak TCP (Mosquitto tidak jalan)
  broker_up = false;
  broker_tcp_errno = ECONNRESET;
  ap_available = true;
  wifi_autoretry = true;
  size_t m1 = mark();
  run_ms(30000);
  CHECK(count_lines("[NET] Wi-Fi tersambung, IP", m1) == 1, "Wi-Fi tersambung setelah hotspot menyala");
  CHECK(count_lines("[NET] tidak bisa membuka koneksi ke mqtt://192.168.1.10:1883 (esp-tls ESP_ERR_ESP_TLS_FAILED_CONNECT_TO_HOST, errno 104", m1) >= 1 &&
            count_lines("laptop menjawab tetapi port ditolak", m1) >= 1,
        "koneksi ditolak (RST) -> saran Mosquitto/listener: %s", last_line("[NET] tidak bisa", m1).c_str());
  // tidak ada jawaban sama sekali (IP salah / firewall)
  broker_tcp_errno = 0;
  size_t m2 = mark();
  run_ms(25000);
  CHECK(count_lines("ESP_ERR_ESP_TLS_CONNECTION_TIMEOUT", m2) >= 1 && count_lines("laptop tidak menjawab: cek IP laptop", m2) >= 1,
        "timeout -> saran IP/jaringan/firewall: %s", last_line("[NET] tidak bisa", m2).c_str());
  // broker jalan tetapi login ditolak
  broker_up = true;
  broker_refuse_rc = 5;
  size_t m3 = mark();
  run_ms(25000);
  CHECK(count_lines("[NET] broker mqtt://192.168.1.10:1883 MENOLAK koneksi (kode CONNACK 5) -> login ditolak", m3) >= 1, "CONNACK 5 -> saran cek akun mosquitto_passwd");
  size_t nErr = (size_t)count_lines("MENOLAK koneksi", m3);
  CHECK(nErr >= 1 && nErr <= 3, "pesan error MQTT dibatasi (%zu dalam 25 s, percobaan tiap 10 s)", nErr);
  broker_refuse_rc = 0;
  size_t m4 = mark();
  run_ms(15000);
  CHECK(count_lines("[NET] MQTT tersambung (mqtt://192.168.1.10:1883)", m4) == 1, "akun diperbaiki -> MQTT tersambung");
  CHECK(retained["pc/probe01/status"] == "online", "status online retained");
}

// Perintah broker: lihat, format salah, simpan ke NVS lalu restart.
static void s_broker() {
  boot();
  size_t m = mark();
  cmd("broker");
  CHECK(count_lines("broker mqtt://192.168.1.10:1883 (dari secrets.h)", m) == 1, "broker: tampilkan alamat dari secrets.h");
  cmd("broker 192.168.1.20");
  CHECK(count_lines("Format: broker mqtt://<IP laptop>:1883", m) == 1 && !nvs_has("uri"), "alamat tanpa mqtt:// ditolak, NVS tidak berubah");
  bool restarted = false;
  try {
    cmd("broker mqtt://10.0.0.5:1883");
  } catch (RestartSignal &) {
    restarted = true;
  }
  CHECK(restarted && nvs_get_str("uri") == "mqtt://10.0.0.5:1883", "broker mqtt://10.0.0.5:1883 disimpan di NVS lalu restart");
  bool r2 = false;
  try {
    cmd("broker reset");
  } catch (RestartSignal &) {
    r2 = true;
  }
  CHECK(r2 && !nvs_has("uri"), "broker reset menghapus alamat di NVS lalu restart");
}

// Saat boot, alamat broker dari NVS (perintah broker) dipakai menggantikan secrets.h.
static void s_uri() {
  nvs_set_str("uri", "mqtt://10.0.0.5:1883");
  boot();
  CHECK(has_log("INIT uri=mqtt://10.0.0.5:1883 "), "klien MQTT memakai alamat dari NVS");
  CHECK(count_lines("broker mqtt://10.0.0.5:1883 (dari perintah broker)") == 1, "boot menyebut sumber alamat broker");
  CHECK(retained["pc/probe01/status"] == "online", "tersambung lewat alamat baru");
}

// Modul dengan pin AD0/ADDR ke 3V3: alamat alternatif dicoba otomatis.
static void s_alamat() {
  bh1750_addr = 0x5C;
  mpu_addr = 0x69;
  boot();
  CHECK(count_lines("[I2C] perangkat: 0x5C (BH1750) 0x69 (MPU6050)") == 1, "pindai I2C menemukan alamat alternatif");
  CHECK(count_lines("MPU6050 ok | BH1750 ok") == 1, "MPU6050 0x69 dan BH1750 0x5C terdeteksi: %s", last_line("MPU6050").c_str());
  size_t p = pmark();
  lux = 200; az = 1.0; run_ms(3000);
  auto tel = pubs("pc/probe01/telemetry", p);
  CHECK(!tel.empty() && fabs(jnum(tel.back().payload, "lux") - 200) < 1 && fabs(jnum(tel.back().payload, "az") - 1.0) < 0.01, "lux dan akselerasi terbaca dari alamat alternatif");
  CHECK(events(0, "LID_OPEN").size() == 1, "cahaya 200 lx -> LID_OPEN");
  bool slept = false;
  try { cmd("mode armed"); run_ms(10000); } catch (DeepSleepSignal &) { slept = true; }
  bool w6c = false;
  for (auto &w : mpu_writes) if (w.first == 0x6C && w.second == 0x07) w6c = true;
  CHECK(slept && w6c && !bh1750_cmds.empty() && bh1750_cmds.back() == 0x00, "tidur: MPU dan BH1750 di alamat alternatif ikut disiapkan");
}

// Kalibrasi dari nol seperti di alat: tare, cal (seal dihapus), seal, jenuh, cahaya membuat seal ditolak.
static void s_kalibrasi() {
  hx_offset = 25600;           // offset jembatan seperti log alat
  hx_counts_per_g = 107.0;     // perkiraan load cell 20 kg 1 mV/V
  hx_noise_counts = 20;
  boot();
  size_t m = mark();
  cmd("status");
  CHECK(count_lines("berat BELUM DIKALIBRASI (raw 25", m) == 1, "status sebelum kalibrasi menampilkan raw: %s", last_line("berat", m).c_str());
  cmd("seal");
  CHECK(count_lines("[DITOLAK] timbangan belum dikalibrasi", m) == 1, "seal ditolak sebelum kalibrasi");
  cmd("tare"); run_ms(2000);
  CHECK(count_lines("[OK] tare = 25", m) == 1 && count_lines("Berikutnya: taruh beban acuan", m) == 1, "tare + petunjuk langkah berikut: %s", last_line("[OK] tare", m).c_str());
  weight_g = 500; run_ms(2000);
  size_t pc = pmark();
  cmd("cal 500"); run_ms(2000);
  std::string f = last_line("[OK] faktor kalibrasi", m);
  bool gnull = false;
  for (auto &x : pubs("pc/probe01/telemetry", pc)) gnull |= jraw(x.payload, "g") == "null";
  CHECK(!gnull && count_lines("berat null", m) == 0, "setelah cal tidak ada telemetri g null (dashboard tidak menandai HX711 gagal)");
  CHECK(f.find("= 107.0") != std::string::npos || f.find("= 106.9") != std::string::npos || f.find("= 107.1") != std::string::npos, "cal 500 -> ~107 count/gram: %s", f.c_str());
  CHECK(count_lines("faktor sangat kecil", m) == 0 && count_lines("faktor negatif", m) == 0, "faktor wajar: tanpa peringatan");
  size_t p = pmark();
  run_ms(4000);
  auto tel = pubs("pc/probe01/telemetry", p);
  CHECK(!tel.empty() && fabs(jnum(tel.back().payload, "g") - 500) < 2 && jraw(tel.back().payload, "cal") == "1", "telemetri setelah kalibrasi: ~500 g, cal 1 (%s g)", tel.empty() ? "-" : jraw(tel.back().payload, "g").c_str());
  cmd("seal"); run_ms(2000);
  CHECK(count_lines("[OK] seal: baseline 500.", m) == 1 || count_lines("[OK] seal: baseline 499.", m) == 1, "seal: %s", last_line("[OK] seal", m).c_str());
  size_t m2 = mark();
  cmd("cal 500"); run_ms(2000);
  cmd("status");
  CHECK(count_lines("Seal dihapus", m2) == 1 && count_lines("seal belum", m2) == 1, "cal ulang menghapus seal (baseline lama memakai faktor lama)");
  // kabel A+/A- tertukar: faktor negatif tetap dipakai
  size_t m3 = mark();
  hx_counts_per_g = -107.0;
  weight_g = 0; run_ms(1500);
  cmd("tare"); run_ms(2000);
  weight_g = 500; run_ms(1500);
  cmd("cal 500"); run_ms(2000);
  CHECK(count_lines("[INFO] faktor negatif: kabel A+ dan A- tertukar", m3) == 1, "faktor negatif dijelaskan");
  p = pmark(); run_ms(4000);
  tel = pubs("pc/probe01/telemetry", p);
  CHECK(!tel.empty() && fabs(jnum(tel.back().payload, "g") - 500) < 2, "faktor negatif tetap menghasilkan berat positif (%s g)", tel.empty() ? "-" : jraw(tel.back().payload, "g").c_str());
  // jenuh
  size_t m4 = mark();
  hx_offset = 9000000;
  run_ms(12000);
  int nj = count_lines("[PERINGATAN] HX711 jenuh (raw 8388607)", m4);
  CHECK(nj >= 1 && nj <= 2, "kode HX711 jenuh -> peringatan, dibatasi tiap 10 s (%d kali dalam 12 s)", nj);
  hx_offset = 25600;
  // cahaya ruangan membuat seal ditolak walau reed tertutup
  size_t m5 = mark();
  lux = 230; run_ms(500);
  cmd("seal");
  CHECK(count_lines("[DITOLAK] tutup terbaca TERBUKA (reed tertutup, cahaya 230.0 lx, ambang 20 lx)", m5) == 1, "seal ditolak karena BH1750 terang: %s", last_line("[DITOLAK]", m5).c_str());
}

// Mode Armed tersimpan di NVS lalu alat di-reset (tombol EN / daya): tidur ditunda 30 s agar sempat mengetik "mode live".
static void s_armedboot() {
  nvs_set("mode", 1);
  boot();   // 3 s pertama: tanpa jendela, probe sudah tidur di sini
  CHECK(count_lines("ARMED (ketik: mode live)") == 1 && count_lines("[INFO] mode ARMED: probe mulai tidur 30 s lagi") == 1,
        "boot dingin mode Armed: info jendela 30 s tercetak");
  bool slept = false;
  try { run_ms(20000); } catch (DeepSleepSignal &) { slept = true; }
  CHECK(!slept && pubs("pc/probe01/telemetry").size() == 1, "23 s setelah reset belum tidur, heartbeat sudah terkirim");
  size_t m = mark();
  cmd("mode live");
  try { run_ms(60000); } catch (DeepSleepSignal &) { slept = true; }
  CHECK(!slept && nvs_get("mode") == 0 && count_lines("[OK] mode LIVE", m) == 1, "mode live di dalam jendela: tetap menyala, tersimpan di NVS");
  CHECK(pubs("pc/probe01/telemetry").size() >= 25, "telemetri tiap 2 s setelah kembali ke Live (%zu)", pubs("pc/probe01/telemetry").size());
}

// Reset di mode Armed tanpa ketikan: tidur sekitar 30 s setelah boot; "mode armed" yang diketik langsung tidur.
static void s_armedtidur() {
  nvs_set("mode", 1);
  uint64_t t0 = now_ms, t = 0;
  bool slept = false;
  try { boot(); run_ms(40000); } catch (DeepSleepSignal &) { slept = true; t = now_ms; }
  double dt = (t - t0) / 1000.0;
  CHECK(slept && dt >= 30.0 && dt < 32.5, "reset di mode Armed tanpa ketikan: tidur %.1f s setelah boot", dt);
  CHECK(pubs("pc/probe01/telemetry").size() == 1 && retained["pc/probe01/status"] == "sleeping", "heartbeat sekali, status sleeping sebelum tidur");
}

// secrets.h hasil salinan secrets.h.example tanpa diisi: peringatan jelas dan error host tidak dikenal.
static void s_contoh() {
  boot();
  CHECK(count_lines("[PERINGATAN] secrets.h masih berisi contoh") == 1, "peringatan SSID/password contoh");
  CHECK(count_lines("[PERINGATAN] SECRET_MQTT_PASS masih contoh") == 1, "peringatan password MQTT contoh");
  CHECK(count_lines("[PERINGATAN] alamat broker mqtt://ISI_IP_LAPTOP:1883 masih contoh") == 1, "peringatan alamat broker contoh");
  run_ms(15000);
  CHECK(count_lines("nama host tidak dikenal: pakai alamat IP laptop") >= 1, "error MQTT: host contoh tidak bisa di-resolve -> saran pakai IP");
}

int main(int argc, char **argv) {
  const char *s = argc > 1 ? argv[1] : "boot";
  echo = getenv("ECHO") != nullptr;
  printf("== skenario %s\n", s);
  struct { const char *n; void (*f)(); } tbl[] = {
      {"boot", s_boot}, {"reed", s_reed}, {"lux", s_lux}, {"tamper", s_tamper}, {"weight", s_weight},
      {"shock", s_shock}, {"freeze", s_freeze}, {"suspicious", s_suspicious}, {"normal", s_normal},
      {"sensorfail", s_sensorfail}, {"offline", s_offline}, {"mqttcmd", s_mqttcmd},
      {"commands", s_commands}, {"hw", s_hw}, {"diag", s_diag}, {"broker", s_broker}, {"uri", s_uri},
      {"alamat", s_alamat}, {"kalibrasi", s_kalibrasi}, {"contoh", s_contoh}, {"armedboot", s_armedboot},
      {"armedtidur", s_armedtidur}};
  bool found = false;
  for (auto &t : tbl) {
    if (strcmp(t.n, s) == 0) {
      found = true;
      try {
        t.f();
      } catch (RestartSignal &) {
        printf("  FAIL  ESP.restart() tak terduga\n");
        g_fail++;
      } catch (DeepSleepSignal &) {
        printf("  FAIL  deep sleep tak terduga\n");
        g_fail++;
      }
    }
  }
  if (!found) { printf("skenario tidak dikenal\n"); return 2; }
  printf("== %s: %d lulus, %d gagal\n", s, g_pass, g_fail);
  return g_fail ? 1 : 0;
}
