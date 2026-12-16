import { watch, computed } from 'vue';
import { useSettings } from '../stores/settings.js';
import { useMedia } from './useMedia.js';

// Menerapkan tema (terang/gelap/sistem) dan kepadatan ke elemen <html>.
export function useTheme() {
  const settings = useSettings();
  const systemDark = useMedia('(prefers-color-scheme: dark)');
  const resolved = computed(() => {
    const t = settings.prefs.theme;
    if (t === 'dark' || t === 'light') return t;
    return systemDark.value ? 'dark' : 'light';
  });

  watch(
    resolved,
    (val) => {
      const el = document.documentElement;
      if (el.getAttribute('data-theme') === val) return;
      el.classList.add('theme-switching');
      el.setAttribute('data-theme', val);
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('theme-switching')));
    },
    { immediate: true },
  );

  watch(
    () => settings.prefs.density,
    (d) => document.documentElement.setAttribute('data-density', d === 'compact' ? 'compact' : 'comfortable'),
    { immediate: true },
  );

  function cycle() {
    const order = ['light', 'dark', 'system'];
    const i = order.indexOf(settings.prefs.theme);
    settings.setPref('theme', order[(i + 1) % order.length]);
  }

  return { resolved, cycle };
}
