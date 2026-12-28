import { hasAccess } from '../../engine/releaseAccess';
import { useEffect, useState } from 'react';
import { getCurrentIcon, setIcon, type IconName } from '../../engine/appIcon';
import { usePro } from '../../engine/storekit/ProProvider';
import { STONE_LABELS, STONE_LABELS_EN, STONE_ORDER } from './StoneAppBackground';

export function AppIconPicker({ en }: { en: boolean }) {
  const pro = usePro();
  const [current, setCurrent] = useState<IconName>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { void getCurrentIcon().then(state => { if (state.supported) setCurrent(state.name); }); }, []);
  if (!current) return null;
  async function choose(name: IconName) {
    if (busy || name === current) return;
    if (!hasAccess(pro.isPro, 'icons')) return pro.openPaywall();
    setBusy(true);
    const ok = await setIcon(name);
    if (ok) setCurrent(name);
    setFailed(!ok);
    setBusy(false);
  }
  return <section className="apple-surface rounded-[22px] p-4">
    <h2 className="font-semibold mb-3">{en ? 'App icon' : 'App-Symbol'} {!pro.isPro && ' · Pro'}</h2>
    <div className="grid grid-cols-4 gap-2">{STONE_ORDER.map(stone => {
      const key = stone === 'graphite' ? 'graphit' : stone;
      return <button type="button" key={key} disabled={busy} aria-pressed={current === key}
        className="text-xs flex flex-col items-center gap-1" onClick={() => void choose(key)}>
        <img alt="" className="w-full max-w-[60px] rounded-[23%] mb-1" style={{ outline: current === key ? '2px solid var(--app-action)' : undefined, outlineOffset: 2 }} src={import.meta.env.BASE_URL + 'icon-' + key + '.png'} />
        {(en ? STONE_LABELS_EN : STONE_LABELS)[stone]}
        {key === 'graphit' && <small className="text-ink-secondary">{en ? 'Default' : 'Standard'}</small>}
      </button>;
    })}</div>
    {failed && <p role="status">{en ? 'Icon change failed.' : 'Symbolwechsel fehlgeschlagen.'}</p>}
  </section>;
}
