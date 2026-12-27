import { formatDisplayWeight, formatLocalizedNumber, toDisplayWeight, type MassUnit } from '../engine/weightUnits';
import React, { createContext, useContext, useEffect, useMemo } from 'react';
import type { CircumferenceKey, MuscleGroup } from '../types/training';
import { de, type Messages } from './de';
import { en } from './en';
export {
  localizeExerciseByName,
  localizeExerciseName,
  localizeTemplateText,
  localizeTierLabel,
} from './catalog';

export type AppLanguage = 'de' | 'en';

export const LOCALE_BY_LANGUAGE: Record<AppLanguage, string> = {
  de: 'de-DE',
  en: 'en-US',
};

const DICTIONARIES: Record<AppLanguage, Messages> = {
  de,
  en,
};

export function detectInitialLanguage(): AppLanguage {
  if (typeof navigator === 'undefined') return 'de';
  const lang = (navigator.language || '').toLowerCase();
  return lang.startsWith('en') ? 'en' : 'de';
}

export function resolveLanguage(preferred?: AppLanguage): AppLanguage {
  if (preferred === 'de' || preferred === 'en') return preferred;
  return detectInitialLanguage();
}

export function getMessages(lang: AppLanguage): Messages {
  return DICTIONARIES[lang];
}

export function getMuscleLabel(muscle: MuscleGroup, lang: AppLanguage): string {
  return DICTIONARIES[lang].muscles[muscle];
}

export function getMeasureLabel(key: CircumferenceKey, lang: AppLanguage): string {
  return DICTIONARIES[lang].measures[key];
}

export function formatLocaleNumber(
  value: number,
  lang: AppLanguage,
  options?: Intl.NumberFormatOptions,
): string {
  return value.toLocaleString(LOCALE_BY_LANGUAGE[lang], options);
}

export function formatLocaleDate(
  date: Date,
  lang: AppLanguage,
  options: Intl.DateTimeFormatOptions,
): string {
  return date.toLocaleDateString(LOCALE_BY_LANGUAGE[lang], options);
}

interface I18nContextValue {
  language: AppLanguage;
  locale: string;
  massUnit: MassUnit;
  weightText: (kg: number) => string;
  numberText: (value: number, maxDigits?: number, minDigits?: number) => string;
  displayWeight: (kg: number) => number;
  m: Messages;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'de',
  locale: 'de-DE',
  massUnit: 'kg',
  weightText: kg => formatDisplayWeight(kg),
  numberText: (value, maxDigits, minDigits) => formatLocalizedNumber(value, 'de', maxDigits, minDigits),
  displayWeight: kg => kg,
  m: de,
});

export const I18nProvider: React.FC<{
  language?: AppLanguage;
  weightUnit?: MassUnit;
  children: React.ReactNode;
}> = ({ language, weightUnit = 'kg', children }) => {
  const resolved = resolveLanguage(language);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = resolved;
    }
  }, [resolved]);

  const value = useMemo<I18nContextValue>(
    () => ({
      language: resolved,
      locale: LOCALE_BY_LANGUAGE[resolved],
      massUnit: weightUnit,
      weightText: kg => formatDisplayWeight(kg, weightUnit, resolved),
      numberText: (value, maxDigits, minDigits) => formatLocalizedNumber(value, resolved, maxDigits, minDigits),
      displayWeight: kg => toDisplayWeight(kg, weightUnit),
      m: DICTIONARIES[resolved],
    }),
    [resolved, weightUnit],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
