# Decision Log

## Produktentscheidungen
- **D-01 · Trainings-Split „Aesthetic Torso / Limbs“ (4 Tage):** Gewählt gegenüber Push/Pull/Legs und Upper/Lower wegen 2×/Woche Frequenz, frischen Armen an Limbs-Tagen und sinnvoller Regeneration mit Ruhetag am Mittwoch (Wochenende frei als Standard).
- **D-02 · Keine Hip Thrusts, Wadenheben an der Beinpresse:** Expliziter Nutzerwunsch. Gesäß-Fokus stattdessen über Beinpresse (Füße hoch) & Bulgarian Split Squats (1 KH + Festhalten).
- **D-03 · Offline-First PWA vor nativer App (Capacitor statt SwiftUI-Parallelbau):** Schnellere Iterationen und GitHub-Pages-Updates (ohne 7-Tage-Signaturstress). Erst wenn das Produkt rund ist, optionales Wrapping via **Capacitor** (`ARCH-005`, SideStore/Xcode oder TestFlight) für Hintergrund-Benachrichtigungen & Haptik. Ein separater nativer **SwiftUI-Pilot (`ARCH-002`)** ist bewusst **verworfen/geparkt**, um keine doppelte Codebasis zu pflegen.
- **D-04 · Laufende 4er-Rotation statt starrer Wochentage:** Bei einer 3- oder 2-Tage-Woche wird keine Muskelgruppe übersprungen; die nächste offene Einheit wartet auf Montag. Auto-Balance verhindert 2×/3× Beintag in Folge.
- **D-05 · Sportwissenschaftliche Kalibrierung (`planCalibrationVersion = 2`):** Wiedereinsteiger-schonende Wdh.-Bereiche (`8–12` statt `6–10` bei Grundübungen, `10–14` bei Scott-Curls), gestrafftes Limbs-Volumen (`22` statt `24`/`23`), ehrliche 80-kg-Skala ohne Schmeichel-Bias, Körpergewichts-Einbezug bei Split/Goblet Squats, `0 kg Hilfe × 10` = `Elite` bei assistierten Maschinen, reine Wdh.-Progression beim Beinheben.
- **D-06 · Reverse Butterfly für den Hauptnutzer ersetzen/ausblenden (nicht global entfernen):** Die Übung ist im Top Sports Leinfelden für den Hauptnutzer nicht ausführbar, bleibt aber neutral im allgemeinen Katalog und Standardplan (`DesignLabV3View`-Sonderfilter wurde entfernt). Die Lösung erfolgt persönlich/geräteabhängig über Plan-Anpassung bzw. Ersatzwahl (`MAIN-001`/`MAIN-002`), nicht global.
- **D-17 · Langfristiges Ziel Multi-User-App:** Die App startete als reine Ein-Personen-App, soll aber am Ende eine Multi-User-App werden. Bestätigt ist das Ziel, nicht der Umsetzungsweg. Bis dahin gilt: persönliche Annahmen (Gerätebestand, Startgewichte, Körpergewicht 80 kg, Studio) nicht neu fest im Code verankern, wo es sich vermeiden lässt.
- **D-07 · Training vor Ernährung:** Phase 1 konzentriert sich allein auf Training; Ernährung & Kreatin-Details sind bewusst für Phase 2 geparkt.

## UX / UI-Entscheidungen
- **D-08 · Apple iOS 18 OLED-Ästhetik:** Schlicht, ruhig, `#000000`-Basis, `.apple-surface` ohne überladene Boxen-in-Boxen. Farbe sparsam als Status-Signal.
- **D-09 · „Woche planen“ als iPhone-Wecker-Konzept:** Ersetzt den einfachen „Verschieben“-Button. Schlichtes `#141416`-Sheet mit runden Tages-Kreisen, ruhiger Balance-Zeile (nur Warnung bei Unwucht) und Segmented Controls (`TA|LA|TB|LB`).
- **D-10 · Nicht-blockierende Uhrzeit-Erholung (18h / 42h) & ehrliche Heuristik-Texte (`TRAIN-002`/`UI-002`):** 18h- und 42h-Hinweise werden als zeit-/kategorienbasierte Richtwerte formuliert (keine behauptete Erholungsmessung, Start nie blockiert). Comeback heißt neutral *„Startlast anpassen“* (da `assisted`-Übungen `+1` Hilfsstufe statt `-10 %` nutzen); Wochenvolumen weist primäre Muskelzählung und *„Zielbereich“* aus.
- **D-11 · Marmor-Hintergrund & zweistufige Labor-Isolation (`?lab=v3` + `ux-lab/`):** `MarbleAppBackground` ist in der Haupt-App aktiv (im aktiven Workout per `visibility` ausgeblendet, `UI-003`). `?lab=v3` dient als Material-Finetuning (4 Glas-Arten, 5 Metall-Ader-Stufen, `UI-001`); größere Onboarding-, Planwahl- und Design-Richtungen werden im komplett getrennten Vite-Projekt `ux-lab/` erprobt (`MAIN-002`).

