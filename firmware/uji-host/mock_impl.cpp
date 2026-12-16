// Host-side simulation of the ESP32 environment used by sketch.ino (own code).
#include "Arduino.h"
#include "WiFi.h"
#include "Wire.h"
#include "Preferences.h"
#include "HX711.h"
#include "esp_random.h"
#include "esp_sleep.h"
#include "driver/rtc_io.h"
#include "freertos/queue.h"
#include "esp_idf_version.h"
#include "mqtt_client.h"
#include "world.h"
#include <deque>
#include <set>
#include <cmath>
#include <algorithm>

namespace world {
uint64_t now_ms = 0;
int pin_level[40] = {0};
int pin_mode[40] = {0};
std::vector<std::pair<uint64_t, int>> led_log;
double lux = 2.0;
bool bh1750_ok = true, bh1750_on = false;
uint8_t bh1750_addr = 0x23;
std::vector<uint8_t> bh1750_cmds;
double weight_g = 0, hx_counts_per_g = 0.42, hx_noise_counts = 0;
long hx_offset = 0;
bool hx_ok = true, hx_powered = true;
int hx_power_downs = 0;
double ax = 0, ay = 0, az = 1.0;
bool mpu_ok = true;
uint8_t mpu_addr = 0x68;
uint8_t mpu_regs[128] = {0};
std::vector<std::pair<uint8_t, uint8_t>> mpu_writes;
double vbat_mv = 4130;
std::vector<std::pair<uint64_t, std::string>> serial_lines;
bool echo = false;
bool ap_available = true;
int wifi_fail_reason = 201;
bool wifi_autoretry = true;
int wifi_reconnects = 0;
std::vector<Msg> published;
std::map<std::string, std::string> retained;
std::vector<std::string> broker_log;
std::vector<std::string> subscriptions;
bool broker_up = true, drop_acks = false;
int broker_tcp_errno = 0;
int broker_refuse_rc = 0;
int mqtt_error_events = 0;
int wake_cause = ESP_SLEEP_WAKEUP_UNDEFINED;
uint64_t ext1_status = 0;
uint64_t sleep_timer_us = 0, sleep_ext1_mask = 0;
int sleep_ext1_mode = -1;
std::vector<std::string> rtc_log;
int restarts = 0;
}  // namespace world

using namespace world;

// ------------------------------------------------------------------ timeline
namespace {
struct Action { uint64_t t; uint64_t seq; std::function<void()> fn; };
std::vector<Action> actions;
uint64_t actionSeq = 0;
std::string serial_rx, serial_cur;

enum WState { W_OFF, W_CONNECTING, W_UP, W_IDLE };
std::vector<WiFiEventFuncCb> wifi_cbs;
void wifi_disc_event(int reason) {
  arduino_event_info_t info;
  memset(&info, 0, sizeof info);
  info.wifi_sta_disconnected.reason = (uint16_t)reason;
  for (auto &cb : wifi_cbs) cb(ARDUINO_EVENT_WIFI_STA_DISCONNECTED, info);
}
WState wstate = W_OFF;
uint64_t wnext = 0;

struct Pending { uint64_t t; int id; std::string topic, data; int msg_id; bool retain; };
std::vector<Pending> pend;
bool mpu_int_latched = false;
uint64_t hx_conv_at = 100;
uint32_t rnd = 12345;
}  // namespace

struct esp_mqtt_client {
  std::string uri, client_id, user, pass, lwt_topic, lwt_msg;
  int lwt_qos = 0, lwt_retain = 0, keepalive = 0;
  bool persistent = false;
  esp_event_handler_t handler = nullptr;
  void *arg = nullptr;
  bool started = false, connected = false;
  uint64_t next_attempt = 0;
  int next_id = 1;
  std::set<std::string> subs;
  std::vector<Msg> outbox;
};
static esp_mqtt_client *g_client = nullptr;

