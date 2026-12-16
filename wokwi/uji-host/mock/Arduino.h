// Minimal Arduino-ESP32 API for host tests (own code). Signatures follow the real core
// headers of 2.0.17 / 3.3.13 / 4.0.0 (checked by grep); behaviour is simulated by world.h.
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdarg.h>
#include <math.h>
#include <sys/time.h>
#include <string>
#include <algorithm>
#include "esp_sleep.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"

int mock_gettimeofday(struct timeval *tv, void *tz);
#define gettimeofday mock_gettimeofday

typedef uint8_t byte;
typedef bool boolean;

#define HIGH 0x1
#define LOW 0x0
#define INPUT 0x01
#define OUTPUT 0x03
#define PULLUP 0x04
#define INPUT_PULLUP 0x05
#define PULLDOWN 0x08
#define INPUT_PULLDOWN 0x09
#define RTC_DATA_ATTR

unsigned long mock_millis_ul();
static inline uint32_t millis() { return (uint32_t)mock_millis_ul(); }  // 32-bit like ESP32
void delay(uint32_t ms);
void pinMode(uint8_t pin, uint8_t mode);
void digitalWrite(uint8_t pin, uint8_t val);
int digitalRead(uint8_t pin);
uint16_t analogRead(uint8_t pin);
#if MOCK_CORE_MAJOR >= 4
int32_t analogReadMilliVolts(uint8_t pin);
#else
uint32_t analogReadMilliVolts(uint8_t pin);
#endif

class __FlashStringHelper;
#define F(s) (reinterpret_cast<const __FlashStringHelper *>(s))

class String {
 public:
  String() {}
  String(const char *s) : s_(s ? s : "") {}
  String(const String &o) = default;
  String &operator=(const String &o) = default;
  String &operator=(const char *s) { s_ = s ? s : ""; return *this; }
  String &operator+=(char c) { s_ += c; return *this; }
  String &operator+=(const char *c) { s_ += c; return *this; }
  unsigned int length() const { return (unsigned int)s_.size(); }
  const char *c_str() const { return s_.c_str(); }
  bool operator==(const char *c) const { return s_ == c; }
  bool operator==(const String &o) const { return s_ == o.s_; }
  bool startsWith(const String &p) const { return s_.compare(0, p.s_.size(), p.s_) == 0; }
  bool startsWith(const char *p) const { return startsWith(String(p)); }
  String substring(unsigned int b) const { return b >= s_.size() ? String("") : String(s_.substr(b).c_str()); }
  float toFloat() const { return (float)atof(s_.c_str()); }
  void trim() {
    size_t a = s_.find_first_not_of(" \t\r\n");
    if (a == std::string::npos) { s_.clear(); return; }
    size_t b = s_.find_last_not_of(" \t\r\n");
    s_ = s_.substr(a, b - a + 1);
  }
  void toLowerCase() { for (auto &ch : s_) ch = (char)tolower((unsigned char)ch); }

 private:
  std::string s_;
};

class Print {
 public:
  virtual ~Print() {}
  virtual size_t write(uint8_t c) = 0;
  size_t write(const char *s) { size_t n = 0; while (*s) n += write((uint8_t)*s++); return n; }
  size_t print(const char *s) { return write(s); }
  size_t print(const String &s) { return write(s.c_str()); }
  size_t print(const __FlashStringHelper *s) { return write(reinterpret_cast<const char *>(s)); }
  size_t println() { return write("\r\n"); }
  size_t println(const char *s) { return print(s) + println(); }
  size_t println(const String &s) { return print(s) + println(); }
  size_t println(const __FlashStringHelper *s) { return print(s) + println(); }
  size_t printf(const char *format, ...) __attribute__((format(printf, 2, 3)));
};

class HardwareSerial : public Print {
 public:
  void begin(unsigned long baud) { (void)baud; }
  int available();
  int read();
  void flush() {}
  size_t write(uint8_t c) override;
  using Print::write;
};
extern HardwareSerial Serial;

class EspClass {
 public:
  void restart();
  uint64_t getEfuseMac();
};
extern EspClass ESP;
