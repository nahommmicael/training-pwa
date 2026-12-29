# Technical Architecture

## 1. Tech-Stack & Skripte (`package.json`)
- **Frontend:** React `18.3.1`, TypeScript `5.7.2`, Vite `6.0.5`, Tailwind CSS `3.4.17` (`postcss`, `autoprefixer`).
- **Icons:** `lucide-react` `0.468.0`.
- **Offline-Persistenz:** `dexie` `4.0.10` + `dexie-react-hooks` `1.1.7` (IndexedDB `training-partner-db`).
- **Optionaler Cloud-Sync (Etappe B2):** `@supabase/supabase-js` (`src/cloud/supabaseClient.ts`, `src/cloud/syncEngine.ts`, `src/cloud/AuthContext.tsx`, `src/components/plan/CloudAccountSection.tsx`, `supabase/schema.sql`). Ohne gesetzte `VITE_SUPABASE_*`-Variablen läuft die PWA unverändert rein lokal.
- **Native iOS-Shell (Etappe B3, Capacitor SPM):** `@capacitor/core`, `@capacitor/ios`, `@capacitor/haptics`, `@capacitor/local-notifications`, `@capacitor/status-bar` (`capacitor.config.ts`, `ios/App/App.xcodeproj`, `src/engine/nativeBridge.ts`). Scripts: `npm run ios:sync` & `npm run ios:open`. Web-PWA bleibt 100 % unverändert.
- **Workout Live Activity (Paket 4):** `useWorkoutLiveActivity` synchronisiert Dexie-Workoutstatus, Satzpause und Cardio-Runner über `workoutLiveActivity.ts` und das registrierte Swift-Plugin `WorkoutLiveActivityPlugin`. Die gemeinsame ActivityKit-Struktur liegt unter `ios/App/Shared/`, das eingebettete SwiftUI-Target `WorkoutActivityWidget` unter `ios/App/WorkoutActivityWidget/`. Mindestversion für Live Activities und Extension ist iOS 16.2 (Haupt-App weiterhin 16.0). Absolute Zeitstempel ermöglichen native Countdowns; abgelaufene Satzpausen wechseln beim nächsten Update zurück zur Trainingszeit. Beim suspendierten Intervall-Runner zeigt ein veralteter Phasenzustand die verbleibende Gesamtzeit, danach synchronisiert der Runner bei Wiederaufnahme anhand seiner Uhrzeit. Sessions werden anhand ihrer ID abgeglichen, die Activity beim Workout-Ende sofort entfernt. Web und andere Plattformen verwenden einen No-Op. Die lokalen Satzpausen-Benachrichtigungen behalten ihren eigenen Lifecycle.
- **PWA:** `vite-plugin-pwa` `0.21.1` (Workbox `generateSW`, `autoUpdate`, `clientsClaim`, `skipWaiting`, `VITE_BASE_PATH` für GitHub Pages).
- **Tests:** `vitest` `2.1.8`.
- **Skripte (Haupt-App):** `npm run dev` · `npm run build` (`tsc -b && vite build`) · `npm run preview` (Port `4173`) · `npm test` (`vitest run`).
- **Skripte (Isoliertes UX-Labor):** `npm run dev:ux` · `npm run build:ux` (`tsc -p ux-lab && vite build --config ux-lab/vite.config.ts`) · `npm run preview:ux`.
- **Hosting / Deployment:** GitHub Pages (`https://nahommmicael.github.io/training-pwa/`), Repo `nahommmicael/training-pwa`, Branch `main` (Workflow `.github/workflows/deploy.yml`).

## 2. Ordnerstruktur
```text
/
├── AGENTS.md                  # Arbeitsregeln für KI-Agenten
├── docs/                      # Kompakte Projektdokumentation + docs/experts/ (Fachanalysen & Review-Queue)
├── ux-lab/                    # Isolierte Vite-App für UX-/Onboarding-/Design-Prototypen (keine DB-Kopplung)
├── public/                    # favicon.png, apple-touch-icon.png, pwa-192/512.png
├── index.html                 # iOS-PWA-Meta-Tags (black-translucent, viewport-fit=cover)
├── tailwind.config.js         # Farb- & Font-Tokens
├── vite.config.ts             # Vite + Workbox PWA-Konfiguration
└── src/
    ├── App.tsx                # Root, Tab-Routing, Scroll-Reset, Safe-Area-Masken, StoneAppBackground
    ├── main.tsx               # React Entry
    ├── index.css              # Safe-Area-Klassen, Surfaces, Apple-Animationen
    ├── types/training.ts      # Alle Domain-Typen & MUSCLE_LABELS
    ├── db/
    │   ├── database.ts        # Dexie Schema v2, atomares v1->v2 Upgrade, idempotentes Seeding
    │   ├── migrationV2.ts     # Reine v1->v2 Konvertierung & unabhängige Plankopien
    │   ├── backup.ts          # Konsistenter v2-Export & validierter v1/v2-Import
    │   ├── seedPlanV2.ts      # 51 SEED_EXERCISES + 4 SEED_TEMPLATES
    │   └── __tests__/         # Vitest DB- & Backup-Tests (inkl. fake-indexeddb)
    ├── engine/                # Reine Logik-Module (ohne UI)
    │   ├── progression.ts     # Double Progression, e1RM, Plateau, Warm-up, Assisted/BW-Last
    │   ├── schedule.ts        # Wochenplan, Auto-Balance, Domino-Shift, 18h/42h-Erholung, Comeback
    │   ├── standards.ts       # 80-kg-Kraftskala, Muskelgruppen-Levels, Streak, Day-1-Bilanz
    │   ├── recomp.ts          # 7-Tage-Gewichtsschnitt, Bauchumfang-Delta, Wochenvolumen
    │   ├── hardware.ts        # Web Audio API Chime (Spotify-sicher) + Screen Wake Lock
    │   ├── workoutActions.ts  # Workout start/finish, Modus-/Zeitschätzung, Volumen, JSON-Backup Export/Import
    │   └── __tests__/         # Vitest Unit-Tests (progression, schedule, standards, workoutActions)
    └── components/
        ├── layout/            # BottomTabBar, FloatingRestTimer
        ├── workout/           # HomeView, ActiveWorkoutView, WorkoutSummaryModal
        ├── progress/          # ProgressView (Überblick, Kraft, Historie)
        ├── plan/              # PlanAndDataView (Plan-Editor, Übungen, Audio, Backup)
        └── ui/                # MarbleAppBackground, marbleTexture, ModalSheet, NumberPadSheet,
                               # ActivityRing, StrengthTierBar, VolumeZoneBar, MuscleHeatmap,
                               # RollingNumber, TactileNumber, SparkleBadge
```

