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
├── public/                    # favicon.svg, apple-touch-icon.png, pwa-192/512.png
├── index.html                 # iOS-PWA-Meta-Tags (black-translucent, viewport-fit=cover)
├── tailwind.config.js         # Farb- & Font-Tokens
├── vite.config.ts             # Vite + Workbox PWA-Konfiguration
└── src/
    ├── App.tsx                # Root, Tab-Routing, Scroll-Reset, Top-Safe-Area-Shield, MarbleAppBackground, ?lab=v3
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
        ├── plan/              # PlanAndDataView (Plan-Editor, Übungen, Audio, Backup, Lab-Link)
        ├── lab/               # DesignLabV3View (isoliert über ?lab=v3 oder Plan-Button)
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
  - `MarbleAppBackground.tsx` bleibt in `App.tsx` dauerhaft gemountet und wird während `ActiveWorkoutView` nur über `visibility` ausgeblendet, damit die Canvas-Marmortexturen beim Screen-Wechsel nicht neu gerendert werden.
  - `DesignLabV3View.tsx` (`?lab=v3`) liest Live-Daten read-only aus `App.tsx` und mutiert nichts in der DB.
  - `ux-lab/` ist eine komplett separate Vite-Anwendung (`ux-lab/vite.config.ts`, Ausgabe `dist-ux/`) mit eigenem lokalem Simulations-State ohne Verbindung zu `training-partner-db`.

## 5. Externe Schnittstellen / APIs
- **Keine Backend-API / keine Cloud-Datenbank.** 100 % lokal offline-fähig.
- Browser-APIs: IndexedDB (`Dexie`), Web Audio API (`AudioContext`), Screen Wake Lock API, Service Worker (Workbox), Web Share API (`navigator.share` mit Download-Fallback für JSON-Backups).

## 6. Technische Besonderheiten & bekannte Einschränkungen
- **iOS WebKit Audio:** Nach Sperren/App-Wechsel kann `AudioContext.state` auf `'interrupted'` stehen → `hardware.ts` bindet Resume-Listener und nutzt `await ctx.resume()`. Hintergrund-Ton bei Instagram/Sperrbildschirm ist in einer iOS-PWA **prinzipiell nicht möglich**.
- **iOS Stummmodus:** Web-Audio-Töne werden bei aktiviertem Stummmodus (Glocke) systemseitig unterdrückt.
- **SVG `backdrop-filter: url(#...)`:** Funktioniert nativ primär in Chromium-Engines; iOS Safari fällt sauber auf `-webkit-backdrop-filter: blur(...)` zurück (relevant für `DesignLabV3View`).
- **Canvas-Marmor-Textur:** Einmalig pro Mount auf `2x`-Retina gerendert (`generateCrispMarbleUrl` in `marbleTexture.ts`) — sowohl in der Haupt-App (`MarbleAppBackground.tsx`) als auch mit 5 testbaren Metall-Ader-Stufen in `DesignLabV3View.tsx`, kein Runtime-Scroll-Sync.
- **Zeitzonen-Sicherheit:** Alle Datumsvergleiche in der App nutzen `toLocalDateKey` (lokale Zeit).
- **Wochenziel / Historie:** `ProgressView` nutzt `calculateWeeklyMuscleVolume` (`recomp.ts`) mit hart kodierten `targetSets` je Muskel-Bucket (`chest: 11`, `back: 12`, `shoulders: 13`, `arms: 12`, `legs_glutes: 20`, `calves_abs: 12`). Wenn `reverse_pec_deck` für den Hauptnutzer ersetzt oder ausgeblendet wird, muss `shoulders.targetSets` geprüft werden.
- **Ein-Personen-Annahmen im Code (relevant für späteres Multi-User):** Es gibt genau ein Settings-Objekt (`id: 'app'`), einen fest geseedeten Plan (`seedPlanV2.ts`) mit Studio-/Geräteannahmen (Top Sports Leinfelden, Technogym), eine auf 80 kg Körpergewicht kalibrierte Kraftskala (`standards.ts`, mit Gewichtsskalierung) und keine Konten oder Synchronisation. Das ist Ist-Stand, kein beschlossener Umbau.
