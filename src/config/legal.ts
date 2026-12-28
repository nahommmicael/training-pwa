import { CONSENT_VERSION } from '../engine/privacy';

// RELEASE BLOCKER: replace both translations, remove inapplicable optional details,
// publish the reviewed policy and supply its public URLs below and in App Store Connect.
// Bump CONSENT_VERSION when processing purposes or scope change.
export const operator = {
  name: { de: '[Vollständiger Name / Firma und Rechtsform]', en: '[Full legal name and legal form]' },
  address: { de: '[Straße, Hausnummer, PLZ, Ort, Land]', en: '[Street, number, postcode, city, country]' },
  email: '[E-Mail / Email]',
  contact: { de: '[Weiterer direkter Kontakt]', en: '[Additional direct contact]' },
  details: {
    de: '[Falls zutreffend: Vertretung, Register und Nummer, USt-IdNr./W-IdNr., Aufsicht, Berufsangaben, Datenschutzbeauftragte]',
    en: '[If applicable: representative, register and number, VAT/business ID, regulator, professional details, data protection officer]',
  },
};

/**
 * Central public URLs for App Store Connect, Settings, and Paywall (Apple Guideline 3.1.2).
 * RELEASE BLOCKER: replace every placeholder with the final HTTPS URL before submission.
 */
export const APPLE_STANDARD_EULA = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

export const LEGAL_URLS = {
  privacy: import.meta.env.VITE_OMUS_PRIVACY_URL || '[https://omus.example/privacy]',
  terms: import.meta.env.VITE_OMUS_TERMS_URL || APPLE_STANDARD_EULA,
  imprint: import.meta.env.VITE_OMUS_IMPRINT_URL || '[https://omus.example/imprint]',
  support: import.meta.env.VITE_OMUS_SUPPORT_URL || '[https://omus.example/support]',
} as const;

export function publicLegalUrl(input: string): string | undefined {
  try {
    const url = new URL(input);
    if (url.protocol === 'https:' && url.hostname && !url.hostname.endsWith('.example') && url.hostname !== 'localhost' && !url.username && !url.password) return url.href;
  } catch { /* The unconfigured placeholder is not a public URL. */ }
  return undefined;
}

// A production purchase cannot be offered before the required public policy and operator information exist.
const hasText = (value: string) => Boolean(value.trim()) && !value.includes('[');
export const LEGAL_RELEASE_READY = Object.values(LEGAL_URLS).every(url => Boolean(publicLegalUrl(url))) &&
  hasText(operator.email) && Object.values(operator.name).every(hasText) && Object.values(operator.address).every(hasText);


