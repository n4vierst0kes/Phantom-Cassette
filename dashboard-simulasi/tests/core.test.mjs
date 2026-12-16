// Uji inti (tanpa browser): riwayat, simulator, mesin aturan, skenario demo A–D.
import { createPinia, setActivePinia } from 'pinia';
import { useFleet, clock } from '../src/stores/fleet.js';
import { useSettings } from '../src/stores/settings.js';

setActivePinia(createPinia());
const t0 = performance.now();
const fleet = useFleet();
const settings = useSettings();
fleet.init();
const initMs = performance.now() - t0;
fleet.sim.stop(); // kendalikan waktu secara manual

let fails = 0;
const check = (cond, msg) => { console.log((cond ? 'LULUS ' : 'GAGAL ') + msg); if (!cond) fails++; };

console.log(`init ${initMs.toFixed(0)} ms`);
const trips = fleet.trips;
const tiers = { low: 0, medium: 0, high: 0 };
for (const t of trips) tiers[t.tier]++;
console.log('perangkat', fleet.deviceList.length, '| trip', trips.length, '| event', fleet.events.length, '| alert', fleet.alerts.length, '| terbuka', fleet.openAlerts.length);
console.log('tier', tiers, '| aktif', fleet.activeTrips.map((t) => `${t.deviceId}:${t.zone}:${t.score}`).join(' '));
const codes = {};
for (const e of fleet.events) if (e.code && e.counted) codes[e.code] = (codes[e.code] || 0) + 1;
console.log('kode terhitung', codes);
console.log('status', fleet.deviceList.map((d) => `${d.id}:${d.status}:${d.mode}`).join(' '));
check(trips.length > 150, 'riwayat berisi > 150 trip');
check(tiers.high > 3 && tiers.medium > 10, 'ada trip sedang dan tinggi');
const p1 = fleet.activeTrip('probe01');
check(!!p1 && p1.zone === 'TRANSIT' && !!p1.sealedAt, 'probe01 sudah di Transit dan ter-seal saat dashboard dibuka');
check(fleet.telemetryOf('probe01').length > 300, 'buffer telemetri probe01 terisi (' + fleet.telemetryOf('probe01').length + ' titik)');

// Jalankan waktu manual
let now = Date.now();
clock.now = () => now;
const run = (ms) => { const end = now + ms; while (now < end) { now += 200; fleet.sim.tick(now, 200); if (now % 1000 < 200) fleetWatch(); } };
const fleetWatch = () => fleet.sim && fleet.$state; // watchdog dijalankan lewat interval asli; panggil manual di bawah
const watchdogTick = () => {};

function scenario(key, maxMs = 120000) {
  fleet.simRunScenario('probe01', key);
  const end = now + maxMs;
  let nextWd = now;
  while (now < end) {
    now += 200;
    fleet.sim.tick(now, 200);
    if (now >= nextWd) { fleet.watchdog(now); nextWd = now + 1000; }
    if (!fleet.sim.scenario || fleet.sim.scenario.done) break;
  }
  const sc = fleet.sim.scenario;
  return sc;
}

let sc = scenario('A');
let trip = fleet.trips.find((t) => t.deviceId === 'probe01');
console.log('A:', sc?.caption, '| trip', trip.id, trip.status, 'skor', trip.score, Object.keys(trip.codes));
check(trip.status === 'closed' && trip.score === 0, 'Skenario A: trip ditutup dengan skor 0');

sc = scenario('B');
trip = fleet.activeTrip('probe01');
console.log('B:', sc?.caption, '| skor', trip?.score, trip && Object.keys(trip.codes), 'alert', trip?.alertId);
check(trip && trip.score === 100 && ['C1', 'C2', 'C4'].every((c) => trip.codes[c]), 'Skenario B: skor 100 dengan C1 C2 C4');
check(!!trip?.alertId, 'Skenario B: alert dibuat');
const wd = fleet.events.filter((e) => e.tripId === trip.id && e.type === 'WEIGHT_DELTA');
console.log('  WEIGHT_DELTA', wd.map((e) => e.value), 'baseline', trip.baseline);
check(wd.length === 1 && Math.abs(wd[0].value + 200) <= 6, 'Skenario B: WEIGHT_DELTA ≈ −200 g');

// Ack
fleet.ack(trip.alertId, { note: 'uji' });
check(fleet.alertById(trip.alertId).status === 'acked', 'Ack alert berhasil');