## 3. Datenhaltung & Schema (`src/db/database.ts`)
Datenbankname: `training-partner-db`, aktuell **Dexie `version(2)`** (Profil- & Planfundament gemäß `MAIN-001` / `ARCH-003`; **`version(3)`** folgt später für Ernährung gemäß `ARCH-001`):
- `exercises`: `id, name, primaryMuscle` — Stammdaten + persistentes Nutzer-`setup` (`seat`, `pad`, `cable`, `handle`, `notes`).
- `templates`: `id, order` — 4 Split-Vorlagen mit `slots[]`.
- `activeWorkout`: `id` (`'current'`) — Laufende Session inkl. Sätze & `restTimer` (`endsAt` als Timestamp).
- `workoutLogs`: `id, templateId, finishedAt` — Abgeschlossene Sessions inkl. `bestE1Rm`, `isPr`, `totalVolumeKg`.
- `bodyMetrics`: `id, date, createdAt` — Gewicht, Bauchumfang, optional Schritte/Notiz.
- `settings`: `id` (`'app'`) — `nextTemplateId`, `templateQueue`, `hasCustomQueue`, `planStartDateKey`, `planCalibrationVersion`, `soundEnabled`, `soundVolume`, `workoutsSinceBackup`, `installHintDismissed`, `creatineStartDate`, `trainingWeekdays`, `weeklyOverride`, `postponedDates`, `forcedTrainingDates`.

**Migrationsverhalten beim Start (`ensureSeeded()`):**
- Aktualisiert Metadaten von `SEED_EXERCISES`, behält aber das gespeicherte `setup` des Nutzers.
- Führt bei `planCalibrationVersion < 2` ein nicht-destruktives Upgrade der Satz-/Wdh.-/Pausenvorgaben durch und erhält dauerhafte Übungstausche.
- Fordert `navigator.storage.persist()` an, um Datenverlust durch Browser-Eviction zu reduzieren.

## 4. Wichtige Abhängigkeiten & Kopplungen
- `App.tsx` abonniert alle Tabellen live über `useLiveQuery` und reicht `exercisesMap`, `userBodyweightKg` sowie Handler weiter.
- `engine/progression.ts` ist Basis für `standards.ts`, `workoutActions.ts` und `ActiveWorkoutView.tsx`.
- `engine/schedule.ts` steuert `HomeView.tsx` und `workoutActions.ts` (`advanceQueueAfterCompletion`).
- `ModalSheet` & `NumberPadSheet` nutzen `createPortal(..., document.body)` zur Vermeidung von Stacking-Context-Konflikten mit `FloatingRestTimer` (`z-40`).
- **Design- & UX-Labore:**
  - `StoneAppBackground.tsx` liegt vollflächig hinter dem App-Scroll-Container. Das integrierte Design-Labor wurde entfernt.
  - `ux-lab/` ist eine komplett separate Vite-Anwendung (`ux-lab/vite.config.ts`, Ausgabe `dist-ux/`) mit eigenem lokalem Simulations-State ohne Verbindung zu `training-partner-db`.

## 5. Externe Schnittstellen / APIs
- **Keine Backend-API / keine Cloud-Datenbank.** 100 % lokal offline-fähig.
- Browser-APIs: IndexedDB (`Dexie`), Web Audio API (`AudioContext`), Screen Wake Lock API, Service Worker (Workbox), Web Share API (`navigator.share` mit Download-Fallback für JSON-Backups).

## 6. Technische Besonderheiten & bekannte Einschränkungen
- **iOS WebKit Audio:** Nach Sperren/App-Wechsel kann `AudioContext.state` auf `'interrupted'` stehen → `hardware.ts` bindet Resume-Listener und nutzt `await ctx.resume()`. Hintergrund-Ton bei Instagram/Sperrbildschirm ist in einer iOS-PWA **prinzipiell nicht möglich**.
- **iOS Stummmodus:** Web-Audio-Töne werden bei aktiviertem Stummmodus (Glocke) systemseitig unterdrückt.
- **Zeitzonen-Sicherheit:** Alle Datumsvergleiche in der App nutzen `toLocalDateKey` (lokale Zeit).
- **Wochenziel / Historie:** `ProgressView` nutzt `calculateWeeklyMuscleVolume` (`recomp.ts`) mit hart kodierten `targetSets` je Muskel-Bucket (`chest: 11`, `back: 12`, `shoulders: 13`, `arms: 12`, `legs_glutes: 20`, `calves_abs: 12`). Wenn `reverse_pec_deck` für den Hauptnutzer ersetzt oder ausgeblendet wird, muss `shoulders.targetSets` geprüft werden.
- **Ein-Personen-Annahmen im Code (relevant für späteres Multi-User):** Es gibt genau ein Settings-Objekt (`id: 'app'`), einen fest geseedeten Plan (`seedPlanV2.ts`) mit Studio-/Geräteannahmen (Top Sports Leinfelden, Technogym), eine auf 80 kg Körpergewicht kalibrierte Kraftskala (`standards.ts`, mit Gewichtsskalierung) und keine Konten oder Synchronisation. Das ist Ist-Stand, kein beschlossener Umbau.

### Supplement-Routine und Level-up-Hinweise

Die tägliche Supplement-Routine wird gerätebezogen lokal gespeichert. Jeder Eintrag besitzt eine stabile Notification-ID im Bereich 21000–29999, eine lokale Uhrzeit und den letzten lokalen Einnahmetag. Änderungen planen ausschließlich Notifications aus diesem Bereich neu. Das tägliche Abhaken wird am lokalen Tageswechsel zurückgesetzt; der Satzpausen-Notification-ID bleibt reserviert.

Level-up-Hinweise entstehen ausschließlich nach einem echten Workout mit einem Anstieg des berechneten Kraftlevels. Der gespeicherte Hinweis enthält die Herkunft `workout`, den Zielstatus und einen Zeitstempel. Das Dashboard validiert den Hinweis zusätzlich gegen den aktuellen Status, die Entwickler-Vorschau schreibt keinerlei Achievement-Hinweise.

### Trainings-Erinnerungen

Gerätebezogene, opt-in lokale Erinnerung mit Standardzeit 10:00. Der App-weite Hook verwendet denselben Wochenplaner wie der Trainingsbereich mit echten Logs und Einstellungen, unabhängig von der Vorschau. Konkrete geplante Tage der aktuellen und folgenden Kalenderwoche werden als einmalige Notifications mit datumsstabilen IDs im separaten Bereich 3000000–3999999 geplant. Der Einheitenname wird je Datum zusätzlich mit dem bis dahin bekannten Trainingsstand berechnet, um bei verpassten Einheiten und geschlossen gehaltener App die geplante Queue abzubilden. Änderungen der Einheiten, des Wochenplans, der Logs, ein laufendes Workout, Tageswechsel und App-Resume stoßen die serielle Differenz-Reconciliation an. Überholte Notifications werden entfernt, unveränderte bleiben bestehen. Ein lokales Ledger verhindert nach Ablauf der geplanten Erinnerung erneute Erinnerungen desselben Tages, auch bei späterer Änderung der Uhrzeit. Es gibt keine periodischen Benachrichtigungen an Wochentagen und keine Änderung bestehender Notification-Entitlements.

