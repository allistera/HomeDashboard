import { onScopeDispose, ref, watch, type Ref } from "vue";

// Browsers without IntersectionObserver retain the existing preview behavior.
export function useElementVisible(
  element: Ref<HTMLElement | null>,
  enabled: () => boolean = () => true,
): Ref<boolean> {
  const visible = ref(!enabled() || !("IntersectionObserver" in globalThis));
  let observer: IntersectionObserver | undefined;
  watch(
    [element, enabled],
    ([target, active]) => {
      observer?.disconnect();
      visible.value = !active || !("IntersectionObserver" in globalThis);
      if (!target || !active || !("IntersectionObserver" in globalThis)) return;
      visible.value = false;
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries.find((candidate) => candidate.target === target);
          if (entry) visible.value = entry.isIntersecting;
        },
        { rootMargin: "100px" },
      );
      observer.observe(target);
    },
    { flush: "post" },
  );
  onScopeDispose(() => observer?.disconnect());
  return visible;
}
