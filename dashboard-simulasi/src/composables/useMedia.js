import { ref, onScopeDispose, getCurrentScope } from 'vue';

export function useMedia(query) {
  const mql = typeof window !== 'undefined' ? window.matchMedia(query) : null;
  const matches = ref(mql ? mql.matches : false);
  const handler = (e) => {
    matches.value = e.matches;
  };
  mql?.addEventListener('change', handler);
  if (getCurrentScope()) onScopeDispose(() => mql?.removeEventListener('change', handler));
  return matches;
}

export const BREAKPOINTS = {
  mobile: '(max-width: 639px)',
  tablet: '(max-width: 1023px)',
  wide: '(min-width: 1280px)',
};
