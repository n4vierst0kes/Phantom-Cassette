// Ikon dan nada warna untuk entitas domain. Warna status selalu dipasangkan dengan ikon + label.
import {
  PackageOpen,
  Package,
  Scale,
  Move,
  Vibrate,
  ShieldAlert,
  Unplug,
  WifiOff,
  CalendarClock,
  Moon,
  CircleDashed,
  ShieldCheck,
  Siren,
  Vault,
  ClipboardCheck,
  Truck,
  Landmark,
  Radio,
  TriangleAlert,
} from '@lucide/vue';

export const EVENT_META = {
  LID_OPEN: { icon: PackageOpen },
  LID_CLOSE: { icon: Package },
  WEIGHT_DELTA: { icon: Scale },
  MOTION: { icon: Move },
  SHOCK: { icon: Vibrate },
  TAMPER: { icon: ShieldAlert },
  SENSOR_FAIL: { icon: Unplug },
  OFFLINE: { icon: WifiOff },
  CHECKPOINT_MISSED: { icon: CalendarClock },
};

export const STATUS_META = {
  online: { label: 'Online', tone: 'good', hint: 'Tersambung ke broker' },
  sleeping: { label: 'Tidur', tone: 'sleep', icon: Moon, hint: 'Deep sleep (mode Armed), bangun saat ada pemicu atau tiap 5 menit' },
  offline: { label: 'Offline', tone: 'critical', icon: WifiOff, hint: 'Last Will dari broker: koneksi putus tidak normal' },
  unknown: { label: 'Belum terlihat', tone: 'neutral', icon: CircleDashed, hint: 'Belum ada pesan dari probe ini' },
};

export const TIER_META = {
  low: { label: 'Rendah', tone: 'good', icon: ShieldCheck },
  medium: { label: 'Sedang', tone: 'warning', icon: TriangleAlert },
  high: { label: 'Tinggi', tone: 'critical', icon: Siren },
};

export const ZONE_META = {
  VAULT: { icon: Vault },
  PREPARASI: { icon: ClipboardCheck },
  TRANSIT: { icon: Truck },
  ATM: { icon: Landmark },
};

export const MODE_META = {
  live: { label: 'Live', icon: Radio, hint: 'Telemetri tiap 2 detik' },
  armed: { label: 'Armed', icon: Moon, hint: 'Deep sleep, bangun saat tutup/tamper/gerak atau timer 5 menit' },
};

/** Nada untuk event: berdasarkan reason code yang dihitung. */
export function eventTone(e) {
  if (!e.code) return 'neutral';
  if (!e.counted) return 'muted';
  return (e.weight ?? 0) >= 50 ? 'critical' : 'serious';
}