static void deliver(esp_mqtt_client *c, int id, const std::string &topic, const std::string &data, int msg_id, bool retain) {
  if (!c || !c->handler) return;
  esp_mqtt_event_t ev;
  memset(&ev, 0, sizeof ev);
  std::string t = topic, d = data;
  ev.event_id = (esp_mqtt_event_id_t)id;
  ev.client = c;
  ev.msg_id = msg_id;
  ev.topic = (char *)t.data();
  ev.topic_len = (int)t.size();
  ev.data = (char *)d.data();
  ev.data_len = (int)d.size();
  ev.total_data_len = (int)d.size();
  ev.current_data_offset = 0;
  ev.retain = retain;
  ev.qos = 1;
  c->handler(c->arg, "MQTT_EVENTS", id, &ev);
}

static void record_pub(const std::string &topic, const std::string &payload, int qos, bool retain, int id, bool from_broker) {
  published.push_back({now_ms, topic, payload, qos, retain, id, from_broker});
  if (retain) {
    if (payload.empty()) retained.erase(topic);
    else retained[topic] = payload;
  }
}

static void conn_lost(const char *why) {
  esp_mqtt_client *c = g_client;
  if (!c || !c->connected) return;
  c->connected = false;
  broker_log.push_back(std::string("CONNECTION LOST (") + why + ") -> broker publishes Last Will " + c->lwt_topic + "=" + c->lwt_msg);
  record_pub(c->lwt_topic, c->lwt_msg, c->lwt_qos, c->lwt_retain != 0, 0, true);
  pend.push_back({now_ms, MQTT_EVENT_DISCONNECTED, "", "", 0, false});
  c->next_attempt = now_ms + 10000;  // esp-mqtt default reconnect timeout
}

void world::at(uint64_t t_ms, std::function<void()> fn) { actions.push_back({t_ms, actionSeq++, fn}); }

void world::tick1() {
  now_ms++;
  // scenario actions
  std::vector<Action> due;
  for (auto it = actions.begin(); it != actions.end();) {
    if (it->t <= now_ms) { due.push_back(*it); it = actions.erase(it); } else ++it;
  }
  std::sort(due.begin(), due.end(), [](const Action &a, const Action &b) { return a.t != b.t ? a.t < b.t : a.seq < b.seq; });
  for (auto &a : due) a.fn();
  // wifi
  if (wstate == W_CONNECTING && now_ms >= wnext) {
    if (ap_available) {
      wstate = W_UP;
    } else {
      wifi_disc_event(wifi_fail_reason);
      if (wifi_autoretry) wnext = now_ms + 2000;
      else wstate = W_IDLE;   // driver berhenti mencoba
    }
  } else if (wstate == W_UP && !ap_available) {
    wstate = W_CONNECTING;
    wnext = now_ms + 2000;
    conn_lost("Wi-Fi hilang");
    wifi_disc_event(200);   // BEACON_TIMEOUT
  }
  // mqtt connect / reconnect
  esp_mqtt_client *c = g_client;
  if (c && c->started && c->connected && !broker_up) conn_lost("broker mati");
  if (c && c->started && !c->connected && now_ms >= c->next_attempt) {
    if (wstate == W_UP && (!broker_up || broker_refuse_rc || c->uri.find("ISI_") != std::string::npos)) {
      static esp_mqtt_error_codes_t eh;
      memset(&eh, 0, sizeof eh);
      if (c->uri.find("ISI_") != std::string::npos) {           // nama host tidak bisa di-resolve
        eh.error_type = MQTT_ERROR_TYPE_TCP_TRANSPORT;
        eh.esp_tls_last_esp_err = 0x8001;
      } else if (!broker_up) {
        eh.error_type = MQTT_ERROR_TYPE_TCP_TRANSPORT;
        eh.esp_transport_sock_errno = broker_tcp_errno;
        eh.esp_tls_last_esp_err = broker_tcp_errno ? 0x8004 : 0x8006;   // FAILED_CONNECT_TO_HOST / CONNECTION_TIMEOUT
      } else {
        eh.error_type = MQTT_ERROR_TYPE_CONNECTION_REFUSED;
        eh.connect_return_code = (esp_mqtt_connect_return_code_t)broker_refuse_rc;
        broker_log.push_back("CONNACK refused rc=" + std::to_string(broker_refuse_rc));
      }
      esp_mqtt_event_t ev;
      memset(&ev, 0, sizeof ev);
      ev.event_id = MQTT_EVENT_ERROR;
      ev.client = c;
      ev.error_handle = &eh;
      mqtt_error_events++;
      if (c->handler) c->handler(c->arg, "MQTT_EVENTS", MQTT_EVENT_ERROR, &ev);
      c->next_attempt = now_ms + 10000;
    } else if (wstate == W_UP && broker_up) {
      c->connected = true;
      broker_log.push_back("CONNECT client_id=" + c->client_id + (c->persistent ? " clean_session=0" : " clean_session=1"));
      deliver(c, MQTT_EVENT_CONNECTED, "", "", 0, false);
      for (auto &m : c->outbox) {
        record_pub(m.topic, m.payload, m.qos, m.retain, m.msg_id, false);
        if (!drop_acks) pend.push_back({now_ms + 30, MQTT_EVENT_PUBLISHED, "", "", m.msg_id, false});
      }
      c->outbox.clear();
    } else {
      c->next_attempt = now_ms + 10000;
    }
  }
  // pending mqtt events
  std::vector<Pending> ready;
  for (auto it = pend.begin(); it != pend.end();) {
    if (it->t <= now_ms) { ready.push_back(*it); it = pend.erase(it); } else ++it;
  }
  for (auto &p : ready) {
    if (!c || !c->started) continue;
    if (p.id != MQTT_EVENT_DISCONNECTED && !c->connected) continue;
    deliver(c, p.id, p.topic, p.data, p.msg_id, p.retain);
  }
}

