#!/bin/bash
# Uji logika sketch.ino di PC dengan g++ (tanpa ESP32 dan tanpa Wokwi).
# Sensor, Wi-Fi, NVS dan broker MQTT diganti tiruan di folder mock/; header esp-mqtt diambil dari core asli.
#
# Pakai: ./jalankan.sh <folder berisi mqtt_client.h dan esp_idf_version.h> <versi mayor core: 2|3|4>
# Contoh: ./jalankan.sh ~/header-esp-mqtt 3
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
HDR=${1:?"isi folder yang berisi mqtt_client.h dan esp_idf_version.h"}
CORE=${2:-3}
SKETCH=${SKETCH:-$HERE/../sketch.ino}
OUT=$HERE/hasil
std=gnu++2a
[ "$CORE" = 2 ] && std=gnu++11
mkdir -p "$OUT"
for SIM in 1 0; do
  D="-DMOCK_CORE_MAJOR=$CORE -DSIMULASI_WOKWI=$SIM"
  [ "$SIM" = 1 ] && D="$D -DMOCK_WOKWI_HX"
  INC="-I$HERE/mock -I$HDR"
  echo "== kompilasi SIMULASI_WOKWI=$SIM (core $CORE)"
  g++ -std=$std -Wall -Wextra -Wno-unused-parameter -Wno-missing-field-initializers $D $INC -x c++ -c "$SKETCH" -o "$OUT/sketch$SIM.o" || exit 1
  g++ -std=$std -w $D $INC -c "$HERE/mock_impl.cpp" -o "$OUT/mock$SIM.o" || exit 1
  g++ -std=$std -w $D $INC -c "$HERE/test_main.cpp" -o "$OUT/test$SIM.o" || exit 1
  g++ "$OUT/sketch$SIM.o" "$OUT/mock$SIM.o" "$OUT/test$SIM.o" -o "$OUT/uji$SIM" || exit 1
done
gagal=0
for s in boot reed lux tamper weight shock freeze suspicious normal sensorfail offline mqttcmd armed commands; do
  "$OUT/uji1" "$s" || gagal=1
done
"$OUT/uji0" hw || gagal=1
[ $gagal = 0 ] && echo "== SEMUA SKENARIO LULUS" || echo "== ADA SKENARIO GAGAL"
exit $gagal
