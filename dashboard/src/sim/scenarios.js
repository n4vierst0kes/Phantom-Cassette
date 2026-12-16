// Skenario demo, diturunkan dari wokwi/PANDUAN.md dan Proposal Revisi 2 (3.3.1–3.3.3).
// Setiap langkah memakai aksi yang sama dengan operator/probe sungguhan.

function freshTrip({ id, probe, op }) {
  return (now) => {
    const cur = op.activeTrip(id);
    if (cur) op.closeTrip(cur.id, { note: 'ditutup untuk memulai skenario', auto: true });
    probe.setPower(true, now);
    probe.setWifi(true, now);
    probe.setTamper(false);
    probe.setLid(false);
    probe.setLightLeak(0);
    for (const s of ['mpu6050', 'hx711', 'lux']) probe.setFailing(s, false);
    probe.setLoad(150);
    op.command(id, 'tare', { auto: true }); // nol-kan wadah kosong; tare juga menghapus seal lama
    op.command(id, 'mode live', { auto: true });
    const t = op.startTrip({
      deviceId: id,
      routeId: 'R00',
      schedule: [
        { zone: 'PREPARASI', due: now + 15 * 60e3 },
        { zone: 'TRANSIT', due: now + 30 * 60e3 },
        { zone: 'ATM', due: now + 120 * 60e3 },
      ],
      auto: true,
    });
    return t?.id ?? null;
  };
}

function prepAndSeal(ctx, ref) {
  const { id, probe, op } = ctx;
  return [
    { caption: 'Zona → Preparasi', run: () => op.setZone(ref.trip, 'PREPARASI', { auto: true }) },
    { caption: 'Tutup kaset dibuka (diizinkan di Preparasi)', run: () => probe.setLid(true) },
    { caption: 'Tare dengan wadah kosong', run: () => op.command(id, 'tare', { auto: true }) },
    { caption: 'Isi kaset 1.000 g', run: () => probe.setLoad(1150), after: 3200 },
    { caption: 'Tutup kaset ditutup', run: () => probe.setLid(false) },
    { caption: 'Seal: probe mengambil baseline berat', run: () => op.seal(ref.trip, { auto: true }), after: 3600 },
    { caption: 'Zona → Transit', run: () => op.setZone(ref.trip, 'TRANSIT', { auto: true }) },
  ];
}

export const SCENARIOS = {
  A: {
    title: 'A · Trip normal',
    description: 'Alur trip lengkap tanpa pelanggaran. Hasil yang diharapkan: skor 0, Rendah (uji T10).',
    build(ctx) {
      const ref = { trip: null };
      const start = freshTrip(ctx);
      return [
        { caption: 'Trip baru dimulai di Vault', run: (now) => (ref.trip = start(now)), after: 2400 },
        ...prepAndSeal(ctx, ref),
        { caption: 'Kaset diangkat dan dibawa (jendela beku nonaktif)', run: (now) => ctx.probe.nudge(now, 0.3), after: 3200 },
        { caption: 'Zona → ATM', run: () => ctx.op.setZone(ref.trip, 'ATM', { auto: true }), after: 3000 },
        {
          caption: 'Trip ditutup',
          run: () => ctx.op.closeTrip(ref.trip, { auto: true }),
          result: 'Hasil: skor 0 · Rendah (uji T10)',
        },
      ];
    },
  },
  B: {
    title: 'B · Trip mencurigakan',
    description: 'Tutup dibuka di Transit, isi berkurang 200 g, lalu bergerak saat jendela beku. Diharapkan skor 100, Tinggi, kode C1 C2 C4 (uji T11).',
    build(ctx) {
      const ref = { trip: null };
      const start = freshTrip(ctx);
      return [
        { caption: 'Trip baru dimulai di Vault', run: (now) => (ref.trip = start(now)), after: 2400 },
        ...prepAndSeal(ctx, ref),
        { caption: 'Tutup dibuka di Transit → C1 (+60)', run: () => ctx.probe.setLid(true), after: 3200 },
        { caption: 'Isi dikurangi 200 g lalu didiamkan → C2 (+50)', run: () => ctx.probe.setLoad(950), after: 5200 },
        { caption: 'Jendela beku diaktifkan', run: () => ctx.op.setFreeze(ref.trip, true, { auto: true }), after: 1400 },
        {
          caption: 'Kaset digerakkan saat jendela beku → C4 (+30)',
          run: (now) => ctx.probe.nudge(now, 0.5),
          after: 2600,
          result: 'Hasil: skor 100 · Tinggi · C1 + C2 + C4 = 140, dibatasi 100 (uji T11)',
        },
      ];
    },
  },
  C: {
    title: 'C · Mode Armed (decoy)',
    description: 'Probe tidur (deep sleep), bangun saat tutup dibuka, mengirim event, lalu tidur lagi.',
    build(ctx) {
      const { id, probe, op, sim } = ctx;
      return [
        {
          caption: 'Kondisi awal: tutup kaset tertutup',
          run: () => {
            probe.setLid(false);
            probe.setLightLeak(0);
          },
          after: 2600,
        },
        { caption: 'Perintah mode armed: probe mengirim "sleeping" lalu tidur', run: () => op.command(id, 'mode armed', { auto: true }), after: 7000 },
        { caption: 'Tutup dibuka: probe bangun (ext1 GPIO25) dan mengirim LID_OPEN', run: () => probe.setLid(true), after: 8000 },
        { caption: 'Antrean kosong: probe tidur lagi', after: 3000 },
        { caption: 'Tutup ditutup (tidak membangunkan probe; dikirim saat bangun berikutnya)', run: () => probe.setLid(false), after: 3000 },
        {
          caption: 'Dibangunkan lewat Serial Monitor, lalu mode live',
          run: (now) => {
            sim.act(id, 'wake');
            op.command(id, 'mode live', { auto: true });
            void now;
          },
          after: 3000,
          result: 'Probe kembali ke mode Live',
        },
      ];
    },
  },
  D: {
    title: 'D · Sabotase probe',
    description: 'Kompartemen dibongkar (C7), kabel sensor dilepas (C9), daya dicabut sehingga broker mengirim Last Will (C8).',
    build(ctx) {
      const { id, probe, op } = ctx;
      const ref = { trip: null };
      const start = freshTrip(ctx);
      return [
        { caption: 'Trip baru dimulai di Vault', run: (now) => (ref.trip = start(now)), after: 3200 },
        { caption: 'Kompartemen probe dibuka → C7 (+60)', run: () => probe.setTamper(true), after: 3000 },
        { caption: 'Kabel MPU6050 dilepas → C9 (+30)', run: () => probe.setFailing('mpu6050', true), after: 3000 },
        { caption: 'Daya probe dicabut, menunggu Last Will (±45 dtk)', run: (now) => probe.setPower(false, now), after: 1000 },
        {
          caption: 'Broker mengirim status offline → C8 (+30)',
          waitFor: () => op.deviceStatus(id) === 'offline',
          timeout: 80000,
          after: 1500,
          result: 'Hasil: skor 100 · Tinggi · C7 + C8 + C9 = 120, dibatasi 100. Pulihkan probe dari panel simulator.',
        },
      ];
    },
  },
};

export const SCENARIO_KEYS = Object.keys(SCENARIOS);