void world::advance(uint64_t ms) {
  for (uint64_t i = 0; i < ms; i++) tick1();
}

void world::serial_input(const std::string &line) { serial_rx += line + "\n"; }

void world::mpu_raise_int() {
  if (mpu_regs[0x38] & 0x40) {
    mpu_int_latched = true;
    pin_level[27] = (mpu_regs[0x37] & 0x80) ? LOW : HIGH;
  }
}

void world::broker_inject(const std::string &topic, const std::string &payload, bool retain) {
  if (retain) retained[topic] = payload;
  published.push_back({now_ms, topic, payload, 1, retain, 0, true});
  esp_mqtt_client *c = g_client;
  if (c && c->connected && c->subs.count(topic)) pend.push_back({now_ms + 10, MQTT_EVENT_DATA, topic, payload, 0, false});
}

// ------------------------------------------------------------------ Arduino core
HardwareSerial Serial;
EspClass ESP;
WiFiClass WiFi;
TwoWire Wire;

int mock_gettimeofday(struct timeval *tv, void *tz) {
  (void)tz;
  tv->tv_sec = (time_t)(now_ms / 1000);
  tv->tv_usec = (suseconds_t)((now_ms % 1000) * 1000);
  return 0;
}
unsigned long mock_millis_ul() { return (unsigned long)now_ms; }
void delay(uint32_t ms) { advance(ms); }
void pinMode(uint8_t pin, uint8_t mode) { pin_mode[pin] = mode; }
void digitalWrite(uint8_t pin, uint8_t val) {
  int v = val ? HIGH : LOW;
  if (pin == 13 && (led_log.empty() || led_log.back().second != v)) led_log.push_back({now_ms, v});
  pin_level[pin] = v;
}
int digitalRead(uint8_t pin) { return pin_level[pin]; }
uint16_t analogRead(uint8_t pin) {
  if (pin == 34) {  // Wokwi photoresistor module: LDR to GND, 10k to VCC, AO in between
    if (lux <= 0) return 4095;
    double r = 50.0 * 1000.0 * pow(10.0, 0.7) / pow(lux, 0.7);
    double raw = 4095.0 * r / (r + 10000.0);
    return (uint16_t)std::max(0.0, std::min(4095.0, std::round(raw)));
  }
  if (pin == 33) return (uint16_t)std::min(4095.0, std::round(vbat_mv / 2.0 / 3300.0 * 4095.0));
  return 0;
}
#if MOCK_CORE_MAJOR >= 4
int32_t analogReadMilliVolts(uint8_t pin) { return pin == 33 ? (int32_t)std::lround(vbat_mv / 2.0) : 0; }
#else
uint32_t analogReadMilliVolts(uint8_t pin) { return pin == 33 ? (uint32_t)std::lround(vbat_mv / 2.0) : 0; }
#endif

