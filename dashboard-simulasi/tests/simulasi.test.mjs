// Uji fitur edisi simulasi (tanpa browser): ambang probe virtual, kalibrasi timbangan, peluang
// anomali per kode, parameter fisik per probe, data demo, tempo dan langkah manual skenario,
// simpan/muat konfigurasi. Dijalankan terpisah dari core.test.mjs agar status modul tidak tercampur.
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { useFleet, clock } from '../src/stores/fleet.js';
import { useSettings, DEFAULT_SIM, CONFIG_FORMAT } from '../src/stores/settings.js';
import { FIRMWARE, FIRMWARE_DEFAULTS } from '../src/domain/constants.js';
import { tripC2Threshold } from '../src/domain/rules.js';
import { anomalyTable, ANOMALY_BASE, ANOMALY_CODES } from '../src/sim/anomaly.js';
import { compressJson, parseStored } from '../src/lib/storage.js';
import { parseScenario, predictScenario, estimateMs, ACTIONS } from '../src/sim/jsonScenario.js';
import { EXAMPLE_TEXT, EXAMPLE_FILE } from '../src/sim/contohSkenario.js';
import { readFileSync, existsSync } from 'node:fs';

const fmtK = (n) => n.toLocaleString('id-ID');

setActivePinia(createPinia());
const fleet = useFleet();
const settings = useSettings();

let now = Date.now();
clock.now = () => now;
fleet.init();
fleet.sim.stop(); // waktu dikendalikan manual

let fails = 0;
const check = (cond, msg) => {
  console.log((cond ? 'LULUS ' : 'GAGAL ') + msg);
  if (!cond) fails++;
};
const run = (ms) => {
  const end = now + ms;
  let nextWd = now;
  while (now < end) {
    now += 200;
    fleet.sim.tick(now, 200);
    if (now >= nextWd) {
      fleet.watchdog(now);
      nextWd = now + 1000;
    }
  }
};
const evSince = (id, t, type) => fleet.events.filter((e) => e.deviceId === id && e.at > t && (!type || e.type === type));
const serialLast = (id) => fleet.simUi.serial[id]?.at(-1)?.line ?? '';

const ID = 'probe01';
const probe = () => fleet.sim.probe(ID);
const dev = () => fleet.devices[ID];
console.log(`${ID}: status ${dev().status}, mode ${dev().mode}, zona ${fleet.activeTrip(ID)?.zone}, seal ${!!fleet.activeTrip(ID)?.sealedAt}`);
check(dev().mode === 'live' && dev().status === 'online', 'prasyarat: probe01 online dalam mode Live');

// ---------------------------------------------------------------- 1. ambang cahaya
{
  check(FIRMWARE.luxOpen === 20 && FIRMWARE.keepaliveS === 30, 'ambang bawaan sama dengan firmware (LUX_OPEN_LX 20, keepalive 30)');
  const used = settings.setFirmware({ luxOpen: 100 });
  check(FIRMWARE.luxOpen === 100 && used.luxOpen === 100, 'ambang cahaya diubah ke 100 lx');
  let t = now;
  fleet.simAct(ID, 'light', 60);
  run(5000);
  check(evSince(ID, t, 'LID_OPEN').length === 0, 'bocor cahaya 60 lx dengan ambang 100 lx: tidak ada LID_OPEN');
  fleet.simAct(ID, 'light', 0);
  run(3000);
  settings.setFirmware({});
  check(FIRMWARE.luxOpen === FIRMWARE_DEFAULTS.luxOpen && FIRMWARE.version === 'sim-v1.0', 'ambang kembali ke nilai firmware');
  t = now;
  fleet.simAct(ID, 'light', 60);
  run(5000);
  const open = evSince(ID, t, 'LID_OPEN');
  check(open.length === 1 && open[0].fields.src === 'lux' && open[0].code === 'C1', 'bocor cahaya 60 lx dengan ambang 20 lx: LID_OPEN (src lux, C1 di Transit)');
  fleet.simAct(ID, 'light', 0);
  run(4000);
  check(evSince(ID, t, 'LID_CLOSE').length === 1, 'cahaya kembali gelap: LID_CLOSE');
  const bad = settings.setFirmware({ luxOpen: 10, luxHyst: 15 });
  check(!('luxHyst' in bad) && FIRMWARE.luxHyst === FIRMWARE_DEFAULTS.luxHyst, 'histeresis ≥ ambang ditolak, kembali ke nilai firmware');
  settings.setFirmware({});
}

