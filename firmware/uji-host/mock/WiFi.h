#pragma once
#include "Arduino.h"
#include <functional>
typedef enum { WIFI_MODE_NULL = 0, WIFI_MODE_STA, WIFI_MODE_AP, WIFI_MODE_APSTA } wifi_mode_t;
#define WIFI_OFF WIFI_MODE_NULL
#define WIFI_STA WIFI_MODE_STA
typedef enum { WL_IDLE_STATUS = 0, WL_NO_SSID_AVAIL = 1, WL_SCAN_COMPLETED = 2, WL_CONNECTED = 3, WL_CONNECT_FAILED = 4, WL_CONNECTION_LOST = 5, WL_DISCONNECTED = 6 } wl_status_t;
class IPAddress {
 public:
  String toString() const { return String("10.10.0.2"); }
};
typedef enum { ARDUINO_EVENT_NONE = 0, ARDUINO_EVENT_WIFI_STA_DISCONNECTED = 7, ARDUINO_EVENT_MAX = 100 } arduino_event_id_t;
typedef enum {
  WIFI_REASON_UNSPECIFIED = 1, WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT = 15, WIFI_REASON_BEACON_TIMEOUT = 200,
  WIFI_REASON_NO_AP_FOUND = 201, WIFI_REASON_AUTH_FAIL = 202
} wifi_err_reason_t;
typedef struct { uint8_t ssid[32]; uint8_t ssid_len; uint8_t bssid[6]; uint16_t reason; int8_t rssi; } wifi_event_sta_disconnected_t;
typedef union { wifi_event_sta_disconnected_t wifi_sta_disconnected; } arduino_event_info_t;
typedef std::function<void(arduino_event_id_t, arduino_event_info_t)> WiFiEventFuncCb;
class WiFiClass {
 public:
  static bool mode(wifi_mode_t m);
  wl_status_t begin(const char *ssid, const char *passphrase = NULL, int32_t channel = 0, const uint8_t *bssid = NULL, bool connect = true);
  wl_status_t status();
  bool disconnect(bool wifioff = false, bool eraseap = false, unsigned long timeoutLength = 100);
  int8_t RSSI();
  IPAddress localIP();
  int onEvent(WiFiEventFuncCb cb, arduino_event_id_t event = ARDUINO_EVENT_MAX);
  bool reconnect();
  const char *disconnectReasonName(wifi_err_reason_t reason);
};
extern WiFiClass WiFi;
