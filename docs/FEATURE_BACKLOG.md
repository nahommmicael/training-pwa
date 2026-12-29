# Feature Backlog

Status-Legende: `Implementiert` · `Teilweise implementiert` · `Offen` · `Geplant`

## A. Trainingsbereich (Kernprodukt — bereits weit entwickelt)
| Feature | Status | Hinweis |
| :--- | :--- | :--- |
| 4-Tage-Split „Aesthetic Torso / Limbs“ (51 Übungen + Alternativen) | **Implementiert** | `src/db/seedPlanV2.ts` |
| Sportwissenschaftliche Kalibrierung (8–12 / 10–14 / 12–16 Wdh., 22 Sätze Limbs A/B) | **Implementiert** | Migration via `planCalibrationVersion = 2` |
| Double Progression, `e1RM`, 3-Session-Plateau, >15%-Sprung-Schutz | **Implementiert** | `src/engine/progression.ts` |
| Biomechanischer Aufwärmrechner (`minWarmupKg`, `stepKg`, `assisted`-Inversion) | **Implementiert** | `src/engine/progression.ts` |
| 5-stufige 80-kg-Kraftskala inkl. Bodyweight (`Bulgarian Split Squat`, `Goblet Squat`) & Assistierten-Cap | **Implementiert** | `src/engine/standards.ts` |
| Flexibler Wochenplaner („Woche planen“), 7-Tage-Toggles, Auto-Balance, Domino-Shift inkl. Sa/So | **Implementiert** | `src/engine/schedule.ts`, `HomeView.tsx` |
| Frischer Do/Fr-Start (`TORSO B → LIMBS B`) & ehrliche Rest-Zählung in Startwoche | **Implementiert** | `src/engine/schedule.ts` |
| Uhrzeit-bewusste Erholungslogik (18h-/42h-Richtwerte) & präzise Heuristik-/Comeback-Texte (`TRAIN-002`/`UI-002`) | **Implementiert** | Nicht blockierend; `Startlast anpassen`, `Zielbereich` |
| Live-Coaching im Satz (`Zu leicht`, `0 RIR · Limit (+30s Pause)`, Reduktionsvorschlag `< minReps`) | **Implementiert** | `ActiveWorkoutView.tsx` |
| Ghost-Pacer, PR-Erkennung, „Gerät besetzt“-Wechsel mit Rücksprung, Geräte-Setup-Speicher | **Implementiert** | `ActiveWorkoutView.tsx` |
| 3 Session-Modi (`Normal`, `Wenig Schlaf`, `Express`) inkl. gemeinsamer dynamischer Zeit-/Satzberechnung | **Implementiert** | `workoutActions.ts`, `HomeView.tsx`, `PlanAndDataView.tsx` (inkl. 1-Satz-Express-Schutz) |
| Spotify-sicherer Pausen-Timer mit Web-Audio-Dreiklang & Lautstärkeregler (`10–100 %`) | **Implementiert** | `hardware.ts`, `PlanAndDataView.tsx` |
| Scroll-Reset bei Tab-, Workout- und Übungswechsel | **Implementiert** | `App.tsx`, `ActiveWorkoutView.tsx` |
| Verlauf, Muskelgruppen-Levels, Wochen-Serie (≥3/Woche), „Seit Tag 1“-Bilanz, Heatmap, Volumen-Zonen, editierbare Historie | **Implementiert** | `ProgressView.tsx` |
| 7-Tage-Gewichtsschnitt & Bauchumfang-Delta | **Implementiert** | `recomp.ts`, `HomeView`, `ProgressView` |
| Plan-Editor, eigene Übungen, JSON-Backup Export/Import + Backup-Reminder | **Implementiert** | `PlanAndDataView.tsx`, `workoutActions.ts` |
| Screen Wake Lock (Re-Acquire bei `visibilitychange`) | **Implementiert** | `src/engine/hardware.ts` |
| Persistenter Marmor-Hintergrund in Haupt-App (`UI-003`) & 5 Metall-Ader-Stufen in `?lab=v3` (`UI-001`) | **Implementiert** | `MarbleAppBackground.tsx`, `App.tsx`, `DesignLabV3View.tsx` |
| Isoliertes UX-Labor `ux-lab/` (`V1.0` für Onboarding/Planwahl) | **Implementiert** *(Labor)* | Separate Vite-App (`npm run dev:ux` / `build:ux`) |
| **Phase-A-Updates (24.12.2026):** 80 Übungen (inkl. Langhantel/Freihantel/Bodyweight) + Equipment-Filter, geschlechtsfaire Kraftstandards (m/w), 0,5× Fractional Sets im 3D-Atlas, Fokus-Trainingsmodus (ohne Tab-Bar, `+ Übung` inkl. Quick-Create, Teil-Sessions `TRAIN-001`), schlaue Mid-Week-/Muskel-Kalenderlogik, Drag-&-Drop-Plan-Sortierung, Sliding-Pill-Übergänge, DE/EN-i18n (`src/i18n/*`), 4 Stone-Themes & Live-UX-Fixes | **Implementiert** | 15/15 Testdateien, 123/123 Tests grün |
| **Phase B1 — Hevy-/Strong-CSV-Importer & eigener CSV-Export:** Auto-Erkennung (Hevy, Strong, App-CSV, `,`/`;`, kg/lbs, Warmup-Filter, Duplikatschutz), 80er-Katalog-Matching inkl. interaktiver Vorschau & Zuordnung in `Plan & Daten` | **Implementiert** | `src/engine/csvTransfer.ts`, `PlanAndDataView.tsx`, `csvTransfer.test.ts` |
| **Phase B2 — Supabase Auth & Offline-First Cloud-Sync:** Optionales Login (Magic Link, E-Mail/Passwort, Google), 3-Tabellen-RLS-Schema (`user_state`, `workout_logs`, `body_metrics`), deterministischer Multi-Device-Merge (`±2 Min.`-Duplikatschutz, Custom-Exercise-Union) & Auto-Sync | **Implementiert & verbunden** | `src/cloud/*`, `CloudAccountSection.tsx`, `supabase/schema.sql`, `syncEngine.test.ts`, Supabase EU-Projekt `training-app` (`eu-central-1`) |
| **Phase B3 — Capacitor iOS (SPM), Taptic Haptics & native Satzpausen-Notifications:** Eigenständiger iOS-Wrapper (`ios/App/App.xcodeproj`), `src/engine/nativeBridge.ts`, Haptik (Set-Check, Timer, PR, Tab-Wechsel, Drag-&-Drop) & lokale iOS-Background-Notification (`REST_TIMER_NOTIFICATION_ID = 1001`) | **Implementiert** | `@capacitor/ios` (SPM, kein CocoaPods), `capacitor.config.ts`, `nativeBridge.test.ts`; PWA unverändert |
| **Phase-1-Querschnittsprüfung (29.12.2026):** Abgleich Progression/Plateau, Gerätekontext, Block/Deload, Tausch, Zeitbudget, Backup & Report — 6 konkrete Regressionen behoben (Dauer-Tausch `reference1RmKg`-Bereinigung, Drop-Set-/Kontext-Konsistenz in Plateau & Review, variantenbewusste Block-Regression/lbs-Summary, Deload-/Modus-Schutz im Coach-Impuls, `stepKgOverride`-Sync in `exercisePrefs`, bereinigter `templateTitle`, Best-Set-Anzeige im Dashboard) | **Implementiert** | `phase1Integration.test.ts` (66/66 Testdateien, 652/652 Tests grün) |
| Automatisierte Unit-Tests (Vitest) | **Implementiert** | `src/engine/__tests__/*`, `src/db/__tests__/*`, `src/i18n/__tests__/*`, `ux-lab/tests/*` |

