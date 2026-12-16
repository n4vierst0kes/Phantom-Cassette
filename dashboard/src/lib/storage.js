// Akses localStorage yang aman: bila browser memblokir penyimpanan (mode privat,
// iframe sandbox), dashboard tetap jalan tanpa persistensi.
const PREFIX = 'pc-dashboard:';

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

export function loadJson(key, fallback = null) {
  if (!storageAvailable()) return fallback;
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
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

export function removeKey(key) {
  if (!storageAvailable()) return;
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {
    /* abaikan */
  }
}

/** Ukuran isi kunci dalam karakter (≈ byte untuk JSON ASCII), 0 bila tidak ada. */
export function sizeOf(key) {
  if (!storageAvailable()) return 0;
  try {
    return (window.localStorage.getItem(PREFIX + key) || '').length;
  } catch {
    return 0;
  }
}
