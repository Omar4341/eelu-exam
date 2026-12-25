import { useLayoutEffect } from 'react';

let locks = 0;
let restore: (() => void) | undefined;

function freezePage() {
  const root = document.documentElement;
  const body = document.body;
  const elements = [root, body];
  const previous = elements.map(({ style }) => ({
    overflowX: style.overflowX, overflowY: style.overflowY,
    overscrollBehaviorX: style.overscrollBehaviorX, overscrollBehaviorY: style.overscrollBehaviorY,
  }));
  const padding = body.style.paddingInlineEnd;
  const width = root.clientWidth;
  for (const el of elements) {
    el.style.overflow = 'hidden';
    el.style.overscrollBehavior = 'none';
  }
  // Measure the actual gutter lost. Stable gutters and overlay scrollbars lose none.
  const gap = root.clientWidth - width;
  if (gap > 0) body.style.paddingInlineEnd = `${parseFloat(getComputedStyle(body).paddingInlineEnd) + gap}px`;

  // Older iOS can pan the viewport through a locked root at a scroll boundary.
  let x = 0, y = 0;
  function start(e: TouchEvent) {
    x = e.touches[0].clientX;
    y = e.touches[0].clientY;
  }
  function move(e: TouchEvent) {
    if (!e.cancelable || e.touches.length !== 1) return;
    const dx = x - e.touches[0].clientX;
    const dy = y - e.touches[0].clientY;
    start(e);
    if (Math.abs(dx) >= Math.abs(dy)) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('[data-scroll-lock-allow], .modal-layer textarea')) {
      for (let el: Element | null = target; el && el !== body; el = el.parentElement) {
        if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
        if (dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1) return;
      }
    }
    e.preventDefault();
  }
  document.addEventListener('touchstart', start, { passive: true });
  document.addEventListener('touchmove', move, { passive: false });
  return () => {
    document.removeEventListener('touchstart', start);
    document.removeEventListener('touchmove', move);
    elements.forEach((el, i) => Object.assign(el.style, previous[i]));
    if (gap > 0) body.style.paddingInlineEnd = padding;
  };
}

export function useBodyScrollLock(active = true) {
  useLayoutEffect(() => {
    if (!active) return;
    if (locks++ === 0) restore = freezePage();
    return () => {
      if (--locks === 0) {
        restore?.();
        restore = undefined;
      }
    };
  }, [active]);
}
