# OMUS (Arbeitstitel: „Training“) — Vollständiges Case-Study-Briefing

> **Zweck dieser Datei:** Verdichtete, faktenbasierte Wissensbasis über das gesamte Trainingsprojekt (`/Users/uni/Documents/Training`) — zusammengestellt aus allen 7 zugehörigen Projekt-Chats, `docs/*`, `MARKET_AND_COMPETITIVE_ANALYSIS.md`, der Git-Historie (`ee8f712` → `e944df7` + aktuelle Arbeitsänderungen) und Live-Code-Metriken.
> **Verwendung:** Direkter Input für eine weitere KI zum Schreiben einer hochwertigen Portfolio-/Produkt-/UX-Case-Study.
> **Wahrheitsprinzip:** Alle Zahlen, Dateinamen, Commits und Zitate sind belegt. Es gibt **keine erfundenen Nutzertest-Metriken, Download-Zahlen, Retention-Quoten oder Umsätze**. Offene Punkte, Bugs und Umwege sind bewusst ungeschönt dokumentiert.

---

## 1. Projektsteckbrief & harte Fakten (Stand: 27. Dezember 2026)

- **Produktname:** **OMUS** *(ursprünglicher Arbeitstitel im Repo: „Training“ / `gym-partner-pwa`)*
- **Kategorie:** Local-First Krafttrainings- & Erholungs-App (Web-PWA + native iOS-App via Capacitor 9 / Swift)
- **Positionierung:** *„Calm, Evidence-Based Gym Companion“* — so schnell und ruhig wie Strong/Hevy, so transparent regelbasiert wie Alpha Progression / MacroFactor Workouts, visuell eigenständig durch einen interaktiven **3D-Basalt-Muskelatlas**.
- **Ziel-Plattform:** iPhone 16 Pro (iOS 16.0+, Live Activities ab iOS 16.2+) als primäres Testgerät; parallel als PWA und architektonisch Android-offen.
- **Zeitraum der Dokumentation / Entwicklung:** **17.12.2026 – 27.12.2026** (11 intensive Kalendertage vom Initial Commit `ee8f712` bis `e944df7` + Folge-Edits).
- **Entwicklungs-Setup:** Ein Solo-Creator / Produkt-Designer in Zusammenarbeit mit spezialisierten KI-Agenten (7 Projekt-Chats im selben Workspace + `AGENTS.md` + Experten-Review-Dateien).
- **Verifizierte Code- & Produkt-Metriken:**
  - **66 Git-Commits** in 11 Tagen
  - **175 Code-Dateien** (`src/`, `shared/`, `ios/App/` `.ts`/`.tsx`/`.css`/`.swift`), **56.288 Zeilen Code** *(inkl. Katalog-/Seed-Daten & Tests)*
  - **125 Kraft-Übungen** (`SEED_EXERCISES`): 35 Maschine, 30 Kurzhantel, 24 Kabel, 18 Körpergewicht, 18 Langhantel/SZ
  - **12 Indoor-Cardio-Geräte** (+ 3 Intervall-Presets `30/30`, `45/45`, `60/60`)
  - **10 Onboarding-Plan-Vorlagen** (inkl. Studio, Zuhause, Glute-/Unterkörper-Fokus, Ganzkörper, Upper/Lower, Torso/Limbs, PPL, PPL/UL) + **Geführter Plan-Finder** + **Freier Plan-Builder**
  - **18-Regionen CC0 3D-Muskelatlas** (männlich & weiblich, eigenes Honed-Basalt-/Jade-/Bronze-/Silber-/Gold-GLSL-Shader-System)
  - **8 eigene native Swift-Plugins / Komponenten** (`CapacitorView.swift`, `NativeSQLitePlugin.swift`, `LocalBackupPlugin.swift`, `HealthWeightPlugin.swift`, `RestChimePlugin.swift`, `ShareCardPlugin.swift`, `TextureHapticsPlugin.swift`, `WorkoutLiveActivityPlugin.swift`) + eingebettete **`WorkoutActivityWidget`**-Extension (Dynamic Island & Lockscreen)
  - **45 automatisierte Testdateien**, **313/313 bestandene Unit-Tests** (Vitest + `fake-indexeddb`)
  - **2 Sprachen:** Deutsch & Englisch (UI, Übungsnamen, Vorlagen, Rechtsdokumente; Einschränkung siehe Abschnitt 8)
  - **Betriebskosten v1.0:** **0 € / Monat** (100 % lokal auf dem Gerät; Supabase Cloud-Sync ist bereits gebaut, aber für v1.0 bewusst über `CLOUD_ACCOUNT_UI_ENABLED = false` deaktiviert)

---

## 2. Ausgangsproblem & die große strategische Transformation