// ---------------------------------------------------------------- 2. ambang C2 saat trip ter-seal
{
  const trip = fleet.activeTrip(ID);
  const closed = fleet.trips.find((x) => x.status === 'closed' && x.c2Rule);
  check(!!trip?.sealedAt && trip.c2Rule?.pct === 0.03 && trip.c2Rule.k === 5 && trip.c2Rule.min === 10, 'trip ter-seal mencatat aturan C2 firmware (3%, 5× noise, 10 g)');
  const closedThr = tripC2Threshold(closed);
  const logN = trip.log.length;
  settings.setFirmware({ c2MinG: 200 });
  await nextTick();
  check(trip.c2Rule.min === 200 && tripC2Threshold(trip) === 200, 'ambang C2 minimum 200 g: trip aktif ikut memakai 200 g');
  check(trip.log.length === logN + 1 && /Ambang C2 probe virtual diubah .* → 200 g/.test(trip.log.at(-1).text), 'perubahan ambang dicatat di log trip: ' + trip.log.at(-1).text);
  check(tripC2Threshold(closed) === closedThr && closed.c2Rule.min === 10, 'trip yang sudah selesai tetap memakai ambang saat Seal');
  const p = probe();
  const base = p.world.load;
  let t = now;
  fleet.simAct(ID, 'load', base + 120);
  run(6000);
  check(evSince(ID, t, 'WEIGHT_DELTA').length === 0, 'tambah 120 g dengan ambang 200 g: tidak ada WEIGHT_DELTA');
  t = now;
  settings.setFirmware({});
  await nextTick();
  run(4000);
  const wd = evSince(ID, t, 'WEIGHT_DELTA');
  check(wd.length === 1 && Math.abs(wd[0].value - 120) <= 6 && wd[0].code === 'C2', `ambang kembali ke bawaan: probe langsung mengirim WEIGHT_DELTA ${wd[0]?.value} g (C2)`);
  fleet.simAct(ID, 'load', base);
  run(4000);
}

// ---------------------------------------------------------------- 3. keepalive → Last Will
{
  settings.setFirmware({ keepaliveS: 10 });
  const t = now;
  fleet.simAct(ID, 'power', false);
  run(12000);
  check(dev().status === 'online', 'keepalive 10 dtk: 12 dtk setelah daya dicabut status masih online');
  run(10000);
  const lag = dev().statusAt - t;
  check(dev().status === 'offline' && lag <= 15000 && lag > 15000 - FIRMWARE.telemetryMs - 400, `keepalive 10 dtk: Last Will ${(lag / 1000).toFixed(1)} dtk setelah daya dicabut (paket terakhir + 15 dtk)`);
  settings.setFirmware({});
  fleet.simAct(ID, 'power', true);
  run(8000);
  check(dev().status === 'online', 'daya kembali: probe online lagi');
}

// ---------------------------------------------------------------- 4. kalibrasi timbangan
{
  const trip = fleet.activeTrip(ID);
  delete dev().faults.hx711;
  fleet.simCalibrate(ID, false);
  check(!trip.sealedAt && /belum dikalibrasi/.test(trip.log.at(-1).text), 'timbangan belum dikalibrasi: seal trip dihapus dan dicatat');
  check(/^\[PERINGATAN\] timbangan belum dikalibrasi/.test(serialLast(ID)), 'Serial: ' + serialLast(ID));
  run(4000);
  check(dev().t.cal === 0 && dev().t.g === null && dev().faults.hx711 == null, 'telemetri g null + cal 0, bukan HX711 gagal');
  fleet.command(ID, 'seal');
  check(serialLast(ID) === '[DITOLAK] timbangan belum dikalibrasi: tare lalu cal <gram>', 'perintah seal ditolak dengan teks firmware hw-v1.0');
  fleet.simCalibrate(ID, true);
  run(4000);
  check(dev().t.cal === 1 && Number.isFinite(dev().t.g), `kalibrasi: telemetri kembali berisi berat (${dev().t.g} g, cal 1)`);
}