### Gewichtseinheiten, Share-Cards und Onboarding-Import

`weightUnit` ist eine Anzeige- und Eingabepräferenz in `AppSettings` mit Standard `kg`. `weightUnits.ts` trennt lokale Zahlenformatierung und lbs-Umrechnung von der kanonischen Speicherung in kg. Keypad-Eingaben und praktische lbs-Schrittweiten werden vor dem Speichern zurückgerechnet; ein unverändertes Eingabefeld gibt den ursprünglichen kg-Wert zurück.

`shareCards.ts` rendert einen temporären Muskelatlas mit den tatsächlichen Trainings- oder Fortschrittsdaten in ein explizites WebGL-Render-Target. Die RGBA-Pixel werden zeilenweise in eine 2D-Canvas übernommen, auf sichtbare Geometrie geprüft und als PNG in 1080 × 1920 oder 1080 × 1350 exportiert. Web Share, das native iOS-Plugin `ShareCardPlugin` und der Web-Download bilden die Exportpfade.

Der Onboarding-CSV-Import nutzt `parseWorkoutCsv` und `buildImportPayload` gemeinsam mit der bestehenden Plan-Importlogik. Erst bei Bestätigung der Vorschau werden die Daten und Übungszuordnungen atomar in Dexie geschrieben.

### Production-Hardening und lokale iOS-Sicherungen

`initializeAppData` prüft vor dem Seeding und Onboarding einen nativen Snapshot, sofern noch keine Trainings, Körperwerte, aktiven Workouts oder abgeschlossenen Profile vorliegen. `LocalBackupPlugin` schreibt `training-auto-backup.json` seriell und atomar ins geschützte Documents-Verzeichnis; dieses ist für das reguläre iOS-Gerätebackup vorgesehen. Dexie-LiveQuery beobachtet konsistente Transaktionen und sichert Änderungen an Workouts, Plan, Körperwerten und Einstellungen. Ein fehlerhaft gelesener Snapshot wird in dieser Sitzung nicht überschrieben.

Supplement-Routine und Trainings-Erinnerungen liegen in `AppSettings`; die Presence der Felder markiert die einmalige Migration aus localStorage. Der alte Schlüssel wird erst nach Commit entfernt. Beide Felder sind Bestandteil des v2-Backups; ältere Backups ohne diese Felder erhalten vorhandene Konfigurationen. Das zustellungsbezogene Training-Reminder-Ledger bleibt gerätebezogen lokal.

`CLOUD_ACCOUNT_UI_ENABLED = false` deaktiviert Kontooberfläche und Supabase-Client für v1.0. `npm run ios:sync` baut mit der Sandbox, `npm run ios:release` ohne Sandbox. Die Privacy-Manifeste der Haupt-App und Widget-Extension sind Xcode-Bundle-Ressourcen. `AVAudioSession` nutzt `.ambient` und `.mixWithOthers`. Kalenderwochen werden über lokale Datumsgrenzen berechnet; die Atlas-Schleife pausiert bei unsichtbarem Dokument und der Live-Activity-Hook liest beim Wiederkehren den aktuellen Workoutstatus aus Dexie.

### Tastatur und lokale Health-Fusion

`KeyboardUX` nutzt auf iOS Capacitor Keyboard mit deaktiviertem WebView-Resize und gesperrtem äußerem Scrollen. Der aktive Scrollbereich erhält den Inset `--kb-height`. Der numerische Abschlussbutton gehört nur zur Systemtastatur. Eigene NumberPads bleiben eigenständig.

`HealthWeightPlugin` setzt ein HealthKit-fähiges Provisioning voraus. Nach expliziter Verbindung liest `WeightProvider` beim Start und bei Rückkehr Körpergewicht in den separaten, vom Backup ausgeschlossenen SQLite-Cache. Manuelle Werte bleiben in `bodyMetrics`, ältere Einträge ohne Quelle gelten als manuell. Bei Schreibfreigabe verwendet HealthKit eine Sync-ID pro Profil und Tag mit fortlaufender Zeitversion. Eigene Samples werden beim Lesen ignoriert. Ernährung und Schlaf bleiben Vorschaufunktionen.

`HealthFusionCard` verarbeitet höchstens 28 lokale Kalendertage. Die Ernährungsdurchschnitte basieren auf abgeschlossenen Tagen, Schlaf auf aufgezeichneten Nächten und Gewichtsänderungen auf zwei vergangenen Sieben-Tage-Fenstern. Fehlende Werte werden ausgelassen. Gesundheitsdaten und lokale Körperwerte werden nach Datum zusammengeführt, manuelles Gewicht hat am selben Tag Vorrang. Ansonsten gilt die jüngste Messung. Die Gewichtsinterpretation benötigt jeweils zwei erfasste Tage pro Woche.

Die Coaching-Regeln sind priorisierte Heuristiken. Ernährung und Schlaf benötigen für wiederholte Trends mindestens drei Tageswerte; Krafttrends vergleichen die Medianänderung der besten e1RM-Werte derselben Übungen zwischen zwei Wochen. Die 2-%-Toleranz grenzt kleine Schwankungen ab, hohe Anstrengung entspricht mindestens fünf Arbeitssätzen und 35 % `limit`. Ein Energiebudget-Hinweis benötigt fallende Kraft, schnellen Gewichtsverlust und ≥45 Sätze oder ≥35 Sätze mit ≥90 Cardio-Minuten. Der Kreatin-Hinweis benötigt getrennte Umfangsmessungen und eine Gewichtsbasis vor dem Beginn. Die Vorlagen-Szenarien liegen separat in `healthPreview.ts`, sind vollständig flüchtig und werden nur mit aktivierter Sandbox dynamisch geladen.

### Satztypen, Übungstausch und Geräteeinstellungen

Aktive und protokollierte Sätze nutzen `setType` (Standard `normal`), numerisches `rir` von 0 bis 4 oder `null` und separates `feedback`. `setDetails.ts` liest auch qualitative Altwerte in `rir` und das alte `isWarmup`. Die automatisch vorgeschlagenen Aufwärmsätze werden beim Abhaken als Momentaufnahme in `checkedWarmups` gespeichert. Der Verlauf und der OMUS-CSV-Export enthalten alle Sätze. Für Auswertungen filtern `isWorking` und `workingEntry` die Aufwärmsätze heraus. Drop und Failure zählen als Arbeitssätze.

