// Simulated world for host tests of sketch.ino (own code, not from any download).
#pragma once
#include <stdint.h>
#include <string>
#include <vector>
#include <map>
#include <functional>

namespace world {
extern uint64_t now_ms;
extern int pin_level[40];
extern int pin_mode[40];
extern std::vector<std::pair<uint64_t, int>> led_log;  // (t, level) changes of GPIO13
// light
extern double lux;
extern bool bh1750_ok, bh1750_on;
extern uint8_t bh1750_addr;
extern std::vector<uint8_t> bh1750_cmds;
// load cell / HX711
extern double weight_g, hx_counts_per_g, hx_noise_counts;
extern long hx_offset;
extern bool hx_ok, hx_powered;
extern int hx_power_downs;
// MPU6050
extern double ax, ay, az;
extern bool mpu_ok;
extern uint8_t mpu_addr;
extern uint8_t mpu_regs[128];
extern std::vector<std::pair<uint8_t, uint8_t>> mpu_writes;
void mpu_raise_int();
// battery (mV at the cell; the divider/pot halves it)
extern double vbat_mv;
// serial
void serial_input(const std::string &line);
extern std::vector<std::pair<uint64_t, std::string>> serial_lines;
extern bool echo;
// wifi
extern bool ap_available;
extern int wifi_fail_reason;      // alasan DISCONNECTED saat AP tidak tersedia (201 = NO_AP_FOUND)
extern bool wifi_autoretry;       // false = driver berhenti mencoba setelah gagal (sampai reconnect/begin)
extern int wifi_reconnects;       // jumlah panggilan WiFi.reconnect()
// mqtt broker
struct Msg { uint64_t t; std::string topic, payload; int qos; bool retain; int msg_id; bool from_broker; };
extern std::vector<Msg> published;
extern std::map<std::string, std::string> retained;
extern std::vector<std::string> broker_log;
extern std::vector<std::string> subscriptions;
extern bool broker_up, drop_acks;
extern int broker_tcp_errno;      // broker_up = false: errno koneksi TCP (0 = timeout tanpa jawaban)
extern int broker_refuse_rc;      // != 0: broker menolak CONNECT dengan kode CONNACK ini
extern int mqtt_error_events;
void broker_inject(const std::string &topic, const std::string &payload, bool retain);
// sleep / rtc (real-hardware build)
extern int wake_cause;
extern uint64_t ext1_status;
extern uint64_t sleep_timer_us, sleep_ext1_mask;
extern int sleep_ext1_mode;
extern std::vector<std::string> rtc_log;
extern int restarts;
// NVS (Preferences) untuk menyiapkan kondisi sebelum setup()
void nvs_set(const std::string &key, double v);
void nvs_set_str(const std::string &key, const std::string &v);
bool nvs_has(const std::string &key);
std::string nvs_get_str(const std::string &key);
double nvs_get(const std::string &key);
// timeline
void at(uint64_t t_ms, std::function<void()> fn);
void advance(uint64_t ms);
void tick1();
}  // namespace world

struct RestartSignal {};
struct DeepSleepSignal {};
