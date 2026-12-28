import { Capacitor, registerPlugin } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import { Share2, Download } from 'lucide-react';
import { ModalSheet } from './ModalSheet';
import { SlidingSegmentedControl } from './SlidingSegmentedControl';
import { useI18n } from '../../i18n';
import { haptics } from '../../engine/haptics';
import { getStrengthTierMeta } from '../../engine/standards';
import { QuietSwitch } from './QuietSwitch';
import { buildShareCard, shareBrand, shareFileName, renderShareAtlas, shareClassification, type ShareCardData, type ShareFormat } from '../../engine/shareCards';
import { releaseCanvasMemory } from '../../../shared/atlas/renderLifecycle';

const nativeShare = registerPlugin<{ sharePNG(options: { base64: string; format: ShareFormat }): Promise<void> }>('ShareCard');
function asBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
export function ShareCardSheet({ open, onClose, data }: { open: boolean; onClose: () => void; data: ShareCardData }) {
  const { language } = useI18n();
  const en = language === 'en';
  const nativeAvailable = Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('ShareCard');
  const shareAvailable = typeof navigator.share === 'function' || nativeAvailable;
  const [back, setBack] = useState(false);
  const [thermal, setThermal] = useState(true);
  const [highlights, setHighlights] = useState(true);
  const [showClassification, setShowClassification] = useState(false);
  const classification = shareClassification(data.tier, data.ratedGroups, language);
  const tierMeta = getStrengthTierMeta(data.tier);
  const [format, setFormat] = useState<ShareFormat>('story');
  const viewKey = `${back}-${thermal}`;
  const renderKey = `${viewKey}-${format}-${highlights}-${showClassification}`;
  const [result, setResult] = useState<{ file: File; url: string; key: string }>();
  const [error, setError] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [retry, setRetry] = useState(0);
  const snapshots = useRef(new Map<string, Promise<HTMLCanvasElement>>());
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    const releaseCachedSnapshots = () => {
      for (const promise of snapshots.current.values()) {
        void promise.then((canvas) => releaseCanvasMemory(canvas)).catch(() => {});
      }
      snapshots.current.clear();
    };
    if (!open) {
      releaseCachedSnapshots();
      setResult(undefined);
      setShowClassification(false);
      setBack(false);
      setThermal(true);
      setHighlights(true);
      return;
    }
    let canceled = false;
    let url: string | undefined;
    setError(false);
    setExportError(false);
    setResult(undefined);
    const card = { ...dataRef.current, back, thermal, highlights };
    const cache = snapshots.current;
    const pending = cache.get(viewKey) ?? renderShareAtlas(card);
    cache.set(viewKey, pending);
    void pending.then(async atlas => {
      if (canceled) return;
      const { blob } = await buildShareCard(card, format, atlas, showClassification);
      if (canceled) return;
      const file = new File([blob], shareFileName(format), { type: 'image/png' });
      url = URL.createObjectURL(file);
      setResult({ file, url, key: renderKey });
    }).catch(() => {
      if (cache.get(viewKey) === pending) cache.delete(viewKey);
      if (!canceled) setError(true);
    });
    return () => { canceled = true; if (url) URL.revokeObjectURL(url); };
  }, [open, format, retry, showClassification, back, thermal, highlights, viewKey, renderKey]);

  useEffect(() => {
    return () => {
      for (const promise of snapshots.current.values()) {
        void promise.then((canvas) => releaseCanvasMemory(canvas)).catch(() => {});
      }
      snapshots.current.clear();
    };
  }, []);

  const share = async () => {
    if (!result || result.key !== renderKey || sharing) return;
    setSharing(true);
    setExportError(false);
    haptics.stoneClick();
    const files = [result.file];
    try {
      try {
        if (navigator.share && (!navigator.canShare || navigator.canShare({ files }))) {
          await navigator.share({ files, title: shareBrand });
          return;
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
      if (nativeAvailable) {
        await nativeShare.sharePNG({ base64: await asBase64(result.file), format });
        return;
      }
      const a = document.createElement('a');
      a.href = result.url;
      a.download = result.file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      setExportError(true);
    } finally {
      setSharing(false);
    }
  };

  return <ModalSheet open={open} onClose={onClose} title={en ? 'Share card' : 'Share-Card'}
    footer={<button type="button" disabled={!result || result.key !== renderKey || sharing} onClick={() => void share()} className="w-full min-h-12 rounded-full bg-[var(--app-action)] text-black font-semibold flex items-center justify-center gap-2 disabled:opacity-40">
      {shareAvailable ? <Share2 size={17}/> : <Download size={17}/>}
      {shareAvailable ? (en ? 'Share image' : 'Bild teilen') : (en ? 'Download PNG' : 'PNG herunterladen')}
    </button>}>
    <div className="space-y-3">
      <SlidingSegmentedControl index={format === 'story' ? 0 : 1} count={2} label={en ? 'Format' : 'Format'} role="group"
        className="relative grid grid-cols-2 rounded-full bg-white/[0.05] p-1"
        pillClassName="absolute left-1 top-1 bottom-1 w-[calc((100%-8px)/2)] rounded-full"
        pillStyle={{ backgroundColor: 'rgba(var(--app-action-rgb), .18)' }}>
        {(['story', 'post'] as const).map(f => <button key={f} type="button" aria-pressed={format === f}
          className="relative z-10 min-h-11 rounded-full text-[13px] font-medium text-white" onClick={() => setFormat(f)}>
          {f === 'story' ? 'Story · 9:16' : 'Post · 4:5'}
        </button>)}
      </SlidingSegmentedControl>
      <div className="flex items-center gap-2 text-[13px] font-medium">
        <div role="group" aria-label={en ? 'View' : 'Ansicht'} className="flex rounded-full bg-white/[0.05] p-1">
          {[false, true].map(rear => (
            <button type="button" key={String(rear)} aria-pressed={rear === back} onClick={() => setBack(rear)}
              className="min-h-11 rounded-full px-3 max-[360px]:px-2 text-ink-secondary aria-pressed:text-white aria-pressed:bg-white/10">
              {rear ? (en ? 'Back' : 'Hinten') : (en ? 'Front' : 'Vorne')}
            </button>
          ))}
        </div>
        <button type="button" aria-pressed={thermal} onClick={() => setThermal(v => !v)}
          className="min-h-11 flex-1 rounded-full bg-white/[0.05] text-ink-secondary aria-pressed:text-[var(--app-action)] aria-pressed:bg-[rgba(var(--app-action-rgb),.14)]">Thermal</button>
        <button type="button" aria-pressed={highlights} onClick={() => setHighlights(v => !v)}
          className="min-h-11 flex-1 rounded-full bg-white/[0.05] text-ink-secondary aria-pressed:text-[var(--app-action)] aria-pressed:bg-[rgba(var(--app-action-rgb),.14)]">Highlights</button>
      </div>
      {classification && (
        <div
          className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.045] border border-white/[0.08] px-3.5 py-2.5"
          style={{
            borderColor: showClassification ? `rgba(${tierMeta.auraRgb}, 0.34)` : undefined,
            backgroundImage: showClassification
              ? `linear-gradient(110deg, rgba(${tierMeta.auraRgb}, 0.10), transparent 70%)`
              : undefined,
          }}
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-[13.5px] font-semibold text-white flex items-center gap-2">
              <i
                aria-hidden="true"
                className="inline-block h-2 w-2 rounded-full shrink-0"
                style={{
                  backgroundColor: tierMeta.color,
                  boxShadow: `0 0 8px rgba(${tierMeta.auraRgb}, 0.65)`,
                }}
              />
              <span>{en ? 'Strength comparison' : 'Kraftvergleich'}</span>
            </p>
            <small className="block text-[12px] text-ink-secondary truncate">
              {classification}
            </small>
          </div>
          <QuietSwitch
            checked={showClassification}
            onChange={() => {
              haptics.detent();
              setShowClassification((value) => !value);
            }}
            label={en ? 'Show strength comparison' : 'Kraftvergleich anzeigen'}
          />
        </div>
      )}
      <div className="mx-auto max-w-full rounded-2xl overflow-hidden bg-black/55 border border-white/[0.08] flex items-center justify-center"
        style={{ aspectRatio: format === 'story' ? '9/16' : '4/5', width: format === 'story'
          ? `min(100%, 260px, max(144px, calc(49.5dvh - ${classification ? 208 : 180}px)))`
          : `min(100%, 330px, max(180px, calc(70.4dvh - ${classification ? 296 : 256}px)))` }}>
        {result && result.key === renderKey ? <img src={result.url} alt={en ? 'Share card preview' : 'Share-Card-Vorschau'} className="w-full h-full object-contain" />
          : error ? <div className="p-5 text-center space-y-3"><p className="text-[13px] text-ink-secondary">{en ? 'The 3D image could not be rendered.' : 'Das 3D-Bild konnte nicht gerendert werden.'}</p><button className="min-h-11 text-[var(--app-action)] font-medium" onClick={() => setRetry(n => n + 1)}>{en ? 'Retry' : 'Erneut versuchen'}</button></div>
          : <p role="status" className="text-ink-secondary text-[13px]">{en ? 'Rendering preview…' : 'Vorschau wird gerendert…'}</p>}
      </div>
      {exportError && <p role="alert" className="text-[13px] text-ink-secondary text-center">{en ? 'Sharing failed. Please try again.' : 'Teilen fehlgeschlagen. Bitte versuche es erneut.'}</p>}
    </div>
  </ModalSheet>;
}