Beim Tausch bewahrt `swapRemaining` abgeschlossene Sätze unter einer eigenen Slot-ID. Die Ersatzübung behält die ursprüngliche Plan-Slot-ID. `saveExerciseSetup` schreibt Notizen, Geräteeinstellungen und das je Einheit gewählte Leergewicht atomar in Übung und Profilpräferenz. Der v2-Export berücksichtigt auch ältere Änderungen direkt an Übungen. Beim Import vor dem ersten Seeding wendet `seedDatabase` die wiederhergestellten Präferenzen auf den Katalog an.

`plates.ts` rechnet mit symmetrischen Standardscheibenpaaren in kg oder lbs ohne Inventarlimit. Bei gleichem Abstand wird die niedrigere Last vorgeschlagen.

### Kalibrierung, Progression und Navigation

- `persistCalibration` sichert das Körpermodell vor dem CSV-Einstieg unabhängig vom Plan und synchronisiert die profilbezogene Atlas-Präferenz. Die Vorschau schreibt keine Kalibrierung.
- Die Progression bevorzugt reguläre Arbeitssätze vor reduzierten Tagen. Kurzhanteln folgen bis 10 kg dem 1-kg-Raster und danach dem 2-kg-Raster.
- `TabMemory` hält nur Auswahlwerte und Scrollpositionen pro aktivem Profil im RAM. Ein gezielter Übungssprung hat Vorrang. Beim Tabwechsel wird der Atlas ausgehängt. Nur explizite Zurück-Buttons mit `data-edge-back` aktivieren die iOS-Randgeste außerhalb von Dialogen.

### Lokale Plan-Empfehlung

Onboarding und Plan-Finder verwenden dieselbe reine Evaluierung in `src/components/onboarding/onboardingEngine.ts`. Die zehn kuratierten Vorlagen bleiben als feste Basis erhalten, wenn Ort, Frequenz und Ziel passen. Bereits vorhandene Slots werden bei Bedarf über Equipment-kompatible Bewegungsalternativen angepasst und mit dem bestehenden Zeitmodell auf die gewählte Dauer gekürzt. Fehlende Einzelgeräte werden automatisch ersetzt, freie Vorlagenwahl und explizite Übungstausche bleiben möglich.

`coachPlan.ts` schließt die übrigen Kombinationen mit fest definierten Splits für zwei bis sechs Einheiten, priorisierten Bewegungsmustern und rotationsfähigen Rankings. Die Auswahl berücksichtigt Equipment-Anforderungen pro Übung, bereits verwendete Übungen, direkt aufeinanderfolgende axiale Belastung und die Unter-/Oberkörper-Priorität. Satzumfang, Wiederholungen und Pausen hängen von Erfahrung, Ziel, Belastung und Zeitbudget ab. Die Engine liefert zusätzlich bis zu zwei nach Ort, Ziel und Frequenz bewertete kuratierte Alternativen. Diese können im selben Plan-Finder mit weiterhin gültigen Equipment-Angaben übernommen werden.

Für Zuhause werden Kurzhanteln, Bänder, Bank, Klimmzugstange, Langhantel und Rack unabhängig erfasst. Im Studio gibt es Ausstattungsgruppen und den bestehenden Geräte-Opt-out. Körpergewichtstraining ist immer verfügbar; ohne geeignete Zugmöglichkeit sind Rückenübungen unbeladen. Bandübungen erfassen im bestehenden Gewichtsmodell den nominalen Herstellerwiderstand. Übernommene Coach-Pläne speichern `sourceTemplateKey: 'coach'`, die bestehenden Vorlagen behalten ihre Quellschlüssel. Die Matrix prüft die Kombinationen aller Ausstattungsgruppen mit Frequenz, Ziel, Erfahrung und Dauer sowie Einzelgeräte-Opt-outs und die Übernahme alternativer Vorlagen.


### iPhone-Polish: Boot, Atlas, Mitteilungen und Abschluss

- Der Datenschutz-Gate lädt nur den statisch importierten Onboarding-Code und den Renderer-Chunk vor. Die eigentliche Dateninitialisierung bleibt hinter der Einwilligung. Die Einwilligungsansicht bleibt bis zur Bereitschaft des nächsten Screens sichtbar und blendet dann aus. Statische Entwürfe werden vorab erstellt.
- `singleModelCache.ts` besitzt genau eine dekodierte Atlas-Geometrie. Ein Modellwechsel bricht ausstehende Requests ab, löst die bisherigen Szenenreferenzen und gibt die alte Geometrie frei. Reveal, Progress und Share-Export leihen dieselbe Geometrie, ihre WebGL-Kontexte und Materialien werden separat freigegeben. Der Progress-Tab erhält die bereits geladene Körperform aus App; Preview-Overrides verwenden dieselbe Auflösung. Der Reveal-Canvas wird auf Screen 0 unsichtbar vorbereitet, inklusive Shader-Kompilierung und echtem Render. Erst bei Aktivierung und erfolgreichem Frame erfolgt die Einblendung, bei reduzierter Bewegung statisch.
- Die globale Dauer-Schätzung berücksichtigt allgemeines Aufwärmen, Ramp-up-Sätze, Arbeitssätze inklusive unilateraler und zeitbasierter Übungen, vollständige Satzpausen und Gerätewechsel mit einem kleinen Puffer. Der Plan-Finder verwendet dasselbe Modell beim Trimmen der Einheiten.
- Ein einmaliger gerätebezogener Mitteilungs-Soft-Ask erscheint auf dem Training-Home. Die erste Pausenphase bietet nach „Später“ eine einmalige kontextuelle Option. Scheduling prüft nur Berechtigungen. Die explizite Aktion fordert die iOS-Berechtigung an; bei Ablehnung führt die Einstellungszeile zur nativen Mitteilungseinstellung.
- `RestTimerCompletionTracker` verarbeitet jede Timer-Instanz mit absoluter Endzeit einmalig. Die App erfasst UIKit-Aktivierung und `visibilitychange`. Der Ton/Haptikpfad bestätigt den nativen Vordergrund zur Ablaufzeit; ein abgelaufener Timer beim Resume endet still. Die einheitliche lokale Notification-ID bleibt reserviert; Scheduling und Cancellation sind serialisiert.
- Der Onboarding-Lifecycle hält echte Initial- und Import-Sitzungen bis zum erfolgreichen Handoff offen. Reguläre Abschlüsse setzen Training und seine Scrollposition auf den Start zurück; Preview-Abschlüsse bleiben in der vorherigen Ansicht.

### OMUS Pro und nativer Start (Release 3E)