size_t Print::printf(const char *format, ...) {
  char buf[1024];
  va_list ap;
  va_start(ap, format);
  int n = vsnprintf(buf, sizeof buf, format, ap);
  va_end(ap);
  if (n < 0) return 0;
  return write(buf);
}
int HardwareSerial::available() { return (int)serial_rx.size(); }
int HardwareSerial::read() {
  if (serial_rx.empty()) return -1;
  int c = (unsigned char)serial_rx[0];
  serial_rx.erase(0, 1);
  return c;
}
size_t HardwareSerial::write(uint8_t c) {
  if (c == '\n') {
    if (!serial_cur.empty() && serial_cur.back() == '\r') serial_cur.pop_back();
    serial_lines.push_back({now_ms, serial_cur});
    if (echo) fprintf(stdout, "  %8.3f | %s\n", now_ms / 1000.0, serial_cur.c_str());
    serial_cur.clear();
  } else {
    serial_cur += (char)c;
  }
  return 1;
}
void EspClass::restart() {
  restarts++;
  throw RestartSignal();
}
uint64_t EspClass::getEfuseMac() { return 0xF6E5D4C3B2A1ULL; }
uint32_t esp_random(void) {
  rnd = rnd * 1103515245u + 12345u;
  return rnd;
}

// ------------------------------------------------------------------ WiFi
static std::string w_ssid;
static int w_channel = -1;
std::string mock_wifi_ssid() { return w_ssid; }
int mock_wifi_channel() { return w_channel; }
bool WiFiClass::mode(wifi_mode_t m) {
  if (m == WIFI_OFF) wstate = W_OFF;
  return true;
}
wl_status_t WiFiClass::begin(const char *ssid, const char *passphrase, int32_t channel, const uint8_t *bssid, bool connect) {
  (void)passphrase; (void)bssid; (void)connect;
  w_ssid = ssid ? ssid : "";
  w_channel = channel;
  wstate = W_CONNECTING;
  wnext = now_ms + 1200;
  return WL_DISCONNECTED;
}
wl_status_t WiFiClass::status() { return wstate == W_UP ? WL_CONNECTED : WL_DISCONNECTED; }
bool WiFiClass::disconnect(bool wifioff, bool eraseap, unsigned long t) {
  (void)eraseap; (void)t;
  if (wstate == W_UP && g_client && g_client->connected) conn_lost("Wi-Fi diputus saat MQTT masih tersambung");
  wstate = wifioff ? W_OFF : W_OFF;
  return true;
}
int8_t WiFiClass::RSSI() { return wstate == W_UP ? -55 : 0; }
int WiFiClass::onEvent(WiFiEventFuncCb cb, arduino_event_id_t event) {
  (void)event;
  wifi_cbs.push_back(cb);
  return (int)wifi_cbs.size();
}
bool WiFiClass::reconnect() {
  wifi_reconnects++;
  if (wstate == W_IDLE || wstate == W_CONNECTING) {
    wstate = W_CONNECTING;
    wnext = now_ms + 1200;
  }
  return true;
}
const char *WiFiClass::disconnectReasonName(wifi_err_reason_t r) {
  switch ((int)r) {
    case 15: return "4WAY_HANDSHAKE_TIMEOUT";
    case 200: return "BEACON_TIMEOUT";
    case 201: return "NO_AP_FOUND";
    case 202: return "AUTH_FAIL";
    default: return "UNSPECIFIED";
  }
}
const char *esp_err_to_name(esp_err_t code) {
  switch (code) {
    case 0: return "ESP_OK";
    case 0x8001: return "ESP_ERR_ESP_TLS_CANNOT_RESOLVE_HOSTNAME";
    case 0x8004: return "ESP_ERR_ESP_TLS_FAILED_CONNECT_TO_HOST";
    case 0x8006: return "ESP_ERR_ESP_TLS_CONNECTION_TIMEOUT";
    default: return "UNKNOWN ERROR";
  }
}
IPAddress WiFiClass::localIP() { return IPAddress(); }

// ------------------------------------------------------------------ I2C devices
static uint8_t tx_addr = 0;
static std::vector<uint8_t> txbuf;
static std::deque<uint8_t> rxbuf;
static uint8_t mpu_ptr = 0;