sc = scenario('C', 60000);
const st = fleet.devices.probe01;
console.log('C:', sc?.caption, '| status', st.status, st.mode);
const cEvents = fleet.events.filter((e) => e.deviceId === 'probe01').slice(-6).map((e) => e.type + (e.code ? '/' + e.code : ''));
console.log('  event terakhir', cEvents.join(' '));
check(st.mode === 'live', 'Skenario C: kembali ke mode Live');

// D butuh watchdog untuk C8: dipanggil manual tiap 1 detik waktu simulasi
sc = (function () {
  fleet.simRunScenario('probe01', 'D');
  const end = now + 140000;
  let nextWd = now;
  while (now < end) {
    now += 200;
    fleet.sim.tick(now, 200);
    if (now >= nextWd) { fleet.watchdog(now); nextWd = now + 1000; }
    if (!fleet.sim.scenario || fleet.sim.scenario.done) break;
  }
  return fleet.sim.scenario;
})();
trip = fleet.activeTrip('probe01');
console.log('D:', sc?.caption, '| skor', trip?.score, trip && Object.keys(trip.codes), 'status', fleet.devices.probe01.status);
check(trip && trip.codes.C7 && trip.codes.C8 && trip.codes.C9 && trip.score === 100, 'Skenario D: C7, C8, C9 tercatat, skor 100');

// Last Will yang tiba saat probe baru saja mengirim data: ditunda, lalu diabaikan atau diterapkan
{
  const id = 'probe11';
  const d = fleet.devices[id];
  const tel = (seq) => JSON.stringify({ seq, lux: 2, g: 500, ax: 0, ay: 0, az: 1, lid: 0, reed: 0, tamper: 0, bat: 4000, rssi: -60, up: 100 + seq, mode: 'live', sealed: 0 });
  const stale0 = d.staleWills;
  const at = now + 1000;
  fleet.ingest(`pc/${id}/status`, 'online', { at });
  fleet.ingest(`pc/${id}/telemetry`, tel(1), { at: at + 500 });
  fleet.ingest(`pc/${id}/status`, 'offline', { at: at + 1000 });
  check(d.status === 'online' && d.willPendingAt === at + 1000, 'Last Will yang datang cepat ditunda, status masih online');
  fleet.ingest(`pc/${id}/telemetry`, tel(2), { at: at + 2500 });
  check(d.status === 'online' && d.willPendingAt == null && d.staleWills === stale0 + 1, 'probe masih mengirim data: Last Will diabaikan sebagai usang');
  fleet.ingest(`pc/${id}/status`, 'offline', { at: at + 4000 });
  fleet.watchdog(at + 8000);
  check(d.status === 'online', 'belum 5 detik: status belum diubah');
  fleet.watchdog(at + 9100);
  check(d.status === 'offline' && d.statusAt === at + 4000, 'tanpa data lanjutan: offline diterapkan dengan waktu Last Will');
  fleet.ingest(`pc/${id}/status`, 'offline', { at: at + 60000, retain: true });
  check(d.status === 'offline', 'Last Will retained (saat dashboard baru tersambung) langsung diterapkan');
}

// Timbangan belum dikalibrasi (firmware hw-v1.0 mengirim "cal": 0, g null) bukan kegagalan HX711
{
  const id = 'probe12';
  const d = fleet.devices[id];
  const tel = (seq, extra) => JSON.stringify({ seq, lux: 2, g: null, ax: 0, ay: 0, az: 1, lid: 0, reed: 0, tamper: 0, bat: 0, rssi: -60, up: seq, mode: 'live', sealed: 0, ...extra });
  const at = now + 200000;
  delete d.faults.hx711;
  fleet.ingest(`pc/${id}/telemetry`, tel(1, { cal: 0 }), { at });
  check(d.t.cal === 0 && d.faults.hx711 == null, 'g null dengan cal 0: dicatat belum dikalibrasi, bukan HX711 gagal');
  fleet.ingest(`pc/${id}/telemetry`, tel(2, { cal: 1 }), { at: at + 2000 });
  check(d.faults.hx711 === at + 2000, 'g null dengan cal 1: HX711 gagal dibaca');
  delete d.faults.hx711;
  fleet.ingest(`pc/${id}/telemetry`, tel(3, {}), { at: at + 4000 });
  check(d.t.cal == null && d.faults.hx711 === at + 4000, 'firmware lama tanpa field cal: g null tetap dianggap HX711 gagal');
}

console.log(fails ? `\n${fails} cek GAGAL` : '\nSemua cek lulus');
process.exit(fails ? 1 : 0);