- `OMUSStoreKit` steht als lokales Capacitor-Plugin in `ios/App/App/StoreKitPlugin.swift` zur Verfügung. Produkt-IDs sind `com.nahommmicael.training.pro.monthly` und `com.nahommmicael.training.pro.yearly` (eine Abo-Gruppe). StoreKit liefert Preise, Perioden und berechtigte Einstiegsangebote. Verifizierte Transaktionen werden abgeschlossen; `Transaction.updates` aktualisiert Entitlements auch bei ausstehenden Käufen, Verlängerungen und Familienfreigabe.
- `src/engine/storekit/` enthält den zentralen React-Provider, die sichere Web-Fallback-Bridge und das Zustandsmodell. Der Offline-Cache speichert ausschließlich den zuletzt verifizierten Status mit bekanntem Zugangsende. Widerruf, Ablauf und Wiederherstellung ändern den Zugriff, ohne Trainingsdaten zu ändern. Pro und Testabo öffnen Training, Pläne, Analysen, Share-Studio und Symbolwechsel. Der Lesemodus erlaubt Historie inklusive Löschen, Exporte, Einstellungen und Abo-Wiederherstellung. Nach dem Onboarding folgen Planübersicht und Aboauswahl. Nur StoreKit-berechtigte Nutzer sehen die Testwoche. Bei Mitteilungsfreigabe plant OMUS eine lokale Erinnerung zwei Tage vor dem verifizierten Testende. Der Debug-Override in Einstellungen ist nur mit DEV oder aktivierter Preview-Sandbox verfügbar.
- Lokal testen: `npm run ios:sync` und in Xcode **Product → Scheme → Edit Scheme → Run → Options → StoreKit Configuration → OMUS.storekit** auswählen. Die Beispielpreise in der Testkonfiguration dienen ausschließlich lokalen Tests. Für App Store Connect dieselben Produkt-IDs, einen Abo-Gruppeneintrag, Preise, Produktlokalisierungen und Review-Metadaten anlegen.
- Vor der Einreichung die Angaben des Verantwortlichen in `src/config/legal.ts` vervollständigen und die öffentlichen HTTPS-URLs für Datenschutz, Impressum und Support als `VITE_OMUS_PRIVACY_URL`, `VITE_OMUS_IMPRINT_URL`, `VITE_OMUS_SUPPORT_URL` beim Release-Build setzen. Optional `VITE_OMUS_TERMS_URL` für eigene Nutzungsbedingungen, andernfalls Apple Standard EULA. Ohne diese Angaben bleibt Abschluss im Release-Build deaktiviert, Wiederherstellung ist weiterhin möglich.
- Die Farbwahl ändert das App-Symbol nie direkt. Nur beim ersten Onboarding merkt „Weiter“ nach Opt-in den Symbolwechsel vor. Nach dem Reveal und 300 ms auf der sichtbaren Planauswahl wird er einmal pro Durchlauf ausgeführt. Später erfolgt die Anpassung über die Pro-geschützte Symbolauswahl. Der Testzeitraum im Status nutzt die native Prüfung von `trialReminderDate` und ist rein informativ.
- Der native LaunchScreen und WebView starten mit `#080808`. `OMUSLaunch` entfernt die schwarze Abdeckung nach dem ersten React-Frame. Beim Kaltstart blendet die Wortmarke mit Theme-Licht nach rund einer Sekunde aus. Bei reduzierter Bewegung entfällt die Inszenierung. Ein globaler ErrorBoundary bietet einen Neustart. Das Haupt-App-Privacy-Manifest enthält UserDefaults (CA92.1), App-Container-Dateizeitstempel (C617.1) und die Systemlaufzeit für Haptik-Dauern (35F9.1). HealthKit-Zugriffstexte sind als DE/EN-Bundle-Ressourcen lokalisiert.

- Das primäre AppIcon ist Graphit. AppIconBlau, AppIconBeige und AppIconRose werden über den Asset-Katalog eingebunden. Nur ein Tap in den Einstellungen ruft das native Plugin OMUSAppIcon auf.

### Release 3D

- Kraftstufen werden bei der Anzeige aus bestehenden Logs berechnet. Die vier e1RM-Grenzen nutzen bei Langhantelübungen die Faktoren 1 / 1,08 / 1,14 / 1,23 und bei anderen externen Lasten 1 / 1,03 / 1,04 / 1,18. Assistierte, körpergewichtsbasierte und zeitbasierte Übungen behalten ihre Grenzen. Das Material entspricht weiterhin Basalt, Jade, Bronze, Silber und Gold.
- Die getrennte Referenzanzeige interpoliert zwischen relativen Strength-Level-Ankern (5., 20., 50., 80., 95. Perzentil) für Bankdrücken, Kniebeugen und Kreuzheben. Sie setzt ein erfasstes Körpergewicht und eine passende Vergleichsgruppe voraus. Quellen unter https://strengthlevel.com/strength-standards/bench-press/kg, https://strengthlevel.com/strength-standards/squat/kg und https://strengthlevel.com/strength-standards/deadlift/kg.
- Die Historie nutzt für Wischgeste und Detailansicht dieselbe bestätigte Löschung. Die vollständige lokale Löschung startet nach Bestätigung in einem frischen Dokument vor der Dateninitialisierung. Der Löschmarker bleibt für einen erneuten Versuch erhalten, bis SQLite, Health-Cache, automatische Sicherung und lokale Tabellen bereinigt sind.
- Die Paywall nutzt denselben temporären Override wie die Entwickler-Sandbox. Für den Release die bestehende Konfiguration mit VITE_ENABLE_SANDBOX=false verwenden.

### Arbeitssätze, Progression und Atlas-Details
Die allgemeine Übungshistorie bleibt Grundlage für PRs und Verlauf. Für Tagesziele, Trainingsstart, Tausch und Ghost-Pacer wählt `exerciseHistory.ts` aus der profilbezogenen Historie eine Vergleichsgruppe. Die Planrevision, Reihenfolge und Pausenzeit sind keine Ausschlusskriterien.

1. Gleiche Übung, gleicher Plan, Trainingstag und Slot.
2. Gleicher Trainingstag nach Slotänderung.
3. Anderer Tag oder Plan mit passendem Zielbereich.
4. Ältere Daten ohne vollständigen Kontext, zuerst vom selben Tag. Mindestens ein tatsächlicher Arbeitssatz muss im heutigen Bereich liegen. Fremde oder importierte Altdaten dienen nur zur Lastorientierung.
5. Ohne Treffer greift die Startkalibrierung bzw. die bekannte Tauschschätzung.

Bekannte Unterschiede bei Gerätevariante, Lastart oder Zeitmessung schließen einen Vergleich aus. Unbekannte Altgeräte kommen nur für Standard infrage. Als OMUS-Regel müssen sich mindestens die Hälfte der ganzzahligen Zielwerte des breiteren Bereichs überschneiden. Innerhalb der besten Gruppe haben reguläre Einheiten Vorrang, danach zählt die neueste. Express, wenig Schlaf und Wiedereinstieg liefern allein keine Laststeigerung. Für Plateaus zählen vollständige reguläre Übungen im selben Kontext, höchstens einmal pro Training.

