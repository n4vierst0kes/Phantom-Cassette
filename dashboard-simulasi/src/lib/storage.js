// Akses localStorage yang aman: bila browser memblokir penyimpanan (mode privat,
// iframe sandbox), dashboard tetap jalan tanpa persistensi.
// Edisi simulasi memakai awalan sendiri: dashboard utama memakai 'pc-dashboard:'. Di Chrome semua file:// berbagi
// localStorage yang sama (diuji di Chrome 158, lihat tests/terpisah.mjs), jadi awalan berbeda inilah yang membuat
// kedua dashboard tidak saling menimpa. Kuotanya juga satu untuk semua file:// (±5,2 juta karakter = 10 MiB UTF-16),
// sedangkan data simulasi dalam JSON biasa sekitar 2,5 juta karakter. Karena itu data simulasi disimpan terkompresi
// (saveCompressed) supaya kuota tetap cukup untuk dashboard utama.
import { deflateSync, inflateSync, strToU8, strFromU8 } from 'fflate';

const PREFIX = 'pc-simulasi:';
const Z = 'z1:'; // penanda isi terkompresi: "z1:<jumlah byte>:<data>"

let available = null;
export function storageAvailable() {
  if (available !== null) return available;
  try {
    const k = PREFIX + '__test';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    available = true;
  } catch {
    available = false;
  }
  return available;
}

/** Byte → karakter 15 bit (U+0020–U+801F, di luar rentang surrogate) agar aman disimpan sebagai string. */
function pack(bytes) {
  const codes = new Uint16Array(Math.ceil((bytes.length * 8) / 15));
  let acc = 0;
  let bits = 0;
  let j = 0;
  for (let i = 0; i < bytes.length; i++) {
    acc = (acc << 8) | bytes[i];
    bits += 8;
    if (bits >= 15) {
      bits -= 15;
      codes[j++] = ((acc >>> bits) & 0x7fff) + 0x20;
      acc &= (1 << bits) - 1;
    }
  }
  if (bits > 0) codes[j++] = ((acc << (15 - bits)) & 0x7fff) + 0x20;
  // fromCharCode per potongan 8192 karakter agar tidak melewati batas jumlah argumen fungsi
  let s = '';
  for (let i = 0; i < j; i += 8192) s += String.fromCharCode.apply(null, codes.subarray(i, Math.min(i + 8192, j)));
  return s;
}

function unpack(str, n) {
  const bytes = new Uint8Array(n);
  let acc = 0;
  let bits = 0;
  let j = 0;
  for (let i = 0; i < str.length && j < n; i++) {
    acc = (acc << 15) | (str.charCodeAt(i) - 0x20);
    bits += 15;
    while (bits >= 8 && j < n) {
      bits -= 8;
      bytes[j++] = (acc >>> bits) & 0xff;
    }
    acc &= (1 << bits) - 1;
  }
  if (j !== n) throw new Error('data terkompresi terpotong');
  return bytes;
}

/** Objek → string terkompresi (deflate, lalu dikemas 15 bit per karakter). */
export function compressJson(value) {
  const bytes = deflateSync(strToU8(JSON.stringify(value)), { level: 3 });
  return `${Z}${bytes.length}:${pack(bytes)}`;
}

/** Kebalikan compressJson; teks JSON biasa juga diterima. */
export function parseStored(raw) {
  if (!raw.startsWith(Z)) return JSON.parse(raw);
  const sep = raw.indexOf(':', Z.length);
  const n = Number(raw.slice(Z.length, sep));
  if (!Number.isInteger(n) || n < 0) throw new Error('header data terkompresi rusak');
  return JSON.parse(strFromU8(inflateSync(unpack(raw.slice(sep + 1), n))));
}

export function loadJson(key, fallback = null) {
  if (!storageAvailable()) return fallback;
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw ? parseStored(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function saveJson(key, value) {
  if (!storageAvailable()) return false;
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Seperti saveJson, tetapi terkompresi (±17× lebih kecil untuk data simulasi). Dibaca lagi dengan loadJson. */
export function saveCompressed(key, value) {
  if (!storageAvailable()) return false;
  try {
    window.localStorage.setItem(PREFIX + key, compressJson(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key) {
  if (!storageAvailable()) return;
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {
    /* abaikan */
  }
}

/** Ukuran kunci dalam byte seperti dihitung kuota Chrome (UTF-16, 2 byte per karakter), 0 bila tidak ada. */
export function sizeOf(key) {
  if (!storageAvailable()) return 0;
  try {
    return (window.localStorage.getItem(PREFIX + key) || '').length * 2;
  } catch {
    return 0;
  }
}

/**
 * Pemakaian localStorage oleh semua kunci yang terlihat halaman ini, dalam byte UTF-16. Untuk halaman file://
 * di Chrome ini termasuk dashboard utama dan file HTML lain yang dibuka langsung dari disk.
 */
export function originUsage() {
  if (!storageAvailable()) return { bytes: 0, own: 0, other: 0 };
  let own = 0;
  let other = 0;
  try {
    const ls = window.localStorage;
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      const n = (k.length + (ls.getItem(k) || '').length) * 2;
      if (k.startsWith(PREFIX)) own += n;
      else other += n;
    }
  } catch {
    /* abaikan */
  }
  return { bytes: own + other, own, other };
}
