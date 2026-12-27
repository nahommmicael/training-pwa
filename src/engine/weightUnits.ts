export type MassUnit = 'kg' | 'lbs';
export const KG_TO_LBS = 2.20462262;

export function toDisplayWeight(kg: number, unit: MassUnit = 'kg'): number {
  return unit === 'lbs' ? kg * KG_TO_LBS : kg;
}
export function toCanonicalWeight(value: number, unit: MassUnit = 'kg'): number {
  return unit === 'lbs' ? value / KG_TO_LBS : value;
}
export function formatLocalizedNumber(value: number, lang: 'de' | 'en' = 'de', maxDigits = 2, minDigits = 0): string {
  return new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'de-DE', {
    maximumFractionDigits: maxDigits, minimumFractionDigits: minDigits, useGrouping: false,
  }).format(value);
}
export function formatDisplayWeight(kg: number, unit: MassUnit = 'kg', lang: 'de' | 'en' = 'de'): string {
  return formatLocalizedNumber(toDisplayWeight(kg, unit), lang, 2);
}
/** Convert a canonical equipment increment to a practical imperial increment for manual stepping. */
export function displayStepKg(stepKg: number, unit: MassUnit): number {
  if (unit === 'kg') return stepKg;
  return toCanonicalWeight(Math.max(2.5, Math.round(toDisplayWeight(stepKg, unit) / 2.5) * 2.5), unit);
}