Das Satzsoll wird pro Übung geprüft, unabhängig von `isPartial`. Maßgeblich ist das höhere Soll aus damaliger Verordnung und heutigem Normalplan. Warm-ups zählen nie. Bei gemischten Lasten wird die häufigste bestätigt, bei Gleichstand die letzte. Für einheitliche Lasten gilt Double-Progression mit erstem Satz am oberen Ziel und weiteren Sätzen mindestens am unteren Ziel. Assistenz sinkt erst nach Erreichen des oberen Ziels in allen erforderlichen Sätzen. Bei mehr als 15 % Zuwachs der effektiven Last verlangt OMUS zwei zusätzliche Wiederholungen, live wird eine Wiederholung ergänzt. Zeitbasierte Übungen verwenden Sekunden.

**Lokale Daten.** Optionale Felder im bestehenden Dexie-/Backup-v2-Format. Aktive Übungen speichern `planSlotId`, `nominalTargetSets`, `plannedWorkSets` und den Lastkontext. Beim Tausch bleiben ursprünglicher Slot und Soll in beiden Teilen erhalten. Im Log stehen `slotId`, `minReps`, `maxReps`, `plannedWorkSets`, `variantId`, `weightUnit` und `isTimeBased`. `manuallyEdited` schützt aktive Satzwerte. Das Setup enthält die letzte Geräteauswahl, `variants` und `savedSettings` für die anderen Varianten. `stepKgOverride` enthält den eigenen Schritt, null setzt den Katalogstandard, fehlend erhält den lokalen Wert. CSV und Altlogs werden nicht rückwirkend ergänzt. Die Last bleibt in kg gespeichert.

Das Muskel-Detail-Sheet hält Tab und Navigationsleiste beim Wechsel innerhalb eines Nachbarclusters gemountet. Der Inhalt blendet für 165 ms über. Bei reduzierter Bewegung erfolgt der Wechsel direkt.

### Progressionsstrategien, RIR & %1RM
`evaluateExerciseProgression` in `src/engine/progression.ts` ist der gemeinsame Einstieg für Trainingsstart (`startWorkoutFromTemplate`), aktive Einheit (`ActiveWorkoutView`), Übungstausch, Gerätevariantenwechsel und Tagesziele (`getTodayTargetsInReach`).

- **Vier Strategien:** `double` (Standard, Legacy-Fallback), `linear_load` (Steigerung wenn alle geplanten Arbeitssätze `minReps` treffen; kontrollierte Reduktion nach deutlichem oder zweimaligem Verfehlen), `linear_reps` (baut alle Arbeitssätze bis `maxReps` aus; bei reinem Körpergewicht weiter Wdh.-Ausbau) und `percent_1rm` (nur für externe Lasten `total` / `per_hand`, nicht zeitbasiert; sonst deterministischer Fallback auf `double`).
- **Mathematik & Quellen:** 1RM-Schätzung über Epley (1985) mit optionaler RIR-Erweiterung nach Helms & Zourdos (2016), gekappt bei 12 effektiven Wdh. für `%1RM`-Ableitungen (NSCA-Validitätsgrenze). Ohne expliziten Prozentsatz gilt `%1RM = 100 / (1 + (minReps + targetRir) / 30)` (geklemmt auf 55–95 %). Unsichere Schätzungen (>12 Wdh., fehlendes RIR bei hohen Wdh. oder reduzierte/importierte Referenz) werden gekennzeichnet und Sprünge über 15 % effektiver Last gedeckelt.
- **Trennung von Ziel, Strategie, Satztyp & Tagesform:** Angehängte Dropsätze (`isPrimaryWorking`) lösen kein `mixed` mehr aus. Optionale numerische RIR-Werte verfeinern Entscheidungen (`rir_hard`, `rir_easy`), fehlende RIR-Werte blockieren nie; `targetRir: 0` erlaubt geplante `failure`-Sätze. Reduzierte Tagesmodi (`low_sleep`, `express`) drosseln anstehende Laststeigerungen auf die letzte reguläre Last (`reduced_today`).
- **Konsistente Plateau-Semantik:** `evaluateExercisePlateau` gilt einheitlich für aktives Training, Coach-Impuls (`insights.ts`), Dashboard (`dashboardData.ts`) und Kraft-Detail (`ProgressView.tsx`). Gezählt werden aufeinanderfolgende vollständige reguläre Einheiten im selben Kontext; ein RIR-Anstieg (`>= 0,5`) bei gleicher Last und Wdh. bricht den Lauf ab, ein bewusst festes `reference1RmKg` (`fixedReference1Rm`) erzeugt kein falsches Leistungsplateau.
- **Lokale Daten (abwärtskompatibel, kein Schema-Bump):** Optional `progressionDefaults` auf `TrainingPlan`, `progression` auf `TemplateSlot` und `ActiveExerciseState` (ohne Übernahme von `reference1RmKg` beim Übungstausch), sowie `progressionStrategy`, `targetRir`, `fixedReference1Rm` auf `LoggedExerciseEntry`. Alle Felder sind Teil des v2-Backups; ältere Backups und Logs fallen auf `double` zurück.

### Übungstausch & Geräte-besetzt-Logik (`src/engine/exerciseSwap.ts`)
- **Kein Schema-Bump:** Nutzt bestehendes `TemplateSlot.alternativeExerciseIds`, `LocalProfile.excludedExerciseIds`, `LocalProfile.excludedMovements`, `ExercisePreference.excluded` sowie `ActiveExerciseState.planSlotId` und `swapEstimateKg`. Vollständig v2-Backup- und Alt-Daten-kompatibel.
- **Empfehlungs-Ranking:** `getSwapRecommendations` priorisiert persönlich gespeicherte Plan-Alternativen in gespeicherter Reihenfolge und ergänzt bis zu 5 Vorschläge aus `beginnerAlternatives`, `homeExerciseAlternatives`, gleichem Bewegungsmuster (`movementPattern` / `family`) und gleicher primärer Muskelgruppe — gewichtet nach bestätigten Geräteoptionen (Plan, Logs, gespeichertes Setup), eigener Leistungshistorie und Ermüdungsklasse. Bei Home-Plänen werden unbestätigte Studio-Maschinen/Kabelzüge nicht automatisch vorgeschlagen; fehlende Bestätigung wird ehrlich als `equipmentConfidence: 'unknown'` gekennzeichnet.
- **Ausschlüsse & Transparenz:** Archivierte Übungen sowie Ausschlüsse aus Profil und `ExercisePreference` werden sowohl aus Empfehlungen als auch aus der manuellen Suche (`searchSwapExercises`) gefiltert. `describeBiomechanicalDifferences` meldet bis zu zwei relevante Unterschiede (Geräteart/Freiheit, einseitig/beidseitig, Verbund/Isolation, axiale Last, zeitbasiert/assistiert).
- **Satz- & Historientrennung:** `swapRemaining` bewahrt abgehakte Sätze unter eigener `:done:`-Slot-ID bei der ursprünglichen Übung; die Ersatzübung nutzt eigene Historie oder eine konservative Schätzung (`estimateSwapWeightKg`). Einmaliger Tausch verändert die Vorlage nicht; dauerhafter Tausch bereinigt `alternativeExerciseIds` via `sanitizeSlotAlternatives` und hält die bisherige Hauptübung als Alternative vor.

