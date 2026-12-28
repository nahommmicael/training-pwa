import { hasAccess } from '../../engine/releaseAccess';
import { useEffect, useState } from 'react';
import { getCurrentIcon, iconMismatch, iconForTheme, setIcon, type IconName } from '../../engine/appIcon';
import { usePro } from '../../engine/storekit/ProProvider';
import { STONE_LABELS, STONE_LABELS_EN, STONE_ORDER, type StoneTheme } from './StoneAppBackground';

export function AppIconPicker({ en, stone }: { en: boolean; stone: StoneTheme }) {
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
  const labels = en ? STONE_LABELS_EN : STONE_LABELS;
  return <>
    {iconMismatch(stone, current) && <button type="button" disabled={busy}
      onClick={() => void choose(iconForTheme(stone))}
      className="w-full text-left text-[14px] font-medium text-[var(--app-action)] disabled:opacity-50">
      {en ? `Match app icon to ${labels[stone]}` : `App-Symbol an ${labels[stone]} anpassen`}
    </button>}
    <section>
    <h2 className="font-semibold mb-3">{en ? 'App icon' : 'App-Symbol'} {!pro.isPro && ' · Pro'}</h2>
    <div className="grid grid-cols-4 gap-1 items-start">{STONE_ORDER.map(stone => {
      const key = iconForTheme(stone);
      return <button type="button" key={key} disabled={busy} aria-pressed={current === key}
        className="text-xs flex flex-col items-center gap-1" onClick={() => void choose(key)}>
        <span className={`block w-full max-w-[70px] aspect-square p-[3px] rounded-[26%] border-2 transition-colors motion-reduce:transition-none ${current === key ? 'border-[var(--app-action)]' : 'border-transparent'}`}>
          <img alt="" className="w-full aspect-square rounded-[22%]" src={import.meta.env.BASE_URL + 'icon-' + key + '.png'} />
        </span>
        {labels[stone]}
        {key === 'graphit' && <small className="text-ink-secondary">{en ? 'Default' : 'Standard'}</small>}
      </button>;
    })}</div>
    {failed && <p role="status">{en ? 'Icon change failed.' : 'Symbolwechsel fehlgeschlagen.'}</p>}
  </section>
  </>;
}
