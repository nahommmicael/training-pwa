export function getAppScrollContainer(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>('[data-app-scroll]');
}

export function scrollAppToTop(behavior: ScrollBehavior = 'auto'): void {
  if (typeof window === 'undefined') return;
  const scroller = getAppScrollContainer();
  if (scroller) {
    scroller.scrollTo({ top: 0, left: 0, behavior });
  }
  window.scrollTo({ top: 0, left: 0, behavior });
}