## Technische Entscheidungen
- **D-12 · Dexie.js (IndexedDB) Schema-Reihenfolge:** Aktuell `version(1)`. **`version(2)`** ist für lokales Profil & persönliche Trainingspläne (`MAIN-001` / `ARCH-003`) reserviert; **`version(3)`** folgt später für Ernährung (`ARCH-001`).
- **D-13 · Web Audio API statt `<audio>`:** Einziger Weg, im Vordergrund auf iOS einen Signalton über Spotify/Apple Music zu legen, ohne die Musik zu pausieren.
- **D-14 · `endsAt`-Timestamp für Pausen-Timer:** Übersteht Sperrbildschirm/App-Wechsel sekundengenau (ohne Drift).
- **D-15 · React Portals für Sheets:** `ModalSheet` & `NumberPadSheet` rendern in `document.body`, damit kein Parent-`transform` den `z-index` unter `FloatingRestTimer` drückt.
- **D-16 · `toLocalDateKey` statt UTC-ISO:** Verhindert Datumsfehler zwischen 00:00 und 02:00 Uhr deutscher Zeit.
- **D-18 · Progressionsstrategien als optionaler Planstandard + gezielte Slot-Überschreibung:** Double Progression bleibt verpflichtungsfreier Standard. Planweit stehen `Double`, `Lineare Last`, `Wdh.-Ausbau` und optionales Ziel-RIR zur Wahl; `% 1RM` ist bewusst auf geeignete gewichtete Slots begrenzt (nicht als globaler Planstandard), damit Dauer-, Körpergewichts- und Assistenzübungen keine scheinpräzisen Prozente erhalten. Strategiewechsel lassen `workoutLogs` und die kontextabhängige Historie vollständig intakt.

## Offene Fragen & Entscheidungen
1. **`Fitness_App_Produkt_und_UX_Planung.md`:** Wann wird die Datei bereitgestellt und welche Punkte weichen ggf. vom aktuellen Code ab?
2. **Design-Labor V3 Finale:** Welche Glas-Art (`Riffelglas`, `Liquid Lens`, `Antikglas`, `Matt-Kristall`) und welche Regler-Werte (`Blur`, `Dimmung`, `Verzerrung`, `Rillen-Breite`, `Marmor-Helligkeit`) gefallen auf dem echten iPhone 16 Pro am besten?
3. **Kabelturm-Schritte im Top Sports Leinfelden:** Haben die Kabeltürme `1,25/2,5 kg`-Feinstufen oder `5 kg`-Platten?
4. **Echte Startgewichte:** Sollen bereits getestete Gewichte aus den ersten Einheiten fest hinterlegt werden?
5. **Reverse Butterfly für den Hauptnutzer:** Wird sie ersetzt (z. B. Face Pulls / Kabel-Reverse-Fly) oder nur ausgeblendet (hintere Schulter dann über breites KH-Rudern mitgedeckt)? Und wie wird das persönlich/geräteabhängig abgebildet?
8. **Multi-User-Umsetzung:** Welche Anforderungen (Konten, Synchronisation/Backend, eigene Pläne je Nutzer, eigene Kraftskalen nach Körpergewicht/Geschlecht, Datenschutz, Hosting) und ab wann? Bleibt Offline-First erhalten?
6. **Capacitor-Zeitpunkt:** Wann soll der Wechsel auf eine echte iOS-App (SideStore/Xcode vs. TestFlight) erfolgen?
7. **Ernährungs-Feinplanung (Phase 2):** Genaue Alltagsaktivität (Schritte/Tag) und gewünschte Kreatin-Tagesdosis final festlegen.
