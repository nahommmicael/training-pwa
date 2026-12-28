import { loadStoneTheme } from './StoneAppBackground';
import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { launchOnce } from '../../engine/releaseAccess';

const launch = registerPlugin<{ hide(): Promise<void> }>('OMUSLaunch');
const start = launchOnce();

export function LaunchFrameSignal() {
  const [stone] = useState(loadStoneTheme);
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    let secondFrame = 0;
    let timer = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (!start()) { setVisible(false); return; }
        if (Capacitor.isPluginAvailable('OMUSLaunch')) void launch.hide().catch(() => {});
        setReady(true);
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        timer = window.setTimeout(() => setVisible(false), reduced ? 180 : 1080);
      });
    });
    return () => { cancelAnimationFrame(firstFrame); cancelAnimationFrame(secondFrame); clearTimeout(timer); };
  }, []);
  return visible ? <div aria-hidden="true" data-stone={stone} data-ready={ready} className="omus-launch fixed inset-0 z-[9999] grid place-items-center bg-[#080808]">
    <span>OMUS</span>
  </div> : null;
}