## B. Bekannte Einschränkungen & Offene Probleme
| Thema | Status | Beschreibung |
| :--- | :--- | :--- |
| **Phase-1-Verbleibende Risiken (konkrete Aufgaben):** | | |
| 1. `ActiveWorkoutView`: dauerhafter Tausch + `slot_swap_exercise` aktualisieren `template.estimatedMinutes` nicht sofort | **Offen** *(Niedrig)* | Home & Plan berechnen bereits dynamisch über `estimatePersonalWorkoutDuration`; nur Fallback-Felder auf dem gespeicherten Template bleiben alt, bis der Plan neu berechnet wird. |
| 2. `ProgressView` / `Dashboard`: aktive Block-Verknüpfung liegt am Seitenende statt direkt unter Atlas/Review | **Offen** *(UX-Feinschliff)* | Im Überblick-Tab erscheint die aktive Block-Zeile ganz unten nach „Seit Tag 1“, während `TrainingReviewCard` den Block-Scope bereits unterhalb des Atlas zeigt — Position vereinheitlichen, um Scrollweg zu sparen. |
| 3. `Dashboard` / `TrainingReviewCard`: Kartendichte im Überblick-Tab für Power-User (Atlas + Review + Health + Symmetrie + Kraft + Körper + Seit Tag 1) | **Offen** *(UX-Feinschliff)* | Alle Einzelkarten sind ruhig, in Summe entsteht bei aktiven Daten jedoch eine lange Scroll-Strecke; mittelfristig prüfen, ob „Kraftentwicklung“ und „Trainingsauswertung“ noch stärker entdoppelt werden können. |
| 4. Offline- & Kaltstart-Verifikation im echten iOS-Flugmodus + TestFlight | **Offen** *(Gerätetest)* | Browser-Vorschau konnte keinen Netzwerk-Abbruch (`setOffline`) emulieren; echter Kaltstart ohne Netz, SQLite-WAL-Recovery nach App-Kill, StoreKit-Sandbox, Live Activity, Haptik-Presets und Safe Areas auf echtem iPhone/TestFlight erforderlich. |
| 5. `Dashboard` Faktenzeile `aria-label` vs. sichtbare Zahl / `body` Bounding-Width (`638px`) prüfen | **Offen** *(Niedrig)* | In der WebView-Inspektion fiel eine leicht abweichende `aria-label`-Lesart und eine erweiterte `body`-Box (ohne sichtbaren Horizontal-Scroll) auf — bei nächstem A11y-/CSS-Pass gezielt bereinigen. |
| :--- | :--- | :--- |
| Hintergrund-Timer-Ton auf iOS (Instagram / Sperrbildschirm) | **Offen** *(Plattform-Limit)* | iOS friert WebKit/PWAs im Hintergrund ein (`endsAt` läuft exakt weiter, aber kein aktiver Ton ohne native App / lokale iOS-Notification). |
| `Fitness_App_Produkt_und_UX_Planung.md` | **Offen** | Angekündigte Planungsdatei liegt noch nicht im Repo — Abgleich steht aus. |
| Reverse Butterfly (`reverse_pec_deck`) in `TORSO B` ist für den Hauptnutzer nicht ausführbar | **Offen** | Bleibt gemäß `D-06` neutral im Katalog und Standardplan (globaler Filter in `DesignLabV3View.tsx` entfernt). Persönliche/geräteabhängige Ersatzwahl folgt mit `MAIN-001`/`MAIN-002`. |
| Lernende Trainingsdauer aus echten Log-Zeiten | **Offen** *(Optional)* | Gemeinsame dynamische Satz-/Pausen-Zeitschätzung ist in `src/` aktiv; spätere Kalibrierung aus realen Studio-Logs optional. |
| Modus-Tag (`Normal`/`Wenig Schlaf`/`Express`) im aktiven Workout-Header | **Teilweise implementiert** | `ActiveWorkoutView.tsx` zeigt aktuell nur bei `express` und `low_sleep` ein Badge — `Normal` fehlt noch (Anforderung: immer oben anzeigen). |
| Design-Labor (`?lab=v3`) Finetuning & Übertragung | **Teilweise implementiert** | 4 Glas-Modi & neuer Marmor-Hintergrund sind auf GitHub Pages (`f77b5f8`), aber finale Werte/Glas-Wahl des Nutzers stehen noch aus; kein „Werte kopieren“-Button vorhanden. |
| `backup`/`settings`: Kreatin-Startdatum (`creatineStartDate`) | **Teilweise implementiert** | Feld existiert in `AppSettings` (`src/types/training.ts`), UI zur Pflege fehlt noch. |
| Kabelturm-Abstufung im Top Sports Leinfelden | **Offen** *(Prüffrage)* | Unbestätigt, ob `1,25/2,5 kg`- oder `5 kg`-Schritte an den Kabelzügen vorhanden sind. |