static uint8_t mpu_read(uint8_t reg) {
  if (reg == 0x75) return 0x68;
  if (reg == 0x3A) {
    uint8_t v = mpu_int_latched ? 0x40 : 0x00;
    mpu_int_latched = false;
    pin_level[27] = (mpu_regs[0x37] & 0x80) ? HIGH : LOW;
    return v;
  }
  if (reg >= 0x3B && reg <= 0x40) {
    int fs = (mpu_regs[0x1C] >> 3) & 3;
    double lsb = 16384.0 / (1 << fs);
    double v[3] = {ax, ay, az};
    long raw = std::lround(v[(reg - 0x3B) / 2] * lsb);
    raw = std::max(-32768L, std::min(32767L, raw));
    uint16_t u = (uint16_t)(int16_t)raw;
    return (reg - 0x3B) % 2 == 0 ? (uint8_t)(u >> 8) : (uint8_t)(u & 0xFF);
  }
  return mpu_regs[reg & 0x7F];
}

static uint8_t i2c_tx(uint8_t addr, const std::vector<uint8_t> &b) {
  if (addr == mpu_addr) {
    if (!mpu_ok) return 2;
    if (b.empty()) return 0;
    mpu_ptr = b[0];
    for (size_t i = 1; i < b.size(); i++) {
      mpu_regs[mpu_ptr & 0x7F] = b[i];
      mpu_writes.push_back({mpu_ptr, b[i]});
      mpu_ptr++;
    }
    return 0;
  }
  if (addr == bh1750_addr) {
    if (!bh1750_ok) return 2;
    for (uint8_t c : b) {
      bh1750_cmds.push_back(c);
      if (c == 0x00) bh1750_on = false;
      else bh1750_on = true;
    }
    return 0;
  }
  return 2;
}

static size_t i2c_rx(uint8_t addr, size_t len) {
  rxbuf.clear();
  if (addr == mpu_addr) {
    if (!mpu_ok) return 0;
    for (size_t i = 0; i < len; i++) rxbuf.push_back(mpu_read(mpu_ptr++));
    return len;
  }
  if (addr == bh1750_addr) {
    if (!bh1750_ok) return 0;
    uint16_t v = bh1750_on ? (uint16_t)std::min(65535.0, std::floor(lux * 1.2)) : 0;  // power down: tidak ada data baru
    rxbuf.push_back((uint8_t)(v >> 8));
    rxbuf.push_back((uint8_t)(v & 0xFF));
    return std::min<size_t>(len, 2);
  }
  return 0;
}

bool TwoWire::begin(int sda, int scl, uint32_t f) { (void)sda; (void)scl; (void)f; return true; }
bool TwoWire::begin(uint8_t a, int sda, int scl, uint32_t f) { (void)a; (void)sda; (void)scl; (void)f; return true; }
size_t TwoWire::write(uint8_t b) { txbuf.push_back(b); return 1; }
size_t TwoWire::write(const uint8_t *p, size_t n) { for (size_t i = 0; i < n; i++) txbuf.push_back(p[i]); return n; }
int TwoWire::available() { return (int)rxbuf.size(); }
int TwoWire::read() {
  if (rxbuf.empty()) return -1;
  int v = rxbuf.front();
  rxbuf.pop_front();
  return v;
}
#if MOCK_CORE_MAJOR >= 3
void TwoWire::beginTransmission(uint8_t a) { tx_addr = a; txbuf.clear(); }
uint8_t TwoWire::endTransmission(bool stopBit) { (void)stopBit; return i2c_tx(tx_addr, txbuf); }
uint8_t TwoWire::endTransmission() { return endTransmission(true); }
size_t TwoWire::requestFrom(uint8_t a, size_t len, bool stopBit) { (void)stopBit; return i2c_rx(a, len); }
size_t TwoWire::requestFrom(uint8_t a, size_t len) { return i2c_rx(a, len); }
#else
void TwoWire::beginTransmission(uint16_t a) { tx_addr = (uint8_t)a; txbuf.clear(); }
void TwoWire::beginTransmission(uint8_t a) { tx_addr = a; txbuf.clear(); }
void TwoWire::beginTransmission(int a) { tx_addr = (uint8_t)a; txbuf.clear(); }
uint8_t TwoWire::endTransmission(bool s) { (void)s; return i2c_tx(tx_addr, txbuf); }
uint8_t TwoWire::endTransmission(void) { return endTransmission(true); }
size_t TwoWire::requestFrom(uint16_t a, size_t n, bool s) { (void)s; return i2c_rx((uint8_t)a, n); }
uint8_t TwoWire::requestFrom(uint16_t a, uint8_t n, bool s) { (void)s; return (uint8_t)i2c_rx((uint8_t)a, n); }
uint8_t TwoWire::requestFrom(uint16_t a, uint8_t n, uint8_t s) { (void)s; return (uint8_t)i2c_rx((uint8_t)a, n); }
size_t TwoWire::requestFrom(uint8_t a, size_t n, bool s) { (void)s; return i2c_rx(a, n); }
uint8_t TwoWire::requestFrom(uint16_t a, uint8_t n) { return (uint8_t)i2c_rx((uint8_t)a, n); }
uint8_t TwoWire::requestFrom(uint8_t a, uint8_t n, uint8_t s) { (void)s; return (uint8_t)i2c_rx(a, n); }
uint8_t TwoWire::requestFrom(uint8_t a, uint8_t n) { return (uint8_t)i2c_rx(a, n); }
uint8_t TwoWire::requestFrom(int a, int n, int s) { (void)s; return (uint8_t)i2c_rx((uint8_t)a, (size_t)n); }
uint8_t TwoWire::requestFrom(int a, int n) { return (uint8_t)i2c_rx((uint8_t)a, (size_t)n); }
#endif