### Wie alles begann (Ein-Personen-Problem)
Ausgangspunkt war ein sehr konkretes Alltagsproblem eines 23-jährigen Wiedereinsteigers (183 cm, ~80 kg, Top Sports Leinfelden, Technogym-Geräte, iPhone 16 Pro mit Spotify/Apple Music):
- Bestehende Apps fühlten sich entweder wie **seelenlose Tabellen** an (Hevy/Strong — kaum intelligente Steuerung, wenig Ästhetik) oder wie **überladene, teure Abo-Blackboxes** (RP Hypertrophy ~300 USD/Jahr, MyoAdapt ~220 USD/Jahr, Fitbod ~96 USD/Jahr mit „Random Workout Generator“-Frust).
- Im Gym wollte er einfach: **App öffnen → sofort sehen, was heute dran ist → in 5 Sekunden pro Satz loggen → Handy sperren → verlässlicher Ton auf den Kopfhörern ohne Spotify zu stoppen.**

### Der entscheidende Pivot: Von „App für mich“ zu „Multi-User-Produkt“
Im Laufe der Arbeit (insbesondere `D-17` und `MAIN-001` / `MAIN-002`) wurde das Projekt bewusst erweitert:
- Weg von einer reinen Ein-Personen-PWA für ein einzelnes Studio (anfangs 51–53 maschinenlastige Übungen, 80-kg-Männer-Skala, fester 4-Tage-Split).
- Hin zu einem **eigenständigen, geschlechts- und gerätefairen Multi-User-Produkt** mit geführtem Onboarding, 10 Vorlagen (inkl. Frauen-/Glute- & Zuhause-Plänen), 125 Übungen über alle Geräteklassen, CSV-Import für Hevy-/Strong-Wechsler, DE/EN-Lokalisierung, nativer iOS-Hülle, Datenschutz-Gate und Apple-App-Store-Reife.

### Marktkontext aus der eigenen Recherche (`MARKET_AND_COMPETITIVE_ANALYSIS.md`, 24.12.2026)
- **Zweigeteilter Markt:** Schnelle, aber steuerungsarme Logger vs. teure, rigide Auto-Regulierer.
- **Lücke:** Hohe Abo-Müdigkeit im Markt, wachsende Nachfrage nach ruhigen, nachvollziehbaren, fairen Kraft-Apps.
- **Standortbestimmung im eigenen Audit:** **69 / 100 Punkte** *(ehrliche, selbstkritische Einschätzung im Dez. 2026 vor Abschluss der nativen Pakete — visuell & in der Alltagsplanung stark, damals noch schwach bei nativer Reife, Katalogbreite und Sync)*.
- **Strategische Nicht-Entscheidung bei Ernährung:** Bewusst **keine eigene Barcode-/Lebensmittel-Datenbank** gebaut (zu teuer, Lizenz-/Serverkosten, sprengt den Fokus). Stattdessen wurde **Health-Fusion (`HealthFusionCard` — „Versorgung & Erholung“)** als leichtgewichtige Brücke konzipiert: Trainingsdaten bleiben im Zentrum, Ernährung/Schlaf/Gewicht fließen perspektivisch als Daten von anderen Apps / Apple Health ein.

---

## 3. Arbeitsmodell & Workflow (Wie wir vorgegangen sind)

Das Projekt nutzt einen ungewöhnlich strukturierten **KI-gestützten Produktentwicklungs-Workflow** mit 7 spezialisierten Chats und persistenter Wissensdokumentation im Repository:

1. **Verbindliche Spielregeln (`AGENTS.md`):**
   - KI-Agenten agieren nicht als „Abnicker“, sondern als **kritische Senior-Partner** (SWE, Product Designer, UX/UI, Architekt, PM).
   - Pflicht-Workflow bei größeren Änderungen: *Verstehen → echten Code prüfen → kritisch hinterfragen → Alternativen bewerten → konkreten Plan vorlegen → auf explizites „Go“ warten → modular umsetzen → Tests + Build + iOS-Sync*.
2. **Multi-Chat-Rollen-Setup (7 Chats im selben Projekt):**
   - `Trainings-App-Main` (230 User-Nachrichten, Hauptentwicklung von Tag 1 bis 25.12.)
   - `Software Engineer | Training & Workout Engine` (Expertenanalyse Trainingslogik & Algorithmen)
   - `Product Designer | UI/UX & Design System` (Expertenanalyse Design System, Interaktion & UX)
   - `Software Architect | Nutrition & iOS Development` (Expertenanalyse Datenmodell, Ernährung, iOS/Capacitor)
   - `Feinschliff / Implementierung` (34 User-Nachrichten, App-Icon, 3D-Reveal, Personas/Sandbox, WebGL-Fixes)
   - `Bugfixes Und Feature Updates Für Core Engine` (gezielte Logik- & Engine-Korrekturen)
   - `UX Copy And Humanizer Pass` (45+ User-Nachrichten: Copy-Audit, 3D-Material-Iteration, Katalog-Expansion, SQLite, WebGL-Perf, Live Activity/Audio, Muskel-Schwerpunkte, Langzeit-Historie, Jade-Tier, Rechtliches/DSGVO, 4-Persona-Audit)