## C. Geplante Verbesserungen — Phase 1 (Training)
- **Reverse Butterfly persönlich/geräteabhängig ersetzen (`D-06`)** *(Priorität Hoch)* — Bleibt neutral im Standardkatalog; persönliche Geräte-/Ersatzwahl über Plan-Kopie bzw. Equipment-Profil (`MAIN-001`/`MAIN-002`).
- **UX-Labor Iteration `V1.0.1` (`MAIN-002`)** *(Priorität Hoch)* — Im isolierten `ux-lab/`: Nachbar-Tagessperre lösen, ruhige Auswahlzustände, neutrale Standardvorschau, 3 visuelle Richtungen (*Monolith*, *Atelier*, *Prism*).
- **Persönliche Trainingspläne & Lokales Profil (`MAIN-001` / Dexie `version(2)`)** *(Priorität Hoch, nach `ux-lab`-Entscheidung)* — Lokales Profil, unabhängige Plankopien, abwärtskompatibles Backup, geführter 2-/3-Tage-Ganzkörper-Einstieg & freier Plan-Editor.
- **Modus-Anzeige immer sichtbar** *(Priorität Mittel)* — Im `ActiveWorkoutView`-Header dauerhaft `Normal`, `Wenig Schlaf` oder `Express` anzeigen.
- **System für unvollständige/abgebrochene Trainings (`TRAIN-001`)** *(Priorität Mittel)* — Saubere Trennung zwischen regulär erledigt, bewusst gekürzt und offen gelassen ohne verzerrte Progression.
- **Neue Übung in `Plan & Daten` direkt in Trainingseinheit einfügen** *(Implementiert)* — Beim Anlegen über `+ Übung` direkt Ziel-Einheit auswählbar; zusätzlich `+ Übung zu dieser Einheit hinzufügen` (mit eigenen Übungen ganz oben) und `Aus dieser Einheit entfernen` pro Slot in `PlanAndDataView.tsx`.

