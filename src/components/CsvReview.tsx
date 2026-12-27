import { useMemo, type Dispatch, type SetStateAction } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Exercise } from '../types/training';
import { getMuscleLabel, localizeExerciseName, useI18n } from '../i18n';
import type { CsvImportPreview, CsvUnit } from '../engine/csvTransfer';

export function CsvReview({ csvPreview, exercises, csvOverrides, setCsvOverrides, unit, onUnit }: {
  csvPreview: CsvImportPreview;
  exercises: Exercise[];
  csvOverrides: Record<string, string | null>;
  setCsvOverrides: Dispatch<SetStateAction<Record<string, string | null>>>;
  unit?: CsvUnit;
  onUnit: (unit: CsvUnit) => void;
}) {
  const { language } = useI18n();
  const en = language === 'en';
  const exercisesMap = useMemo(() => new Map(exercises.map(ex => [ex.id, ex])), [exercises]);
  const options = useMemo(() => exercises.filter(ex => !ex.isArchived)
    .map(ex => ({ id: ex.id, name: localizeExerciseName(ex.id, ex.name, language) }))
    .sort((a, b) => a.name.localeCompare(b.name, language))
    .map(ex => <option key={ex.id} value={ex.id} className="bg-[#18181b] text-white">{ex.name}</option>), [exercises, language]);
  return <>
    {!!csvPreview.skippedRows && <p role="status" className="text-[13px] text-status-warn">
      {en ? `Invalid or unsupported rows skipped · ${csvPreview.skippedRows}` : `Ungültige oder nicht unterstützte Zeilen übersprungen · ${csvPreview.skippedRows}`}
    </p>}
    {csvPreview.requiresUnit ? <fieldset>
      <legend className="text-[14px] text-white">{en ? 'Choose the unit for unmarked weights' : 'Einheit für Gewichte ohne Angabe wählen'}</legend>
      <div className="mt-2 flex rounded-full bg-white/[0.05]">
        {(['kg', 'lbs'] as const).map(value => <button key={value} type="button" aria-pressed={unit === value}
          className="flex-1 rounded-full min-h-11 text-white/80 aria-pressed:bg-white/10 aria-pressed:text-[var(--app-action)]"
          onClick={() => onUnit(value)}>{value}</button>)}
      </div>
    </fieldset> : !!csvPreview.units?.length && <p className="text-[13px] text-ink-secondary">
      {en ? 'Detected units' : 'Erkannte Einheiten'} · {csvPreview.units.join(' / ')}</p>}
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/65 px-1">
        {language === 'en' ? 'Exercise mapping' : 'Übungs-Zuordnung'}
      </p>
      <div className="max-h-[34dvh] overflow-y-auto no-scrollbar rounded-2xl bg-white/[0.04] border border-white/[0.08] divide-y divide-white/[0.06]">
        {csvPreview.mappings.map((item) => {
          const selectedId = csvOverrides[item.sourceName] ?? '';
          const matchedEx = selectedId ? exercisesMap.get(selectedId) : undefined;
          return (
            <div key={item.sourceName} className="px-3 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-white break-words min-w-0">
                  {item.sourceName}
                </span>
                <span className="text-[11px] text-ink-secondary tabular-nums shrink-0">
                  {item.setCount} {language === 'en' ? 'sets' : 'Sätze'}
                </span>
              </div>
              <div className="relative h-11 rounded-xl bg-white/[0.06] border border-white/[0.09] px-3 flex items-center justify-between gap-2">
                <span
                  className={`text-[12.5px] truncate ${
                    matchedEx ? 'text-white' : 'text-status-warn'
                  }`}
                >
                  {matchedEx
                    ? localizeExerciseName(matchedEx.id, matchedEx.name, language)
                    : language === 'en'
                      ? `+ Create custom (${getMuscleLabel(item.inferredMuscle, language)})`
                      : `+ Neu anlegen (${getMuscleLabel(item.inferredMuscle, language)})`}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-secondary" />
                <select
                  aria-label={item.sourceName}
                  value={selectedId}
                  onChange={(e) =>
                    setCsvOverrides((prev) => ({
                      ...prev,
                      [item.sourceName]: e.target.value || null,
                    }))
                  }
                  className="absolute inset-0 h-full w-full opacity-0 cursor-pointer text-[16px]"
                >
                  <option value="" className="bg-[#18181b] text-white">
                    {language === 'en'
                      ? `+ Create custom (${getMuscleLabel(item.inferredMuscle, language)})`
                      : `+ Neu anlegen (${getMuscleLabel(item.inferredMuscle, language)})`}
                  </option>
                  {options}
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </div>

  </>;
}