3. **Zentrale Projekt-Dokumentation als „Gedächtnis“:**
   - `docs/PRODUCT_PLAN.md`, `DECISION_LOG.md`, `DESIGN_SYSTEM.md`, `TECHNICAL_ARCHITECTURE.md`, `FEATURE_BACKLOG.md`, `IDEAS_INBOX.md`
   - `docs/experts/` mit eigenen Fachdokumenten (`MAIN_STRATEGY.md`, `SPORTS_SCIENCE.md`, `TRAINING_ENGINE.md`, `UI_UX.md`, `ARCHITECTURE_NUTRITION_IOS.md`) und einer formalen **`REVIEW_QUEUE.md`** (Vorschlag → Review → Freigabe → Umsetzung).
4. **Zweistufiges Experimentieren (Labore vor Produktion):**
   - **`?lab=v3`** (temporäres Design-/Material-Labor für Glas, Marmor & Adern — nach Entscheidungsfindung sauber entfernt).
   - **`ux-lab/`** (komplett isoliertes Vite-Projekt ohne Datenbank-Kopplung zum gefahrlosen Erproben von Onboarding, Planwahl & Dashboard).
   - **Dev-Sandbox (`VITE_ENABLE_SANDBOX=true` / `npm run ios:sync`):** Test-Personas (männlich/weiblich, 8-Wochen-Historie), 3D-Materialregler live auf dem iPhone, Prestige-Stufen-Vorschau, Health-Fusion-Szenarien und Onboarding-Vorschau **ohne Datenverlust** — im Release-Build (`npm run ios:release`) sauber deaktiviert.
5. **Echtes Testen am iPhone 16 Pro statt nur im Browser:**
   - Viele der besten UX- und Technik-Fixes entstanden direkt aus echten Gym-/iPhone-Beobachtungen (Screenshot-Feedback, Text-Selektion, Momentum-Scroll vs. Tab-Bar, Statusbar-Blur, Icon-Cache, Spotify-Audio, WebGL-Geste vs. Scroll).

---

## 4. Zentrale UX- & Produktentscheidungen (Case-Study-Gold)

### A. Design-Identität: „Quiet Luxury / Museum Basalt“ statt Neon-Gym-App
- **Bewusstes Gegenmodell:** Statt lauter Fitness-Gamification (Neonfarben, Flammen, Motivations-Kitsch, Konfetti) setzt OMUS auf **ruhigen Apple-OLED-Minimalismus** mit haptischer Naturstein-Ästhetik (*Graphit, Blau, Beige, Rosé* — 4 Stein-Themes mit sanftem Crossfade).
- **Wichtiger Design-Umweg (SVG-Glas → GPU-Blur):** In der frühen Material-Exploration (`design_concepts.md`: *V1 Sharp Marble Cards*, *V2 Antique Distorted Glass*, *V3 Fluted Glass over Marble*, *Sahara Champagne*) erzeugten SVG-Verzerrungsfilter echtes Architekturglas. Auf **iOS Safari/WKWebView** verursachten sie jedoch Clipping, Performance-Probleme und Render-Artefakte. Entscheidung: **Lesbarkeit & 120-Hz-Ruhe vor Effekt** — SVG-Verzerrung entfernt, sauberer GPU-`backdrop-filter` beibehalten.
- **Kein „Website“-Gefühl:** Deaktivierung von ungewolltem Text-Markieren/Long-Press-Kopieren in der App-Oberfläche, `16px+`-Inputs gegen iOS-Auto-Zoom, eigene Portal-basierte `ModalSheet`- & `NumberPadSheet`-Overlays, dezenter `StoneAppBackground` ohne störendes Dauer-Banner.
- **App-Icon:** Warmer Bernstein-Glassteg + weiße Hantel auf dunklem Stein (bewusster Kontrast zum kalten blauen Alt-Icon).

### B. Der 3D-Muskelatlas als Signature-Feature & visuelles Verkaufsargument
- **18-Regionen CC0 3D-Muskelatlas (männlich & weiblich)** — keine flachen SVG-Männchen, sondern ein skulpturales Museums-Objekt aus **Honed Basalt** mit **Galerielicht** und glühender **Thermal-Heatmap** (bzw. gedämpfter **Erholungs-/Readiness-Palette**).
- **Multi-Iterationen zur Skulptur-Qualität:** Weg von „plastikartigem Hellgrau“ → weg von „abgesoffenem Schwarz“ → weg von „trockenem Beton/Sandpapier“ → hin zu fein geschliffenem, kühlem Basalt mit dezenten Poren, natürlicher mineralischer Variation, Chiaroscuro-Licht, weichem elliptischem Bodenschatten und **asymmetrisch-natürlichen geologischen Adern** (statt gleichmäßigem „Spinnennetz“).
- **Prestige-Materialleiter (`Basalt → Jade → Bronze → Silber → Gold`):**
  - Ursprünglich hieß Stufe 1 **Quarz** (`#b6c2d4`). **Kritischer UX-Fix:** Quarz und Silber (`#d6e0ef`) waren optisch kaum unterscheidbar (RGB-Abstand nur ~49). Ersetzt durch gedecktes Museums-**Jade** (`#5ea894`, RGB-Abstand >140 zu Silber, ohne sich mit dem positiven PR-Grün `#30D158` zu beißen). Interne Tier-IDs blieben dabei 100 % stabil.