// ------------------------------------------------------------------ Preferences (NVS)
static std::map<std::string, double> nvs;
bool Preferences::begin(const char *n, bool ro, const char *p) { (void)n; (void)ro; (void)p; return true; }
size_t Preferences::putUChar(const char *k, uint8_t v) { nvs[k] = v; return 1; }
size_t Preferences::putUInt(const char *k, uint32_t v) { nvs[k] = v; return 4; }
size_t Preferences::putLong(const char *k, int32_t v) { nvs[k] = v; return 4; }
size_t Preferences::putFloat(const char *k, float_t v) { nvs[k] = v; return 4; }
size_t Preferences::putBool(const char *k, bool v) { nvs[k] = v ? 1 : 0; return 1; }
uint8_t Preferences::getUChar(const char *k, uint8_t d) { return nvs.count(k) ? (uint8_t)nvs[k] : d; }
uint32_t Preferences::getUInt(const char *k, uint32_t d) { return nvs.count(k) ? (uint32_t)nvs[k] : d; }
int32_t Preferences::getLong(const char *k, int32_t d) { return nvs.count(k) ? (int32_t)nvs[k] : d; }
float_t Preferences::getFloat(const char *k, float_t d) { return nvs.count(k) ? (float_t)nvs[k] : d; }
bool Preferences::getBool(const char *k, bool d) { return nvs.count(k) ? nvs[k] != 0 : d; }
static std::map<std::string, std::string> nvs_str;
size_t Preferences::putString(const char *k, const String &v) { nvs_str[k] = v.c_str(); return v.length(); }
String Preferences::getString(const char *k, const String &d) { return nvs_str.count(k) ? String(nvs_str[k].c_str()) : d; }
bool Preferences::remove(const char *k) { bool had = nvs.erase(k) + nvs_str.erase(k) > 0; return had; }
void world::nvs_set(const std::string &k, double v) { nvs[k] = v; }
void world::nvs_set_str(const std::string &k, const std::string &v) { nvs_str[k] = v; }
bool world::nvs_has(const std::string &k) { return nvs.count(k) || nvs_str.count(k); }
std::string world::nvs_get_str(const std::string &k) { return nvs_str.count(k) ? nvs_str[k] : std::string(); }
double world::nvs_get(const std::string &k) { return nvs.count(k) ? nvs[k] : NAN; }

