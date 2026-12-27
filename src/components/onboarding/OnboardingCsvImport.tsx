import { CsvReview } from '../CsvReview';
import type { Exercise } from '../../types/training';
import { useRef, useState, type ChangeEvent } from 'react';
import { FileSpreadsheet, CheckCircle2 } from 'lucide-react';
import { db } from '../../db/database';
import { parseWorkoutCsv, type CsvImportPreview } from '../../engine/csvTransfer';
import { commitWorkoutCsv } from '../../db/csvImport';
import { haptics } from '../../engine/haptics';
import { markLocalStateDirty } from '../../cloud/syncEngine';
import { ModalSheet } from '../ui/ModalSheet';
import { useI18n } from '../../i18n';

export function OnboardingCsvImport({ previewMode, onKeepOpen, onComplete, onContinue }: {
  previewMode: boolean;
  onKeepOpen?: () => void;
  onComplete: () => void;
  onContinue: () => void;
}) {
  const { language, locale } = useI18n();
  const en = language === 'en';
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<CsvImportPreview>();
  const [catalog, setCatalog] = useState<Exercise[]>([]);
  const [unit, setUnit] = useState<'kg' | 'lbs'>();
  const [overrides, setOverrides] = useState<Record<string, string | null>>({});
  const [raw, setRaw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [imported, setImported] = useState<number>();
  const [open, setOpen] = useState(false);

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setOpen(true); setBusy(true); setError(''); setPreview(undefined); setImported(undefined);
    try {
      if (import.meta.env.VITE_ENABLE_SANDBOX === 'true' && previewMode) throw new Error(en ? 'Import is disabled in the preview.' : 'Import ist in der Vorschau deaktiviert.');
      const text = await file.text();
      const [exercises, logs] = await Promise.all([db.exercises.toArray(), db.workoutLogs.toArray()]);
      const parsed = parseWorkoutCsv(text, exercises, logs, { includeWarmups: true });
      if (parsed.format === 'unknown' || parsed.workouts.length === 0) throw new Error(en ? 'No workouts recognized in this CSV.' : 'Keine Trainings in der CSV erkannt.');
      setUnit(undefined);
      setCatalog(exercises);
      setOverrides(Object.fromEntries(parsed.mappings.map(m => [m.sourceName, m.matchedExerciseId])));
      setRaw(text);
      setPreview(parsed);
    } catch (e) {
      setError(e instanceof Error ? e.message : en ? 'Could not read the file.' : 'Datei konnte nicht gelesen werden.');
    } finally { setBusy(false); }
  };

  const commit = async () => {
    if (!preview || busy || previewMode) return;
    // Keep the welcome screen mounted when imported history causes initial onboarding to become unnecessary.
    onKeepOpen?.();
    setBusy(true); setError('');
    try {
      const count = (await commitWorkoutCsv(raw, overrides, unit)).length;
      markLocalStateDirty();
      haptics.stoneClick();
      setImported(count);
    } catch (e) {
      setError(e instanceof Error ? e.message : en ? 'Import failed.' : 'Import fehlgeschlagen.');
    } finally { setBusy(false); }
  };

  const dates = preview?.workouts.map(w => w.startedAt).sort((a,b) => a-b) ?? [];
  const date = (value: number) => new Date(value).toLocaleDateString(locale, { dateStyle: 'medium' });
  return (
    <>
      <input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" onChange={event => void pick(event)} />
      <button type="button" className="inline-flex items-center gap-1.5 min-h-11 text-[14px] font-medium px-3 rounded-full text-[var(--app-action)] active:opacity-70"
        onClick={() => fileInput.current?.click()}><FileSpreadsheet size={16}/>
        {en ? 'Import from Hevy / Strong' : 'Aus Hevy / Strong importieren'}
      </button>
      <ModalSheet open={open} title={en ? 'Import workout history' : 'Trainingsverlauf importieren'} onClose={() => { if (!busy) setOpen(false); }}
        footer={imported !== undefined ? <div className="space-y-2">
          <button type="button" className="w-full min-h-12 rounded-full bg-[var(--app-action)] text-black font-semibold" onClick={() => { setOpen(false); onContinue(); }}>{en ? 'Choose a plan' : 'Plan wählen'}</button>
          <button type="button" className="w-full min-h-11 text-white/85 font-medium text-sm" onClick={onComplete}>{en ? 'Open app with default plan' : 'Direkt zur App (Standardplan)'}</button>
          <p className="text-center text-xs text-ink-secondary">{en ? 'You can change plans later.' : 'Du kannst den Plan später wechseln.'}</p>
        </div> : preview && <button type="button" disabled={busy || !preview.newWorkoutCount || (preview.requiresUnit && !unit)} className="w-full min-h-12 rounded-full bg-[var(--app-action)] text-black font-semibold disabled:opacity-40" onClick={() => void commit()}>{en ? 'Import workouts' : 'Trainings importieren'}</button>}>
        <div className="space-y-3 pb-2">
          {busy && <p role="status" className="text-[13px] text-ink-secondary">{en ? 'Processing CSV…' : 'CSV wird verarbeitet…'}</p>}
          {error && <p role="alert" className="text-[13px] text-ink-secondary">{error}</p>}
          {imported !== undefined ? <div className="rounded-2xl bg-white/[0.05] p-4 flex items-center gap-3"><CheckCircle2 className="shrink-0 text-[var(--app-action)]" size={28}/><div><p className="text-white font-semibold">{en ? `${imported} workouts imported` : `${imported} Trainings importiert`}</p><small className="text-ink-secondary">{en ? 'Your previous workouts are ready.' : 'Dein bisheriger Verlauf ist verfügbar.'}</small></div></div>
          : preview && <>
            <section className="rounded-2xl bg-white/[0.045] p-4 space-y-3">
              <div><small className="text-ink-secondary">{en ? 'Detected format' : 'Erkanntes Format'}</small><h3 className="text-xl font-semibold text-white capitalize">{preview.format}</h3></div>
              <div className="grid grid-cols-2 gap-3 text-white"><div><strong className="block text-xl tabular-nums">{preview.newWorkoutCount}</strong><small className="text-ink-secondary">{en ? 'New workouts' : 'Neue Trainings'}</small></div><div><strong className="block text-xl tabular-nums">{preview.totalWorkingSets}</strong><small className="text-ink-secondary">{en ? 'Working sets' : 'Arbeitssätze'}</small></div></div>
              <p className="text-[13px] text-ink-secondary">{dates.length ? `${date(dates[0])} – ${date(dates.at(-1)!)}` : ''}</p>
              {preview.duplicateWorkoutCount > 0 && <p className="text-[13px] text-ink-secondary">{en ? `${preview.duplicateWorkoutCount} duplicates skipped` : `${preview.duplicateWorkoutCount} Duplikate werden übersprungen`}</p>}
            </section>
            <p className="text-[13px] text-ink-secondary">{en ? 'Exercise names are matched automatically. Unknown exercises are added to your catalog.' : 'Übungen werden automatisch zugeordnet. Unbekannte Übungen werden in deinem Katalog ergänzt.'}</p>
            <CsvReview csvPreview={preview} exercises={catalog} csvOverrides={overrides}
              setCsvOverrides={setOverrides} unit={unit} onUnit={setUnit} />
          </>}
        </div>
      </ModalSheet>
    </>
  );
}
