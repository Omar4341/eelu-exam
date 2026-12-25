import { useLayoutEffect, useRef, type HTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';

const stack: HTMLElement[] = [];
const focusable = 'button, input, select, textarea, a[href], iframe, [tabindex]';

type Props = HTMLAttributes<HTMLDivElement> & { onDismiss: () => void };

export function ModalLayer({ onDismiss, className, ...props }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  useLayoutEffect(() => { dismiss.current = onDismiss; });
  useBodyScrollLock();

  useLayoutEffect(() => {
    const layer = ref.current!;
    const previous = document.activeElement;
    stack.push(layer);
    if (!layer.contains(previous)) layer.focus({ preventScroll: true });

    function onKey(event: KeyboardEvent) {
      if (stack[stack.length - 1] !== layer || event.isComposing || event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        dismiss.current();
      }
      if (event.key !== 'Tab') return;
      const stops = Array.from(layer.querySelectorAll<HTMLElement>(focusable))
        .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
      const first = stops[0], last = stops[stops.length - 1];
      if (!first || document.activeElement === layer || !layer.contains(document.activeElement) ||
          document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        ((event.shiftKey ? last : first) ?? layer).focus();
      }
    }
    // Some mobile keyboards resize the visual viewport only.
    const viewport = window.visualViewport;
    function fit() {
      if (!viewport || viewport.scale !== 1) return;
      layer.style.height = `${viewport.height}px`;
      layer.style.top = `${viewport.offsetTop}px`;
    }
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    document.addEventListener('keydown', onKey, true);
    return () => {
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      document.removeEventListener('keydown', onKey, true);
      const wasTop = stack[stack.length - 1] === layer;
      stack.splice(stack.indexOf(layer), 1);
      if (wasTop && previous instanceof HTMLElement && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  return createPortal(
    <div {...props} ref={ref} role="dialog" aria-modal="true" tabIndex={-1}
      className={`modal-layer ${className ?? ''}`} />,
    document.body
  );
}