// ---------------------------------------------------------------- 5. parameter fisik per probe
{
  check(fleet.simParam(ID, 'leakLx', 9999) === 300, 'parameter di luar rentang dipotong ke batas (bocor cahaya 300 lx)');
  check(fleet.simParam(ID, 'shockCount', 2) === 2, 'jumlah guncangan 2');
  check(fleet.simParam(ID, 'hasBattery', false) === false && fleet.simParam(ID, 'bat', 3700) === null, 'baterai dilepas: tegangan baterai tidak bisa diatur');
  run(3000);
  check(dev().t.bat === 0 && dev().hasBattery === false, 'tanpa baterai: telemetri bat 0 dan perangkat ditandai tanpa baterai');
  const p = probe();
  const shocksBefore = evSince(ID, 0, 'SHOCK').length;
  fleet.simParam(ID, 'shockCount', 2);
  fleet.simAct(ID, 'shake');
  run(4000);
  check(evSince(ID, 0, 'SHOCK').length === shocksBefore, 'guncang 2× dengan GUNCANG_N 3: tidak ada SHOCK');
  settings.setFirmware({ shockN: 2 });
  fleet.simAct(ID, 'shake');
  run(4000);
  check(evSince(ID, 0, 'SHOCK').length === shocksBefore + 1, 'guncang 2× dengan GUNCANG_N 2: SHOCK terkirim');
  settings.setFirmware({});
  const v = fleet.simResetParams(ID);
  check(v.leakLx === 45 && v.shockCount === 3 && v.hasBattery === p.baseDef.hasBattery, 'Kembalikan parameter awal');
  run(3000);
}

// ---------------------------------------------------------------- 6. tabel peluang anomali
{
  const t = anomalyTable({ anomaly: 'tinggi' });
  check(ANOMALY_CODES.every((c) => Math.abs(t[c] - Math.min(1, ANOMALY_BASE[c] * 2.4)) < 1e-9), 'tingkat Tinggi = 2,4 × peluang dasar');
  const k = anomalyTable({ anomaly: 'kustom', anomalyCustom: { ...ANOMALY_BASE, C1: 0.5 } });
  check(k.C1 === 0.5 && k.C2 === ANOMALY_BASE.C2, 'tingkat Kustom memakai nilai per kode');
}

// ---------------------------------------------------------------- 7. anomali 0: trip autopilot bersih
{
  const tr = fleet.activeTrip(ID);
  if (tr) fleet.closeTrip(tr.id);
  const zero = Object.fromEntries(ANOMALY_CODES.map((c) => [c, 0]));
  settings.setSim({ anomaly: 'kustom', anomalyCustom: zero, speed: 5 });
  const before = new Set(fleet.trips.map((x) => x.id));
  const t0 = performance.now();
  run(45 * 60e3);
  const fresh = fleet.trips.filter((x) => !before.has(x.id) && x.deviceId !== ID);
  const done = fresh.filter((x) => x.status === 'closed');
  const ids = new Set(fresh.map((x) => x.id));
  const counted = fleet.events.filter((e) => ids.has(e.tripId) && e.code && e.counted);
  console.log(`  ${fresh.length} trip baru (${done.length} selesai) dalam 45 menit waktu jam pada kecepatan 5× · ${((performance.now() - t0) / 1000).toFixed(1)} dtk`);
  if (counted.length) console.log('  kode:', counted.map((e) => `${e.deviceId}/${e.type}/${e.code}@${e.zone}`).join(' '));
  check(done.length >= 8, 'autopilot menyelesaikan ≥ 8 trip baru');
  check(counted.length === 0 && fresh.every((x) => x.score === 0), 'peluang anomali 0 untuk semua kode: tidak ada kode terhitung, semua skor 0');
  settings.setSim({ anomaly: 'normal', speed: 1 });
}