- **Ehrliche Kommunikation statt Dark-Pattern-/Pseudostatistik (starkes Case-Study-Highlight!):**
  - Ursprünglich standen bei Kraftstufen Sätze wie *„Besser als 95 % der Trainierenden“*. In der späteren Qualitäts-/Compliance-Prüfung wurden **alle unbelegten Bevölkerungs-Prozente bewusst entfernt** und durch transparente interne Stufen ersetzt (*„OMUS-Kraftstandard · Stufe 5/5“*), weil OMUS keine repräsentative Bevölkerungsstichprobe besitzt.
- **0,5× Fractional Sets** (angelehnt an Pelland et al. 2025): Sekundärmuskeln werden getrennt erfasst und zur Hälfte gezählt — sowohl im Atlas als auch im Symmetrie-Check.
- **Detail-Sheet Redesign („Balance sehen → Lücke schließen in 1–2 Taps“):**
  - Bewusst **nur dort aufgesplittet**, wo es im Gym wirklich zählt: **Brust** (*Obere · Mittlere · Untere*), **Schultern** (*Vordere · Seitliche · Hintere*), **Rücken** (*Breite · Dichte/Oberer Rücken · Unterer Rücken*), **Core** (*Gerade · Rotation · Stabilität*). Bizeps, Trizeps, Quads und Waden blieben bewusst ungesplittet (kein Feature-Bloat).
  - 2-Segment-Switch (`Übersicht | Übungen`): Zuerst ruhige 3,5-px-Proportionsbalken ohne redundante Doppelzahlen; bei `0 Sätze` ersetzt ein direkter **`+ Übung`**-Tap die frühere Sackgasse und öffnet vorgefiltert passende Katalog- & eigene Übungen (`!isArchived`) inkl. Inline-Einheits-Picker mit smarter Empfehlung und Duplikat-Schutz — **ohne den Atlas zu verlassen**.

### C. Reale Gym-UX („Einhand, schwitzige Finger, Musik läuft“)
- **Fokus-Modus im Training:** Bottom-Tab-Bar verschwindet während des aktiven Trainings; der Start-CTA auf Home ist intelligent nur dann zusätzlich angedockt, wenn sein natürlicher Platz unterhalb des Viewports liegt.
- **5-Sekunden-Satz-Loop & Live-Coaching:** Aktiver Satz im dezenten Fokus, Ghost-Pacer aus der letzten Einheit, mechanischer Zahlen-Bump + Ripple/Stroke-Draw beim Abhaken, Live-Korrektur direkt nach Satz 1 (`Zu leicht`, `Am Limit → +30 s Pause`, automatischer Reduktions-Vorschlag bei `< minReps`).
- **Satztypen, RIR & Aufwärm-Einklang:** Persistente `setType`s (`normal`, `warmup`, `drop`, `failure`), numerisches `RIR 0–4`, Scheibenrechner (`plates.ts` mit gemerktem Stangen-/Schlittengewicht je Einheit) und **ruhige Badge-Affordance (`1 ▾`, `W ▾`)**, damit Nutzer sofort erkennen, dass Satztyp & RIR klickbar sind. Der optionale „Aufwärmen (kurz)“-Block schreibt in denselben `warmup`-Pfad (deterministisch sortiert, ohne Arbeitsvolumen, e1RM oder PRs zu verfälschen).
- **„Gerät besetzt“-Wechsel ohne Datenverlust (`swapRemaining`):** Bereits abgehakte Sätze bleiben bei der ursprünglichen Übung; für verbleibende Sätze wird eine Alternative mit geschätztem Startgewicht eingesetzt — wahlweise *„Nur heute“* oder *„Dauerhaft“*.
- **Spotify-sicheres, kontextuelles Gym-Audio (`RestChimePlugin.swift`):**
  - Kein `<audio>`-Element (würde Musik pausieren!).
  - Kopfhörer/Bluetooth → kurz `.playback` + `[.mixWithOthers, .duckOthers]` + automatische Freigabe (sanfter Gong auch bei aktiviertem iOS-Lautlos-Schalter, ohne Spotify zu stoppen).
  - Interner Lautsprecher → strikt `.ambient` + `[.mixWithOthers]` (Lautlos-Schalter wird respektiert; nur Haptik).
