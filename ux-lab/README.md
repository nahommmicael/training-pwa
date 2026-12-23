# UX-Labor V1.0

Lokale, deutschsprachige Vorschau von MAIN-001 mit synthetischen Profilen. Alle Befehle im Projektstamm ausführen.

| Befehl | Zweck |
| --- | --- |
| `npm run dev:ux` | Vite mit Live-Aktualisierung |
| `npm run build:ux` | TypeScript einschließlich Labortests prüfen und nach `dist-ux/` bauen |
| `npm run preview:ux` | Den letzten Labor-Build im lokalen Netz bereitstellen |
| `npm test` | Vitest für Haupt-App und Labor |
| `npm run build` | Unabhängiger produktiver Build nach `dist/` |

Entwicklung und Vorschau belegen denselben festen Port 5180. Jeweils nur einen Server starten. Auf dem Mac [localhost:5180](http://localhost:5180/) öffnen. Auf dem iPhone im gleichen WLAN Safari mit `http://<IPv4-Adresse des Macs>:5180/` öffnen. Die aktuelle Adresse steht auch in der Vite-Ausgabe unter „Network“. Beide Server lauschen im lokalen Netz. Nur in einem vertrauenswürdigen Netz betreiben und im Terminal mit Ctrl+C beenden.

## Bedienung

Oben rechts öffnet der Kolben die Laborsteuerung. Nach dem Ausblenden bleibt dieselbe Stelle antippbar. A und B führen mit den bisherigen Entwürfen zum jeweiligen Willkommen. B ist der Startwert. Ein Profilwechsel oder Direkteinstieg lädt frische Beispieldaten. „Einrichtung zurücksetzen“ leert den geführten Entwurf. „Leer neu starten“ behält die Willkommensvariante. „Gesamtes Labor zurücksetzen“ schließt das Portal, verwirft alle Entwürfe und entfernt den eigenen Schlüssel. „Labor verlassen“ führt zu einer neutralen Seite.

| Profil | Prüfpunkt |
| --- | --- |
| Neuer Nutzer | Ohne Antworten beginnen, nur das allgemeine Ziel ist vorbelegt |
| Lea | A/B Einstieg, 8 Sätze je Einheit |
| Sam | A/B Aufbau, 13 Sätze, B1 mit geändertem Druckwinkel bestätigen |
| Toni | Fehlender vertikaler Zug in B3, Ausstattung korrigieren oder frei planen |
| Kim | A/B/C Basis, 10 Sätze, im vollständigen Zyklus folgt auf So C wieder Di A |
| Bestehender Nutzer | Standard direkt auf Training, synthetische Vorwoche und Geräteeinstellungen. Face Pulls erst nach Bestätigung von Kabelzug und Seil |
| Freier Trainingsplan | Eine eigene Einheit für alle gewählten Termine |
| Jo | Einstieg nach Pause, liegenden Beinbeuger für A4, B4 und C4 bestätigen |
| Alex | A/B/C Aufbau, 11 Sätze. Bei 45 Minuten Basis ausdrücklich bestätigen |

## Grenzen

- Der eigene Vite-Einstieg teilt nur die überprüften UI-Bausteine ModalSheet und ActivityRing, CSS, Tailwind-Tokens, Muskelbezeichnungen und statische Katalogdaten. Der Vite-Loader reduziert Übungen vor der Auslieferung. Die Browser-App startet nur auf Port 5180 ohne aktive Worker-Kontrolle. Kein produktiver App-Einstieg, keine DB, kein Service Worker, kein Audio und keine externe API. Diese Origin für das Labor reservieren.
- Die lokale Textur `styles/stone.webp` ist ein einmalig gerendertes Bild aus dem lokalen Generator `src/components/ui/marbleTexture.ts`. Die unversionierten Marmor-Quellen werden weder zum Bauen noch beim Anzeigen benötigt. Fällt das Bild aus, bleibt der dunkle CSS-Hintergrund. Sechs Geräte haben schematische Seitenansichten, weitere Geräte Textbeschreibungen.
- Zustand über einen Reducer. Speicherung synchron unter `sessionStorage["training.ux.preview"]` mit Versionsfeld 1. Keine verzögerten Schreibaufträge. Browser-Verlauf enthält nur Navigationsindizes und eine Generationsnummer. Neuladen im selben Tab stellt gültige Eingaben wieder her. Ohne Speicher bleibt der Zustand bis zum Neuladen im Arbeitsspeicher. Kein zugesicherter Offline-Neustart.
- Automatische Auswahl nur für zwei oder drei Studiotage mit mindestens einem freien Tag dazwischen, auch über Sonntag/Montag. Alle fünf Plätze bleiben erforderlich. Zeiten nach SCI-003 sind Schätzungen. Direkt gewählte Vorlagen und freie Pläne sind manuelle Entwürfe ohne automatische Eignungsprüfung. Der Standard behält alle vier Einheiten und alle Originalalternativen. Der persönliche Tausch ist dort auf Reverse Butterfly begrenzt.
- Die Wochenansicht zeigt die erste offene Einheit am nächsten Termin. Vergangene Tage der Startwoche zählen nicht als absolviert. Der Trainingsstart zeigt die erste Übung, erzeugt aber keinen Log. Keine echte Sicherung, kein vollständiger Editor, keine flexible Rotation, kein Timer oder Workout-Abschluss.

## Abnahme auf dem iPhone

Beide Varianten vergleichen, den Weg mit bekannter Ausstattung stoppen und prüfen, ob zwei Minuten reichen. Safari-Leisten ein- und ausblenden, Planname und Übungssuche mit Tastatur testen, Sheets und Ränder bei größerer Schrift und reduzierter Bewegung prüfen. Sam und Toni ohne Hilfestellung durchspielen und die Gerätezeichnungen im Studio abgleichen.

## Lokaler Prüfstand zu V1.0

- `npm test` mit 45 erfolgreichen Tests, darunter 19 in `tests/planning.test.ts`. Beide Builds erfolgreich. Produktive JS- und CSS-Dateinamen wie vor der Änderung. 13 Einträge im produktiven PWA-Precache, keine Labordatei. DesignLab V3 und Rückkehr zur Haupt-App in einem leeren Chromium-Profil mit aktiver PWA online und offline geprüft.
- Vite-Graph ab dem Laboreinstieg einschließlich aller dynamischen Importkanten geprüft. 1.598 Module vor Tree-Shaking, keine dynamischen Imports. Gemeinsame Quellen in Entwicklung und Build beschränken sich auf `src/index.css`, `src/types/training.ts`, `src/db/seedPlanV2.ts`, `ModalSheet.tsx` und `ActivityRing.tsx`. Kein Dexie, Datenbankmodul, Worker-Registrierungscode oder Standardgewicht im Labor-Bundle.
- Separater Chromium-Prüflauf mit temporärem Playwright-Skript außerhalb des Projekts. Vor dem ersten Skript Aufrufe von IDBFactory, Storage und ServiceWorkerContainer überwacht. Kontrollseite erkannte alle sieben ausgelösten Aufrufe inklusive eines absichtlich ungültigen Registrierungsversuchs. In der Vorschau 116 protokollierte Speicheroperationen ausschließlich am eigenen Sitzungsschlüssel, null IndexedDB-Aufrufe, keine Worker-Registrierung oder aktive Kontrolle und keine externen Anfragen. Synthetische Inhalte aller sechs Stores, ein lokaler Kontrollwert und ein fremder Sitzungsschlüssel unverändert.
- Mobile Chromium-Emulation mit 320, 375, 390, 402 und 430 CSS-Pixeln. Screenshots, horizontale Überläufe und Mindestgrößen der Ziele auf ausgewählten Ansichten geprüft. Zusätzlich vergrößerte Schrift, reduzierte Bewegung, lange Namen, Korrektur, Vor- und Zurücknavigation, Reload, Profilwechsel, mehrfacher Reset aus dem Steuerungssheet, Verlassen, blockierter und beschädigter Speicher sowie fehlende Textur und fehlendes JS geprüft. Kein physischer iPhone-Test. Die Browserläufe sind separate Prüfungen und kein Bestandteil von `npm test`.