// ---------------------------------------------------------------- 7b. tiap kode muncul bila peluangnya 100% (kecepatan 20×)
{
  for (const code of ['C1', 'C3', 'C4', 'C5', 'C7', 'C8', 'C9', 'nol']) {
    settings.setSim({ anomaly: 'kustom', anomalyCustom: Object.fromEntries(ANOMALY_CODES.map((c) => [c, c === code ? 1 : 0])), speed: 20 });
    for (const x of [...fleet.activeTrips]) fleet.closeTrip(x.id);
    for (const [id] of fleet.sim.units) if (id !== ID) { fleet.simAct(id, 'restore'); fleet.simSetAutopilot(id, true); }
    const before = new Set(fleet.trips.map((x) => x.id));
    run(25 * 60e3);
    const done = fleet.trips.filter((x) => !before.has(x.id) && x.deviceId !== ID && x.status === 'closed');
    const hit = done.filter((x) => (code === 'nol' ? Object.keys(x.codes).length === 0 : x.codes[code])).length;
    check(done.length >= 15 && hit === done.length, `${code === 'nol' ? 'semua peluang 0: trip tanpa kode' : `peluang ${code} 100%: ${code} muncul`} di ${hit} dari ${done.length} trip`);
  }
  for (const [id] of fleet.sim.units) if (id !== ID) fleet.simSetAutopilot(id, true);
  settings.setSim({ anomaly: 'normal', speed: 1 });
}

// ---------------------------------------------------------------- 8. skenario: tempo dan langkah manual
{
  settings.setSim({ scenarioManual: true, scenarioTempo: 2 });
  fleet.simRunScenario(ID, 'A');
  const sc = fleet.sim.scenario;
  let guard = 0;
  while (sc.idx < 1 && guard++ < 50) run(200);
  const t1 = now;
  const after1 = sc.steps[0].after ?? 2600;
  check(sc.idx === 1 && sc.gate === true, 'langkah manual: setelah langkah 1 skenario menunggu tombol Lanjut');
  run(after1 * 3);
  check(sc.idx === 1, 'tanpa Lanjut skenario tidak maju');
  check(fleet.simNextStep() === true, 'Lanjut diterima');
  guard = 0;
  while (sc.idx < 2 && guard++ < 400) run(200);
  check(sc.idx === 2 && now - t1 >= after1 * 2, `Lanjut menunggu sisa jeda tempo 2× (${after1} ms × 2)`);
  // tempo tanpa langkah manual: jeda dikali tempo
  settings.setSim({ scenarioManual: false, scenarioTempo: 4 });
  guard = 0;
  while (sc.idx < 3 && guard++ < 400) run(200);
  const t3 = now;
  const after3 = sc.steps[2].after ?? 2600;
  guard = 0;
  while (sc.idx < 4 && !sc.done && guard++ < 1000) run(200);
  const gap = now - t3;
  check(!sc.steps[3]?.waitFor ? gap >= after3 * 4 && gap <= after3 * 4 + 400 : gap >= after3 * 4, `tempo 4×: jeda langkah 3→4 ${(gap / 1000).toFixed(1)} dtk (bawaan ${(after3 / 1000).toFixed(1)} dtk)`);
  settings.setSim({ scenarioTempo: 1 });
  guard = 0;
  while (!sc.done && guard++ < 2000) run(200);
  check(sc.done && fleet.trips.find((x) => x.deviceId === ID && x.status === 'closed' && x.score === 0 && x.startedAt > t1 - 60e3), 'skenario A selesai: trip ditutup dengan skor 0');
  fleet.simStopScenario();
}

// ---------------------------------------------------------------- 8b. skenario mengikuti ambang dan bobot
{
  settings.setFirmware({ c2MinG: 300, keepaliveS: 20 });
  settings.setRules({ ...settings.rules, weights: { ...settings.rules.weights, C1: 40 } });
  fleet.simRunScenario(ID, 'D');
  check(fleet.sim.scenario.steps.some((x) => x.caption === 'Daya probe dicabut, menunggu Last Will (±30 dtk)'), 'skenario D: waktu tunggu Last Will mengikuti keepalive (20 dtk → ±30 dtk)');
  fleet.simStopScenario();
  fleet.simRunScenario(ID, 'B');
  const sc = fleet.sim.scenario;
  check(sc.steps.some((x) => x.caption === 'Tutup dibuka di Transit → C1 (+40)'), 'skenario B: keterangan langkah memakai bobot C1 saat ini (+40)');
  let guard = 0;
  while (!sc.done && guard++ < 1500) run(200);
  const tr = fleet.activeTrip(ID);
  console.log('  B dengan C2_MIN_GRAM 300:', sc.caption);
  check(sc.done && tr && Object.keys(tr.codes).sort().join() === 'C1,C4' && /^Hasil: skor 70 · Tinggi · C1 \+ C4 = 70\. Berbeda dari acuan/.test(sc.caption), 'isi berkurang 200 g < ambang 300 g: tanpa C2, hasil menyebut acuan nilai bawaan');
  fleet.simStopScenario();
  if (tr) fleet.closeTrip(tr.id);
  settings.resetRules();
  settings.setFirmware({});
  await nextTick();
}