- **Signature-Haptik (`TextureHapticsPlugin.swift`):** Eigene Core-Haptics-Choreografie (*Sand-Shift* bei Theme-Wechsel, *Stein-Klick* beim Speichern, *Gold-Puls* synchron zur Level-Up-Animation, *PR-Doppelimpuls*, *Warning* bei destruktiven Aktionen, dezente *Detents*).
- **Dynamic Island & Lockscreen Live Activity:** Native `ActivityKit`-Extension (`WorkoutActivityWidget`) mit echten System-Countdowns (`Text(timerInterval:, countsDown: true)` → **0 % JS-Polling im Hintergrund**).

### D. Intelligente, nicht-starre Alltagsplanung & ehrliche Tonalität
- **Laufende Rotation statt starrer Wochentage (`D-04`):** Verpasste Tage „verschlucken“ keine Muskelgruppe; der nächste offene Tag wartet ruhig.
- **Nicht-destruktive Wochen-Overrides (Paket 3b):** Wird Samstag auf Sonntag verschoben, werden keine zwei Trainings gestapelt — Sonntag wird für *diese* Woche übernommen, der Basisplan bleibt unangetastet, inkl. **Rückgängig** und automatischem Wiederherstellen beim Weiter- oder Zurückverschieben.
- **Wochenplanung als iPhone-Wecker-Konzept (`D-09`):** Keine Monatskalender-Bleiwüste auf der Startseite; ruhige 7-Tage-Leiste + *„Woche planen“*-Sheet + optionale *„Bevorzugt frei“*-Tage.
- **Drei Session-Modi (`Normal`, `Wenig Schlaf`, `Express`):** Dynamische, gemeinsame Satz-/Pausen-/Dauerberechnung.
- **Humanizer- / UX-Copy-Pass (DE & EN):** Bewusster Verzicht auf Motivations-Kitsch, KI-Gedankenstriche und „Richtwert“-Bürokratie. Beispiel Erholungshinweis: Statt leblosem *„Letztes Training vor 2 Std. · 18-Std.-Richtwert um ca. 12:00 Uhr erreicht. Du kannst jetzt starten.“* ein ruhiger, respektvoller Rat, ab wann der Körper wieder frisch ist — Start bleibt freiwillig möglich.

### E. Sportwissenschaftliche & Daten-Integrität
- **Double Progression mit Sprung-Schutz:** Bei `stepKg / topWeight > 15 %` verlangt die Engine erst `maxReps + 2`, bevor sie das Gewicht erhöht.
- **Biomechanischer Aufwärmrechner:** Verhindert unrealistische Mini-Aufwärmsätze (z. B. `10 kg` an der Beinpresse für einen 80-kg-Lifter — direkt aus echtem Testing Tag 1 entstanden!).
- **Echte Körpergewichts-/Assistenz-Logik:** Unterstützte Klimmzüge/Dips rechnen invertiert (weniger kg Hilfe = schwerer); Bodyweight-Übungen lassen reines Körpergewicht oder optionales Zusatzgewicht zu.
- **Cardio ohne Ballast:** 12 Studio-Geräte (kein GPS/Outdoor/Puls-Zonen), Steady & vorab konfigurierbarer Intervall-Runner; strikt vom Kraftvolumen/1RM/PRs getrennt, aber als gedämpfter systemischer Impuls im Erholungs-/Muskelatlas.
- **Skalierbare Langzeit-Historie:** Inline maximal 5 Einheiten; darüber hinaus eigenes Monats-Gruppierungs-Sheet (`DEZEMBER 2026`) in 30er-Chunks; 1RM-Chart zeigt `3M · 1J · Alle` erst ab `> 12` Einheiten oder `> 90` Tagen Spanne und blendet Einzelpunkte ab `> 16` Punkten aus.

### F. Datenschutz, Apple Compliance & Vertrauen
- **Local-First & 0-€-Architektur:** Nach einem WebView-Crash-Risiko (iOS Jetsam / Spotify-Wechsel) wurde flüchtiger Browser-Speicher durch **atomare native WAL-SQLite-Persistenz** (`NativeSQLitePlugin.swift`) + WebView-Reload-Recovery (`CapacitorView.swift`) ergänzt.
- **Strikte Apple-Guideline-5.1.3-Trennung:** Trainings-/Plan-Daten liegen getrennt vom lokalen HealthKit-Cache (Health-Daten landen niemals in Backups oder Exporten).
- **DSGVO Art. 6/7/9 & Rechtliches (`PrivacyGate`, `legal.ts`):** Explizite, versionierte Einwilligung vor Datenverarbeitung, jederzeitiger Widerruf ohne Verlust lokaler manueller Einträge, Health-Disconnect mit sofortiger Cache-Löschung und synchroner Race-Condition-Sperre (`HealthLink`), sowie `Methodik & Hinweise` (*„Kein medizinischer Rat“*), Datenschutz, AGB & Impressum (§ 5 DDG) in DE & EN.

