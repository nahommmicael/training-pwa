import { describe, expect, it } from 'vitest';
import {
  formatLocaleDate,
  formatLocaleNumber,
  getMessages,
  resolveLanguage,
} from '../index';

describe('i18n foundation (DE/EN)', () => {
  it('resolves explicit language choices cleanly', () => {
    expect(resolveLanguage('de')).toBe('de');
    expect(resolveLanguage('en')).toBe('en');
  });

  it('provides matching top-level namespaces for DE and EN', () => {
    expect(Object.keys(getMessages('en')).sort()).toEqual(
      Object.keys(getMessages('de')).sort(),
    );
    expect(getMessages('de').tabs.progress).toBe('Verlauf');
    expect(getMessages('en').tabs.progress).toBe('Progress');
  });

  it('formats numbers and dates according to the active locale', () => {
    expect(formatLocaleNumber(17.5, 'de')).toBe('17,5');
    expect(formatLocaleNumber(17.5, 'en')).toBe('17.5');
    const date = new Date(2026, 11, 24, 12, 0, 0);
    expect(formatLocaleDate(date, 'de', { day: 'numeric', month: 'short' })).toContain('24');
    expect(formatLocaleDate(date, 'en', { day: 'numeric', month: 'short' })).toContain('Dec');
  });
});