// ---------------------------------------------------------------- 9. simpan/muat konfigurasi
{
  settings.setSim({ speed: 10, autopilot: false, anomaly: 'kustom', anomalyCustom: { ...ANOMALY_BASE, C4: 0.4 }, scenarioTempo: 2, scenarioManual: true });
  settings.setFirmware({ luxOpen: 35, shockG: 2.5, keepaliveS: 15 });
  const cfg = JSON.parse(JSON.stringify(settings.exportConfig()));
  check(cfg.format === CONFIG_FORMAT && cfg.sim.firmware.luxOpen === 35 && cfg.rules?.weights?.C1 != null, 'ekspor konfigurasi berisi pengaturan simulasi, ambang, dan aturan skor');
  settings.resetSim();
  check(JSON.stringify(settings.sim) === JSON.stringify(DEFAULT_SIM) && FIRMWARE.luxOpen === 20, 'Kembalikan bawaan: semua pengaturan simulasi dan ambang ke awal');
  const res = settings.importConfig(cfg);
  check(JSON.stringify(settings.sim) === JSON.stringify(cfg.sim) && FIRMWARE.luxOpen === 35 && FIRMWARE.shockG === 2.5 && FIRMWARE.keepaliveS === 15, 'impor konfigurasi memulihkan semua nilai');
  check(res.firmwareChanged === 3 && res.ignored.length === 0 && res.rules === true, 'ringkasan impor: 3 ambang diubah, tidak ada yang diabaikan');
  let msg = '';
  try {
    settings.importConfig({ format: 'lain', sim: {} });
  } catch (e) {
    msg = e.message;
  }
  check(msg === 'Bukan file konfigurasi simulasi PhantomCassette', 'file lain ditolak: ' + msg);
  msg = '';
  try {
    settings.importConfig({ format: CONFIG_FORMAT, sim: { speed: 1, firmware: { luxOpen: 50 } }, rules: { tierMedium: 0 } });
  } catch (e) {
    msg = e.message;
  }
  check(/^Aturan skor tidak valid/.test(msg) && FIRMWARE.luxOpen === 35 && settings.sim.speed === 10, 'aturan skor tidak valid: impor dibatalkan tanpa mengubah apa pun');
  const r2 = settings.importConfig({ format: CONFIG_FORMAT, sim: { firmware: { luxOpen: 99999, foo: 1, shockG: 2.2 } } });
  check(r2.ignored.sort().join() === 'foo,luxOpen' && FIRMWARE.luxOpen === 20 && FIRMWARE.shockG === 2.2, 'nilai di luar rentang dan kunci tak dikenal diabaikan: ' + r2.ignored.join(', '));
  const r3 = settings.importConfig({ format: CONFIG_FORMAT, sim: { firmware: 'teks' } });
  check(r3.ignored.length === 0 && r3.firmwareChanged === 0, 'bagian firmware yang bukan objek diabaikan tanpa daftar kunci aneh');
  settings.resetSim();
}