---

## 5. Technische Highlights & Architektur-Entscheidungen (für den Engineering-Teil)

1. **Capacitor + Swift-Brücke statt doppeltem SwiftUI-Bau (`D-03`):** Bewusst gegen einen parallelen nativen SwiftUI-Pilot entschieden (`ARCH-002` abgelehnt), um Geschwindigkeit und Code-Qualität einer einzigen React/TypeScript-Basis mit echten nativen iOS-Superkräften zu verbinden (SQLite WAL, ActivityKit, Core Haptics, HealthKit, AVAudioPlayer, LocalNotifications, Share Sheet).
2. **Strenger WebGL-Render-on-Demand-Modus (`shared/atlas/renderLifecycle.ts`):** Dauerhafte 60-FPS-Schleifen entfernt, `devicePixelRatio` hart auf `<= 2` gedeckelt, Canvas wird im aktiven Workout & in der Listenansicht pausiert, vollständiges `.dispose()` von Texturen/Render-Targets (inkl. 1080×1920-Share-Card-Canvas nach Export) sowie `webglcontextlost`/`restored`-Recovery → Schutz vor iOS-Jetsam-Crashes (~300–500 MB Limit) und Akkuverbrauch.
3. **MSAA / 2×-Supersampling nur im Share-Card-Export:** Der Live-Atlas bleibt leichtgewichtig; die einmalig exportierte Share Card rendert mit WebGL2 MSAA (`samples: 4`, Fallback 2× Supersampling) und sofortiger Speicherfreigabe danach.
4. **Katalog-Präzision & Soft-Archiving:** Statt 1.000 aufgeblähter Duplikate (wie bei manchen Konkurrenz-Apps) kuratierte **125 Kraft-Übungen** + sauberes Löschen eigener Übungen mit **Soft-Archiving (`isArchived: true`)**, sobald Trainingshistorie existiert (PRs und Historie gehen nie kaputt!).
5. **Saubere iOS-WebKit-Details:**
   - Momentum-Scroll vs. Tab-Bar entkoppelt (`[data-app-scroll]`), erster Tap navigiert sofort.
   - Kein dauerhafter Statusbar-Blur-Balken bei `scrollTop === 0`.
   - Kein `mask-image`-Clipping an der unteren Tab-Bar — Karten scrollen voll sichtbar hinter das Glas.
   - `toLocalDateKey` statt UTC-ISO (kein Datums-Bug zwischen 00:00 und 02:00 Uhr CET/CEST).
   - `Capacitor/Keyboard` mit deaktiviertem WebView-Resize und sauberem `--kb-height`-Inset.
6. **Abgesicherte Testkultur:** 45 Testdateien, **313/313 Tests grün** — inkl. `fake-indexeddb`-Migrationstests, SQLite-Crash-Recovery, Cardiotrennung, Tier-Leiter, Muskel-Schwerpunkten, Consent/Widerruf, Health-Disconnect und CSV-Roundtrip.

---

## 6. Was lief gut? (Stärken im Prozess & Produkt)

- **Hohe Iterationsgeschwindigkeit bei gleichzeitig hoher Qualität:** Von der ersten Idee bis zur nativen iOS-App mit Live Activity, SQLite, 3D-Shader und 313 Tests in 11 Tagen — getragen durch klare Rollen, kleine überprüfbare Schritte und automatische Verifikation (`tsc`, `vitest`, `cap sync`, `xcodebuild`).
- **Echte Produktkritik statt Feature-Sucht:** Mehrfach wurden teure oder fragwürdige Ideen aktiv *nicht* gebaut oder zurückgebaut (SwiftUI-Parallelbau verworfen, Barcode-Datenbank verworfen, Cloud-Login für v1.0 geparkt, unbelegte Prozent-Vergleiche entfernt, SVG-Riffelglas wegen iOS-Performance gestrichen, überflüssiges Design-Labor entfernt).
- **Real-Device-Feedback als Gamechanger:** Echte Bug-Entdeckungen auf dem iPhone 16 Pro (Momentum-Scroll vs. Tab-Bar, „3D eingeschränkt“-Heuristik, `webglcontextlost` beim Liste-Toggle, Notification-App-Icon-Cache, Text-Selektion, Statusbar-Blur-Kante, Kopfhörer vs. Lautlos) führten zu spürbarer Native-Qualität.
- **Konsequente Design- & Copy-Kohärenz:** Durchgehende „Quiet Luxury“-Tonalität auf DE & EN (inkl. `tabular-nums`, 44-px-Tap-Targets, einheitlicher Material-Hierarchie, ruhiger Haptik).
- **Isolierte Labore (`?lab=v3`, `ux-lab/`, Dev-Sandbox):** Risikoarme Erprobung extremer visueller und konzeptioneller Richtungen ohne das Hauptprodukt oder echte Trainingsdaten zu gefährden.