// ------------------------------------------------------------------ HX711 (10 SPS)
void HX711::begin(byte dout, byte sck, byte gain) { (void)dout; (void)sck; (void)gain; hx_powered = true; hx_conv_at = now_ms + 100; }
bool HX711::is_ready() { return hx_ok && hx_powered && now_ms >= hx_conv_at; }
void HX711::wait_ready(unsigned long d) { (void)d; for (int i = 0; i < 100000 && !is_ready(); i++) delay(1); }
bool HX711::wait_ready_retry(int r, unsigned long d) { for (int i = 0; i < r; i++) { if (is_ready()) return true; delay(d ? d : 1); } return false; }
bool HX711::wait_ready_timeout(unsigned long timeout, unsigned long d) {
  (void)d;
  uint64_t t0 = now_ms;
  while (!is_ready()) {
    if (now_ms - t0 >= timeout) return false;
    delay(1);
  }
  return true;
}
void HX711::set_gain(byte g) { (void)g; }
long HX711::read() {
  wait_ready();
  hx_conv_at = now_ms + 100;
  double noise = 0;
  if (hx_noise_counts > 0) {
    rnd = rnd * 1103515245u + 12345u;
    noise = ((double)((rnd >> 8) % 2001) / 1000.0 - 1.0) * hx_noise_counts;
  }
  long v = std::lround(weight_g * hx_counts_per_g + noise) + hx_offset;
  v = std::max(-8388608L, std::min(8388607L, v));  // HX711: kode 24-bit, jenuh di 800000h / 7FFFFFh
  return v;
}
void HX711::power_down() { pin_level[4] = HIGH; hx_powered = false; hx_power_downs++; }
void HX711::power_up() {
  pin_level[4] = LOW;
  if (!hx_powered) { hx_powered = true; hx_conv_at = now_ms + 400; }
}

// ------------------------------------------------------------------ sleep / RTC GPIO
esp_err_t esp_sleep_enable_timer_wakeup(uint64_t us) { sleep_timer_us = us; return ESP_OK; }
esp_err_t esp_sleep_enable_ext1_wakeup(uint64_t mask, esp_sleep_ext1_wakeup_mode_t mode) {
  sleep_ext1_mask = mask;
  sleep_ext1_mode = (int)mode;
  return ESP_OK;
}
void esp_deep_sleep_start(void) { throw DeepSleepSignal(); }
esp_sleep_wakeup_cause_t esp_sleep_get_wakeup_cause(void) { return (esp_sleep_wakeup_cause_t)wake_cause; }
uint32_t esp_sleep_get_wakeup_causes(void) { return 1u << wake_cause; }
uint64_t esp_sleep_get_ext1_wakeup_status(void) { return ext1_status; }
esp_err_t rtc_gpio_deinit(gpio_num_t g) { rtc_log.push_back("deinit " + std::to_string((int)g)); return ESP_OK; }
esp_err_t rtc_gpio_hold_en(gpio_num_t g) {
  rtc_log.push_back("hold_en " + std::to_string((int)g) + " level " + std::to_string(pin_level[(int)g]));
  return ESP_OK;
}
esp_err_t rtc_gpio_hold_dis(gpio_num_t g) { rtc_log.push_back("hold_dis " + std::to_string((int)g)); return ESP_OK; }

// ------------------------------------------------------------------ FreeRTOS queue
struct QueueDefinition {
  size_t len, item;
  std::deque<std::vector<uint8_t>> q;
};
QueueHandle_t xQueueCreate(UBaseType_t len, UBaseType_t item) { return new QueueDefinition{len, item, {}}; }
BaseType_t xQueueSend(QueueHandle_t q, const void *p, TickType_t w) {
  (void)w;
  if (q->q.size() >= q->len) return errQUEUE_FULL;
  const uint8_t *b = (const uint8_t *)p;
  q->q.push_back(std::vector<uint8_t>(b, b + q->item));
  return pdTRUE;
}
BaseType_t xQueueReceive(QueueHandle_t q, void *p, TickType_t w) {
  (void)w;
  if (q->q.empty()) return pdFALSE;
  memcpy(p, q->q.front().data(), q->item);
  q->q.pop_front();
  return pdTRUE;
}

