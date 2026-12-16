// Koneksi MQTT over WebSocket (mqtt.js). Topik mengikuti Proposal Revisi 2 (4.6).
// Dashboard berlangganan status/telemetri/event semua probe dan mengirim perintah serta konteks.

export function validateBrokerUrl(url) {
  if (!url || !url.trim()) return 'URL broker wajib diisi';
  let u;
  try {
    u = new URL(url.trim());
  } catch {
    return 'Format URL tidak valid. Contoh: ws://192.168.1.10:9001';
  }
  if (!['ws:', 'wss:'].includes(u.protocol)) return 'Browser hanya bisa memakai ws:// atau wss:// (MQTT over WebSocket)';
  if (typeof location !== 'undefined' && location.protocol === 'https:' && u.protocol === 'ws:') {
    return 'Halaman dibuka lewat https, jadi broker harus memakai wss://';
  }
  return null;
}

export function createMqttTransport({ url, username, password, clientId, root = 'pc', onMessage, onStatus }) {
  let client = null;
  let closedByUser = false;

  const status = (state, detail = '') => onStatus?.({ state, detail, at: Date.now() });

  async function start() {
    closedByUser = false;
    status('connecting', url);
    let connect;
    try {
      ({ connect } = await import('mqtt'));
    } catch (err) {
      status('error', 'Library MQTT gagal dimuat: ' + err.message);
      return;
    }
    client = connect(url, {
      clientId: clientId || 'pc-dashboard-' + Math.random().toString(16).slice(2, 8),
      username: username || undefined,
      password: password || undefined,
      protocolVersion: 4, // MQTT 3.1.1, sama dengan probe
      keepalive: 30,
      clean: true,
      reconnectPeriod: 4000,
      connectTimeout: 10000,
      resubscribe: true,
    });
    client.on('connect', () => {
      status('connected', url);
      client.subscribe(
        [`${root}/+/status`, `${root}/+/telemetry`, `${root}/+/event`],
        { qos: 1 },
        (err) => err && status('error', 'Gagal berlangganan topik: ' + err.message),
      );
    });
    client.on('reconnect', () => status('reconnecting', url));
    client.on('close', () => {
      if (!closedByUser) status('reconnecting', 'Koneksi terputus, mencoba lagi…');
    });
    client.on('offline', () => !closedByUser && status('reconnecting', 'Broker tidak terjangkau'));
    client.on('error', (err) => status('error', err?.message || String(err)));
    client.on('message', (topic, payload, packet) => {
      onMessage(topic, payload, { at: Date.now(), retain: !!packet?.retain, qos: packet?.qos ?? 0 });
    });
  }

  function stop() {
    closedByUser = true;
    if (client) {
      try {
        client.end(true);
      } catch {
        /* abaikan */
      }
    }
    client = null;
    status('idle', '');
  }

  function publish(topic, payload, { qos = 1, retain = false } = {}) {
    if (!client || !client.connected) return { ok: false, reason: 'Belum tersambung ke broker' };
    client.publish(topic, String(payload), { qos, retain });
    return { ok: true };
  }

  return { kind: 'mqtt', start, stop, publish, get connected() { return !!client?.connected; } };
}

/** Uji koneksi singkat tanpa mengganggu koneksi aktif. */
export async function testBroker({ url, username, password }) {
  const err = validateBrokerUrl(url);
  if (err) return { ok: false, message: err };
  const { connect } = await import('mqtt');
  return new Promise((resolve) => {
    const started = performance.now();
    const c = connect(url, {
      clientId: 'pc-dashboard-test-' + Math.random().toString(16).slice(2, 6),
      username: username || undefined,
      password: password || undefined,
      protocolVersion: 4,
      reconnectPeriod: 0,
      connectTimeout: 8000,
    });
    const done = (res) => {
      try {
        c.end(true);
      } catch {
        /* abaikan */
      }
      resolve(res);
    };
    const timer = setTimeout(() => done({ ok: false, message: 'Tidak ada respons dalam 8 detik' }), 8500);
    c.on('connect', () => {
      clearTimeout(timer);
      done({ ok: true, message: `Tersambung dalam ${Math.round(performance.now() - started)} ms` });
    });
    c.on('error', (e) => {
      clearTimeout(timer);
      done({ ok: false, message: e?.message || 'Koneksi ditolak' });
    });
  });
}
