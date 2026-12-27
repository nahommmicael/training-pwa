// Internal stages only. OMUS has no representative population sample.
const headlines = {
  de: [
    'Deine Basis steht. Jede Einheit bringt dich weiter.',
    'Du hast die zweite Stufe im OMUS-Kraftstandard erreicht.',
    'Deine Kraftwerte erreichen die fortgeschrittene Stufe.',
    'Deine Kraftwerte erreichen die athletische Stufe.',
    'Du hast die höchste Stufe im OMUS-Kraftstandard erreicht.',
  ],
  en: [
    'Your foundation is set. Every session builds from here.',
    'You’ve reached the second level of the OMUS strength standard.',
    'Your lifts meet the intermediate standard.',
    'Your lifts meet the athletic standard.',
    'You’ve reached the highest level of the OMUS strength standard.',
  ],
};

export function getStrengthTierFact(tierIndex: number, lang: 'de' | 'en' = 'de') {
  const idx = Math.max(0, Math.min(4, Math.round(tierIndex))) || 0;
  return { headline: headlines[lang][idx], badge: lang === 'en' ? `Level ${idx + 1}/5` : `Stufe ${idx + 1}/5` };
}
