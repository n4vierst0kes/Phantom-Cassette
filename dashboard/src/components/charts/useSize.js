import { ref, onMounted, onBeforeUnmount } from 'vue';

/** Lebar elemen (ResizeObserver) untuk grafik responsif. */
export function useSize(el) {
  const width = ref(0);
  const height = ref(0);
  let ro = null;
  onMounted(() => {
    if (!el.value) return;
    const r = el.value.getBoundingClientRect();
    width.value = Math.round(r.width);
    height.value = Math.round(r.height);
    ro = new ResizeObserver((entries) => {
      const cr = entries[0].contentRect;
      width.value = Math.round(cr.width);
      height.value = Math.round(cr.height);
    });
    ro.observe(el.value);
  });
  onBeforeUnmount(() => ro?.disconnect());
  return { width, height };
}
