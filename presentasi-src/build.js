// Build PhantomCassette presentation (pptxgenjs). Usage: NODE_PATH=<node_modules with pptxgenjs, react, react-dom, react-icons, sharp> node build.js [out.pptx]
// See README.md in this folder.
const fs = require('fs');
const path = require('path');
const pptxgen = require('pptxgenjs');
const React = require('react');
const RDS = require('react-dom/server');
const sharp = require('sharp');
const fa = require('react-icons/fa6');
const md = require('react-icons/md');
const { applyTheme } = require(process.env.APPLY_THEME || '/root/.claude/skills/synced/5e5fc89a-bdca-4a3b-b166-e82ebcbd7449_d8b5b852-fb08-4b62-9470-360ef5dbb14c/pptx/scripts/apply_theme.js');

const OUT = process.argv[2] || path.join(__dirname, 'out', 'Presentasi_PhantomCassette.pptx');
const IMG = path.join(__dirname, 'img');
const SRC_REL = path.join(__dirname, '..', 'proposal-revisi2-src', 'img');
const SRC = fs.existsSync(SRC_REL) ? SRC_REL : '/mnt/project-files/phantom-cassette/proposal-revisi2-src/img';

const THEME = {
  name: 'PhantomCassette',
  headFontFace: 'Arial',
  bodyFontFace: 'Calibri',
  colors: {
    dk1: '1B2230', lt1: 'FFFFFF', dk2: '13233F', lt2: 'EEF2F6',
    accent1: 'F28C28', accent2: '15807B', accent3: '26894D', accent4: 'E3B505', accent5: 'CF3F3A', accent6: '5E6B7E',
    hlink: '15807B', folHlink: '5E6B7E',
  },
};
const HX = THEME.colors;