### Persönliches Zeitmodell & Trainingszeitbudget (`src/engine/timeBudget.ts`)
- **Gemeinsames Zeitmodell:** `estimateWorkoutMinutes` (`workoutActions.ts`) und `computeResolvedStrengthMinutes` (`timeBudget.ts`) teilen dieselbe Basisformel für Warm-ups, Arbeitssätze (inkl. unilateral +40 % und zeitbasiert), Pausen, Supersets, Wechsel und Cardio. `estimatePersonalWorkoutDuration` skaliert ausschließlich den Kraftanteil mit dem persönlichen Tempofaktor und addiert exakte Cardio-Minuten unverändert.
- **Robuste persönliche Kalibrierung (`calibratePersonalPace`):** Lernt nur aus vergleichbaren Kraft-Einheiten der letzten 180 Tage (≥ 4 gültige Arbeitssätze, ≥ 65 % Abschlussquote, 5–180 Min. Gesamtdauer, ohne `cardio_standalone`). Unterbrochene Sessions (`pauseGapSec > 35 %` oder > 25 Min.) und Ausreißer (Verhältnis < 0,55 oder > 1,85) werden verworfen; verbleibende Werte werden winsorisiert, zeitlich gewichtet (Halbwertszeit 45 Tage, Bonus für gleiche Vorlage/Modus/Zeitdaten) und über gewichteten Median + Empirical-Bayes-Shrinkage (`k = 4`, max. 85 % Eigengewicht, Klemmung `0,72–1,40`) geblendet. Unter 3 gültigen Einheiten bleibt es unverändert beim Richtwert (`1,0`); die Ausgabe zeigt immer einen plausiblen Zeitbereich (`minMinutes–maxMinutes`).
- **Minimale lokale Zeitdaten (kein Schema-Bump):** Neue `WorkoutLog`-Einträge speichern optional `timing?: WorkoutTimingSummary` (`baselineStrengthMinutes`, `pauseGapSec`, `activeStrengthSec`, `medianSetIntervalSec`, `countedSetIntervals`, `budgetMinutes`), abgeleitet aus `startedAt`, `finishedAt`, `ActiveSet.completedAt` und Cardio-Dauern; ältere Logs bleiben ohne `timing` unverändert. `ActiveWorkout` trägt optional `timeBudget` und `ActiveExerciseState.restCompressed`. Alle Felder sind Teil von Backup v2.
- **Einmaliges Zeitbudget & Restdauer:** `solveTimeBudgetPlan` schützt Nutzerprioritäten und sinnvolle Pausen (Verbund ≥ 90 s, Isolation ≥ 60 s im Normal-/Tagesform-Modus), kürzt erst spätere Warm-ups, schlägt nur nicht-überlappende/nicht-doppelt-axiale Supersätze vor, strafft Isolationen vor Grundübungen und meldet zeitliche Zielkonflikte mit 1-Tap-Alternativen — ohne die Vorlage im Plan zu verändern. Ungekürzte Hauptübungen mit sinnvoller Pause zählen im Normal-Modus regulär für die Progression; stark pausengekürzte Übungen werden je Eintrag über `sessionMode: 'express'` abgesichert. `estimateActiveRemainingDuration` und `applyInWorkoutAdjustment` passen ausschließlich offene Sätze/Übungen/Cardio an und verändern niemals bereits abgehakte Sätze oder Warm-ups.

### Optionale Trainingsblöcke, Phasen & Erholungszyklen (`src/engine/trainingBlock.ts`, `src/db/blockActions.ts`)
- **Session-basierter Mehrwochen-Rahmen ohne zweiten Kalender:** Ein optionaler `TrainingBlock` auf `TrainingPlan` (`activeBlock` + `blockHistory`) bündelt ein gewähltes Ziel (`hypertrophy`, `priority_focus`, `strength`, `consistency`), bis zu zwei Muskelprioritäten (`BlockMuscleFocus`), eine Phasenstruktur (`steady` oder `accumulate_intensify`), eine Erholungsrichtlinie (`on_demand`, `planned_end`, `none`) und eine Zielanzahl an Arbeitseinheiten (`targetSessions`). Da der Fortschritt absolvierte Kraft-Einheiten zählt, strecken verschobene Termine, ausgelassene Wochentage (`schedule.ts`) oder ungeplante Pausen den Kalenderzeitraum flexibel ohne verlorene Einheiten.
- **Sportwissenschaftliche Regelbasis & Anti-Überkorrektur:**
  - *Fraktionales Wochenvolumen:* Primärmuskeln zählen `1,0×`, deduplizierte Sekundärfokus-Gruppen `0,5×`, skaliert auf rotierende Trainingsfolgen (`sessionsPerWeek / units.length`, nach Schoenfeld et al., 2017; Pelland et al., 2024/2025).
  - *Volumen-, Intensitäts- & Übungsanpassungen:* Konservative `+1 Satz`-Empfehlungen für Prioritätsmuskeln erfolgen nur unterhalb von 16 fraktionalen Wochen-Sätzen bei hoher Abschlussquote (≥ 85 %), niedriger Limit-Quote (< 30 %) und innerhalb eines optionalen `maxSessionMinutes`-Zeitlimits. Bei hohem Volumen + Limit-Stagnation wird `-1 Satz` vorgeschlagen, bei bestätigtem kontextuellem Plateau (`evaluateExercisePlateau` ≥ 3 reguläre Einheiten) ein opt-in Übungswechsel über `getSwapRecommendations` (Kassiano et al., 2022), bei dauerhaft sehr hoher RIR-Reserve (`Ø RIR ≥ 3,5`) ein Ziel-RIR-Fokus (Helms et al., 2016; Moesgaard et al., 2022; Plotkin et al., 2022).
  - *Schutzregeln:* Unter 3 regulären Einheiten (`collecting_data`), nach ungeplanter Trainingspause ≥ 10 Tage (`paused_break`) oder bei widersprüchlichen Signalen (hohe Limit-Quote bei gleichzeitig neuen PRs, `contradictory_hold`) erfolgt keine automatische Korrektur.
