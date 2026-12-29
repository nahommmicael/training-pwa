import type { HistoryEntry, HistorySource } from '../../engine/exerciseHistory';
import { formatWeight, type ProgressionResult } from '../../engine/progression';
import type { MassUnit } from '../../engine/weightUnits';
import type { ProgressionStrategy } from '../../types/training';

export function strategyLabel(strategy: ProgressionStrategy, en: boolean): string {
  switch (strategy) {
    case 'double':
      return en ? 'Double progression' : 'Double Progression';
    case 'linear_load':
      return en ? 'Linear load' : 'Lineare Last';
    case 'linear_reps':
      return en ? 'Rep progression' : 'Wdh.-Ausbau';
    case 'percent_1rm':
      return en ? '% of 1RM' : '% 1RM';
  }
}

export function strategyShortLabel(strategy: ProgressionStrategy, en: boolean): string {
  switch (strategy) {
    case 'double':
      return en ? 'Double' : 'Double';
    case 'linear_load':
      return en ? 'Linear' : 'Linear';
    case 'linear_reps':
      return en ? 'Reps' : 'Wdh.';
    case 'percent_1rm':
      return '% 1RM';
  }
}

export function strategyDescription(strategy: ProgressionStrategy, en: boolean): string {
  switch (strategy) {
    case 'double':
      return en
        ? 'Build reps in your target range first, then add one weight step once the first set reaches the top.'
        : 'Erst Wiederholungen im Zielbereich ausbauen, dann eine Gewichtsstufe erhöhen, sobald der erste Satz das obere Ziel erreicht.';
    case 'linear_load':
      return en
        ? 'Add one weight step after every regular session where all planned sets hit the minimum reps. Eases load after repeated misses.'
        : 'Erhöht die Last nach jeder regulären Einheit, in der alle geplanten Sätze das Mindestziel treffen. Senkt leicht nach deutlichem oder wiederholtem Verfehlen.';
    case 'linear_reps':
      return en
        ? 'Build every working set up to the upper rep target before increasing load. Ideal for isolations, large steps or bodyweight.'
        : 'Baut zuerst alle Arbeitssätze bis zum oberen Wiederholungsziel aus, bevor Gewicht steigt. Gut für Isolations-, Körpergewichts- oder grobe Stufenübungen.';
    case 'percent_1rm':
      return en
        ? 'Sets load from a defined or estimated 1RM percentage, rounded to your real equipment steps. For weighted lifts only.'
        : 'Berechnet die Last als Prozentwert eines definierten oder geschätzten 1RM, gerundet auf echte Geräteschritte. Nur für Gewichtsübungen.';
  }
}