// ---------------------------------------------------------------- 10. data demo
// initSim memakai jam asli (Date.now) sebagai saat halaman dibuka; acuannya demoInfo.at.
{
  const sig = (cut) => fleet.trips.filter((x) => x.status === 'closed' && x.startedAt < cut).map((x) => `${x.deviceId}:${x.score}:${x.startedAt}`).join('|');
  const incidentC1 = () => {
    const at = fleet.demoInfo.at;
    return fleet.events.filter((e) => e.code === 'C1' && e.zone === 'TRANSIT' && e.deviceId !== ID && e.at >= at - 4 * 60e3 - 1000 && e.at <= at - 4 * 60e3 + 30e3);
  };
  settings.setDemo({ probes: 4, days: 7, seed: 4242, incident: false });
  fleet.resetDemo();
  fleet.sim.stop();
  const at1 = fleet.demoInfo.at;
  const oldest = Math.min(...fleet.trips.map((x) => x.startedAt));
  check(fleet.deviceList.length === 4 && fleet.demoInfo.probes === 4 && fleet.demoInfo.days === 7 && fleet.demoInfo.seed === 4242, 'data demo 4 probe, 7 hari, seed 4242');
  check(at1 - oldest <= 8 * 86400e3 && fleet.trips.length > 10, `riwayat ${fleet.trips.length} trip dalam 7 hari terakhir`);
  check(fleet.trips.every((x) => ['probe01', 'probe02', 'probe03', 'probe04'].includes(x.deviceId)), 'semua trip milik 4 probe tersebut');
  check(incidentC1().length === 0, 'insiden contoh nonaktif: tidak ada C1 di Transit 4 menit sebelum halaman tampil');
  const cut = at1 - 6 * 3600e3;
  const sig1 = sig(cut);
  fleet.resetDemo();
  fleet.sim.stop();
  const sig2 = sig(cut);
  check(sig1.length > 0 && sig1 === sig2, 'seed sama menghasilkan riwayat yang sama');
  settings.setDemo({ seed: 777 });
  fleet.resetDemo();
  fleet.sim.stop();
  check(sig(cut) !== sig1, 'seed lain menghasilkan riwayat lain');
  settings.setDemo({ probes: 16, days: 14, seed: 20261207, incident: true });
  fleet.resetDemo();
  fleet.sim.stop();
  const d16 = fleet.devices.probe16;
  check(fleet.deviceList.length === 16 && d16?.name === 'Kaset KD-16' && fleet.sim.unit('probe16')?.auto === true, '16 probe: probe13–16 dibuat otomatis (Kaset KD-16, autopilot)');
  const inc = incidentC1();
  check(inc.length === 1, `insiden contoh aktif: C1 di Transit 4 menit sebelum halaman tampil (${inc.map((e) => e.deviceId).join(', ')})`);
}

// ---------------------------------------------------------------- 11. penyimpanan terkompresi
{
  const snap = JSON.parse(JSON.stringify(fleet.exportSnapshot()));
  const json = JSON.stringify(snap);
  const t0 = performance.now();
  const packed = compressJson(snap);
  const ms = performance.now() - t0;
  check(JSON.stringify(parseStored(packed)) === json, `snapshot ${fmtK(json.length)} karakter kembali utuh setelah dikompresi`);
  check(packed.startsWith('z1:') && packed.length < json.length / 5, `ukuran terkompresi ${fmtK(packed.length)} karakter (${(json.length / packed.length).toFixed(1)}× lebih kecil, ${ms.toFixed(0)} ms)`);
  let badChar = 0;
  const body = packed.slice(packed.indexOf(':', 3) + 1);
  for (let i = 0; i < body.length; i++) {
    const c = body.charCodeAt(i);
    if (c < 0x20 || c > 0x801f) badChar++;
  }
  check(badChar === 0, 'semua karakter data di rentang U+0020–U+801F (tanpa surrogate)');
  let rtFail = 0;
  for (let n = 0; n < 300; n++) {
    const v = { n, s: 'α≥±→ '.repeat(n % 7) + Math.random().toString(36).slice(2, 2 + (n % 23)), a: Array.from({ length: n % 11 }, (_, i) => i * n) };
    if (JSON.stringify(parseStored(compressJson(v))) !== JSON.stringify(v)) rtFail++;
  }
  check(rtFail === 0, '300 objek acak berbagai panjang (termasuk Unicode) kembali utuh');
  check(parseStored('{"lama":true}').lama === true, 'data lama berupa JSON biasa tetap terbaca');
  let threw = false;
  try {
    parseStored(packed.slice(0, -40));
  } catch {
    threw = true;
  }
  check(threw, 'data terkompresi yang terpotong ditolak (loadJson lalu memakai data baru)');
}

