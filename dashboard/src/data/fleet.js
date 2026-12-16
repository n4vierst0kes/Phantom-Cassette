// Armada contoh untuk mode simulasi. probe01 = prototipe tim (USB, tanpa baterai, dikendalikan
// manual dari panel simulator). probe02–probe12 = probe contoh yang bergerak otomatis (autopilot)
// agar halaman armada, trip, dan event berisi data realistis. Semua nama tempat fiktif/generik.

export const DEPOTS = ['Depo Kemayoran', 'Depo Cawang', 'Depo Kebon Jeruk', 'Depo Bekasi'];

export const ROUTES = [
  { id: 'R01', from: 'Vault Kemayoran', to: 'ATM Sudirman 04', transitMin: 22 },
  { id: 'R02', from: 'Vault Kemayoran', to: 'ATM Kelapa Gading 07', transitMin: 18 },
  { id: 'R03', from: 'Vault Cawang', to: 'ATM Kuningan 11', transitMin: 20 },
  { id: 'R04', from: 'Vault Cawang', to: 'ATM Rawamangun 01', transitMin: 14 },
  { id: 'R05', from: 'Vault Kebon Jeruk', to: 'ATM Grogol 02', transitMin: 12 },
  { id: 'R06', from: 'Vault Kebon Jeruk', to: 'ATM Pondok Indah 03', transitMin: 26 },
  { id: 'R07', from: 'Vault Bekasi', to: 'ATM Bekasi Barat 08', transitMin: 15 },
  { id: 'R08', from: 'Vault Bekasi', to: 'ATM Margonda 06', transitMin: 34 },
  { id: 'R09', from: 'Vault Kemayoran', to: 'ATM Pluit 09', transitMin: 24 },
  { id: 'R00', from: 'Meja demo · Vault', to: 'Meja demo · ATM', transitMin: 8 },
];

export const OPERATORS = ['Rina Wulandari', 'Bayu Pratama', 'Dewi Lestari', 'Andi Saputra', 'Sari Putri', 'Fajar Nugroho'];

export const PROBES = [
  {
    id: 'probe01',
    name: 'Prototipe PC-01',
    depot: 'Lab IoT (meja demo)',
    routes: ['R00'],
    hasBattery: false,
    fw: 'sim-v1.0',
    rssiBase: -55,
    noiseSd: 0.9,
    resolution: 2.38,
    cal: 0.42,
    autopilot: false,
    tripsPerDay: 0.35,
  },
  { id: 'probe02', name: 'Kaset KD-02', depot: 'Depo Kemayoran', routes: ['R01', 'R02', 'R09'], hasBattery: true, batStart: 4120, fw: 'sim-v1.0', rssiBase: -61, noiseSd: 1.4, autopilot: true },
  { id: 'probe03', name: 'Kaset KD-03', depot: 'Depo Kemayoran', routes: ['R01', 'R09'], hasBattery: true, batStart: 3920, fw: 'sim-v1.0', rssiBase: -67, noiseSd: 1.6, autopilot: true },
  { id: 'probe04', name: 'Kaset KD-04', depot: 'Depo Cawang', routes: ['R03', 'R04'], hasBattery: true, batStart: 4060, fw: 'sim-v1.0', rssiBase: -58, noiseSd: 1.2, autopilot: true },
  { id: 'probe05', name: 'Kaset KD-05', depot: 'Depo Cawang', routes: ['R03', 'R04'], hasBattery: true, batStart: 3710, fw: 'sim-v1.0', rssiBase: -72, noiseSd: 1.9, autopilot: true },
  { id: 'probe06', name: 'Kaset KD-06', depot: 'Depo Kebon Jeruk', routes: ['R05', 'R06'], hasBattery: true, batStart: 4150, fw: 'sim-v1.0', rssiBase: -63, noiseSd: 1.3, autopilot: true },
  { id: 'probe07', name: 'Kaset KD-07', depot: 'Depo Kebon Jeruk', routes: ['R05', 'R06'], hasBattery: true, batStart: 3980, fw: 'sim-v1.0', rssiBase: -69, noiseSd: 1.5, autopilot: true },
  { id: 'probe08', name: 'Kaset KD-08', depot: 'Depo Bekasi', routes: ['R07', 'R08'], hasBattery: true, batStart: 4010, fw: 'sim-v1.0', rssiBase: -74, noiseSd: 2.1, autopilot: true },
  { id: 'probe09', name: 'Kaset KD-09', depot: 'Depo Bekasi', routes: ['R07', 'R08'], hasBattery: true, batStart: 3560, fw: 'sim-v1.0', rssiBase: -66, noiseSd: 1.4, autopilot: true },
  { id: 'probe10', name: 'Kaset KD-10', depot: 'Depo Kemayoran', routes: ['R02', 'R09'], hasBattery: true, batStart: 4180, fw: 'sim-v1.0', rssiBase: -59, noiseSd: 1.1, autopilot: true },
  { id: 'probe11', name: 'Kaset KD-11', depot: 'Depo Cawang', routes: ['R03', 'R04'], hasBattery: true, batStart: 3890, fw: 'sim-v1.0', rssiBase: -70, noiseSd: 1.7, autopilot: true },
  { id: 'probe12', name: 'Kaset KD-12', depot: 'Depo Kebon Jeruk', routes: ['R06', 'R05'], hasBattery: true, batStart: 4040, fw: 'sim-v1.0', rssiBase: -64, noiseSd: 1.3, autopilot: true },
];

export function routeById(id) {
  return ROUTES.find((r) => r.id === id) ?? null;
}

export function routeLabel(r) {
  if (!r) return '–';
  return `${r.from} → ${r.to}`;
}

/** Jadwal checkpoint (untuk C3): batas waktu tiba di tiap zona, dihitung dari mulai trip. */
export function defaultSchedule(route, startAt) {
  const prepDue = startAt + 10 * 60e3;
  const transitDue = prepDue + 15 * 60e3;
  const atmDue = transitDue + ((route?.transitMin ?? 20) + 8) * 60e3;
  return [
    { zone: 'PREPARASI', due: prepDue },
    { zone: 'TRANSIT', due: transitDue },
    { zone: 'ATM', due: atmDue },
  ];
}