---

## 7. Was lief schlecht / Reibungspunkte & ehrliche Lehren (Lessons Learned)

Eine glaubwürdige Senior-Case-Study lebt von ehrlichen Brüchen:

1. **Dokumentations-Drift:** Die `docs/`-Dateien (insb. `PRODUCT_PLAN.md`, `FEATURE_BACKLOG.md`, `DESIGN_SYSTEM.md`) hinkten dem rasanten Code-Wachstum mehrfach deutlich hinterher (beschrieben noch 51–80 Übungen oder `MarbleAppBackground`, als der Code schon bei 125 Übungen & `StoneAppBackground` war).
2. **Stark gewachsene Mega-Komponenten (Wartbarkeitsschuld):**
   - `OnboardingFlow.tsx`: **4.408 Zeilen**
   - `PlanAndDataView.tsx`: **2.897 Zeilen**
   - `ActiveWorkoutView.tsx`: **2.644 Zeilen**
   - `HomeView.tsx`: **1.976 Zeilen**
   - `ProgressView.tsx`: **1.702 Zeilen**
   → Folge: Höhere Fehleranfälligkeit, mehr Kontext-/Token-Verbrauch pro Änderung, schwierigeres Refactoring.
3. **Nutzungslimit-Abbruch mitten in großen Paketen:** Prompt 2 wurde einmal durch ein Nutzungslimit unterbrochen (`wip: prompt 2 partial` Commit `e944df7`), was einen expliziten Audit- & Fortsetzungslauf erforderte.
4. **Später Pivot von „Ich“ → „Alle“ hinterließ subtile Bias-Reste:** Selbst nach Katalog-Ausbau und weiblicher Kraftskala deckte das abschließende **4-Persona-Audit** am 27.12. noch echte Blind Spots auf (siehe Abschnitt 8).
5. **Heuristische Bugs durch komplexe Cross-Screen-Zustände:**
   - **Record-Auto-Scroll-Bug:** `setPendingFocusExerciseId(null)` lief *vor* `requestAnimationFrame` und brach über Effect-Cleanup den eigenen Smooth-Scroll ab.
   - **3D-Fallback auf iPhone 16 Pro:** Übereifrige Geräte-/Performance-Heuristik + hartes Unmount beim Liste-Toggle lösten auf einem Flaggschiff-iPhone fälschlich „3D eingeschränkt“ aus.
   - **iOS-Notification-Icon-Cache & Signing:** Veraltete App-Icons blieben trotz Neuinstallation hartnäckig gecacht; `timeSensitive`-Notifications mussten wegen Personal-Team-Signing vorerst auf `interruptionLevel: 'active'` mit `TODO(paid-dev)` bleiben.
   - **Fehlende HealthKit-Entitlement-Verfügbarkeit** im kostenlosen Personal-Team-Signing (sauberer Fallback nötig).
6. **Fehlende echte Nutzertests außerhalb des Creators:** Alle bisherigen Erkenntnisse stammen vom Entwickler/Creator selbst, von Browser-/Simulator-Audits und dem 4-Persona-Code-Audit — **noch keine empirischen Tests mit fremden Probanden im Gym**.

---

## 8. Offene Punkte vor App-Store-Release (Stand: 27.12.2026)

### Aus dem 4-Persona-Code-Audit (noch nicht umgesetzt, warten auf „Go“):
1. **Kritisch — CSV-Import im Onboarding verwirft `bodyForm`:** `commitWorkoutCsv` setzt `logsCount > 0`, sodass *„Zur App“* das Onboarding überspringt, ohne das auf Screen 0 gewählte Geschlecht in `db.profiles` zu speichern (weibliche Wechslerinnen fallen auf männliches 3D-Modell + Standard-Seed-Plan zurück).
2. **Kritisch — Default `Divers` + Skip-Button auf Screen 0:** Versteckt die 3D-Skulptur-Kalibrierung hinter „Optional“; wer überspringt, erhält männliche Skulptur + neutralen Faktor (`0.81` / `72 kg`).
3. **Kritisch — „Bad-Day-Penalty“ in der Progression:** `getHistoryForExercise` reicht `log.lowSleepMode` nicht an `LoggedExerciseEntry` weiter → ein bewusster reduzierter Tag (Schlafmangel/Zyklus/Tagesform) stuft in der nächsten Einheit das Zielgewicht herunter und macht den Plateau-Filter unwirksam.
4. **Kritisch — 2-kg-Kurzhantel-Sprünge ≤ 10 kg + fehlende Einsteiger-Skalierungen:** Ungerade Studio-Kurzhanteln (`3, 5, 7, 9 kg`) sind blockiert; `push_up` im Home-Plan ohne Einsteiger-Cue, `captain_chair_leg_raise` ohne sanftere Alternative.
5. **Feinschliff:** 15-kg-Stangen-Komfort, In-Workout Quick-Create setzt bei Kurzhanteln fälschlich `total` / `2,5 kg`, 1-Tap-Speichern bei RIR auf Arbeitssätzen, `assisted`-Alternativen für freie Klimmzüge/Dips, transparenter Körpergewichts-Fallback-Hinweis (64 / 72 / 80 kg).

