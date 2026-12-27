import { type RefObject, useEffect } from 'react';

const SETTLE_FALLBACK_MS = 1200;

/**
 * Điều phối hiệu ứng xuất hiện GPU-composited cho trang Home theo cuộn tự nhiên của trình duyệt.
 * - Input: containerRef - tham chiếu tới phần tử gốc của trang Home chứa hero và các khối [data-reveal].
 * - Output: không trả về giá trị; bật trạng thái hero khi mount, quan sát một lần qua IntersectionObserver và giải phóng will-change sau khi hoàn tất.
 */
export function useHomeReveal(containerRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const targets = Array.from(container.querySelectorAll<HTMLElement>('[data-reveal]'));
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || typeof IntersectionObserver === 'undefined') {
      container.dataset.heroReady = 'true';
      targets.forEach((el) => {
        el.dataset.revealState = 'settled';
      });
      return undefined;
    }

    let mountRaf1 = 0;
    let mountRaf2 = 0;
    const settleTimers = new Set<number>();
    const cleanups: Array<() => void> = [];

    mountRaf1 = window.requestAnimationFrame(() => {
      mountRaf2 = window.requestAnimationFrame(() => {
        container.dataset.heroReady = 'true';
      });
    });

    const markVisible = (el: HTMLElement) => {
      if (el.dataset.revealState === 'visible' || el.dataset.revealState === 'settled') return;

      el.dataset.revealState = 'visible';

      const handleEnd = (event: TransitionEvent) => {
        if (event.target !== el) return;
        if (event.propertyName !== 'transform' && event.propertyName !== 'opacity') return;
        el.dataset.revealState = 'settled';
        el.removeEventListener('transitionend', handleEnd);
        window.clearTimeout(fallbackTimer);
        settleTimers.delete(fallbackTimer);
      };

      const fallbackTimer = window.setTimeout(() => {
        el.removeEventListener('transitionend', handleEnd);
        settleTimers.delete(fallbackTimer);
        if (el.dataset.revealState === 'visible') {
          el.dataset.revealState = 'settled';
        }
      }, SETTLE_FALLBACK_MS);

      settleTimers.add(fallbackTimer);
      el.addEventListener('transitionend', handleEnd);
      cleanups.push(() => {
        el.removeEventListener('transitionend', handleEnd);
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const el = entry.target as HTMLElement;
          if (entry.boundingClientRect.bottom < 0) {
            el.dataset.revealState = 'settled';
            observer.unobserve(el);
            return;
          }

          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight * 0.92) {
            markVisible(el);
            observer.unobserve(el);
          }
        });
      },
      {
        threshold: 0.08,
        rootMargin: '0px 0px -6% 0px',
      }
    );

    targets.forEach((target) => {
      observer.observe(target);
    });

    return () => {
      observer.disconnect();
      if (mountRaf1 !== 0) window.cancelAnimationFrame(mountRaf1);
      if (mountRaf2 !== 0) window.cancelAnimationFrame(mountRaf2);
      settleTimers.forEach((timerId) => {
        window.clearTimeout(timerId);
      });
      settleTimers.clear();
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [containerRef]);
}