// ---------------------------------------------------------------- 12. skenario JSON
{
  const ex = parseScenario(EXAMPLE_TEXT);
  const acts = ex.scenario?.langkah.map((x) => x.aksi) ?? [];
  check(ex.ok && !ex.warnings.length && acts.length === 8, `contoh ${EXAMPLE_FILE}: valid, ${acts.length} langkah, tanpa peringatan`);
  check(['gerak', 'lid_terbuka', 'lid_tertutup', 'berat', 'power_mati'].every((a) => acts.includes(a)), 'contoh berisi gerakan, tutup dibuka, tutup ditutup, perubahan berat, daya dicabut');
  const file = new URL('../contoh-skenario/skenario-video.json', import.meta.url);
  check(existsSync(file) && readFileSync(file, 'utf8') === EXAMPLE_TEXT, 'contoh-skenario/skenario-video.json sama persis dengan contoh di dashboard');

  // nama lain aksi (bahasa Inggris, spasi/strip) diterima dan dinormalkan
  const al = parseScenario({
    probe: 'probe01',
    langkah: [
      { aksi: 'movement' },
      { aksi: 'Lid Open' },
      { aksi: 'weight', gram: 200 },
      { aksi: 'lid-close' },
      { aksi: 'power_off' },
      { aksi: 'POWER ON' },
    ],
  });
  check(al.ok && al.scenario.langkah.map((x) => x.aksi).join() === 'gerak,lid_terbuka,berat,lid_tertutup,power_mati,power_nyala', 'nama lain aksi: movement, Lid Open, weight, lid-close, power_off, POWER ON');
  check(al.ok && al.scenario.langkah.every((x) => x.jeda === 3) && al.scenario.durasiS === 18, 'jeda bawaan 3 dtk per langkah');

  // galat menyebut nomor langkah
  const bad = parseScenario({
    probe: 'probe01',
    langkah: [{ aksi: 'gerak', detik: 2 }, { aksi: 'terbang' }, { jeda: -1, aksi: 'gerak' }, { aksi: 'berat', gram: 10, isi_gram: 900 }, { aksi: 'zona', ke: 'GUDANG' }, { aksi: 'berat' }],
  });
  const has = (n, re) => bad.errors.some((e) => e.startsWith(`Langkah ${n}`) && re.test(e));
  check(!bad.ok && has(2, /terbang/) && has(3, /jeda/) && has(4, /gram.*isi_gram|isi_gram.*gram/) && has(5, /GUDANG|zona|ke/) && has(6, /gram|isi_gram/), `galat per langkah (${bad.errors.length}): ${bad.errors.slice(0, 2).join(' | ')} …`);
  const sx = parseScenario('{\n  "probe": "probe01",\n  "langkah": [\n    { "aksi": "gerak" }\n    { "aksi": "lid_terbuka" }\n  ]\n}');
  check(!sx.ok && /baris 5, kolom 5/.test(sx.errors[0]), `koma hilang: ${sx.errors[0].slice(0, 70)}…`);
  const wk = parseScenario({ probe: 'probe01', judul: 'x', awal: { kecepatan: 2 }, langkah: [{ aksi: 'gerak', lama: 3 }] });
  check(wk.ok && wk.warnings.length === 3, `kunci tak dikenal jadi peringatan (${wk.warnings.length}): ${wk.warnings.join(' | ')}`);
  check(!parseScenario({ langkah: [{ aksi: 'gerak' }] }).ok && !parseScenario({ probe: 'probe 01', langkah: [{ aksi: 'gerak' }] }).ok && !parseScenario('').ok, 'probe wajib dan hanya huruf/angka/-/_; teks kosong ditolak');
  check(Object.keys(ACTIONS).length === 17, `17 aksi dikenal: ${Object.keys(ACTIONS).join(', ')}`);

  // perkiraan untuk contoh: C4 (gerak saat jendela beku) + C1 + C2 + C8 (offline di ATM) = skor 100
  const pred = predictScenario(ex.scenario, settings.rules);
  check(pred.codes.join() === 'C1,C2,C4,C8' && pred.score === 100 && pred.tier === 'high', `perkiraan contoh: ${pred.codes.join(' + ')} · mentah ${pred.raw} · skor ${pred.score} · ${pred.tier}`);
  const est = estimateMs(ex.scenario);
  check(est > 100e3 && est < 125e3, `perkiraan lama contoh ${(est / 1000).toFixed(1)} dtk (persiapan + 48 dtk langkah + Last Will)`);

  // jalankan contoh dengan jam tiruan sampai selesai
  settings.setSim({ anomaly: 'normal', speed: 1 });
  settings.setFirmware({});
  const t0 = now;
  const alerts0 = fleet.alerts.length;
  const res = fleet.simRunJson(ex.scenario);
  check(res.ok && fleet.simUi.scenario?.json === true, 'simRunJson: skenario JSON berjalan');
  const sc = fleet.sim.scenario;
  let guard = 0;
  while (!sc.done && guard++ < 1500) run(200);
  const tr = fleet.trips.filter((x) => x.deviceId === ID && x.startedAt >= t0).at(-1);
  const types = evSince(ID, t0).map((e) => e.type);
  const after = (type, n) => {
    const i = types.lastIndexOf('LID_CLOSE');
    return types.slice(n).includes(type) && i >= 0;
  };
  console.log(`  ${sc.caption} · ${((now - t0) / 1000).toFixed(1)} dtk`);
  check(sc.done && /^Selesai · TRP-/.test(sc.caption), 'skenario selesai dengan ringkasan hasil');
  check(['MOTION', 'LID_OPEN', 'WEIGHT_DELTA', 'LID_CLOSE'].every((t) => types.includes(t)) && after('LID_CLOSE', 0), `event dari probe: ${[...new Set(types)].join(', ')}`);
  check(dev().status === 'offline', 'daya dicabut: probe offline setelah Last Will');
  const own = fleet.events.filter((e) => e.tripId && e.tripId === tr?.id);
  check(own.length >= 5 && !own.some((e) => e.type === 'CHECKPOINT_MISSED'), `trip skenario tanpa checkpoint terlewat (${own.map((e) => e.type).join(', ')})`);
  check(tr && Object.keys(tr.codes).sort().join() === 'C1,C2,C4,C8' && tr.score === 100 && tr.tier === 'high', `trip ${tr?.id}: ${Object.keys(tr?.codes ?? {}).sort().join(' + ')} · skor ${tr?.score} · ${tr?.tier}`);
  check(fleet.alerts.length === alerts0 + 1 && fleet.alerts[0].tripId === tr?.id, `alert ${fleet.alerts[0]?.id} dibuat untuk trip itu`);
  check(dev().name === 'Kaset KD-01' && dev().depot === 'Depo Kemayoran' && tr?.operator === 'Rina Wulandari' && tr?.routeId === 'R01', 'nama probe, depo, operator, dan rute dari "awal"');
  const lidAt = fleet.events.find((e) => e.deviceId === ID && e.at > t0 && e.type === 'LID_OPEN' && e.code === 'C1');
  check(!!lidAt && fleet.alerts[0].createdAt >= lidAt.at, 'alert muncul saat skor mencapai tier Tinggi (setelah C1)');
  fleet.simStopScenario();

  // langkah dengan tunggu_tombol menunggu Lanjut (V lalu L)
  const gated = parseScenario({ probe: ID, awal: { trip_baru: false }, langkah: [{ jeda: 1, aksi: 'power_nyala' }, { jeda: 1, aksi: 'tunggu', tunggu_tombol: true }, { jeda: 1, aksi: 'tunggu' }] });
  check(gated.ok && gated.scenario.langkah[1].gate === true, 'tunggu_tombol dibaca');
  fleet.simRunJson(gated.scenario);
  const g = fleet.sim.scenario;
  guard = 0;
  while (g.idx < 2 && guard++ < 100) run(200);
  run(5000);
  check(g.idx === 2 && g.gate === true && !g.done, 'tanpa Lanjut skenario berhenti di langkah bertanda tunggu_tombol');
  check(fleet.simNextStep() === true, 'Lanjut diterima');
  guard = 0;
  while (!g.done && guard++ < 200) run(200);
  check(g.done, 'setelah Lanjut skenario selesai');
  fleet.simStopScenario();
  run(30000);
  check(dev().status === 'online', 'probe01 online lagi setelah daya disambung');

  const miss = fleet.simRunJson(parseScenario({ probe: 'probe99', langkah: [{ aksi: 'gerak' }] }).scenario);
  check(!miss.ok && /probe99 tidak ada di armada/.test(miss.reason), `probe yang tidak ada ditolak: ${miss.reason}`);
}

console.log(fails ? `\n${fails} cek GAGAL` : '\nSemua cek lulus');
process.exit(fails ? 1 : 0);