## C.1 Geplante Erweiterungen — Phase 2 (3D-Muskelatlas)
- **Geplantes Muskelvolumen & Planvorschau** *(Implementiert)* — Lokale, typisierte Slot-Beiträge, direkte Heatmap und fraktionale Modellschätzung; Rotations-/Wochenbasis, aktuelle Kalenderzuordnungen und Deload. Die gemeinsame Detailansicht ist vor dem ersten Workout aus Plan und Fortschritt erreichbar.
- **Weitere Atlas-Roadmap** *(Offen)* — Soll-Ist-Ansicht, Plan-A/B-Vergleich, Blockverlauf und Simulator auf derselben Berechnungsgrundlage.

## D. Geplante Erweiterungen — Phase 3 (Ernährung)
- **Ernährungs-Tracking (Dexie `version(3)`)** *(Geplant)* — Neue Tabellen nach `version(2)` (Profile/Pläne), ohne Trainingsdaten zu gefährden.
- **Makro- & Kalorien-Orientierung** *(Geplant)* — Vorläufig diskutierte Werte (~2.300–2.400 kcal, 130–150 g Protein, 65–80 g Fett) noch sauber gegen Alltagsaktivität berechnen.
- **Günstige, einfache Essensroutine** *(Geplant)* — Laktosefrei, ohne Thunfisch/Tofu/Skyr/Magerquark, Berücksichtigung von Papas Mittagessen, Eiern, Vollkorntoast, Sojaprotein-Isolat & Seeberger-Nüssen.
- **Kreatin-Routine** *(Geplant)* — Tägliche Dosierung festlegen (3–5 g/Tag), Hinweis auf anfängliche Wasser-Gewichtszunahme im Check-In.

## E. Geplante Plattform- & UI-Erweiterungen — Phase 3, 4 & 5
- **Multi-User-Fähigkeit** *(Geplant, langfristig, Phase 5)* — Ziel des Nutzers: Die App soll am Ende von einer Ein-Personen-App zu einer Multi-User-App werden. Aktueller Code ist auf einen Nutzer ausgelegt (Plan, Startgewichte, 80-kg-Kraftskala, Studio-Annahmen, lokale Daten ohne Konten). Umsetzungsweg (Konten, Synchronisation, Hosting, Datenschutz) ist **offen**; siehe `DECISION_LOG.md`.
- **Native iOS-App via Capacitor** *(Geplant)* — Lokale `UNUserNotificationCenter`-Timer (funktioniert bei Instagram/Spotify/Sperrbildschirm) + Taptic-Engine-Haptik; Deployment per SideStore/Xcode (0 €, 7-Tage-Signatur) oder TestFlight (99 €/Jahr).
- **Übernahme des abgestimmten V3-Designs & Kinetic Motion** *(Geplant, nach Nutzer-Feedback)* — Glas-Material + ruhiger Marmor-Hintergrund + Directional-Stretch-Übergänge in die Haupt-App.
- **Kleine Komfort-Idee:** „Feintuning-Werte kopieren“-Button im Design-Labor.
