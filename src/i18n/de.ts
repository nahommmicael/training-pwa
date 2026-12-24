export const de = {
  common: {
    back: 'Zurück',
    close: 'Schließen',
    done: 'Fertig',
    cancel: 'Abbrechen',
    next: 'Weiter',
    skip: 'Überspringen',
    optional: 'Optional',
    save: 'Speichern',
  },
  tabs: {
    training: 'Training',
    progress: 'Verlauf',
    plan: 'Plan',
  },
  settings: {
    sectionTitle: 'Einstellungen & Backup',
    languageLabel: 'Sprache',
    languageGerman: 'Deutsch',
    languageEnglish: 'English',
    backupExport: 'Backup sichern',
    backupImport: 'Wiederherstellen',
    startOnboarding: 'Einrichtung / neuen Plan starten',
    startOnboardingHint: 'Jederzeit abbrechbar · Trainings- & Körperdaten bleiben erhalten',
    resetDefaults: 'Plan V2 Standardwerte wiederherstellen',
  },
  onboarding: {
    styleEyebrow: 'Erscheinungsbild',
    styleTitleTop: 'Wähle',
    styleTitleAccent: 'deinen Stil.',
    styleIntro: 'Farbwelt und Körperansicht gelten für die ganze App und sind jederzeit änderbar.',
    bodyViewLabel: 'Körperansicht',
    bodyViewHint: 'Für deine spätere Muskel-Übersicht im Verlauf.',
    welcomeTitleTop: 'Dein Training.',
    welcomeTitleAccent: 'Dein Rhythmus.',
    welcomeIntro: 'Finde einen Trainingsplan, der zu deinem Alltag passt — ganz ohne Konto.',
    localNotice: 'Speichert lokal auf diesem Gerät · Konto-Sync folgt später',
  },
} as const;

type DeepString<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepString<T[K]>;
};

export type Messages = DeepString<typeof de>;
