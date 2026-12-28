import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { launchOnce } from '../../engine/releaseAccess';

const launch = registerPlugin<{ hide(): Promise<void> }>('OMUSLaunch');
const start = launchOnce();

export function LaunchFrameSignal() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    let secondFrame = 0;
    let timer = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (!start()) { setVisible(false); return; }
        if (Capacitor.isPluginAvailable('OMUSLaunch')) void launch.hide().catch(() => {});
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        timer = window.setTimeout(() => setVisible(false), reduced ? 180 : 760);
      });
    });
    return () => { cancelAnimationFrame(firstFrame); cancelAnimationFrame(secondFrame); clearTimeout(timer); };
  }, []);
  return visible ? <div aria-hidden="true" className="omus-launch fixed inset-0 z-[9999] grid place-items-center bg-[#080808]">
    <span className="text-sm tracking-[0.25em]">OMUS</span>
  </div> : null;
}