// ------------------------------------------------------------------ esp-mqtt (fake broker)
esp_mqtt_client_handle_t esp_mqtt_client_init(const esp_mqtt_client_config_t *cfg) {
  esp_mqtt_client *c = new esp_mqtt_client();
#if ESP_IDF_VERSION_MAJOR >= 5
  c->uri = cfg->broker.address.uri ? cfg->broker.address.uri : "";
  c->client_id = cfg->credentials.client_id ? cfg->credentials.client_id : "";
  c->user = cfg->credentials.username ? cfg->credentials.username : "";
  c->pass = cfg->credentials.authentication.password ? cfg->credentials.authentication.password : "";
  c->lwt_topic = cfg->session.last_will.topic ? cfg->session.last_will.topic : "";
  c->lwt_msg = cfg->session.last_will.msg ? cfg->session.last_will.msg : "";
  c->lwt_qos = cfg->session.last_will.qos;
  c->lwt_retain = cfg->session.last_will.retain;
  c->keepalive = cfg->session.keepalive;
  c->persistent = cfg->session.disable_clean_session;
#else
  c->uri = cfg->uri ? cfg->uri : "";
  c->client_id = cfg->client_id ? cfg->client_id : "";
  c->user = cfg->username ? cfg->username : "";
  c->pass = cfg->password ? cfg->password : "";
  c->lwt_topic = cfg->lwt_topic ? cfg->lwt_topic : "";
  c->lwt_msg = cfg->lwt_msg ? cfg->lwt_msg : "";
  c->lwt_qos = cfg->lwt_qos;
  c->lwt_retain = cfg->lwt_retain;
  c->keepalive = cfg->keepalive;
  c->persistent = cfg->disable_clean_session != 0;
#endif
  broker_log.push_back("INIT uri=" + c->uri + " client_id=" + c->client_id + " user=" + c->user + " lwt=" + c->lwt_topic + ":" +
                       c->lwt_msg + " qos=" + std::to_string(c->lwt_qos) + " retain=" + std::to_string(c->lwt_retain) +
                       " keepalive=" + std::to_string(c->keepalive) + " persistent=" + std::to_string(c->persistent));
  g_client = c;
  return c;
}
esp_err_t esp_mqtt_client_register_event(esp_mqtt_client_handle_t c, esp_mqtt_event_id_t e, esp_event_handler_t h, void *arg) {
  if (e != MQTT_EVENT_ANY) broker_log.push_back("register_event for a single event id");
  c->handler = h;
  c->arg = arg;
  return ESP_OK;
}
esp_err_t esp_mqtt_client_start(esp_mqtt_client_handle_t c) {
  if (c->started) return ESP_FAIL;
  c->started = true;
  c->next_attempt = now_ms + 200;
  broker_log.push_back("START");
  return ESP_OK;
}
esp_err_t esp_mqtt_client_stop(esp_mqtt_client_handle_t c) {
  if (!c->started) return ESP_FAIL;
  if (c->connected) broker_log.push_back("DISCONNECT clean (Last Will dibuang broker)");
  c->connected = false;
  c->started = false;
  pend.clear();
  broker_log.push_back("STOP");
  return ESP_OK;
}
int esp_mqtt_client_publish(esp_mqtt_client_handle_t c, const char *topic, const char *data, int len, int qos, int retain) {
  if (!c || !c->started) return -1;
  std::string payload = len > 0 ? std::string(data, (size_t)len) : std::string(data ? data : "");
  int id = qos > 0 ? c->next_id++ : 0;
  if (!c->connected) {
    if (qos == 0) return -1;
    c->outbox.push_back({now_ms, topic, payload, qos, retain != 0, id, false});
    return id;
  }
  record_pub(topic, payload, qos, retain != 0, id, false);
  if (qos > 0 && !drop_acks) pend.push_back({now_ms + 30, MQTT_EVENT_PUBLISHED, "", "", id, false});
  return id;
}
#if ESP_IDF_VERSION_MAJOR >= 5
int esp_mqtt_client_subscribe_single(esp_mqtt_client_handle_t c, const char *topic, int qos)
#else
int esp_mqtt_client_subscribe(esp_mqtt_client_handle_t c, const char *topic, int qos)
#endif
{
  (void)qos;
  if (!c->connected) return -1;
  c->subs.insert(topic);
  subscriptions.push_back(topic);
  int id = c->next_id++;
  auto it = retained.find(topic);
  if (it != retained.end()) pend.push_back({now_ms + 40, MQTT_EVENT_DATA, topic, it->second, 0, true});
  return id;
}
