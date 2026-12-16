#pragma once
#include "Arduino.h"
// Mock with the public API of "HX711 Arduino Library" (bogde) 0.7.5, signatures from its header.
class HX711 {
 public:
  void begin(byte dout, byte pd_sck, byte gain = 128);
  bool is_ready();
  void wait_ready(unsigned long delay_ms = 0);
  bool wait_ready_retry(int retries = 3, unsigned long delay_ms = 0);
  bool wait_ready_timeout(unsigned long timeout = 1000, unsigned long delay_ms = 0);
  void set_gain(byte gain = 128);
  long read();
  void power_down();
  void power_up();
};