export function legalDocuments(lang: 'de' | 'en') {
  const en = lang === 'en';
  const address = [operator.name[lang], operator.address[lang], operator.email, operator.contact[lang]].join('\n');
  const scope = en
    ? 'I expressly consent to OMUS processing my workout history and body data, including health data, locally to log sessions, suggest training loads and estimate progress and recovery.'
    : 'Ich willige ausdrücklich ein, dass OMUS meine Trainings- und Körperdaten einschließlich Gesundheitsdaten lokal verarbeitet, um Einheiten zu protokollieren, Trainingslasten vorzuschlagen und Fortschritt und Erholung zu schätzen.';
  const pages = {
    method: {
      title: en ? 'Methods & guidance' : 'Methodik & Hinweise',
      sections: en ? [
        ['Not medical advice', 'OMUS is a training log. Estimates cannot diagnose conditions or determine whether it is safe to train. Seek medical advice before making health decisions.'],
        ['Estimated maximum (e1RM)', 'Epley estimate for working sets with two or more reps: effective load × (1 + reps / 30), capped at 15 reps. For one rep we use the load itself. Assistance and body weight depend on the exercise. Timed sets and warm-ups do not count.'],
        ['OMUS strength standard', 'Five internal levels compare estimated lifts with exercise targets scaled to body weight and profile across rated muscle groups. They are not population rankings. Equipment and technique affect comparisons.'],
        ['Progression', 'OMUS uses your recent working sets, rep range and effort. Build reps first. Once the target is met, the suggested load can rise by an available increment.'],
        ['Recovery', 'Time since training, recent volume and cardio load inform a model of recovery. Its score is an estimate, not a physiological measurement.'],
      ] : [
        ['Kein medizinischer Rat', 'OMUS ist ein Trainingstagebuch. Schätzwerte liefern keine Diagnose oder Trainingsfreigabe. Hole vor gesundheitlichen Entscheidungen ärztlichen Rat ein.'],
        ['Geschätzte Maximalkraft (e1RM)', 'Epley-Schätzung für Arbeitssätze ab zwei Wiederholungen: effektive Last × (1 + Wiederholungen / 30), begrenzt auf 15 Wiederholungen. Bei einer Wiederholung zählt die Last selbst. Je nach Übung fließen Körpergewicht oder Unterstützung ein. Zeit- und Aufwärmsätze zählen nicht.'],
        ['OMUS-Kraftstandard', 'Fünf interne Stufen vergleichen die geschätzte Kraft der bewerteten Muskelgruppen mit übungsbezogenen Richtwerten, angepasst an Körpergewicht und Profil. Daraus folgt kein Rang in der Bevölkerung. Geräte und Technik beeinflussen die Vergleichbarkeit.'],
        ['Progression', 'OMUS berücksichtigt letzte Arbeitssätze, Wiederholungsbereich und Anstrengung. Zuerst steigen die Wiederholungen. Bei erreichtem Ziel kann die empfohlene Last um einen verfügbaren Schritt steigen.'],
        ['Erholung', 'Zeit seit dem Training, Volumen und Cardio-Belastung fließen in ein Rechenmodell ein. Der Wert schätzt die Erholung und misst keinen körperlichen Zustand.'],
      ],
    },
    privacy: {
      title: en ? 'Privacy policy' : 'Datenschutzerklärung',
      sections: [
        [en ? 'Controller' : 'Verantwortlich', address],
        [en ? 'Local processing' : 'Lokale Verarbeitung', scope],
        [en ? 'Consent' : 'Einwilligung', en
          ? 'Consent is voluntary (GDPR Art. 6(1)(a) and 9(2)(a)). OMUS stores your decision, version, language and time on this device. Withdraw at any time in settings. This stops further training analysis without affecting prior lawful processing. Without consent the log stays closed.'
          : 'Die Einwilligung ist freiwillig (Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a DSGVO). OMUS speichert Entscheidung, Version, Sprache und Zeitpunkt auf diesem Gerät. Du kannst jederzeit in den Einstellungen widerrufen. Das stoppt weitere Auswertungen. Die Rechtmäßigkeit der bisherigen Verarbeitung bleibt unberührt. Ohne Einwilligung bleibt das Tagebuch geschlossen.'],
        ['App Store / StoreKit', en
          ? 'Optional subscriptions are processed by Apple using your Apple Account. OMUS verifies the subscription on your device and stores the last verified access status and expiry locally. No payment details or purchase identifiers are sent to an OMUS server. Apple processes purchases and account information under its own privacy policy.'
          : 'Optionale Abonnements werden von Apple über deinen Apple Account abgewickelt. OMUS prüft das Abo auf deinem Gerät und speichert den zuletzt bestätigten Zugangsstatus und dessen Ablauf lokal. Zahlungsdaten oder Kaufkennungen werden nicht an einen OMUS-Server gesendet. Apple verarbeitet Käufe und Kontodaten gemäß eigener Datenschutzrichtlinie.'],
        ['Apple Health', en
          ? 'Optional. With permission OMUS reads body weight and can write new manual weights. Readings are cached separately and excluded from OMUS exports and backups. Disconnecting or withdrawing clears this cache. Manage system permissions and existing Health entries in Apple Health.'
          : 'Optional. Mit Freigabe liest OMUS Körpergewicht und kann neue manuelle Einträge in Health speichern. Gelesene Werte liegen getrennt und bleiben außerhalb der OMUS-Exporte und Sicherungen. Trennen oder Widerrufen löscht diesen Zwischenspeicher. Systemrechte und vorhandene Health-Einträge verwaltest du in Apple Health.'],
        [en ? 'Retention and sharing' : 'Speicherung und Weitergabe', en
          ? 'Your log, imported data, preferences, manual measurements and local recovery copies remain on the device until deleted, including after withdrawal. Deleting the app (not offloading it) removes its local data. Device backups and files you share or export are managed separately. No ad tracking or sale of health data.'
          : 'Tagebuch, Importe, Einstellungen, manuelle Messwerte und lokale Sicherungen bleiben bis zur Löschung auf dem Gerät, auch nach Widerruf. „App löschen“ entfernt die lokalen App-Daten, Auslagern genügt nicht. Gerätesicherungen und selbst geteilte oder exportierte Dateien verwaltest du separat. Kein Werbetracking oder Verkauf von Gesundheitsdaten.'],
        [en ? 'Your rights' : 'Deine Rechte', en
          ? 'Use the log and export options before withdrawing. For access, correction, erasure, restriction or portability contact the controller above. You can complain to a data protection authority. The operator has no remote access to your local log.'
          : 'Du kannst deine Daten vor dem Widerruf einsehen und exportieren. Für Auskunft, Berichtigung, Löschung, Einschränkung oder Übertragbarkeit wende dich an den obigen Kontakt. Du kannst dich bei einer Datenschutzaufsicht beschweren. Der Betreiber hat keinen Fernzugriff auf dein lokales Tagebuch.'],
      ],
    },
    terms: {
      title: en ? 'Terms of use' : 'Nutzungsbedingungen / AGB',
      sections: [
        [en ? 'Provider' : 'Anbieter', address],
        [en ? 'Use' : 'Nutzung', en
          ? 'OMUS is for personal training records and planning. You choose exercises and loads. Check imported values and estimates before using them. No specific result is guaranteed.'
          : 'OMUS dient deiner persönlichen Trainingsdokumentation und Planung. Du wählst Übungen und Belastung selbst. Prüfe importierte Werte und Schätzungen vor der Nutzung. Ein bestimmter Erfolg ist nicht garantiert.'],
        [en ? 'Your files' : 'Deine Dateien', en
          ? 'Only import records you are entitled to use. Keep exports secure and back up your log before deleting the app. Statutory rights remain unaffected.'
          : 'Importiere nur Daten, die du verwenden darfst. Bewahre Exporte sicher auf und sichere dein Tagebuch vor dem Löschen der App. Gesetzliche Rechte bleiben unberührt.'],
      ],
    },
    imprint: {
      title: en ? 'Legal notice' : 'Impressum',
      sections: [[en ? 'Provider under § 5 DDG' : 'Anbieter nach § 5 DDG', address],
        [en ? 'Additional details' : 'Weitere Angaben', operator.details[lang]]],
    },
  };
  return { scope, version: CONSENT_VERSION, pages };
}
