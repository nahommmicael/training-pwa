export type Area = 'history' | 'export' | 'settings' | 'delete' | 'training' | 'plans' | 'analysis' | 'icons' | 'import';
export function hasAccess(pro: boolean, area: Area) {
  return pro || ['history', 'export', 'settings', 'delete'].includes(area);
}

export function launchOnce() {
  let started = false;
  return () => {
    if (started) return false;
    started = true;
    return true;
  };
}

export function keepPrivacyVisible(granted: boolean, transitioning: boolean, ready: boolean) {
  return !granted || (transitioning && !ready);
}
