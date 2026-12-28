import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { loggedWorkouts, ProBenefits } from './ProBenefits';

it.each(['de', 'en'] as const)('shows all four Pro benefits in %s', language => {
  const titles = language === 'de'
    ? ['Aktives Training & Progression', '3D-Muskelatlas & Analysen', 'Pläne & 1-Klick-Import', '100 % lokal & ohne Unruhe']
    : ['Workout tracking & progression', '3D muscle atlas & analytics', 'Plans & one-tap import', '100% local & distraction-free'];
  for (const compact of [false, true]) {
    const html = renderToStaticMarkup(<ProBenefits language={language} compact={compact} />).replaceAll('&amp;', '&');
    expect(html.match(/<li /g)).toHaveLength(4);
    for (const title of titles) expect(html).toContain(title);
    expect(html).not.toMatch(/Share[- ]Studio/i);
    if (!compact) expect(html).toMatch(/Live Activities.*28.*Hevy.*Strong.*tracking/i);
  }
});

it('uses singular and plural for the plan summary', () => {
  expect(loggedWorkouts(1, 'de')).toBe('1 Einheit protokolliert');
  expect(loggedWorkouts(2, 'de')).toBe('2 Einheiten protokolliert');
  expect(loggedWorkouts(1, 'en')).toBe('1 workout logged');
  expect(loggedWorkouts(2, 'en')).toBe('2 workouts logged');
});
