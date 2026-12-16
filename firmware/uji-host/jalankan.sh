#!/bin/bash
# Uji logika firmware alat fisik (phantomcassette_probe.ino) di PC dengan g++, tanpa ESP32.
# Sensor (BH1750, MPU6050, HX711, reed, tamper), Wi-Fi, NVS, deep sleep dan broker MQTT diganti tiruan
# di folder mock/; header esp-mqtt (mqtt_client.h, esp_idf_version.h) diambil dari core Arduino-ESP32 asli.
#
# Pakai: ./jalankan.sh <folder berisi mqtt_client.h dan esp_idf_version.h> <versi mayor core: 2|3|4>
# Contoh: ./jalankan.sh ~/header-esp-mqtt/3.3.13 3
# Kedua header ada di instalasi core Arduino-ESP32 (folder Arduino15/packages/esp32); salin ke satu folder.
# Butuh g++ (Linux, WSL, atau macOS).
#
# secrets.h milik Anda TIDAK dipakai: sketch disalin ke hasil/src dan memakai secrets-uji/secrets.h (nilai palsu).
# Varian yang diuji:
#   A  PRATINJAU_SKOR=1, HAS_BATTERY_SENSE=1, timbangan sudah dikalibrasi  -> logika event, skor, perintah
#   B  bawaan (seperti yang di-upload), timbangan sudah dikalibrasi        -> logika event tanpa pratinjau skor
#   C  bawaan, timbangan belum dikalibrasi                                 -> tidur asli, diagnosis, broker, kalibrasi,
#                                                                             jendela 30 s mode Armed setelah reset
#   D  bawaan, secrets.h = salinan secrets.h.example                       -> peringatan isi contoh
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
HDR=${1:?"isi folder yang berisi mqtt_client.h dan esp_idf_version.h"}
CORE=${2:-3}
SKETCH=${SKETCH:-$HERE/../phantomcassette_probe/phantomcassette_probe.ino}
CONTOH=${CONTOH:-$(dirname "$SKETCH")/secrets.h.example}
OUT=$HERE/hasil
std=gnu++2a
[ "$CORE" = 2 ] && std=gnu++11
mkdir -p "$OUT/src" "$OUT/secrets-contoh"
cp "$SKETCH" "$OUT/src/phantomcassette_probe.cpp" || exit 1
cp "$CONTOH" "$OUT/secrets-contoh/secrets.h" || exit 1

bangun() {  # bangun <nama varian> <folder secrets.h> [flag -D ...]
  local N=$1 SEC=$2
  shift 2
  local D="-DMOCK_CORE_MAJOR=$CORE $*"
  local INC="-I$HERE/mock -I$HDR -I$SEC"
  echo "== kompilasi varian $N (core $CORE) $*"
  g++ -std=$std -Wall -Wextra -Wno-unused-parameter -Wno-missing-field-initializers $D $INC -c "$OUT/src/phantomcassette_probe.cpp" -o "$OUT/sketch-$N.o" || exit 1
  g++ -std=$std -w $D $INC -c "$HERE/mock_impl.cpp" -o "$OUT/mock-$N.o" || exit 1
  g++ -std=$std -w $D $INC -c "$HERE/test_main.cpp" -o "$OUT/test-$N.o" || exit 1
  g++ "$OUT/sketch-$N.o" "$OUT/mock-$N.o" "$OUT/test-$N.o" -o "$OUT/uji-$N" || exit 1
}

bangun A "$HERE/secrets-uji" -DPRATINJAU_SKOR=1 -DHAS_BATTERY_SENSE=1 -DMOCK_PRELOAD_CAL
bangun B "$HERE/secrets-uji" -DMOCK_PRELOAD_CAL
bangun C "$HERE/secrets-uji"
bangun D "$OUT/secrets-contoh"

gagal=0
jalan() {  # jalan <varian> <skenario...>
  local N=$1
  shift
  for s in "$@"; do
    echo "-- varian $N"
    "$OUT/uji-$N" "$s" || gagal=1
  done
}
jalan A boot reed lux tamper weight shock freeze suspicious normal sensorfail offline mqttcmd commands
jalan B boot reed lux tamper weight shock sensorfail offline mqttcmd
jalan C hw diag broker uri alamat kalibrasi armedboot armedtidur
jalan D contoh
[ $gagal = 0 ] && echo "== SEMUA SKENARIO LULUS (core $CORE)" || echo "== ADA SKENARIO GAGAL (core $CORE)"
exit $gagal
