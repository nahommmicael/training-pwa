import { useState } from 'react';
import { ModalSheet } from '../ui/ModalSheet';
import { NumberPadSheet } from '../ui/NumberPadSheet';
import { useI18n } from '../../i18n';
import { haptics } from '../../engine/haptics';
import { commitOnRirTap, typeOfSet } from '../../engine/setDetails';
import { barOptions, calculatePlates, plateBase } from '../../engine/plates';
import { toCanonicalWeight, toDisplayWeight } from '../../engine/weightUnits';
import type { ActiveSet, Exercise, SetType } from '../../types/training';

const chip = (on: boolean) => 'min-h-11 rounded-xl text-sm font-medium transition-colors active:opacity-70 ' +
  (on ? 'bg-[var(--app-action)] text-black' : 'bg-white/[0.055] text-white/85');
const action = 'min-h-12 w-full rounded-full bg-[var(--app-action)] font-semibold text-black active:opacity-80';

export function SetOptions({ set, onClose, save }: {
  set: ActiveSet; onClose: () => void; save: (kind: SetType, rir: number | null) => Promise<void>;
}) {
  const en = useI18n().language === 'en';
  const [kind, setKind] = useState(typeOfSet(set));
  const [rir, setRir] = useState(typeof set.rir === 'number' ? set.rir : null);
  const commit = async (value: number | null) => {
    await save(kind, kind === 'failure' ? 0 : kind === 'warmup' ? null : value);
    haptics.stoneClick();
    onClose();
  };
  const names = en ? ['Working set', 'Warm-up', 'Drop set', 'Failure'] : ['Arbeitssatz', 'Aufwärmen', 'Dropsatz', 'Muskelversagen'];
  return <ModalSheet open title={en ? 'Set type' : 'Satztyp'} onClose={onClose}>
    <div className="space-y-5 pb-2">
      <div className="grid grid-cols-2 gap-2">
        {(['normal','warmup','drop','failure'] as const).map((type, i) =>
          <button key={type} type="button" className={chip(kind === type)} aria-pressed={kind === type}
            onClick={() => { haptics.detent(); setKind(type); }}>{names[i]}</button>)}
      </div>
      {kind === 'warmup' ? <p className="text-sm text-ink-secondary">{en ? 'Saved in history. Excluded from volume and records.' : 'Im Verlauf gespeichert. Zählt weder zum Volumen noch für Rekorde.'}</p>
        : kind === 'failure' ? <p className="text-sm text-ink-secondary">{en ? 'No reps left in reserve · RIR 0' : 'Keine Wiederholung mehr möglich · RIR 0'}</p>
        : <div>
          <p className="mb-2 text-sm text-ink-secondary">{en ? 'Reps in reserve · optional' : 'Wiederholungen in Reserve · optional'}</p>
          <div className="grid grid-cols-6 gap-1">
            {[null,0,1,2,3,4].map(n => <button key={String(n)} type="button" aria-pressed={rir === n}
              aria-label={n == null ? (en ? 'No RIR' : 'Ohne RIR') : 'RIR ' + n}
              className={chip(rir === n)} onClick={() => { if (commitOnRirTap(kind, n)) void commit(n); else { haptics.detent(); setRir(n); } }}>{n ?? '–'}</button>)}
          </div>
        </div>}
      <button type="button" className={action} onClick={() => void commit(rir)}>{en ? 'Save' : 'Speichern'}</button>
    </div>
  </ModalSheet>;
}

export function PlateSheet({ exercise, set, onClose, apply, female }: {
  female: boolean;
  exercise: Exercise; set: ActiveSet; onClose: () => void; apply: (base: number, kg: number) => Promise<void>;
}) {
  const { language, massUnit: unit, numberText } = useI18n();
  const en = language === 'en';
  const [base, setBase] = useState(plateBase(exercise, unit, female) ?? 0);
  const [target, setTarget] = useState(set.weightKg);
  const [edit, setEdit] = useState<'base' | 'target'>();
  const { perSide, total, exact } = calculatePlates(target, base, unit);
  const label = (n: number) => numberText(n, 2) + ' ' + unit;
  const baseLabel = en ? 'Bar / sled' : 'Stange / Schlitten';
  const targetLabel = en ? 'Target weight' : 'Zielgewicht';
  return <>
    <ModalSheet open title={en ? 'Plate calculator' : 'Scheibenrechner'} onClose={onClose}>
      <div className="space-y-4 pb-2 tabular-nums">
        <div className="flex items-center justify-between">
          <span className="text-sm text-ink-secondary">{targetLabel}</span>
          <button type="button" className="min-h-11 rounded-xl bg-white/[0.06] px-4 font-semibold" onClick={() => setEdit('target')}>{label(toDisplayWeight(target, unit))}</button>
        </div>
        <div>
          <button type="button" className="flex min-h-11 w-full items-center justify-between text-sm text-ink-secondary" onClick={() => setEdit('base')}>
            {baseLabel}<span className="text-[var(--app-action)]">{label(base)} ›</span>
          </button>
          <div className="grid grid-cols-4 gap-1.5">
            {barOptions[unit].map(n => <button key={n} type="button" className={chip(n === base)} aria-pressed={base === n}
              onClick={() => { haptics.detent(); setBase(n); }}>{n}</button>)}
          </div>
        </div>
        <div className="rounded-2xl bg-black/25 p-4 text-center">
          <p className="text-sm text-ink-secondary">{en ? 'Per side' : 'Pro Seite'}</p>
          <div aria-hidden className="relative my-3 flex h-20 items-center justify-center gap-1">
            <div className="absolute inset-x-3 h-2 rounded-full bg-gradient-to-b from-white/40 to-white/10" />
            {perSide.map(({weight,count}, i) => <div key={weight} className="relative flex gap-0.5">
              {Array.from({ length: Math.min(count, 5) }, (_, j) => <span key={j} className="w-3 rounded border border-white/20 shadow-md"
                style={{ height: 24 + Math.sqrt(weight / barOptions[unit][0]) * 48,
                  background: i === 0 ? 'linear-gradient(90deg,#705e4b,#b99f7c,#625443)' : 'linear-gradient(90deg,#343438,#66666c,#303034)' }} />)}
              {count > 5 && <span className="relative self-center text-xs">×{count}</span>}
            </div>)}
          </div>
          <p className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-[15px] font-medium">
            {perSide.length ? perSide.map(p => <span key={p.weight}>{p.count} × {label(p.weight)}</span>) : en ? 'No plates' : 'Ohne Scheiben'}
          </p>
        </div>
        {!exact && <p className="text-center text-sm text-ink-secondary">{en ? 'Closest load with standard plates' : 'Nächste mögliche Last mit Standardscheiben'}</p>}
        <button type="button" className={action} disabled={toCanonicalWeight(total, unit) > 1500} onClick={async () => {
          await apply(base, toCanonicalWeight(total, unit)); haptics.stoneClick(); onClose();
        }}>{en ? 'Apply ' + label(total) : label(total) + ' übernehmen'}</button>
      </div>
    </ModalSheet>
    <NumberPadSheet open={!!edit} title={edit === 'base' ? baseLabel : targetLabel} unitLabel={unit}
      initialValue={edit === 'base' ? toCanonicalWeight(base, unit) : target} onClose={() => setEdit(undefined)}
      onConfirm={kg => {
        if (edit === 'base') setBase(Math.min(500, Math.round(toDisplayWeight(kg, unit) * 100) / 100));
        else setTarget(Math.min(1500, kg));
        setEdit(undefined);
      }} />
  </>;
}