- **Kontrollierbare Erholungsphase (Deload) & Schutz der Arbeitsgewichte:** Deload-Vorschläge (Bell et al., 2023; Coleman et al., 2024) bieten immer Alternativen (1-Zyklus-Erholungsphase mit ~35 % weniger Sätzen, Ziel-RIR 3 und ~90 % Last via `deloadMode: true`; alternativ nur nächste Einheit im Modus `Wenig Schlaf` oder Ablehnen mit Zyklus-Cooldown). `isRegularStrengthSession` schließt `deloadMode`-Einträge aus der regulären Progressionsreferenz aus, sodass nach Ende oder Abbruch des Deloads sowohl das vorherige Satzvolumen (`preDeloadSnapshotId`) als auch die regulären Arbeitsgewichte sofort wieder greifen.
- **Rekonstruierbarkeit & Persistenz (kein Schema-Bump):** Jede bestätigte Block- oder Planänderung erhöht `plan.revision` und speichert einen unveränderlichen `BlockPlanSnapshot` (`units` + `progressionDefaults`); historische `WorkoutLog`-Einträge und laufende `ActiveWorkout`-Sessions werden niemals rückwirkend verändert. Neue Workouts speichern optional `blockId`, `blockPhase` und `deloadMode`. `sqliteStorage.ts` wendet Dexie-Keypath-Diffs (`setByKeyPath`/`delByKeyPath`) tiefenkorrekt an; Backup v1/v2, Planwechsel (`plan_switched`) und Profilwechsel (`switchActiveProfile`) erhalten alle Blockstände verlustfrei.

### Lokale Trainingsauswertung (`src/engine/trainingReview.ts`, `TrainingReviewCard.tsx`)
- **Reine lokale Berechnung (kein Schema-Bump, keine Cloud/KI):** `buildTrainingReview` verdichtet bestehende `workoutLogs`, `templates`, `exercises`, `settings`, `bodyMetrics` und `activePlan` (inkl. `activeBlock` / `blockHistory`) in wählbare lokale Vergleiche für `Woche` (lokale Kalenderwoche Mo–So vs. Vorwoche), `Monat` (lokaler Kalendermonat vs. Vormonat) und optional `Block` (Blockstand vs. Vor-Block oder Entwicklung innerhalb des Blocks). Alle Datumsgrenzen nutzen lokale Kalenderdaten (`toLocalDateKey` / `getMondayOfWeek`).
- **Kontextstrenge Vergleichbarkeit & Konsistenz:** Vergleicht ausschließlich reguläre Kraft-Einheiten (`isRegularStrengthSession`) mit gültigen Arbeitssätzen ohne Warm-ups (`workingEntry` / `isPrimaryWorking`) innerhalb derselben `exerciseId`, `variantId`, `weightUnit` und `isTimeBased`-Eigenschaft sowie mit kompatiblem Wdh.-Bereich (mind. 50 % Überlappung; importierte Altdaten konservativ über absolvierte Wdh. mit `legacy`-Kennzeichnung). Zeitbasierte Übungen vergleichen Haltedauern in Sekunden ohne e1RM. Assistierte Übungen werten geringere Hilfe als Fortschritt. Reduzierte Modi (`low_sleep`, `express`, `comeback`, `deload`) sowie Teil-Workouts werden getrennt erfasst und als Abweichungserklärung ausgewiesen.
- **Einheitliche Kennzahlen & epistemische Trennung:** Muskelvolumen nutzt exakt `summarize()` (`shared/atlas/data.ts`, `1,0×` primär + `0,5×` sekundär) sowie `computePlannedWeeklyFocusVolume` für Block-Prioritäten; Plateaus nutzen direkt `evaluateExercisePlateau` (`progression.ts`, ≥ 3 vollständige reguläre Einheiten im selben Kontext); PRs werden chronologisch neu aus den Logs abgeleitet. Jede Aussage trennt explizit zwischen Beobachtung, modellbasierter Schätzung (Epley-e1RM, fraktionales Volumen) und Handlungsvorschlag — ohne kausale Behauptungen über Muskelaufbau, Fettverlust oder Erholung. Ausgeblendete Körperwerte (`options.hidden`) bleiben vollständig ausgeschlossen.

### Phase 2 · Geplantes Atlas-Muskelvolumen (`src/engine/plannedMuscleVolume.ts`)
- **Eigene lokale Datenquelle:** `buildPlannedMuscleVolume` und `computePlannedVolume` leiten typisierte Slot-Beiträge mit Planrevision, Vorkommen, Slot-ID, gewählter Übungs-ID, Satzsoll und Gewichtung aus der aktuellen Planverordnung ab. Sie schreiben weder WorkoutLogs noch Plan- oder Blockstände. `atlasEntry`, `distinctSecondary` und `summarize` in `shared/atlas/data.ts` teilen die Regionszuordnung und das Modell mit Dashboard und Report. Der historische Report behält seinen Legacy-Fallback aus dem geloggten Hauptmuskel; die historische Heatmap und unbekannte Planübungen verwenden ausschließlich vorhandene Katalogzuordnungen. Archivierte, noch explizit im Plan referenzierte Übungen sind gekennzeichnet.
- **Zeitbasis:** Vollständige normalisierte Rotation, reguläre Woche (Rotation × reguläre Wochenfrequenz / Rotationslänge) und offene Kalendereinheiten (heute bis Sonntag, exakt aus `computeWeeklySchedule` inklusive Queue, Tageszuordnungen und Verschiebungen). Nur bei der regulären Woche wird rechnerisch skaliert; im aktuellen Deload gelten die bereits reduzierten Plan-Slots. Einseitige Arbeitssätze zählen wie im Log einmal, Warm-ups und Cardio fließen nicht in die Kraftsatzsumme ein. Die Block-Fokusgruppen werden separat über die bestehende Funktion `computePlannedWeeklyFocusVolume` abgeleitet; ihre Deduplizierung erfolgt je Fokusgruppe. Der Block-Report behält `sessionsPerCycle` als Frequenzanker zum Blockstart.
- **Darstellung:** `band()` färbt direkte geplante Arbeitssätze mit den bestehenden Wochenstufen. Fraktionale Werte sind Modellschätzungen. Bei Mittelwerten unter einem direkten Satz bleibt die Region im neutralen Band (<1). Ein ausdrücklich gewählter Alternativslot ersetzt die Hauptübung pro Vorkommen; fehlende Übungen bleiben als nicht zugeordnete Arbeitssätze erkennbar. Kein Schema-Bump und keine neuen Abhängigkeiten.
- **Navigation/Lifecycle:** Die gemeinsame Planvorschau in `PlannedMuscleVolumeView` verwendet dieselben `MuscleAtlas`-, `AtlasView`- und Renderer-Komponenten. Ein Wechsel aus Fortschritt hält dessen Ansicht gemountet, versteckt sie und pausiert synchron ihre Render-Schleife; beim Zurückgehen stellt die App den Scrollzustand wieder her. Die Detailansicht gibt ihren Renderer beim Verlassen frei.