// ---------- icons ----------
const ICONS = {
  vault: fa.FaVault, box: fa.FaBoxOpen, truck: fa.FaTruck, atm: md.MdLocalAtm, eye: fa.FaEye, clock: fa.FaClock,
  video: fa.FaVideo, archive: fa.FaBoxArchive, route: fa.FaRoute, usershield: fa.FaUserShield, weight: fa.FaWeightHanging,
  move: fa.FaArrowsUpDownLeftRight, tools: fa.FaScrewdriverWrench, sun: fa.FaSun, magnet: fa.FaMagnet, chip: fa.FaMicrochip,
  wifi: fa.FaWifi, server: fa.FaServer, db: fa.FaDatabase, chart: fa.FaChartLine, cloud: fa.FaCloud, check: fa.FaCheck,
  half: fa.FaCircleHalfStroke, circle: fa.FaRegCircle, code: fa.FaCode, plug: fa.FaPlug, battery: fa.FaBatteryHalf,
  bell: fa.FaBell, list: fa.FaListCheck, warn: fa.FaTriangleExclamation, tower: fa.FaTowerBroadcast, layers: fa.FaLayerGroup,
  bolt: fa.FaBolt, users: fa.FaUsers, play: fa.FaPlay, stamp: fa.FaStamp, signal: fa.FaSignal, nodes: fa.FaCircleNodes,
  flow: fa.FaDiagramProject, bulb: fa.FaLightbulb, compass: fa.FaCompassDrafting, flask: fa.FaFlask, lock: fa.FaLock,
};
const iconCache = {};
async function ic(name, hex) {
  const key = name + '_' + hex;
  if (iconCache[key]) return iconCache[key];
  const Comp = ICONS[name];
  if (!Comp) throw new Error('icon ' + name);
  let svg = RDS.renderToStaticMarkup(React.createElement(Comp, { size: 256, color: '#' + hex }));
  svg = svg.replace(/currentColor/g, '#' + hex);
  if (!/xmlns=/.test(svg)) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  const buf = await sharp(Buffer.from(svg), { density: 384 }).resize(256, 256, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  iconCache[key] = 'image/png;base64,' + buf.toString('base64');
  return iconCache[key];
}

(async () => {
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_WIDE';
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  pres.title = 'PhantomCassette - Presentasi Proyek Embedded Systems';
  pres.subject = 'Presentasi proyek PhantomCassette (PPTI 22)';
  pres.author = 'PPTI 22';
  pres.company = 'BINUS University';
  const C = pres.SchemeColor;
  const S = pres.shapes;

  // ---------- layouts ----------
  const FOOT = 'PhantomCassette · Proyek Embedded Systems · PPTI 22';
  pres.defineSlideMaster({
    title: 'PC_TITLE',
    background: { color: C.text2 },
    objects: [
      { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 2.2, w: 7.3, h: 1.1, fontSize: 54, bold: true, color: C.background1, margin: 0, valign: 'middle', align: 'left' }, text: '' } },
      { placeholder: { options: { name: 'subtitle', type: 'body', x: 0.6, y: 3.35, w: 7.0, h: 1.05, fontSize: 22, color: C.background2, margin: 0, valign: 'top', align: 'left' }, text: '' } },
    ],
  });
  pres.defineSlideMaster({
    title: 'PC_CONTENT',
    background: { color: C.background1 },
    margin: [0.5, 0.6, 0.7, 0.6],
    objects: [
      { text: { text: FOOT, options: { x: 0.6, y: 7.02, w: 8, h: 0.28, fontSize: 10, color: C.accent6, margin: 0, valign: 'middle' } } },
      { placeholder: { options: { name: 'kicker', type: 'body', x: 0.6, y: 0.36, w: 11, h: 0.3, fontSize: 12, bold: true, color: C.accent2, charSpacing: 1.5, margin: 0, valign: 'middle', align: 'left' }, text: '' } },
      { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 0.68, w: 12.13, h: 0.78, fontSize: 36, bold: true, color: C.text2, margin: 0, valign: 'middle', align: 'left' }, text: '' } },
    ],
    slideNumber: { x: 12.23, y: 7.02, w: 0.5, h: 0.28, fontSize: 10, color: C.accent6, align: 'right', margin: 0 },
  });
  pres.defineSlideMaster({
    title: 'PC_DARK',
    background: { color: C.text2 },
    margin: [0.5, 0.6, 0.7, 0.6],
    objects: [
      { text: { text: FOOT, options: { x: 0.6, y: 7.02, w: 8, h: 0.28, fontSize: 10, color: C.background2, margin: 0, valign: 'middle' } } },
      { placeholder: { options: { name: 'kicker', type: 'body', x: 0.6, y: 0.36, w: 11, h: 0.3, fontSize: 12, bold: true, color: C.accent1, charSpacing: 1.5, margin: 0, valign: 'middle', align: 'left' }, text: '' } },
      { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 0.68, w: 12.13, h: 0.78, fontSize: 36, bold: true, color: C.background1, margin: 0, valign: 'middle', align: 'left' }, text: '' } },
    ],
    slideNumber: { x: 12.23, y: 7.02, w: 0.5, h: 0.28, fontSize: 10, color: C.background2, align: 'right', margin: 0 },
  });

  // ---------- helpers ----------
  let objN = 0;
  const nm = (p) => `${p}-${++objN}`;
  const shadow = () => ({ type: 'outer', color: HX.dk2, blur: 8, offset: 2, angle: 90, opacity: 0.13 });
  function box(s, x, y, w, h, fill, o = {}) {
    s.addShape(o.rect ? S.RECTANGLE : S.ROUNDED_RECTANGLE, {
      x, y, w, h, rectRadius: o.rect ? undefined : (o.r ?? 0.1),
      fill: { color: fill, transparency: o.tr },
      line: o.line ? { color: o.line, width: o.lw ?? 1, dashType: o.dash } : { type: 'none' },
      shadow: o.shadow ? shadow() : undefined, objectName: nm(o.name || 'kotak'),
    });
  }
  function txt(s, text, x, y, w, h, o = {}) {
    s.addText(text, Object.assign({ x, y, w, h, isTextBox: true, margin: 0, fontSize: 14, color: C.text1, valign: 'top', objectName: nm(o.objectName || 'teks') }, o, { objectName: nm(o.objectName || 'teks') }));
  }
  async function iconCircle(s, x, y, d, iconName, circleFill, iconHex, o = {}) {
    s.addShape(S.OVAL, { x, y, w: d, h: d, fill: { color: circleFill, transparency: o.tr }, line: o.line ? { color: o.line, width: 1 } : { type: 'none' }, objectName: nm('lingkaran-ikon') });
    const p = d * (o.pad ?? 0.24);
    s.addImage({ data: await ic(iconName, iconHex), x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p, altText: o.alt || iconName, objectName: nm('ikon') });
  }
  async function iconOnly(s, x, y, d, iconName, hex, alt) {
    s.addImage({ data: await ic(iconName, hex), x, y, w: d, h: d, altText: alt || iconName, objectName: nm('ikon') });
  }
  function chipW(t, fs) { return 0.24 + t.length * fs * 0.0072; }
  function chip(s, x, y, t, o = {}) {
    const fs = o.fs ?? 12, h = o.h ?? 0.34, w = o.w ?? chipW(t, fs);
    s.addText(t, { shape: S.ROUNDED_RECTANGLE, x, y, w, h, rectRadius: h / 2, fill: { color: o.fill ?? C.text2, transparency: o.tr }, line: o.line ? { color: o.line, width: 1 } : { type: 'none' },
      fontSize: fs, bold: o.bold ?? true, color: o.color ?? C.background1, align: 'center', valign: 'middle', margin: 0, isTextBox: true, objectName: nm('chip') });
    return w;
  }
  function badge(s, x, y, n, o = {}) {
    const d = o.d ?? 0.36;
    s.addText(String(n), { shape: S.OVAL, x, y, w: d, h: d, fill: { color: o.fill ?? C.accent1 }, line: { type: 'none' }, fontSize: o.fs ?? 13, bold: true,
      color: o.color ?? C.text1, align: 'center', valign: 'middle', margin: 0, isTextBox: true, objectName: nm('nomor') });
  }
  function arrow(s, x1, y1, x2, y2, o = {}) {
    s.addShape(S.LINE, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), flipH: x2 < x1, flipV: y2 < y1,
      line: { color: o.color ?? C.text2, width: o.w ?? 1.5, endArrowType: o.end === undefined ? 'triangle' : (o.end || undefined), beginArrowType: o.begin, dashType: o.dash }, objectName: nm('panah') });
  }
  function caption(s, t, y = 6.6, o = {}) { txt(s, t, 0.6, y, 12.13, 0.3, Object.assign({ fontSize: 10.5, color: C.accent6, italic: false, valign: 'middle' }, o)); }
  function content(kicker, title, section, dark = false) {
    const s = pres.addSlide({ masterName: dark ? 'PC_DARK' : 'PC_CONTENT', sectionTitle: section });
    s.addText(kicker, { placeholder: 'kicker' });
    s.addText(title, { placeholder: 'title' });
    return s;
  }

  // =====================================================================
  // 1. JUDUL
  pres.addSection({ title: 'Pembuka' });
  {
    const s = pres.addSlide({ masterName: 'PC_TITLE', sectionTitle: 'Pembuka' });
    box(s, 0.6, 0.55, 1.2, 1.2, C.background1, { r: 0.14, name: 'logo-latar' });
    s.addImage({ path: path.join(SRC, 'logo.png'), x: 0.66, y: 0.61, w: 1.08, h: 1.08, altText: 'Logo BINUS University', objectName: nm('logo') });
    txt(s, 'PROYEK EMBEDDED SYSTEMS · PPTI 22', 2.05, 0.78, 6, 0.32, { fontSize: 13, bold: true, color: C.accent1, charSpacing: 1.5, valign: 'middle' });
    txt(s, 'Program Pendidikan Teknik Informatika 22 · BINUS University', 2.05, 1.12, 6.2, 0.32, { fontSize: 13, color: C.background2, valign: 'middle' });
    s.addText('PhantomCassette', { placeholder: 'title' });
    s.addText('Decoy Cash-Logistics Probe untuk Early Warning Risiko Operasional Kas ATM', { placeholder: 'subtitle' });
    let cx = 0.6;
    for (const t of ['ESP32 + 5 sensor', 'MQTT · Node-RED', 'Dashboard risiko']) {
      cx += chip(s, cx, 4.62, t, { fs: 13, h: 0.4, fill: C.background1, tr: 86, color: C.background1, bold: false }) + 0.15;
    }
    txt(s, 'Jakarta, Desember 2026', 0.6, 6.55, 5, 0.32, { fontSize: 13, color: C.background2, valign: 'middle' });
    // team panel
    box(s, 8.25, 0.95, 4.48, 5.65, C.background1, { tr: 92, r: 0.14, name: 'panel-tim' });
    await iconOnly(s, 8.6, 1.3, 0.34, 'users', HX.accent1, 'Ikon tim');
    txt(s, 'Anggota Tim', 9.08, 1.27, 3.3, 0.4, { fontSize: 17, bold: true, color: C.background1, valign: 'middle' });
    const team = [['LS', 'Lidya Laura Sutanto', '2802540231'], ['RP', 'Randysta Rasta Putra', '2802539835'], ['SW', 'Steven Jayadi Wiyanto', '2802538555'], ['TD', 'Theofrolic Anathapindika Dean', '2802540263']];
    team.forEach(([ini, name, nim], i) => {
      const y = 2.0 + i * 1.1;
      s.addText(ini, { shape: S.OVAL, x: 8.6, y, w: 0.66, h: 0.66, fill: { color: C.accent1 }, line: { type: 'none' }, fontSize: 15, bold: true, color: C.text1, align: 'center', valign: 'middle', margin: 0, isTextBox: true, objectName: nm('inisial') });
      txt(s, [{ text: name, options: { fontSize: 15, bold: true, color: C.background1, breakLine: true } }, { text: 'NIM ' + nim, options: { fontSize: 14, color: C.accent1 } }], 9.45, y - 0.04, 3.2, 0.74, { valign: 'middle' });
    });
    s.addNotes('Perkenalan. Kami kelompok PPTI 22 mempresentasikan proyek Embedded Systems kami, PhantomCassette: kaset kas umpan (decoy) berbasis IoT untuk peringatan dini risiko operasional kas ATM. Anggota tim: Lidya Laura Sutanto (2802540231), Randysta Rasta Putra (2802539835), Steven Jayadi Wiyanto (2802538555), dan Theofrolic Anathapindika Dean (2802540263).');
  }

  // =====================================================================
  // 2. LATAR BELAKANG: rantai logistik
  pres.addSection({ title: 'Latar Belakang' });
  {
    const s = content('LATAR BELAKANG', 'Risiko kas ATM ada di setiap serah terima', 'Latar Belakang');
    const st = [['vault', 'VAULT', 'Penyimpanan kas'], ['box', 'PREPARASI', 'Pengisian kaset'], ['truck', 'TRANSIT', 'Kendaraan CIT'], ['atm', 'ATM', 'Mesin ATM']];
    const colW = 12.13 / 4;
    for (let i = 0; i < 4; i++) {
      const cx = 0.6 + colW * i + colW / 2;
      await iconCircle(s, cx - 0.5, 1.72, 1.0, st[i][0], C.text2, HX.lt1, { alt: 'Ikon ' + st[i][1] });
      txt(s, st[i][1], cx - 1.3, 2.84, 2.6, 0.36, { fontSize: 17, bold: true, color: C.text2, align: 'center', valign: 'middle' });
      txt(s, st[i][2], cx - 1.3, 3.2, 2.6, 0.32, { fontSize: 14, color: C.accent6, align: 'center', valign: 'middle' });
      if (i < 3) {
        const nx = cx + colW;
        arrow(s, cx + 0.65, 2.22, nx - 0.65, 2.22, { color: C.accent1, w: 2.25 });
        txt(s, 'serah terima', cx + 0.6, 1.86, colW - 1.2, 0.28, { fontSize: 11, color: C.accent6, align: 'center', valign: 'middle' });
      }
    }
    const probs = [
      ['eye', 'Visibilitas rendah', 'Kaset berpindah melalui banyak titik serah terima, sehingga sulit melacak kapan dan di mana penyimpangan terjadi.'],
      ['clock', 'Deteksi terlambat', 'Penyimpangan biasanya baru ketahuan saat rekonsiliasi, ketika kerugian sudah terjadi.'],
      ['video', 'Kontrol berbasis area', 'CCTV dan access control mengawasi ruang, bukan aset. Keduanya tidak tahu kaset mana yang diperlakukan tidak wajar.'],
    ];
    const cw = (12.13 - 0.6) / 3;
    for (let i = 0; i < 3; i++) {
      const x = 0.6 + i * (cw + 0.3), y = 3.95;
      box(s, x, y, cw, 2.4, C.background2, { r: 0.12, name: 'kartu-masalah' });
      await iconCircle(s, x + 0.3, y + 0.3, 0.62, probs[i][0], C.accent1, HX.dk2, { alt: probs[i][1] });
      txt(s, probs[i][1], x + 1.08, y + 0.3, cw - 1.3, 0.62, { fontSize: 18, bold: true, color: C.text2, valign: 'middle' });
      txt(s, probs[i][2], x + 0.3, y + 1.08, cw - 0.6, 1.2, { fontSize: 14 });
    }
    caption(s, 'Sumber: Proposal Revisi 2, Bab I (1.1 sampai 1.3).');
    s.addNotes('Rantai logistik kas ATM melewati vault, ruang preparasi, transit dengan kendaraan cash-in-transit (CIT), sampai mesin ATM. Setiap perpindahan adalah titik serah terima. Masalahnya ada tiga: visibilitas rendah karena banyak titik serah terima, deteksi yang retrospektif karena penyimpangan baru ketahuan saat rekonsiliasi, dan kontrol yang berpusat pada area, bukan aset. CCTV dan access control tidak tahu kaset mana yang diperlakukan tidak wajar.');
  }

  // =====================================================================
  // 3. LATAR BELAKANG: use case
  {
    const s = content('LATAR BELAKANG · USE CASE', 'Use case: kaset umpan yang melapor sendiri', 'Latar Belakang');
    box(s, 0.6, 1.7, 5.3, 1.75, C.text2, { r: 0.12, name: 'kartu-ide' });
    txt(s, [{ text: 'IDE UTAMA', options: { fontSize: 12, bold: true, color: C.accent1, charSpacing: 1.5, breakLine: true } },
      { text: 'Jika kasetnya sendiri bisa melapor saat diperlakukan menyimpang, bank mendapat sinyal dini yang spesifik ke aset.', options: { fontSize: 18, color: C.background1 } }],
      0.9, 1.9, 4.75, 1.4, { paraSpaceAfter: 6 });
    const pts = [
      ['archive', 'Tampak seperti kaset asli', 'Tidak berisi uang; isinya pemberat biasa.'],
      ['route', 'Ikut rute logistik biasa', 'Seperti mystery shopper: diperlakukan biasa, diam-diam mencatat perlakuan.'],
      ['usershield', 'Dipantau operator', 'Skor risiko dan reason code tampil di dashboard.'],
    ];
    for (let i = 0; i < 3; i++) {
      const y = 3.75 + i * 0.92;
      await iconCircle(s, 0.6, y + 0.04, 0.56, pts[i][0], C.accent2, HX.lt1, { alt: pts[i][1] });
      txt(s, [{ text: pts[i][1], options: { bold: true, fontSize: 15, color: C.text2, breakLine: true } }, { text: pts[i][2], options: { fontSize: 13.5, color: C.text1 } }], 1.36, y - 0.02, 4.55, 0.86);
    }
    // timeline
    txt(s, 'Contoh: skenario mencurigakan', 6.35, 1.7, 6.3, 0.4, { fontSize: 17, bold: true, color: C.text2, valign: 'middle' });
    s.addShape(S.LINE, { x: 6.62, y: 2.42, w: 0, h: 3.65, line: { color: 'C9D1DC', width: 2 }, objectName: nm('garis-waktu') });
    const steps = [
      ['PREPARASI', 'Kaset disegel (Seal); baseline berat diambil', 'Normal', C.accent3],
      ['TRANSIT', 'Tutup dibuka', 'C1  +60', C.text2],
      ['TRANSIT', 'Pemberat dikurangi', 'C2  +50', C.text2],
      ['JENDELA BEKU AKTIF', 'Kaset digerakkan', 'C4  +30', C.text2],
      ['DASHBOARD', 'Total 140 dibatasi 100; alert merah muncul.', 'Skor 100', C.accent5],
    ];
    for (let i = 0; i < steps.length; i++) {
      const y = 2.28 + i * 0.86;
      s.addShape(S.OVAL, { x: 6.48, y: y + 0.08, w: 0.28, h: 0.28, fill: { color: steps[i][3] }, line: { color: C.background1, width: 2 }, objectName: nm('titik') });
      txt(s, [{ text: steps[i][0], options: { fontSize: 11, bold: true, color: C.accent2, charSpacing: 1, breakLine: true } }, { text: steps[i][1], options: { fontSize: 14, color: C.text1 } }], 7.0, y, 4.35, 0.8);
      chip(s, 11.5, y + 0.12, steps[i][2], { fill: steps[i][3], w: 1.23, h: 0.38, fs: 13 });
    }
    caption(s, 'Skenario uji 3.3.2 Proposal Revisi 2; bobot C1, C2, dan C4 sesuai tabel event 4.3.1.');
    s.addNotes('Ide kami: kasetnya sendiri yang melapor. PhantomCassette tampak seperti kaset asli tetapi tidak berisi uang, ikut rute logistik biasa seperti mystery shopper, dan dipantau operator lewat dashboard. Contoh di kanan adalah skenario uji mencurigakan dari proposal: setelah disegel di preparasi, tutup dibuka di transit (C1, bobot 60), pemberat dikurangi (C2, bobot 50), dan kaset digerakkan saat jendela beku aktif (C4, bobot 30). Jumlahnya 140 dan dibatasi menjadi 100, sehingga muncul alert merah yang harus di-acknowledge operator.');
  }

  // =====================================================================
  // 4. SOLUSI
  pres.addSection({ title: 'Proposed Solution' });
  {
    const s = content('PROPOSED SOLUTION', 'Solusi: kaset decoy berbasis IoT', 'Proposed Solution');
    txt(s, 'PhantomCassette adalah maket kaset kas berisi ESP32 dan sensor murah. Probe mendeteksi perlakuan menyimpang, lalu server menilai risikonya per trip.', 0.6, 1.6, 12.13, 0.62, { fontSize: 16, color: C.text1 });
    const caps = [
      ['box', 'Tutup dibuka', 'Reed switch, dikonfirmasi BH1750 (cahaya)', ['C1']],
      ['weight', 'Berat isi berubah', 'HX711 + load cell, dinilai setelah kaset diam 2 detik', ['C2']],
      ['move', 'Gerak dan guncangan', 'MPU6050 dengan motion interrupt', ['C4', 'C5']],
      ['tools', 'Kompartemen dibongkar', 'Limit switch sebagai saklar tamper', ['C7']],
    ];
    for (let i = 0; i < 4; i++) {
      const x = 0.6 + (i % 2) * 3.3, y = 2.42 + Math.floor(i / 2) * 2.05;
      box(s, x, y, 3.1, 1.85, C.background1, { r: 0.12, shadow: true, line: 'E1E6ED', name: 'kartu-deteksi' });
      await iconCircle(s, x + 0.25, y + 0.25, 0.6, caps[i][0], C.text2, HX.lt1, { alt: caps[i][1] });
      let cx = x + 3.1 - 0.25;
      for (const c of caps[i][3].slice().reverse()) { const w = chipW(c, 12); cx -= w; chip(s, cx, y + 0.38, c, { fill: C.accent1, color: C.text1 }); cx -= 0.08; }
      txt(s, [{ text: caps[i][1], options: { fontSize: 16, bold: true, color: C.text2, breakLine: true } }, { text: caps[i][2], options: { fontSize: 13.5, color: C.text1 } }], x + 0.25, y + 0.98, 2.65, 0.82);
    }
    box(s, 7.35, 2.42, 5.38, 3.9, C.background2, { r: 0.12, name: 'panel-prinsip' });
    txt(s, 'Prinsip desain', 7.65, 2.58, 4.8, 0.4, { fontSize: 17, bold: true, color: C.text2, valign: 'middle' });
    const pr = [
      ['Object, not people', 'yang dipantau kaset (aset), bukan orang'],
      ['Signal, not verdict', 'keluaran berupa indikator risiko untuk manusia'],
      ['Low-cost', 'komponen termurah yang cukup untuk konsep'],
      ['Explainable', 'setiap alert disertai reason code'],
      ['Edge detects, server decides', 'zona, jadwal, dan skor dihitung server'],
      ['Fail-visible', 'upaya melumpuhkan probe juga menjadi sinyal'],
    ];
    pr.forEach(([a, b], i) => {
      const y = 3.04 + i * 0.54;
      badge(s, 7.65, y + 0.1, i + 1, { d: 0.34, fs: 12 });
      txt(s, [{ text: a, options: { bold: true, color: C.text2, fontSize: 13.5, breakLine: true } }, { text: b, options: { color: C.text1, fontSize: 12.5 } }], 8.15, y, 4.45, 0.52, { valign: 'middle' });
    });
    caption(s, 'Lingkup prototipe: 1 probe fisik + simulasi Wokwi. GPS, modem seluler, dan kendaraan CIT disimulasikan (±7 minggu, anggaran awal ±Rp 300.000).');
    s.addNotes('Solusi kami adalah maket kaset berisi ESP32 dan sensor murah. Empat perlakuan yang dideteksi: tutup dibuka, berat isi berubah, gerak atau guncangan, dan kompartemen probe dibongkar. Prinsip desainnya: yang dipantau objek bukan orang, keluaran berupa sinyal bukan vonis, biaya rendah, setiap alert bisa dijelaskan dengan reason code, probe hanya mendeteksi sedangkan server yang memutuskan, dan upaya melumpuhkan probe juga menjadi sinyal. Komponen mahal seperti GPS, modem seluler, dan kendaraan CIT disimulasikan.');
  }

  // =====================================================================
  // 5. LOGIKA DETEKSI
  {
    const s = content('PROPOSED SOLUTION · LOGIKA DETEKSI', 'Dari penyimpangan menjadi skor risiko', 'Proposed Solution');
    const rows = [
      ['C1', 'Tutup dibuka di luar zona yang diizinkan', 'Reed + BH1750', '60'],
      ['C2', 'Berat isi berubah melebihi ambang', 'HX711 + load cell', '50'],
      ['C3', 'Tidak tercatat di checkpoint terjadwal', 'Jadwal di server', '25'],
      ['C4', 'Bergerak pada jendela beku', 'MPU6050 (INT)', '30'],
      ['C5', 'Guncangan berulang (maks. 2× per trip)', 'MPU6050', '15'],
      ['C6', 'Dicadangkan', '–', '–'],
      ['C7', 'Kompartemen probe dibuka (tamper)', 'Limit switch', '60*'],
      ['C8', 'Probe offline tidak terjadwal', 'Last Will + heartbeat', '30*'],
      ['C9', 'Sensor gagal dibaca 3× berturut-turut', 'Firmware', '30*'],
    ];
    const hdr = ['Kode', 'Event', 'Sumber', 'Bobot'].map((t, i) => ({ text: t, options: { bold: true, color: C.background1, fill: { color: C.text2 }, align: i === 3 ? 'center' : 'left' } }));
    const body = rows.map((r, i) => r.map((t, j) => ({ text: t, options: { bold: j === 0 || j === 3, color: j === 0 ? C.text2 : C.text1, fill: { color: i % 2 ? C.background2 : C.background1 }, align: j === 3 ? 'center' : 'left' } })));
    s.addTable([hdr, ...body], { x: 0.6, y: 1.65, w: 7.35, colW: [0.8, 3.6, 2.05, 0.9], rowH: 0.42, fontSize: 13, valign: 'middle', border: { type: 'solid', pt: 0.75, color: 'D5DCE5' }, margin: [0.03, 0.1, 0.03, 0.1], objectName: nm('tabel-event') });
    txt(s, '* Bobot usulan, perlu disetujui tim. Semua ambang adalah nilai awal dan ditetapkan ulang dari data uji minggu 4.', 0.6, 5.95, 7.35, 0.5, { fontSize: 11.5, color: C.accent6 });
    box(s, 8.3, 1.65, 4.43, 1.95, C.text2, { r: 0.12, name: 'kartu-formula' });
    txt(s, [{ text: 'FORMULA SKOR', options: { fontSize: 12, bold: true, color: C.accent1, charSpacing: 1.5, breakLine: true } },
      { text: 'Skor trip =', options: { fontSize: 19, bold: true, color: C.background1, breakLine: true } },
      { text: 'min(100, Σ bobot kode unik)', options: { fontSize: 19, bold: true, color: C.background1, breakLine: true } },
      { text: 'Kode dihitung sekali per trip (C5 maks. 2×); event dengan seq ganda dibuang.', options: { fontSize: 13, color: C.background2 } }],
      8.55, 1.8, 4.0, 1.72, { paraSpaceAfter: 3 });
    const tiers = [['0–29', 'Rendah', 'dicatat saja', C.accent3, C.background1], ['30–59', 'Sedang', 'perlu dicermati', C.accent4, C.text1], ['60–100', 'Tinggi', 'alert, wajib di-acknowledge', C.accent5, C.background1]];
    txt(s, 'Tier tindakan', 8.3, 3.75, 4.4, 0.36, { fontSize: 15, bold: true, color: C.text2, valign: 'middle' });
    tiers.forEach(([r, n, d, f, tc], i) => {
      const y = 4.17 + i * 0.54;
      chip(s, 8.3, y, r, { fill: f, color: tc, w: 1.05, h: 0.44, fs: 14 });
      txt(s, [{ text: n + ': ', options: { bold: true, color: C.text2 } }, { text: d, options: { color: C.text1 } }], 9.5, y, 3.2, 0.44, { fontSize: 14, valign: 'middle' });
    });
    box(s, 8.3, 5.8, 4.43, 0.72, C.background2, { r: 0.1, name: 'kartu-contoh' });
    txt(s, [{ text: 'Contoh: ', options: { bold: true, color: C.text2 } }, { text: 'C1 + C2 + C4 = 60 + 50 + 30 = 140, dibatasi menjadi skor 100 (Tinggi)', options: { color: C.text1 } }], 8.5, 5.8, 4.1, 0.72, { fontSize: 13, valign: 'middle' });
    s.addNotes('Setiap penyimpangan dipetakan ke reason code C1 sampai C9 dengan bobot. Skor trip adalah jumlah bobot kode unik dalam satu trip, maksimal 100; C5 boleh dihitung dua kali, dan event dengan nomor urut ganda dibuang agar pengiriman ulang tidak menggandakan skor. Tier: 0 sampai 29 rendah, 30 sampai 59 sedang, 60 ke atas tinggi dan harus di-acknowledge. Bobot C7, C8, dan C9 masih usulan, dan semua ambang adalah nilai awal yang disetel ulang dari data uji minggu 4.');
  }

  // =====================================================================
  // 6. RANCANGAN ALAT: komponen & pin
  pres.addSection({ title: 'Rancangan Alat' });
  {
    const s = content('RANCANGAN ALAT', 'Rancangan alat: komponen dan pin', 'Rancangan Alat');
    const L = [
      ['magnet', 'S1', 'Reed switch kaca + magnet M1', 'GPIO25 · pull-up 100 kΩ', 'Tutup dibuka (utama) · wake'],
      ['sun', 'U2', 'BH1750 (GY-302)', 'I2C 0x23 · SDA 21, SCL 22', 'Konfirmasi tutup lewat cahaya'],
      ['tools', 'S2', 'Micro limit switch', 'GPIO26 · NO ke GPIO, COM ke GND', 'Kompartemen dibongkar · wake'],
    ];
    const R = [
      ['weight', 'U4 + LC1', 'HX711 + load cell 20 kg', 'DT GPIO19 · SCK GPIO4', 'Perubahan berat isi'],
      ['move', 'U3', 'MPU6050 (GY-521)', 'I2C 0x68 · INT GPIO27', 'Gerak dan guncangan · wake'],
      ['bulb', 'D1', 'LED debug', 'GPIO13 · R5 330 Ω', 'Indikator, mati di mode Armed'],
    ];
    const cw = 3.78, chh = 1.27;
    async function card(x, y, d, side) {
      box(s, x, y, cw, chh, C.background1, { r: 0.1, shadow: true, line: 'E1E6ED', name: 'kartu-komponen' });
      await iconCircle(s, x + 0.2, y + 0.33, 0.6, d[0], C.accent2, HX.lt1, { alt: d[2] });
      txt(s, [{ text: d[1], options: { fontSize: 11, bold: true, color: C.accent2, breakLine: true } },
        { text: d[2], options: { fontSize: 14, bold: true, color: C.text2, breakLine: true } },
        { text: d[3], options: { fontSize: 12, color: C.text1, breakLine: true } },
        { text: d[4], options: { fontSize: 12, color: C.accent6 } }], x + 0.95, y + 0.1, cw - 1.05, chh - 0.16, { valign: 'middle' });
      const cy = y + chh / 2;
      if (side === 'L') s.addShape(S.LINE, { x: x + cw, y: cy, w: 4.78 - (x + cw), h: 0, line: { color: C.accent6, width: 1.25 }, objectName: nm('garis') });
      else s.addShape(S.LINE, { x: 8.55, y: cy, w: x - 8.55, h: 0, line: { color: C.accent6, width: 1.25 }, objectName: nm('garis') });
    }
    for (let i = 0; i < 3; i++) { await card(0.6, 1.66 + i * 1.42, L[i], 'L'); await card(8.95, 1.66 + i * 1.42, R[i], 'R'); }
    box(s, 4.78, 1.66, 3.77, 4.11, C.text2, { r: 0.12, shadow: true, name: 'kartu-esp32' });
    await iconCircle(s, 5.05, 1.92, 0.7, 'chip', C.accent1, HX.dk2, { alt: 'ESP32' });
    txt(s, [{ text: 'U1', options: { fontSize: 11, bold: true, color: C.accent1, breakLine: true } }, { text: 'ESP32 DOIT DevKit V1', options: { fontSize: 18, bold: true, color: C.background1, breakLine: true } }, { text: '30 pin, di atas I/O expansion shield', options: { fontSize: 13, color: C.background2 } }], 5.05, 2.75, 3.3, 1.0);
    txt(s, [
      { text: 'Modul ESP32: Wi-Fi + deep sleep', options: { bullet: { indent: 12 }, breakLine: true } },
      { text: 'Firmware sim-v1.0 (Arduino-ESP32)', options: { bullet: { indent: 12 }, breakLine: true } },
      { text: 'USB 5 V → AMS1117 → rel 3V3', options: { bullet: { indent: 12 }, breakLine: true } },
      { text: 'Pin V shield di-jumper ke 3,3 V', options: { bullet: { indent: 12 }, breakLine: true } },
      { text: 'Wake ext1: GPIO25, 26, 27', options: { bullet: { indent: 12 } } },
    ], 5.05, 3.85, 3.35, 1.8, { fontSize: 13, color: C.background1, paraSpaceAfter: 3 });
    box(s, 0.6, 6.0, 12.13, 0.55, C.background2, { r: 0.1, name: 'catatan-di-luar-desain' });
    await iconOnly(s, 0.8, 6.11, 0.33, 'warn', HX.accent1, 'Peringatan');
    txt(s, [{ text: 'Dibeli, belum dipasang: ', options: { bold: true, color: C.text2 } }, { text: 'PIR HC-SR501 (Q12), TIP122 (Q14), modul LDR (Q16) belum punya fungsi di desain v1; paket baterai 18650 menunggu Q13.', options: { color: C.text1 } }], 1.25, 6.0, 11.35, 0.55, { fontSize: 13, valign: 'middle' });
    caption(s, 'Sumber: Proposal Revisi 2, 4.4 dan Lampiran A.1 (pin map final v1).');
    s.addNotes('Rancangan alat memakai satu ESP32 DOIT DevKit V1 30 pin di atas I/O shield, sesuai daftar komponen tim. Sensor tutup: reed switch kaca di GPIO25 dan BH1750 di bus I2C alamat 0x23 sebagai konfirmasi cahaya. Berat: HX711 di GPIO19 dan GPIO4 dengan load cell 20 kg. Gerak: MPU6050 di I2C alamat 0x68 dengan pin INT ke GPIO27. Tamper: limit switch di GPIO26. Tiga pin wake adalah GPIO25, 26, dan 27. Semua modul dicatu 3,3 V dan jumper pin V di shield wajib di posisi 3,3 V. PIR, TIP122, dan modul LDR sudah dibeli tetapi belum punya fungsi di desain, jadi tidak dipasang sampai Q12, Q14, dan Q16 dijawab.');
  }

  // =====================================================================
  // 7. PENEMPATAN DI MAKET
  {
    const s = content('RANCANGAN ALAT · MAKET', 'Penempatan komponen di maket kaset', 'Rancangan Alat');
    // drawing
    box(s, 0.9, 2.45, 6.2, 3.55, C.background1, { rect: true, line: HX.dk2, lw: 2, name: 'badan-maket' });
    s.addShape(S.LINE, { x: 5.05, y: 2.45, w: 0, h: 3.55, line: { color: C.text2, width: 1.5 }, objectName: nm('sekat') });
    box(s, 0.9, 2.12, 4.15, 0.3, C.text2, { rect: true, name: 'tutup' });
    txt(s, 'Tutup', 0.9, 2.12, 4.15, 0.3, { fontSize: 11, bold: true, color: C.background1, align: 'center', valign: 'middle' });
    box(s, 5.08, 2.12, 2.02, 0.3, C.accent6, { rect: true, name: 'tutup-kompartemen' });
    txt(s, 'Tutup kompartemen', 5.08, 2.12, 2.02, 0.3, { fontSize: 10.5, bold: true, color: C.background1, align: 'center', valign: 'middle' });
    box(s, 1.15, 2.45, 0.5, 0.15, C.accent5, { rect: true, name: 'magnet' });
    box(s, 1.15, 2.66, 0.5, 0.12, C.accent2, { rect: true, name: 'reed' });
    txt(s, 'M1 / S1', 1.05, 2.82, 0.75, 0.25, { fontSize: 10, color: C.accent6, align: 'center' });
    box(s, 2.3, 2.6, 0.6, 0.2, C.accent2, { rect: true, name: 'bh1750' });
    txt(s, 'U2', 2.3, 2.82, 0.6, 0.25, { fontSize: 10, color: C.accent6, align: 'center' });
    box(s, 1.65, 4.12, 2.6, 0.86, C.background2, { rect: true, line: 'B9C3D0', name: 'pemberat' });
    txt(s, 'Pemberat (isi tiruan)', 1.65, 4.12, 2.6, 0.86, { fontSize: 12, color: C.text2, align: 'center', valign: 'middle' });
    box(s, 1.2, 4.98, 3.55, 0.12, C.accent6, { rect: true, name: 'pelat-atas' });
    box(s, 4.0, 5.1, 0.3, 0.2, C.text2, { rect: true, name: 'spacer-atas' });
    box(s, 1.5, 5.3, 2.95, 0.24, 'D5DCE5', { rect: true, line: HX.dk2, lw: 1, name: 'load-cell' });
    txt(s, 'LC1 load cell 20 kg', 1.5, 5.3, 2.95, 0.24, { fontSize: 10, color: C.text2, align: 'center', valign: 'middle' });
    box(s, 1.6, 5.54, 0.3, 0.17, C.text2, { rect: true, name: 'spacer-bawah' });
    box(s, 1.2, 5.71, 3.55, 0.12, C.accent6, { rect: true, name: 'pelat-bawah' });
    txt(s, 'Ruang isi kaset', 1.2, 3.3, 3.5, 0.3, { fontSize: 11, color: C.accent6, align: 'center', valign: 'middle', italic: true });
    txt(s, 'Kompartemen elektronik', 5.1, 2.95, 1.95, 0.28, { fontSize: 10, color: C.accent6, align: 'center', valign: 'middle', italic: true });
    box(s, 5.25, 3.5, 1.65, 0.78, C.text2, { rect: true, name: 'esp32' });
    txt(s, 'U1 ESP32 + shield', 5.25, 3.5, 1.65, 0.78, { fontSize: 11, bold: true, color: C.background1, align: 'center', valign: 'middle' });
    box(s, 5.25, 4.5, 0.75, 0.45, C.accent2, { rect: true, name: 'mpu6050' });
    txt(s, 'U3', 5.25, 4.5, 0.75, 0.45, { fontSize: 11, bold: true, color: C.background1, align: 'center', valign: 'middle' });
    box(s, 6.15, 4.5, 0.75, 0.45, C.accent2, { rect: true, name: 'hx711' });
    txt(s, 'U4', 6.15, 4.5, 0.75, 0.45, { fontSize: 11, bold: true, color: C.background1, align: 'center', valign: 'middle' });
    box(s, 6.3, 2.5, 0.6, 0.26, C.accent1, { rect: true, name: 'limit-switch' });
    txt(s, 'S2', 6.3, 2.5, 0.6, 0.26, { fontSize: 10.5, bold: true, color: C.text1, align: 'center', valign: 'middle' });
    s.addShape(S.LINE, { x: 6.52, y: 4.95, w: 0, h: 0.47, line: { color: C.accent6, width: 1.25, dashType: 'dash' }, objectName: nm('kabel') });
    s.addShape(S.LINE, { x: 4.45, y: 5.42, w: 2.07, h: 0, line: { color: C.accent6, width: 1.25, dashType: 'dash' }, objectName: nm('kabel') });
    badge(s, 1.75, 2.53, 1, { d: 0.34, fs: 12 });
    badge(s, 3.0, 2.53, 2, { d: 0.34, fs: 12 });
    badge(s, 4.35, 4.38, 3, { d: 0.34, fs: 12 });
    badge(s, 1.0, 5.25, 4, { d: 0.34, fs: 12 });
    badge(s, 6.72, 3.33, 5, { d: 0.34, fs: 12 });
    badge(s, 5.85, 2.48, 6, { d: 0.34, fs: 12 });
    txt(s, 'Ilustrasi penampang, tidak berskala. Dimensi maket dan berat pemberat belum ditetapkan (Q5).', 0.9, 6.12, 6.2, 0.45, { fontSize: 11.5, color: C.accent6 });
    // legend
    const lg = [
      ['Magnet M1 di tutup, reed S1 di badan kotak', 'Sejajar magnet; tutup dibuka = reed terbuka'],
      ['BH1750 menghadap celah tutup', 'Konfirmasi cahaya bila reed dikelabui magnet luar'],
      ['Pemberat di atas pelat atas', 'Isi tiruan; tidak ada uang asli'],
      ['Load cell di antara dua pelat kaku', 'Ujung kiri dibaut ke pelat bawah, ujung kanan menopang pelat atas'],
      ['Kompartemen elektronik terpisah', 'ESP32 + shield, MPU6050 (dipasang kaku), HX711; kabel diberi strain relief'],
      ['Limit switch S2 tertekan tutup kompartemen', 'Kompartemen dibuka = event tamper (C7)'],
    ];
    lg.forEach(([a, b], i) => {
      const y = 1.62 + i * 0.72;
      badge(s, 7.75, y + 0.05, i + 1, { d: 0.34, fs: 12 });
      txt(s, [{ text: a, options: { bold: true, color: C.text2, fontSize: 14, breakLine: true } }, { text: b, options: { color: C.text1, fontSize: 12.5 } }], 8.25, y, 4.48, 0.7);
    });
    box(s, 7.75, 6.0, 4.98, 0.58, C.accent1, { r: 0.1, tr: 85, name: 'catatan-belanja' });
    txt(s, [{ text: 'Belum ada di daftar belanja: ', options: { bold: true, color: C.text2 } }, { text: 'magnet M1, pelat, spacer, dan baut load cell.', options: { color: C.text1 } }], 7.95, 6.0, 4.7, 0.58, { fontSize: 13, valign: 'middle' });
    s.addNotes('Penempatan di maket: magnet di tutup dan reed switch di badan kotak sejajar magnet, BH1750 menghadap celah tutup. Pemberat diletakkan di atas pelat atas, dan load cell dipasang di antara dua pelat kaku agar bisa melentur. Elektronik berada di kompartemen terpisah; MPU6050 dipasang kaku, dan limit switch tertekan oleh tutup kompartemen. Gambar ini ilustrasi, tidak berskala, karena dimensi maket dan berat pemberat belum ditetapkan. Magnet, pelat, spacer, dan baut belum ada di daftar belanja.');
  }

  // =====================================================================
  // 8. SKEMATIK RANGKAIAN
  {
    const s = content('RANCANGAN ALAT · SKEMATIK', 'Skematik rangkaian desain final v1', 'Rancangan Alat');
    const ih = 4.9, iw = ih * 1455 / 1130;
    box(s, 0.6, 1.6, iw + 0.2, ih + 0.2, C.background2, { r: 0.08, name: 'bingkai-skematik' });
    s.addImage({ path: path.join(IMG, 'skematik-main.png'), x: 0.7, y: 1.7, w: iw, h: ih, altText: 'Skematik desain final v1: ESP32 DOIT V1 dengan reed, limit switch, BH1750, MPU6050, HX711, load cell, dan LED', objectName: nm('gambar-skematik') });
    const kx = 0.6 + iw + 0.55, kw = 12.73 - kx;
    const pts = [
      ['nodes', 'Satu bus I2C', 'BH1750 (0x23) dan MPU6050 (0x68) berbagi GPIO21 SDA dan GPIO22 SCL'],
      ['bell', 'Tiga input wake (ext1, aktif HIGH)', 'GPIO25 reed, GPIO26 tamper, GPIO27 INT MPU6050'],
      ['bolt', 'Satu rel 3V3', 'HX711 di 3,3 V, bukan 5 V, agar DT tidak membawa logika 5 V ke GPIO19'],
      ['lock', 'Pull-up eksternal untuk saklar', 'R1, R2 100 kΩ + C101, C102 100 nF; tetap bekerja saat deep sleep'],
      ['battery', 'Opsi baterai belum dipasang', 'Blok putus-putus (pembagi R3/R4, regulator U6) menunggu Q13'],
    ];
    for (let i = 0; i < pts.length; i++) {
      const y = 1.66 + i * 0.97;
      await iconCircle(s, kx, y + 0.04, 0.54, pts[i][0], C.accent2, HX.lt1, { alt: pts[i][1] });
      txt(s, [{ text: pts[i][1], options: { bold: true, color: C.text2, fontSize: 15, breakLine: true } }, { text: pts[i][2], options: { color: C.text1, fontSize: 13 } }], kx + 0.72, y - 0.02, kw - 0.72, 0.92);
    }
    caption(s, 'Gambar 2 Proposal Revisi 2 (Lampiran A.2), bagian utama. Blok paket baterai di bagian atas gambar asli tidak ditampilkan.', 6.72);
    s.addNotes('Ini skematik desain final v1 dari Lampiran A.2 proposal Revisi 2. Poin pentingnya: satu bus I2C untuk BH1750 dan MPU6050, tiga input wake di RTC GPIO, satu rel 3,3 V, HX711 tidak dicatu 5 V supaya tidak ada logika 5 V yang masuk ke GPIO ESP32, dan pull-up eksternal 100 kilo-ohm untuk saklar agar tetap bekerja saat deep sleep. Blok putus-putus adalah opsi baterai yang belum dipasang. Detail lengkap ada di tabel pin A.1 dan netlist A.3 proposal.');
  }

  // =====================================================================
  // 9. SKEMATIK WOKWI
  pres.addSection({ title: 'Skematik Wokwi' });
  {
    const s = content('SKEMATIK WOKWI', 'Skematik simulasi Wokwi', 'Skematik Wokwi');
    const iw = 7.45, ih = iw * 765 / 1380;
    box(s, 0.6, 1.6, iw + 0.2, ih + 0.2, C.background2, { r: 0.08, name: 'bingkai-wokwi' });
    s.addImage({ path: path.join(IMG, 'wokwi-pad.png'), x: 0.7, y: 1.7, w: iw, h: ih, altText: 'Rangkaian simulasi Wokwi PhantomCassette dengan ESP32 DevKitC, MPU6050, HX711, LDR, potensiometer, dua slide switch, dan LED', objectName: nm('gambar-wokwi') });
    let cx = 0.6;
    for (const t of ['11 komponen', '29 koneksi', 'Part ESP32 DevKitC V4', 'Library HX711 0.7.5']) cx += chip(s, cx, 6.05, t, { fill: C.background2, color: C.text2, fs: 12.5, h: 0.38 }) + 0.12;
    const tx = 8.6, tw = 12.73 - tx;
    txt(s, 'Pengganti khusus simulasi', tx, 1.6, tw, 0.4, { fontSize: 16, bold: true, color: C.text2, valign: 'middle' });
    const rows = [['BH1750', 'Modul LDR, AO ke GPIO34'], ['Reed S1, limit switch S2', 'Slide switch + 100 kΩ (GPIO25, 26)'], ['Load cell 20 kg', 'Part HX711 tipe 5 kg'], ['Pembagi baterai', 'Potensiometer ke GPIO33'], ['Deep sleep', 'Diemulasikan dengan polling'], ['Broker lokal (laptop)', 'Broker publik HiveMQ']];
    const hdr = [{ text: 'Desain fisik', options: { bold: true, color: C.background1, fill: { color: C.text2 } } }, { text: 'Di Wokwi', options: { bold: true, color: C.background1, fill: { color: C.text2 } } }];
    s.addTable([hdr, ...rows.map((r, i) => r.map((t, j) => ({ text: t, options: { color: j ? C.text1 : C.text2, bold: j === 0, fill: { color: i % 2 ? C.background2 : C.background1 } } })))],
      { x: tx, y: 2.08, w: tw, colW: [1.75, tw - 1.75], rowH: 0.45, fontSize: 12.5, valign: 'middle', border: { type: 'solid', pt: 0.75, color: 'D5DCE5' }, margin: [0.03, 0.08, 0.03, 0.08], objectName: nm('tabel-pengganti') });
    box(s, tx, 5.42, tw, 1.03, C.accent4, { r: 0.1, tr: 78, name: 'status-wokwi' });
    txt(s, [{ text: 'Status: ', options: { bold: true, color: C.text2 } }, { text: 'paket siap, belum dijalankan di wokwi.com. Nomor GPIO DevKitC sama dengan DOIT 30 pin, jadi firmware sama dengan alat fisik.', options: { color: C.text1 } }], tx + 0.18, 5.42, tw - 0.3, 1.03, { fontSize: 12.5, valign: 'middle' });
    caption(s, 'Dirender dari diagram.json dengan pustaka grafis resmi Wokwi (@wokwi/elements 1.9.2), bukan tangkapan layar situs Wokwi.', 6.6);
    s.addNotes('Rangkaian yang sama dibuat di Wokwi dengan pin map yang sama, sehingga firmware bisa diuji tanpa hardware. Karena Wokwi tidak memiliki semua part, beberapa komponen diganti: modul LDR untuk BH1750, slide switch untuk reed dan limit switch, potensiometer untuk pembagi baterai, dan part HX711 tipe 5 kg untuk load cell. Saat simulasi, broker MQTT memakai broker publik HiveMQ lewat Wi-Fi Wokwi-GUEST. Paket ini siap dibuka, tetapi belum dijalankan di situs Wokwi.');
  }

  // =====================================================================
  // 10. SKENARIO WOKWI
  {
    const s = content('SKEMATIK WOKWI · SKENARIO', 'Empat skenario simulasi Wokwi', 'Skematik Wokwi');
    const sc = [
      ['A', 'Normal', 'zone VAULT, trip → PREPARASI: buka-tutup, beban 1000 g, seal → TRANSIT: gerakkan MPU6050 → zone ATM', [['Skor 0, hijau', C.accent3, C.background1]], 'Uji T10'],
      ['B', 'Mencurigakan', 'Beban 1000 g, seal → TRANSIT: buka tutup → beban 800 g, diamkan → freeze on, gerakkan MPU6050', [['C1', C.text2, C.background1], ['C2 −200 g', C.text2, C.background1], ['C4', C.text2, C.background1], ['Skor 100, merah', C.accent5, C.background1]], 'Uji T11'],
      ['C', 'Mode Armed', 'mode armed → geser S1 ke kanan → tunggu 5 menit', [['sleeping', C.text2, C.background1], ['bangun karena reed', C.text2, C.background1], ['heartbeat 5 menit', C.text2, C.background1]], 'Deep sleep diemulasikan'],
      ['D', 'Kode lain', 'Akselerasi Z 1,9 g tiga kali dalam 60 s → geser S2 ke kanan → lepas kabel SDA U3', [['C5 SHOCK', C.text2, C.background1], ['C7 TAMPER', C.text2, C.background1], ['C9 SENSOR_FAIL', C.text2, C.background1]], 'Cara C9 belum dicoba di Wokwi'],
    ];
    for (let i = 0; i < 4; i++) {
      const x = 0.6 + (i % 2) * 6.19, y = 1.66 + Math.floor(i / 2) * 2.35, w = 5.94, h = 2.18;
      box(s, x, y, w, h, C.background1, { r: 0.12, shadow: true, line: 'E1E6ED', name: 'kartu-skenario' });
      s.addText(sc[i][0], { shape: S.OVAL, x: x + 0.25, y: y + 0.22, w: 0.58, h: 0.58, fill: { color: C.text2 }, line: { type: 'none' }, fontSize: 20, bold: true, color: C.background1, align: 'center', valign: 'middle', margin: 0, isTextBox: true, objectName: nm('huruf') });
      txt(s, sc[i][1], x + 1.0, y + 0.22, 2.9, 0.58, { fontSize: 18, bold: true, color: C.text2, valign: 'middle' });
      txt(s, sc[i][4], x + w - 2.55, y + 0.3, 2.3, 0.42, { fontSize: 11.5, color: C.accent6, align: 'right', valign: 'middle' });
      txt(s, sc[i][2], x + 0.25, y + 0.88, w - 0.5, 0.55, { fontSize: 13.5 });
      txt(s, 'Diharapkan:', x + 0.25, y + 1.42, 2.0, 0.26, { fontSize: 11.5, bold: true, color: C.accent6, valign: 'middle' });
      let cx = x + 0.25;
      for (const [t, f, tc] of sc[i][3]) cx += chip(s, cx, y + 1.71, t, { fill: f, color: tc, fs: 12, h: 0.34 }) + 0.1;
    }
    box(s, 0.6, 6.4, 12.13, 0.42, C.accent4, { r: 0.08, tr: 78, name: 'catatan-skenario' });
    txt(s, 'Ini hasil yang diharapkan menurut panduan, bukan hasil uji Wokwi. Logika yang sama sudah lulus uji di PC (bagian Hasil Percobaan).', 0.8, 6.4, 11.8, 0.42, { fontSize: 12.5, color: C.text1, valign: 'middle' });
    s.addNotes('Ada empat skenario simulasi: normal, mencurigakan, mode Armed, dan kode lainnya. Yang tertulis di sini adalah hasil yang diharapkan sesuai PANDUAN.md, bukan hasil uji di Wokwi, karena simulasi belum dijalankan di situs Wokwi. Logika yang sama sudah diuji di PC dengan sensor tiruan, dan hasilnya kami tunjukkan di bagian hasil percobaan.');
  }

  // =====================================================================
  // 11. UI
  pres.addSection({ title: 'UI/UX Design' });
  {
    const s = content('UI/UX DESIGN · UI', 'UI: rancangan dashboard pemantauan', 'UI/UX Design');
    const iw = 8.6, ih = iw * 9 / 16;
    box(s, 0.6, 1.6, iw, ih, C.background1, { r: 0.04, shadow: true, line: 'D5DCE5', name: 'bingkai-mockup' });
    s.addImage({ path: path.join(IMG, 'dashboard.png'), x: 0.6, y: 1.6, w: iw, h: ih, altText: 'Mockup dashboard PhantomCassette: status probe, kendali zona dan trip, sensor, skor risiko, dan tabel event', objectName: nm('gambar-mockup') });
    const notes = [
      ['Status probe', 'online, sleeping, atau offline (Last Will), RSSI, uptime'],
      ['Kendali zona & trip', 'VAULT sampai ATM, Mulai trip, Seal, Tare, jendela beku, Tutup trip'],
      ['Sensor real-time', 'cahaya, berat, akselerasi, tutup, tamper'],
      ['Skor & tier', 'reason code dan tombol Acknowledge untuk alert merah'],
      ['Event & log', 'kronologi per trip dengan waktu server'],
    ];
    notes.forEach(([a, b], i) => {
      const y = 1.62 + i * 0.94;
      badge(s, 9.55, y + 0.03, i + 1, { d: 0.38, fs: 13 });
      txt(s, [{ text: a, options: { bold: true, color: C.text2, fontSize: 15, breakLine: true } }, { text: b, options: { color: C.text1, fontSize: 13 } }], 10.08, y, 2.65, 0.9);
    });
    caption(s, 'Mockup desain, belum dibangun (target minggu 5, FlowFuse Dashboard di Node-RED). Nilai di layar adalah contoh skenario B, bukan data uji.', 6.6);
    s.addNotes('Ini rancangan dashboard dengan FlowFuse Dashboard di Node-RED. Nomor satu: status probe, yaitu online, sleeping, atau offline dari Last Will. Nomor dua: kendali zona dan trip. Nomor tiga: pembacaan sensor real-time. Nomor empat: skor, tier, dan reason code dengan tombol acknowledge. Nomor lima: daftar event dengan waktu server. Ini mockup desain; dashboard belum dibangun dan angka di layar hanya contoh dari skenario B.');
  }

  // =====================================================================
  // 12. UX
  {
    const s = content('UI/UX DESIGN · UX', 'UX: alur kerja operator per trip', 'UI/UX Design');
    const steps = [
      ['VAULT', 'play', 'Mulai trip', 'Operator menekan Mulai trip; skor di-reset ke 0.', 'status probe, skor 0'],
      ['PREPARASI', 'stamp', 'Isi dan Seal', 'Tutup boleh dibuka. Seal saat tutup tertutup; baseline berat diambil.', 'baseline berat'],
      ['TRANSIT', 'truck', 'Transit', 'Kaset dibawa; jendela beku bisa diaktifkan. Event mulai dinilai.', 'event, skor berjalan'],
      ['ATM', 'atm', 'Tutup trip', 'Kaset diserahkan; skor akhir dan log trip disimpan.', 'skor akhir, log'],
      ['SEMUA ZONA', 'bell', 'Respons alert', 'Tier merah memicu alert; operator menekan Acknowledge.', 'alert merah'],
    ];
    const w = (12.13 - 4 * 0.3) / 5;
    for (let i = 0; i < 5; i++) {
      const x = 0.6 + i * (w + 0.3), y = 1.66, h = 3.5;
      const alert = i === 4;
      box(s, x, y, w, h, alert ? C.accent5 : C.background2, { r: 0.12, tr: alert ? 88 : undefined, name: 'kartu-langkah' });
      chip(s, x + 0.2, y + 0.2, steps[i][0], { fill: alert ? C.accent5 : C.text2, fs: 11, h: 0.32 });
      await iconCircle(s, x + 0.2, y + 0.68, 0.62, steps[i][1], alert ? C.accent5 : C.accent2, HX.lt1, { alt: steps[i][2] });
      txt(s, (i + 1) + '. ' + steps[i][2], x + 0.2, y + 1.42, w - 0.3, 0.38, { fontSize: 16, bold: true, color: C.text2, valign: 'middle' });
      txt(s, steps[i][3], x + 0.2, y + 1.84, w - 0.4, 1.0, { fontSize: 13 });
      txt(s, [{ text: 'TAMPIL DI DASHBOARD', options: { bold: true, fontSize: 10, charSpacing: 0.5, breakLine: true } }, { text: steps[i][4], options: { fontSize: 12.5 } }], x + 0.2, y + 2.9, w - 0.3, 0.5, { color: alert ? C.accent5 : C.accent2 });
      if (i < 3) arrow(s, x + w + 0.03, y + 0.99, x + w + 0.27, y + 0.99, { color: C.accent6, w: 1.75 });
    }
    txt(s, 'Prinsip UX', 0.6, 5.3, 4, 0.34, { fontSize: 15, bold: true, color: C.text2, valign: 'middle' });
    const pr = [['layers', 'Warna tier konsisten', 'hijau, kuning, merah'], ['list', 'Alert bisa dijelaskan', 'selalu ada reason code'], ['signal', 'Status selalu terlihat', 'online, sleeping, offline'], ['check', 'Acknowledge tercatat', 'alert merah masuk log trip']];
    const pw = (12.13 - 3 * 0.25) / 4;
    for (let i = 0; i < 4; i++) {
      const x = 0.6 + i * (pw + 0.25);
      box(s, x, 5.7, pw, 0.82, C.background1, { r: 0.1, line: 'D5DCE5', name: 'kartu-prinsip-ux' });
      await iconCircle(s, x + 0.15, 5.85, 0.52, pr[i][0], C.text2, HX.lt1, { alt: pr[i][1] });
      txt(s, [{ text: pr[i][1], options: { bold: true, color: C.text2, fontSize: 13.5, breakLine: true } }, { text: pr[i][2], options: { color: C.text1, fontSize: 12.5 } }], x + 0.8, 5.72, pw - 0.9, 0.78, { valign: 'middle' });
    }
    s.addNotes('Dari sisi pengalaman pengguna, operator mengikuti satu trip: mulai trip di vault, membuka dan menyegel kaset di preparasi, membawa kaset di transit, lalu menutup trip di ATM. Bila skor masuk tier merah di zona mana pun, alert muncul dan harus di-acknowledge. Prinsip UX-nya: warna tier konsisten, setiap alert disertai alasan, status probe selalu terlihat, dan acknowledge tercatat di log. Alur ini mengikuti aturan per zona (3.2) dan tampilan dashboard (5.2) di proposal.');
  }

  // =====================================================================
  // 13. BLOCK DIAGRAM
  pres.addSection({ title: 'Block Diagram' });
  {
    const s = content('BLOCK DIAGRAM', 'Block diagram: alat, jaringan, server', 'Block Diagram');
    const lanes = [[0.6, 4.9, 'PERANGKAT · PROBE', 'chip'], [5.85, 2.3, 'JARINGAN', 'wifi'], [8.5, 4.23, 'SERVER LOKAL · LAPTOP TIM', 'server']];
    for (const [x, w, t, icn] of lanes) {
      box(s, x, 1.6, w, 4.45, C.background2, { r: 0.12, name: 'lajur' });
      await iconOnly(s, x + 0.2, 1.73, 0.26, icn, HX.accent2, t);
      txt(s, t, x + 0.55, 1.7, w - 0.7, 0.32, { fontSize: 12, bold: true, color: C.accent2, charSpacing: 1, valign: 'middle' });
    }
    const sens = [['box', 'Tutup', 'Reed + BH1750'], ['weight', 'Berat', 'HX711 + load cell'], ['move', 'Gerak', 'MPU6050 (INT)'], ['tools', 'Tamper', 'Limit switch']];
    for (let i = 0; i < 4; i++) {
      const y = 2.15 + i * 0.9;
      box(s, 0.8, y, 2.05, 0.78, C.background1, { r: 0.08, shadow: true, name: 'blok-sensor' });
      await iconCircle(s, 0.94, y + 0.16, 0.46, sens[i][0], C.accent2, HX.lt1, { alt: sens[i][1] });
      txt(s, [{ text: sens[i][1], options: { bold: true, color: C.text2, fontSize: 13, breakLine: true } }, { text: sens[i][2], options: { color: C.text1, fontSize: 11.5 } }], 1.5, y + 0.08, 1.33, 0.62, { valign: 'middle' });
      arrow(s, 2.85, y + 0.39, 3.15, y + 0.39, { w: 1.5 });
    }
    box(s, 3.15, 2.15, 2.15, 3.48, C.text2, { r: 0.1, shadow: true, name: 'blok-esp32' });
    await iconCircle(s, 3.32, 2.3, 0.52, 'chip', C.accent1, HX.dk2, { alt: 'ESP32' });
    txt(s, [{ text: 'ESP32 DOIT', options: { bold: true, fontSize: 14, color: C.background1, breakLine: true } }, { text: 'DevKit V1 + shield', options: { fontSize: 11.5, color: C.background2 } }], 3.32, 2.92, 1.9, 0.55);
    txt(s, [
      { text: 'Debounce dan filter', options: { bullet: { indent: 10 }, breakLine: true } },
      { text: 'Syarat diam untuk berat', options: { bullet: { indent: 10 }, breakLine: true } },
      { text: 'Antrean 32 event', options: { bullet: { indent: 10 }, breakLine: true } },
      { text: 'Mode Live / Armed', options: { bullet: { indent: 10 }, breakLine: true } },
      { text: 'Deep sleep + wake ext1', options: { bullet: { indent: 10 } } },
    ], 3.32, 3.55, 1.95, 1.95, { fontSize: 11.5, color: C.background1, paraSpaceAfter: 3 });
    await iconOnly(s, 0.82, 5.72, 0.24, 'plug', HX.accent6, 'Daya');
    txt(s, 'Daya: USB 5 V → AMS1117 onboard → rel 3V3', 1.14, 5.68, 4.2, 0.32, { fontSize: 11.5, color: C.accent6, valign: 'middle' });
    // network
    box(s, 6.0, 2.15, 2.0, 1.15, C.background1, { r: 0.08, shadow: true, name: 'blok-wifi' });
    await iconCircle(s, 6.14, 2.27, 0.44, 'wifi', C.accent2, HX.lt1, { alt: 'Wi-Fi' });
    txt(s, 'Wi-Fi WPA2', 6.66, 2.27, 1.3, 0.44, { fontSize: 13, bold: true, color: C.text2, valign: 'middle' });
    txt(s, 'Hotspot/router demo, IP broker tetap', 6.14, 2.76, 1.8, 0.5, { fontSize: 11, color: C.text1 });
    box(s, 6.0, 3.45, 2.0, 2.18, C.background1, { r: 0.08, shadow: true, name: 'blok-mqtt' });
    await iconCircle(s, 6.14, 3.57, 0.44, 'tower', C.accent2, HX.lt1, { alt: 'MQTT' });
    txt(s, 'MQTT 3.1.1', 6.66, 3.57, 1.3, 0.44, { fontSize: 13, bold: true, color: C.text2, valign: 'middle' });
    txt(s, [
      { text: '↑ event · QoS 1', options: { breakLine: true } },
      { text: '↑ telemetry · QoS 0', options: { breakLine: true } },
      { text: '↑ status + Last Will', options: { breakLine: true } },
      { text: '↓ cmd · QoS 1', options: { breakLine: true } },
      { text: 'topik pc/probe01/…', options: { color: C.accent6, fontSize: 10.5 } },
    ], 6.14, 4.08, 1.82, 1.5, { fontSize: 11.5, color: C.text1, paraSpaceAfter: 2 });
    arrow(s, 5.3, 2.72, 6.0, 2.72, { begin: 'triangle', w: 1.75, color: C.accent2 });
    arrow(s, 8.0, 2.72, 8.7, 2.72, { begin: 'triangle', w: 1.75, color: C.accent2 });
    // server
    box(s, 8.7, 2.15, 3.83, 1.0, C.background1, { r: 0.08, shadow: true, name: 'blok-mosquitto' });
    await iconCircle(s, 8.85, 2.4, 0.5, 'server', C.text2, HX.lt1, { alt: 'Mosquitto' });
    txt(s, [{ text: 'Mosquitto 2.x · broker MQTT', options: { bold: true, color: C.text2, fontSize: 13, breakLine: true } }, { text: 'Listener 1883, password + ACL, Last Will offline', options: { color: C.text1, fontSize: 11.5 } }], 9.48, 2.2, 2.98, 0.9, { valign: 'middle' });
    box(s, 8.7, 3.5, 3.83, 1.2, C.background1, { r: 0.08, shadow: true, name: 'blok-nodered' });
    await iconCircle(s, 8.85, 3.85, 0.5, 'flow', C.text2, HX.lt1, { alt: 'Node-RED' });
    txt(s, [{ text: 'Node-RED · server aturan', options: { bold: true, color: C.text2, fontSize: 13, breakLine: true } }, { text: 'Buang seq ganda, konteks zona dan jendela beku, skor dan tier per trip, C3 dan C8 dari jam server', options: { color: C.text1, fontSize: 11.5 } }], 9.48, 3.55, 2.98, 1.1, { valign: 'middle' });
    box(s, 8.7, 5.0, 1.8, 0.63, C.background1, { r: 0.08, shadow: true, name: 'blok-log' });
    await iconCircle(s, 8.8, 5.11, 0.4, 'db', C.text2, HX.lt1, { alt: 'Log' });
    txt(s, [{ text: 'Log trip', options: { bold: true, color: C.text2, fontSize: 12, breakLine: true } }, { text: 'SQLite / CSV', options: { color: C.text1, fontSize: 11 } }], 9.27, 5.03, 1.2, 0.57, { valign: 'middle' });
    box(s, 10.7, 5.0, 1.83, 0.63, C.background1, { r: 0.08, shadow: true, name: 'blok-dashboard' });
    await iconCircle(s, 10.8, 5.11, 0.4, 'chart', C.accent1, HX.dk2, { alt: 'Dashboard' });
    txt(s, [{ text: 'Dashboard', options: { bold: true, color: C.text2, fontSize: 12, breakLine: true } }, { text: 'FlowFuse, browser', options: { color: C.text1, fontSize: 11 } }], 11.27, 5.03, 1.24, 0.57, { valign: 'middle' });
    arrow(s, 10.61, 3.15, 10.61, 3.5, { begin: 'triangle', w: 1.5 });
    arrow(s, 9.6, 4.7, 9.6, 5.0, { w: 1.5 });
    arrow(s, 11.62, 4.7, 11.62, 5.0, { begin: 'triangle', w: 1.5 });
    box(s, 0.6, 6.2, 12.13, 0.5, C.accent2, { r: 0.08, tr: 88, name: 'catatan-cloud' });
    await iconOnly(s, 0.8, 6.3, 0.3, 'cloud', HX.accent2, 'Cloud');
    txt(s, [{ text: 'Saat simulasi Wokwi: ', options: { bold: true, color: C.text2 } }, { text: 'probe virtual → Wi-Fi Wokwi-GUEST → broker publik HiveMQ (cloud). Broker publik bisa dibaca siapa saja, jadi hanya untuk uji.', options: { color: C.text1 } }], 1.22, 6.2, 11.4, 0.5, { fontSize: 12.5, valign: 'middle' });
    s.addNotes('Block diagram terdiri dari tiga bagian. Perangkat: sensor terhubung ke ESP32 yang menjalankan debounce, filter, antrean event, dan mode hemat daya. Jaringan: Wi-Fi WPA2 dari hotspot atau router demo, dengan protokol MQTT 3.1.1; event memakai QoS 1, telemetri QoS 0, dan status memakai Last Will. Server lokal di laptop tim: Mosquitto sebagai broker, Node-RED sebagai server aturan yang menghitung skor, log disimpan di SQLite atau CSV, dan dashboard dibuka di browser. Versi prototipe ini tidak memakai cloud; broker publik hanya dipakai saat simulasi Wokwi.');
  }

  // =====================================================================
  // 14. STATUS PENGUJIAN
  pres.addSection({ title: 'Hasil Percobaan' });
  {
    const s = content('HASIL PERCOBAAN', 'Status pengujian per 5 Desember 2026', 'Hasil Percobaan');
    const rows = [
      ['check', C.accent3, 'Kompilasi firmware', '15/15 build OK di core 2.0.17, 3.3.13, dan 4.0.0 (toolchain resmi Espressif)', 'Selesai', C.accent3],
      ['check', C.accent3, 'Uji logika firmware di PC', '126/126 pemeriksaan lulus per core dengan sensor dan broker tiruan; diulang 5 Des, hasil sama', 'Selesai', C.accent3],
      ['half', C.accent4, 'Simulasi Wokwi', 'Paket siap (11 komponen, 29 koneksi); belum dijalankan di wokwi.com', 'Siap', C.accent4],
      ['circle', C.accent6, 'Uji alat fisik T0–T16', 'Menunggu hasil jasa perakitan; uji penerimaan T0–T7 di minggu 2', 'Belum', C.accent6],
      ['circle', C.accent6, 'Server Node-RED dan dashboard', 'Topik, payload, dan aturan skor sudah dispesifikasikan; target minggu 4–5', 'Belum', C.accent6],
    ];
    for (let i = 0; i < rows.length; i++) {
      const y = 1.68 + i * 0.95, r = rows[i];
      box(s, 0.6, y, 7.95, 0.82, C.background2, { r: 0.1, name: 'baris-status' });
      await iconCircle(s, 0.78, y + 0.15, 0.52, r[0], r[1], r[1] === C.accent4 ? HX.dk1 : HX.lt1, { alt: r[4] });
      txt(s, [{ text: r[2], options: { bold: true, color: C.text2, fontSize: 15, breakLine: true } }, { text: r[3], options: { color: C.text1, fontSize: 12.5 } }], 1.48, y + 0.04, 5.7, 0.74, { valign: 'middle' });
      chip(s, 7.3, y + 0.23, r[4], { fill: r[5], color: r[5] === C.accent4 ? C.text1 : C.background1, w: 1.05, h: 0.36, fs: 12.5 });
    }
    box(s, 8.9, 1.68, 3.83, 4.62, C.text2, { r: 0.12, name: 'kartu-ringkas' });
    txt(s, [{ text: '126/126', options: { fontSize: 46, bold: true, color: C.accent1, breakLine: true } }, { text: 'pemeriksaan logika lulus', options: { fontSize: 14, color: C.background1 } }], 9.2, 1.88, 3.3, 1.2);
    txt(s, [{ text: '15/15', options: { fontSize: 46, bold: true, color: C.background1, breakLine: true } }, { text: 'build firmware OK', options: { fontSize: 14, color: C.background1 } }], 9.2, 3.2, 3.3, 1.2);
    txt(s, [{ text: 'Belum ada data dari alat fisik', options: { fontSize: 15, bold: true, color: C.accent1, breakLine: true } }, { text: 'Semua angka di bagian ini berasal dari kompilasi dan uji logika di PC.', options: { fontSize: 13, color: C.background2 } }], 9.2, 4.6, 3.3, 1.5);
    caption(s, 'Sumber: Proposal Revisi 2 (status per 5 Des 2026), wokwi/hasil-kompilasi.txt, dan log uji-host.');
    s.addNotes('Status per 5 Desember 2026: kompilasi firmware dan uji logika di PC sudah selesai. Simulasi Wokwi sudah siap tetapi belum dijalankan. Uji alat fisik serta server dan dashboard belum dilakukan. Jadi semua angka di bagian ini berasal dari kompilasi dan uji logika di PC, bukan dari alat fisik.');
  }

  // =====================================================================
  // 15. DATA KOMPILASI
  {
    const s = content('HASIL PERCOBAAN · DATA KOMPILASI', 'Data kompilasi firmware', 'Hasil Percobaan');
    box(s, 0.6, 1.6, 7.75, 4.85, C.background1, { r: 0.1, line: 'E1E6ED', name: 'panel-grafik' });
    s.addChart(pres.charts.BAR, [
      { name: 'Program (flash)', labels: ['Core 2.0.17 (IDF 4.4.7)', 'Core 3.3.13 (IDF 5.5.6)', 'Core 4.0.0 (IDF 6.1.1)'], values: [70.1, 82.8, 87.1] },
      { name: 'RAM global', labels: ['Core 2.0.17 (IDF 4.4.7)', 'Core 3.3.13 (IDF 5.5.6)', 'Core 4.0.0 (IDF 6.1.1)'], values: [14.2, 15.3, 16.0] },
    ], {
      x: 0.75, y: 1.7, w: 7.45, h: 4.65, barDir: 'col', barGrouping: 'clustered', barGapWidthPct: 60,
      chartColors: [HX.dk2, HX.accent2],
      showTitle: true, title: 'Pemakaian memori, build alat fisik (% dari kapasitas)', titleFontSize: 14, titleColor: HX.dk2, titleFontFace: '+mn-lt',
      showValue: true, dataLabelPosition: 'outEnd', dataLabelFormatCode: '0.0"%"', dataLabelFontSize: 12, dataLabelColor: HX.dk1, dataLabelFontFace: '+mn-lt',
      valAxisMinVal: 0, valAxisMaxVal: 100, valAxisMajorUnit: 25, valAxisLabelFormatCode: '0"%"', valAxisLabelFontSize: 11, valAxisLabelColor: HX.accent6, valAxisLabelFontFace: '+mn-lt',
      catAxisLabelFontSize: 12, catAxisLabelColor: HX.dk1, catAxisLabelFontFace: '+mn-lt',
      valGridLine: { color: 'E1E6ED', size: 0.75 }, catGridLine: { style: 'none' },
      showLegend: true, legendPos: 't', legendFontSize: 12, legendFontFace: '+mn-lt', legendColor: HX.dk1,
      objectName: nm('grafik-kompilasi'),
    });
    const tiles = [['15/15', 'build OK (3 core × 5 varian)'], ['0 · 0 · 1', 'warning per core; 1 = API deprecated, masih berfungsi'], ['1.236', 'baris kode firmware (sketch.ino)'], ['1', 'library eksternal: HX711 0.7.5']];
    tiles.forEach(([v, l], i) => {
      const x = 8.7 + (i % 2) * 2.08, y = 1.6 + Math.floor(i / 2) * 1.72;
      box(s, x, y, 1.95, 1.58, C.background2, { r: 0.1, name: 'kartu-angka' });
      txt(s, v, x + 0.18, y + 0.14, 1.65, 0.62, { fontSize: 28, bold: true, color: C.text2, valign: 'middle' });
      txt(s, l, x + 0.18, y + 0.78, 1.65, 0.75, { fontSize: 12, color: C.text1 });
    });
    box(s, 8.7, 5.1, 4.03, 1.35, C.accent2, { r: 0.1, tr: 88, name: 'catatan-partisi' });
    txt(s, [{ text: 'Sisa ruang program. ', options: { bold: true, color: C.text2 } }, { text: 'Partisi app bawaan 1.310.720 byte; di core 4.0.0 tersisa sekitar 13%. Bila program bertambah, pakai partisi Minimal SPIFFS.', options: { color: C.text1 } }], 8.88, 5.15, 3.7, 1.25, { fontSize: 12.5, valign: 'middle' });
    caption(s, 'Sumber: wokwi/hasil-kompilasi.txt (30 Nov 2026). Board ESP32 Dev Module, opsi menu bawaan, -Wall -Wextra.');
    s.addNotes('Firmware dikompilasi dengan toolchain resmi Espressif di tiga versi core Arduino-ESP32, masing-masing lima varian build (simulasi, alat fisik, alat fisik dengan secrets.h, dan dua varian emulasi prototipe Arduino). Semua 15 build berhasil dikompilasi dan di-link. Untuk build alat fisik, pemakaian flash 70,1 persen, 82,8 persen, dan 87,1 persen dari partisi bawaan; RAM global 14,2 sampai 16,0 persen. Satu-satunya warning muncul di core 4.0.0, yaitu fungsi esp_sleep_get_wakeup_cause yang ditandai deprecated tetapi masih berfungsi.');
  }

  // =====================================================================
  // 16. UJI LOGIKA
  {
    const s = content('HASIL PERCOBAAN · UJI LOGIKA', 'Uji logika di PC: 126/126 lulus', 'Hasil Percobaan');
    const data = [['Boot dan koneksi MQTT', 18], ['Mode alat fisik', 18], ['Mode Armed (deep sleep)', 15], ['Perintah Serial', 10], ['Berat (C2)', 9], ['Offline dan antrean', 9], ['Guncangan (C5)', 8], ['Perintah MQTT', 7], ['Reed / tutup (C1)', 6], ['Sensor gagal (C9)', 6], ['Cahaya / tutup (C1)', 5], ['Tamper (C7)', 5], ['Jendela beku (C4)', 5], ['Skenario normal (T10, T12)', 3], ['Skenario mencurigakan (T11)', 2]];
    box(s, 0.6, 1.6, 7.75, 4.95, C.background1, { r: 0.1, line: 'E1E6ED', name: 'panel-grafik' });
    s.addChart(pres.charts.BAR, [{ name: 'Pemeriksaan lulus', labels: data.map(d => d[0]), values: data.map(d => d[1]) }], {
      x: 0.72, y: 1.68, w: 7.5, h: 4.8, barDir: 'bar', barGapWidthPct: 45, catAxisOrientation: 'maxMin',
      chartColors: [HX.accent3],
      showTitle: true, title: 'Pemeriksaan lulus per skenario (0 gagal)', titleFontSize: 14, titleColor: HX.dk2, titleFontFace: '+mn-lt',
      showValue: true, dataLabelPosition: 'outEnd', dataLabelFontSize: 11, dataLabelColor: HX.dk1, dataLabelFontFace: '+mn-lt',
      valAxisHidden: true, valAxisMinVal: 0, valAxisMaxVal: 20, valGridLine: { style: 'none' }, catGridLine: { style: 'none' },
      catAxisLabelFontSize: 11, catAxisLabelColor: HX.dk1, catAxisLabelFontFace: '+mn-lt',
      showLegend: false, objectName: nm('grafik-uji-logika'),
    });
    box(s, 8.7, 1.6, 4.03, 1.75, C.text2, { r: 0.12, name: 'kartu-126' });
    txt(s, [{ text: '126/126', options: { fontSize: 44, bold: true, color: C.accent1, breakLine: true } }, { text: 'pemeriksaan lulus · 15 skenario · 0 gagal', options: { fontSize: 13.5, color: C.background1 } }], 8.95, 1.74, 3.6, 1.5);
    txt(s, 'Cara uji', 8.7, 3.55, 4, 0.36, { fontSize: 15, bold: true, color: C.text2, valign: 'middle' });
    txt(s, [
      { text: 'sketch.ino dikompilasi g++; sensor, Wi-Fi, NVS, dan broker MQTT diganti tiruan', options: { bullet: { indent: 12 }, breakLine: true } },
      { text: 'Tiap skenario memeriksa event, payload JSON, QoS, dan skor pratinjau', options: { bullet: { indent: 12 }, breakLine: true } },
      { text: '30 Nov: lulus di core 2, 3, dan 4; diulang 5 Des (core 3): 126/126', options: { bullet: { indent: 12 } } },
    ], 8.7, 3.95, 4.03, 1.75, { fontSize: 13, color: C.text1, paraSpaceAfter: 5 });
    box(s, 8.7, 5.8, 4.03, 0.75, C.accent4, { r: 0.1, tr: 78, name: 'catatan-bukan-hardware' });
    txt(s, 'Bukan uji hardware: waktu dan nilai sensor berasal dari simulasi di PC.', 8.88, 5.8, 3.75, 0.75, { fontSize: 12.5, color: C.text1, valign: 'middle' });
    s.addNotes('Logika firmware diuji di PC: kode sketch yang sama dikompilasi dengan g++, sedangkan sensor, Wi-Fi, penyimpanan NVS, dan broker MQTT diganti tiruan. Ada 15 skenario dengan total 126 pemeriksaan, dan semuanya lulus. Pengujian pertama dijalankan 30 November di tiga versi core, lalu diulang 5 Desember dengan hasil yang sama. Ini bukan uji hardware: perilaku sensor dan waktu berasal dari simulasi di PC.');
  }

  // =====================================================================
  // 17. HASIL VS RENCANA
  {
    const s = content('HASIL PERCOBAAN · UJI LOGIKA', 'Hasil uji logika vs rencana uji alat', 'Hasil Percobaan');
    const rows = [
      ['T2 Reed (tutup)', '20 pasang LID_OPEN/LID_CLOSE tanpa event ganda; pantulan 30 ms diabaikan (debounce 50 ms)', 'Reed kaca + magnet M1 di maket'],
      ['T3 Tamper', '10 kali buka-tutup menghasilkan 10 event TAMPER; pratinjau skor C7 = 60', 'Keandalan kontak limit switch (arus 33 µA)'],
      ['T7 Gerak', '3 puncak 1,9 g dalam 60 s menjadi SHOCK; MOTION dari pin INT; C5 maksimal 2× per trip', 'Satuan MOT_THR dan perilaku INT MPU6050'],
      ['C2 Berat (dasar T4, T5)', 'Selisih −50 g terdeteksi 2,7 s setelah berubah (syarat diam 2 s); selisih 10 g di bawah ambang 30 g diabaikan', 'Akurasi dan drift load cell 20 kg'],
      ['T8, T9 Offline', 'Koneksi putus: Last Will offline; 6 event antre terkirim berurutan tanpa duplikat; antrean penuh menyimpan 32 terbaru', 'Server membuang seq ganda, tampil di dashboard'],
      ['T10, T11 Skenario', 'Normal: skor 0 (hijau). Mencurigakan: skor 100 (merah), kode C1, C2, C4', 'Skor resmi dari Node-RED (belum dibuat)'],
      ['T12 False alarm', '20 kali angkat-bawa-taruh di TRANSIT tanpa C1 atau C2', 'Ulang di maket dengan sensor nyata'],
    ];
    const hdr = ['Rencana uji', 'Yang terbukti di PC (log uji)', 'Masih harus dibuktikan di alat'].map(t => ({ text: t, options: { bold: true, color: C.background1, fill: { color: C.text2 } } }));
    const body = rows.map((r, i) => r.map((t, j) => ({ text: t, options: { bold: j === 0, color: j === 0 ? C.text2 : (j === 2 ? C.accent6 : C.text1), fill: { color: i % 2 ? C.background2 : C.background1 } } })));
    s.addTable([hdr, ...body], { x: 0.6, y: 1.62, w: 12.13, colW: [2.35, 6.3, 3.48], rowH: [0.42, 0.62, 0.62, 0.62, 0.62, 0.62, 0.62, 0.62], fontSize: 13, valign: 'middle', border: { type: 'solid', pt: 0.75, color: 'D5DCE5' }, margin: [0.04, 0.1, 0.04, 0.1], objectName: nm('tabel-hasil') });
    caption(s, 'Sumber: log uji-host (jalankan.sh) yang diulang 5 Des 2026. Waktu adalah waktu simulasi di PC, bukan pengukuran di ESP32.');
    s.addNotes('Tabel ini memetakan hasil uji logika ke rencana uji alat. Untuk reed, 20 pasang buka-tutup menghasilkan event tanpa duplikat. Untuk berat, selisih 50 gram terdeteksi setelah kaset diam 2 detik, sedangkan selisih 10 gram di bawah ambang diabaikan. Untuk koneksi putus, broker mengirim status offline dan event di antrean terkirim berurutan tanpa duplikat. Kolom kanan menunjukkan apa yang masih harus dibuktikan di alat fisik.');
  }

  // =====================================================================
  // 18. RENCANA UJI ALAT T0-T16
  {
    const s = content('HASIL PERCOBAAN · UJI COBA ALAT', 'Uji coba alat: rencana T0–T16', 'Hasil Percobaan');
    const B = 0, L = 1, P = 2;
    const tests = [
      ['T0', 'Pra-daya: kontinuitas, jumper 3,3 V', B], ['T1', 'I2C scanner: 0x23 dan 0x68', B], ['T2', 'Reed: buka-tutup 20×', L], ['T3', 'Tamper: buka-tutup 10×', L],
      ['T4', 'Akurasi berat, 3 beban acuan', B], ['T5', 'Drift berat 30 menit', B], ['T6', 'Cahaya tertutup vs terbuka', B], ['T7', 'Gerak: angkat, bawa, guncang', L],
      ['T8', 'Status offline (Last Will)', P], ['T9', 'Buffer: hotspot mati 60 s', P], ['T10', 'Skenario normal', P], ['T11', 'Skenario mencurigakan', P],
      ['T12', 'False alarm 20× di TRANSIT', L], ['T13', 'Latensi < 5 s ke dashboard', B], ['T14', 'Arus mode Live dan Armed', B], ['T15', 'Soak 2 jam tanpa reset', B], ['T16', 'Keamanan broker', B],
    ];
    const stl = {
      [B]: { fill: C.background2, tr: undefined, label: 'Belum', lc: C.accent6 },
      [L]: { fill: C.accent2, tr: 84, label: 'Logika lulus di PC', lc: C.accent2 },
      [P]: { fill: C.accent4, tr: 76, label: 'Probe lulus di PC', lc: C.text1 },
    };
    const tw = (12.13 - 5 * 0.2) / 6, th = 1.34;
    tests.forEach(([id, name, st], i) => {
      const x = 0.6 + (i % 6) * (tw + 0.2), y = 1.66 + Math.floor(i / 6) * (th + 0.18);
      box(s, x, y, tw, th, stl[st].fill, { r: 0.1, tr: stl[st].tr, name: 'kartu-uji' });
      txt(s, id, x + 0.15, y + 0.1, tw - 0.3, 0.38, { fontSize: 18, bold: true, color: C.text2, valign: 'middle' });
      txt(s, name, x + 0.15, y + 0.48, tw - 0.3, 0.5, { fontSize: 12, color: C.text1 });
      txt(s, stl[st].label, x + 0.15, y + 0.98, tw - 0.3, 0.3, { fontSize: 10.5, bold: true, color: stl[st].lc, valign: 'middle' });
    });
    const lx = 0.6 + 5 * (tw + 0.2), ly = 1.66 + 2 * (th + 0.18);
    box(s, lx, ly, tw, th, C.background1, { r: 0.1, line: 'D5DCE5', name: 'legenda' });
    [[B, 'Belum diuji'], [L, 'Logika lulus di PC'], [P, 'Sisi probe lulus di PC, server belum']].forEach(([st, t], i) => {
      box(s, lx + 0.15, ly + 0.16 + i * 0.36, 0.24, 0.24, stl[st].fill, { r: 0.04, tr: stl[st].tr, line: 'B9C3D0', lw: 0.5, name: 'swatch' });
      txt(s, t, lx + 0.48, ly + 0.1 + i * 0.36, tw - 0.55, 0.36, { fontSize: 10, color: C.text1, valign: 'middle' });
    });
    box(s, 0.6, 6.15, 12.13, 0.45, C.accent5, { r: 0.08, tr: 88, name: 'catatan-hardware' });
    txt(s, [{ text: 'Belum ada uji di hardware. ', options: { bold: true, color: C.text2 } }, { text: 'Jadwal: T0–T7 minggu 2 (uji penerimaan hasil rakitan), T8–T14 minggu 3–6, T15–T16 minggu 7.', options: { color: C.text1 } }], 0.8, 6.15, 11.8, 0.45, { fontSize: 13, valign: 'middle' });
    s.addNotes('Rencana uji alat terdiri dari T0 sampai T16 dengan kriteria lulus di Bab 6.3 proposal. T0 sampai T7 menjadi uji penerimaan hasil jasa perakitan di minggu 2. Empat uji (T2, T3, T7, T12) sudah lulus di tingkat logika di PC, empat uji (T8 sampai T11) lulus di sisi probe tetapi menunggu server Node-RED, dan sisanya belum. Belum ada uji yang dijalankan di hardware.');
  }

  // =====================================================================
  // 19. SIMPULAN
  pres.addSection({ title: 'Simpulan' });
  {
    const s = content('SIMPULAN', 'Simpulan', 'Simpulan', true);
    txt(s, 'PhantomCassette layak sebagai proof-of-concept early warning berbasis aset. Desain dan firmware siap, tetapi pembuktian di alat fisik belum dilakukan.', 0.6, 1.62, 12.13, 0.85, { fontSize: 19, color: C.background1 });
    const cards = [
      ['compass', 'Desain siap dirakit', 'Pin map final v1, skematik, dan netlist berlaku untuk ESP32 DOIT 30 pin dari daftar komponen tim, dengan sensor inti reed, BH1750, HX711, MPU6050, dan limit switch.'],
      ['code', 'Firmware teruji di PC', '15/15 build OK di tiga versi core dan 126/126 pemeriksaan logika lulus di PC. Belum dijalankan di Wokwi maupun ESP32 fisik.'],
      ['list', 'Langkah berikutnya', 'Jawab Q1–Q16; lengkapi magnet, kapasitor, dan pelat; jalankan Wokwi; rakit dan uji T0–T7; bangun server dan dashboard di Node-RED.'],
    ];
    const cw = (12.13 - 0.6) / 3;
    for (let i = 0; i < 3; i++) {
      const x = 0.6 + i * (cw + 0.3), y = 2.62;
      box(s, x, y, cw, 2.78, C.background1, { r: 0.12, tr: 91, name: 'kartu-simpulan' });
      await iconCircle(s, x + 0.3, y + 0.3, 0.62, cards[i][0], C.accent1, HX.dk2, { alt: cards[i][1] });
      txt(s, cards[i][1], x + 1.1, y + 0.3, cw - 1.3, 0.62, { fontSize: 18, bold: true, color: C.background1, valign: 'middle' });
      txt(s, cards[i][2], x + 0.3, y + 1.1, cw - 0.6, 1.6, { fontSize: 15, color: C.background2 });
    }
    box(s, 0.6, 5.7, 12.13, 0.7, C.text2, { r: 0.1, line: HX.accent1, lw: 1.25, name: 'catatan-risiko' });
    await iconOnly(s, 0.82, 5.88, 0.34, 'warn', HX.accent1, 'Risiko');
    txt(s, [{ text: 'Catatan risiko: ', options: { bold: true, color: C.accent1 } }, { text: 'biaya Rp 659.000 vs anggaran Rp 300.000 (Q15) · akurasi load cell 20 kg dibuktikan di T4/T5 · rute baterai belum ditetapkan (Q13)', options: { color: C.background1 } }], 1.3, 5.7, 11.3, 0.7, { fontSize: 13.5, valign: 'middle' });
    s.addNotes('Kesimpulannya, PhantomCassette layak sebagai proof-of-concept early warning berbasis aset. Desain sudah siap dirakit dan firmware sudah teruji secara logika, tetapi pembuktian di alat fisik belum dilakukan. Langkah berikutnya: menjawab pertanyaan terbuka Q1 sampai Q16, melengkapi komponen, menjalankan Wokwi, merakit dan menguji T0 sampai T7, lalu membangun Node-RED dan dashboard. Risiko yang perlu diperhatikan: biaya melebihi anggaran, akurasi load cell 20 kg, dan rute baterai.');
  }

  // =====================================================================
  // 20. TERIMA KASIH
  {
    const s = pres.addSlide({ masterName: 'PC_TITLE', sectionTitle: 'Simpulan' });
    box(s, 0.6, 0.55, 1.2, 1.2, C.background1, { r: 0.14, name: 'logo-latar' });
    s.addImage({ path: path.join(SRC, 'logo.png'), x: 0.66, y: 0.61, w: 1.08, h: 1.08, altText: 'Logo BINUS University', objectName: nm('logo') });
    s.addShape(S.OVAL, { x: 8.75, y: 1.45, w: 3.6, h: 3.6, fill: { color: C.background1, transparency: 92 }, line: { type: 'none' }, objectName: nm('dekor') });
    s.addShape(S.OVAL, { x: 9.55, y: 2.25, w: 2.0, h: 2.0, fill: { color: C.accent1 }, line: { type: 'none' }, objectName: nm('dekor') });
    await iconOnly(s, 10.05, 2.75, 1.0, 'users', HX.dk2, 'Ikon tim');
    s.addText('Terima kasih', { placeholder: 'title' });
    s.addText('Sesi tanya jawab dan masukan', { placeholder: 'subtitle' });
    txt(s, [{ text: 'PPTI 22 · ', options: { bold: true, color: C.accent1 } }, { text: 'Lidya Laura Sutanto · Randysta Rasta Putra · Steven Jayadi Wiyanto · Theofrolic Anathapindika Dean', options: { color: C.background2 } }], 0.6, 6.3, 12.13, 0.4, { fontSize: 14, valign: 'middle' });
    s.addNotes('Terima kasih. Kami siap menerima pertanyaan dan masukan.');
  }

  fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log('wrote', OUT);
})().catch(e => { console.error(e); process.exit(1); });