export function progressionCopy(
  source: HistorySource,
  entry: HistoryEntry | undefined,
  target: ProgressionResult,
  en: boolean,
  displayUnit: MassUnit = 'kg',
) {
  const day = entry?.templateTitle?.split(' · ')[0];
  const origin = {
    slot: day || (en ? 'Same slot' : 'Gleicher Planplatz'),
    template: en ? 'Same training day' : 'Gleicher Trainingstag',
    range: en ? 'Similar target range' : 'Ähnlicher Zielbereich',
    legacyDay: en ? 'Same day, equipment unknown' : 'Gleicher Tag, Gerät unbekannt',
    legacy: en ? 'Earlier sets, context unknown' : 'Frühere Sätze, Kontext unbekannt',
    start: en ? 'No comparable sets' : 'Keine vergleichbaren Sätze',
  }[source];

  const directionLabel = {
    start: en ? 'Start' : 'Startwert',
    up: en ? 'Increase' : 'Erhöhen',
    hold: en ? 'Hold' : 'Halten',
    down: en ? 'Reduce' : 'Reduzieren',
  }[target.direction];

  const reason = target.reason
    ? {
        partial: en ? 'Work sets missing' : 'Arbeitssätze fehlen',
        limit: en ? 'Limit reached' : 'Limit erreicht',
        mixed: en ? 'Loads varied' : 'Wechselnde Lasten',
        reduced: en ? 'Reduced session' : 'Reduzierte Einheit',
        reduced_today: en ? 'Today reduced' : 'Heute reduziert',
        comeback: en ? 'Return to training' : 'Wiedereinstieg',
        block_deload: en ? 'Recovery phase' : 'Erholungsphase',
        fallback: en ? 'Confirm load' : 'Last bestätigen',
        grid: en ? 'Adjusted to equipment' : 'An Gewichtsschritte angepasst',
        rir_hard: en ? 'Harder than target RIR' : 'Härter als Ziel-RIR',
        rir_easy: en ? 'High reserve (RIR)' : 'Hohe Reserve (RIR)',
        linear_hit: en ? 'All sets hit target' : 'Alle Sätze im Ziel',
        linear_miss: en ? 'Target missed' : 'Ziel knapp verfehlt',
        linear_deload: en ? 'Deload step' : 'Last leicht reduziert',
        rep_build_all: en ? 'Build all sets' : 'Alle Sätze ausbauen',
        percent_target: en ? '%1RM load' : '%1RM-Ziel',
        percent_overreach: en ? 'Capped by last session' : 'An letzte Einheit angepasst',
        percent_ready_bump: en ? '1RM ready to raise' : 'Referenz-1RM prüfbar',
        strategy_fallback: en ? 'Standard applied' : 'Standard aktiv',
      }[target.reason]
    : {
        first_time: en ? 'Check starting load' : 'Startwert prüfen',
        increase_weight: en ? 'Target reached' : 'Ziel erreicht',
        decrease_weight: en ? 'Ease load' : 'Last reduzieren',
        micro_reps: en ? 'Large weight step' : 'Großer Gewichtsschritt',
        consolidate: en ? 'Below target' : 'Unter dem Zielbereich',
        build_reps: en ? 'Build within range' : 'Zielbereich ausbauen',
      }[target.status];

  const refText =
    target.reference1RmKg && target.reference1RmKg > 0
      ? `${formatWeight(target.reference1RmKg, displayUnit, en ? 'en' : 'de')} ${displayUnit}`
      : undefined;

  const details = target.reason
    ? {
        partial: en
          ? 'Complete the planned work sets before increasing.'
          : 'Für eine Steigerung fehlen noch geplante Arbeitssätze.',
        limit: en
          ? 'At least one work set reached the limit.'
          : 'Mindestens ein Arbeitssatz war am Limit.',
        mixed: en
          ? 'The most frequent load counts. Ties use the last load.'
          : 'Es zählt das häufigste Arbeitsgewicht. Bei Gleichstand zählt die letzte Last.',
        reduced: en
          ? 'A reduced session provides a reference load only.'
          : 'Die reduzierte Einheit liefert einen Richtwert. Bestätige die Last im regulären Training.',
        reduced_today: en
          ? 'In Low Sleep or Express mode, OMUS holds your regular load instead of pushing a new weight step.'
          : 'Im Modus Wenig Schlaf oder Express hält OMUS deine reguläre Last, statt eine neue Gewichtsstufe zu erzwingen.',
        comeback: en
          ? 'OMUS eases the load for your return.'
          : 'Für den Wiedereinstieg plant OMUS eine leichtere Last ein.',
        block_deload: en
          ? 'Deload session: reduced load (~90%) and clear reserve so fatigue drops while your regular working weights stay protected.'
          : 'Erholungseinheit im Block: ca. 90 % Last mit klarer Reserve, damit Ermüdung abklingt und deine regulären Arbeitsgewichte erhalten bleiben.',
        fallback: en
          ? 'The previous prescription is unknown. Use this load as a guide.'
          : 'Das frühere Trainingsziel ist unbekannt. Die Last dient als Orientierung.',
        grid: en
          ? 'Confirm the available weight step first.'
          : 'Bestätige die Last zunächst mit dem verfügbaren Gewichtsschritt.',
        rir_hard: en
          ? `At least one primary set was harder than your RIR ${target.targetRir} target. Confirm this weight cleanly before increasing.`
          : `Mindestens ein Arbeitssatz war härter als dein Ziel RIR ${target.targetRir}. Bestätige das Gewicht zuerst sauberer.`,
        rir_easy: en
          ? 'Your logged RIR showed clear reserve across sets, so OMUS suggests moving up one step.'
          : 'Deine geloggten RIR-Werte zeigten deutliche Reserve in den Arbeitssätzen — eine Gewichtsstufe höher passt.',
        linear_hit: en
          ? 'Every planned working set hit the rep target in your last regular session. Move up one equipment step.'
          : 'Alle geplanten Arbeitssätze haben das Ziel in der letzten regulären Einheit erreicht. Die Last steigt um einen Geräteschritt.',
        linear_miss: en
          ? 'At least one set fell short of the rep target. Repeat this weight once more before adjusting.'
          : 'Mindestens ein Satz lag unter dem Wiederholungsziel. Bestätige dieses Gewicht noch einmal.',
        linear_deload: en
          ? 'The rep target was missed clearly or twice in a row. A small drop helps rebuild clean progression.'
          : 'Das Wiederholungsziel wurde deutlich oder zweimal in Folge verfehlt. Eine kleine Reduktion baut wieder sauber Schwung auf.',
        rep_build_all: en
          ? 'Hold the weight and bring every planned working set up to the upper rep target first.'
          : 'Halte das Gewicht und bringe zuerst alle geplanten Arbeitssätze bis zum oberen Zielwert.',
        percent_target: target.reference1RmUncertain
          ? en
            ? `Calculated from an estimated 1RM (${refText ?? '—'}). Because the estimate comes from high reps, missing RIR or a non-regular session, treat it as a rough guide.`
            : `Aus einem geschätzten 1RM (${refText ?? '—'}) berechnet. Da die Schätzung auf hohen Wdh., fehlendem RIR oder einer reduzierten Einheit basiert, gilt sie als grober Richtwert.`
          : target.reference1RmSource === 'defined'
            ? en
              ? `Calculated as ${target.targetPercent1Rm}% of your defined 1RM (${refText ?? '—'}) and rounded to your real equipment step.`
              : `Als ${target.targetPercent1Rm} % deines definierten 1RM (${refText ?? '—'}) berechnet und auf deinen Geräteschritt gerundet.`
            : en
              ? `Calculated as ${target.targetPercent1Rm}% of your recent estimated 1RM (${refText ?? '—'}) and rounded to your real equipment step.`
              : `Als ${target.targetPercent1Rm} % deines zuletzt geschätzten 1RM (${refText ?? '—'}) berechnet und auf deinen Geräteschritt gerundet.`,
        percent_overreach: en
          ? 'Your last regular session hit the limit or missed the target reps. OMUS caps or eases the %1RM load conservatively.'
          : 'Die letzte reguläre Einheit war am Limit oder unter dem Ziel. OMUS deckelt bzw. senkt die %1RM-Last konservativ.',
        percent_ready_bump: en
          ? `Your last session at ${target.targetPercent1Rm}% felt light. The target stays fixed on your defined 1RM (${refText ?? '—'}) — you can raise it in your plan when ready.`
          : `Die letzte Einheit bei ${target.targetPercent1Rm} % lief leicht. Das Ziel bleibt stabil an deinem definierten 1RM (${refText ?? '—'}) — du kannst es bei Bedarf im Plan anheben.`,
        strategy_fallback: en
          ? `${strategyLabel(target.requestedStrategy ?? 'double', true)} is not suitable for this exercise type. OMUS uses Double Progression here.`
          : `${strategyLabel(target.requestedStrategy ?? 'double', false)} passt nicht zu dieser Übungsart. OMUS nutzt hier Double Progression.`,
      }[target.reason]
    : {
        first_time: en
          ? 'Adjust the starting value to your equipment and form.'
          : 'Passe den Startwert an dein Gerät und deine Ausführung an.',
        increase_weight: en
          ? 'The work sets met the progression target.'
          : 'Die Arbeitssätze erfüllen die Vorgaben für die nächste Gewichtsstufe.',
        decrease_weight: en
          ? 'A lighter load is recommended to restore clean reps.'
          : 'Eine etwas leichtere Last hilft, wieder sauber im Zielbereich zu arbeiten.',
        micro_reps: en
          ? 'The next step exceeds 15% of effective load. Build two extra reps first.'
          : 'Der nächste Schritt erhöht die wirksame Last um mehr als 15 %. Sichere zuerst zwei zusätzliche Wiederholungen.',
        consolidate: en
          ? 'Reach the lower end of the range first.'
          : 'Erreiche zuerst die Untergrenze des Zielbereichs.',
        build_reps: en
          ? 'Keep the load and work toward the upper target.'
          : 'Halte die Last und arbeite dich zum oberen Zielwert vor.',
      }[target.status];

  const strategyName = strategyLabel(target.strategy, en);
  const metaParts: string[] = [];
  if (target.strategy !== 'double') metaParts.push(strategyName);
  if (typeof target.targetRir === 'number') {
    metaParts.push(en ? `Target RIR ${target.targetRir}` : `Ziel RIR ${target.targetRir}`);
  }
  const inlineCue = metaParts.join(' · ');

  return {
    origin,
    reason,
    details,
    directionLabel,
    strategyName,
    inlineCue,
    refText,
  };
}
