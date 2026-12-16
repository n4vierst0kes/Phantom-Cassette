#pragma once
#include "Arduino.h"
#include <math.h>
class Preferences {
 public:
  bool begin(const char *name, bool readOnly = false, const char *partition_label = NULL);
  size_t putUChar(const char *key, uint8_t value);
  size_t putUInt(const char *key, uint32_t value);
  size_t putLong(const char *key, int32_t value);
  size_t putFloat(const char *key, float_t value);
  size_t putBool(const char *key, bool value);
  uint8_t getUChar(const char *key, uint8_t defaultValue = 0);
  uint32_t getUInt(const char *key, uint32_t defaultValue = 0);
  int32_t getLong(const char *key, int32_t defaultValue = 0);
  float_t getFloat(const char *key, float_t defaultValue = NAN);
  bool getBool(const char *key, bool defaultValue = false);
  size_t putString(const char *key, const String &value);
  String getString(const char *key, const String &defaultValue = String());
  bool remove(const char *key);
};