### Vor App-Store-Submission außerdem offen:
- **Rechtliche Platzhalter** in `src/config/legal.ts` ersetzen (`operator.*` + `LEGAL_URLS.privacy/terms/imprint/support` — § 5 DDG & Apple 3.1.2).
- **Prompt 3 (Monetarisierung / StoreKit / Paywall)** noch nicht umgesetzt.
- **Bezahlter Apple-Developer-Account** für `timeSensitive` Notifications, HealthKit-Capability & TestFlight/App Store.
- **Englische Technik-Cues** (`exercise.cues` — aktuell ~250 deutsche Coaching-Sätze, für v1.1 geplant).
- **Unabhängiges Nutzer-Testing im echten Gym** (Frauen & Männer, Einsteiger & Wechsler).

---

## 9. Empfohlene Case-Study-Struktur (Vorschlag für die schreibende KI)

Falls du daraus eine **Portfolio-Case-Study** (z. B. für eine UI/UX-Bewerbung) erstellst, empfiehlt sich folgende Dramaturgie:

1. **Hook & Überblick:** *OMUS — Calm, Evidence-Based Gym Companion* (Rolle, Zeitraum: 11 Tage Sprint, Plattform: iOS / Capacitor / React / Three.js, Kennzahlen: 125 Übungen, 18-Regionen 3D-Atlas, 313 Tests, 0 € Backend).
2. **Das Problem & der Pivot:** Warum bestehende Gym-Apps zwischen „dummen Tabellen“ und „überladenen Abo-Blackboxes“ feststecken — und wie aus einer persönlichen PWA ein Multi-User-Produkt wurde.
3. **Research & Prinzipien:** Wettbewerbsanalyse (12 Apps), Review Mining, Fokus-Strategie („Avoid“-Liste: kein GPS-Cardio, keine teure Barcode-DB, kein Motivations-Kitsch).
4. **Prozess & Workflow:** Multi-Agenten-Rollenmodell + isolierte Labore (`?lab=v3`, `ux-lab/`, Dev-Sandbox) + Real-Device-Testing auf iPhone 16 Pro.
5. **Visual System & Signature-Momente (Highlight-Sektion!):**
   - Vom SVG-Riffelglas-Experiment zur ruhigen „Museum Basalt“-Ästhetik (Vorher/Nachher-Begründung).
   - 3D-Muskelatlas (Shader-Evolution, **Quarz → Jade**-Entscheidung, 0,5× Fractional Sets, Detail-Sheet mit 1–2-Tap „In Plan übernehmen“).
   - Haptik-Choreografie, Live Activity / Dynamic Island, Share Cards.
6. **Kern-Flows & Gym-Ergonomie:** 5-Sekunden-Satz-Loop, Satztypen/RIR-Badge-Affordance (`1 ▾`), nicht-destruktive Wochen-Overrides, Spotify-sicheres Audio-Ducking, ehrliche Copy (Humanizer-Pass + Entfernung unbelegter Prozent-Claims).
7. **Technische Tiefe & Produkt-Integrität:** SQLite WAL + Crash-Recovery, Apple-5.1.3-Trennung, WebGL Render-on-Demand, DSGVO Art. 6/7/9.
8. **Ehrliche Reflektion & nächste Schritte:** Mega-Komponenten, Doku-Drift, Erkenntnisse aus dem 4-Persona-Audit (inkl. Bad-Day-Penalty & CSV-`bodyForm`-Bug) und geplante echte Nutzertests.

### Empfohlenes Bildmaterial aus dem Workspace / Brain-Verzeichnis
Für die Case Study existieren bereits echte Screenshots & Renderings (bitte nur tatsächlich geprüfte Dateien verwenden):
- Design-Konzepte in `/Users/uni/.gemini/antigravity/brain/8d8238dc-79d2-469c-8ebc-31d268b4d66d/`: `concept_a_obsidian_silk_*.jpg`, `concept_b_fluted_glass_*.jpg`, `v1_sharp_marble_cards_*.jpg`, `v2_antique_glass_marble_*.jpg`, `v3_fluted_glass_marble_*.jpg`, `villa_1_sahara_champagne_*.jpg`
- Aktuelles App-Icon: `assets/archive/new-app-icon.jpeg` (vs. altes blaues Icon: `assets/archive/app-icon-blue-legacy.png`)
- Hochgeladene iPhone-/Share-Card-Zwischenstände im aktuellen Chat (`media_*.jpg` in `/Users/uni/.gemini/antigravity/brain/e401be76-8e19-4402-8b11-95f85104f6c7/.user_uploaded/`)
