import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';
import { useI18n } from '../../i18n';
import { focusDelta, keyboardInset } from '../../engine/keyboard';

function focusedField() {
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement &&
    /^(text|search|email|tel|url|number|password)$/.test(el.type))) {
    if (!el.readOnly && el.inputMode !== 'none') return el;
  }
}

function scrollParent(field: HTMLElement) {
  for (let node = field.parentElement; node && node !== document.body; node = node.parentElement) {
    if (node.matches('[data-sheet-scroll],[data-app-scroll]') ||
        (/auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight)) return node;
  }
}

export function KeyboardUX() {
  const { language } = useI18n();
  const [done, setDone] = useState(false);
  useEffect(() => {
    const ios = Capacitor.getPlatform() === 'ios';
    const root = document.documentElement;
    const viewport = window.visualViewport;
    let native: number | undefined;
    let parent: HTMLElement | undefined;
    let frame = 0;
    let initialHeight = 0;
    function clearParent() {
      parent?.removeAttribute('data-kb-scroll');
      parent?.style.removeProperty('--kb-body-height');
    }
    let disposed = false;
    function update() {
      if (disposed) return;
      const field = focusedField();
      const height = keyboardInset(innerHeight, viewport?.scale === 1 ? viewport.height : innerHeight, native);
      const isKeyboardOpen = height > 0;
      const numeric = !!field && (field.type === 'number' || /^(decimal|numeric)$/.test(field.inputMode));
      const showDone = numeric && isKeyboardOpen && (ios || navigator.maxTouchPoints > 0);
      setDone(showDone);
      root.style.setProperty('--kb-height', height + 'px');
      root.classList.toggle('isKeyboardOpen', isKeyboardOpen);
      root.classList.toggle('kb-numeric', showDone);
      const next = field && isKeyboardOpen ? scrollParent(field) : undefined;
      if (next !== parent) {
        clearParent();
        parent = next;
        initialHeight = parent?.clientHeight ?? 0;
        parent?.setAttribute('data-kb-scroll', '');
      }
      // Preserve the sheet's resting header position whenever there is room.
      // Short sheets need enough body height for a label and field above the keyboard.
      if (parent?.hasAttribute('data-sheet-scroll')) {
        const minHeight = height + (showDone ? 44 : 0) + 128;
        parent.style.setProperty('--kb-body-height', Math.max(initialHeight, minHeight) + 'px');
      }
      cancelAnimationFrame(frame);
      if (!field || !parent) return;
      frame = requestAnimationFrame(() => {
        if (!parent || field !== focusedField()) return;
        const bounds = parent.getBoundingClientRect();
        const rect = field.getBoundingClientRect();
        const safe = parseFloat(getComputedStyle(root).getPropertyValue('--safe-top')) || 0;
        const top = Math.max(bounds.top, safe, viewport?.offsetTop ?? 0);
        const bottom = Math.min(bounds.bottom, innerHeight - height - (showDone ? 44 : 0));
        const delta = focusDelta(top, bottom, rect.top, rect.bottom);
        if (delta) parent.scrollBy({ top: delta, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      });
    }
    const handles: Promise<PluginListenerHandle>[] = [];
    if (ios) {
      void Keyboard.setAccessoryBarVisible({ isVisible: false }).catch(() => {});
      void Keyboard.setScroll({ isDisabled: true }).catch(() => {});
      handles.push(Keyboard.addListener('keyboardWillShow', e => { native = e.keyboardHeight; update(); }),
        Keyboard.addListener('keyboardWillHide', () => { native = 0; update(); }));
    }
    let startY = 0;
    const start = (e: TouchEvent) => { startY = e.touches[0].clientY; };
    const drag = (e: TouchEvent) => {
      const field = focusedField();
      if (!field || !parent || !(e.target instanceof Element) || field.contains(e.target)) return;
      if (Math.abs(e.touches[0].clientY - startY) > 10 &&
          (e.target.closest('[data-dismiss-keyboard]') || (field.type === 'search' && parent.contains(e.target)))) field.blur();
    };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', drag, { passive: true });
    const focusOut = () => queueMicrotask(update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', focusOut);
    viewport?.addEventListener('resize', update);
    window.addEventListener('resize', update);
    update();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      clearParent();
      root.classList.remove('isKeyboardOpen', 'kb-numeric');
      root.style.removeProperty('--kb-height');
      for (const handle of handles) void handle.then(h => h.remove()).catch(() => {});
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', drag);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', focusOut);
      viewport?.removeEventListener('resize', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  return done ? createPortal(
    <div className="fixed inset-x-0 z-[9999] flex justify-end bg-[#151518]/95 border-t border-white/10 backdrop-blur-xl" style={{ bottom: 'var(--kb-height)' }}>
      <button type="button" className="h-11 px-5 text-[15px] font-semibold text-[#e9cba4]" onPointerDown={e => e.preventDefault()} onClick={() => focusedField()?.blur()}>
        {language === 'en' ? 'Done' : 'Fertig'}
      </button>
    </div>, document.body) : null;
}
