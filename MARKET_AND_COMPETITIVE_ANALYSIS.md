# Strategische Marktanalyse, Konkurrenzanalyse und Product Audit

**Stand:** 24. Dezember 2026  
**Untersuchungsobjekt:** Offline-First Fitness- & Krafttrainings-PWA (`/Users/uni/Documents/Training`, Arbeitstitel *„Training“*)  
**Scope:** Ausschließlich der **Trainingsbereich** (Ernährung wird nur strategisch als künftige Integrationsphase berücksichtigt). Reine Analyse- und Strategiephase — kein App-Code verändert.  
**Methodische Transparenz:** Alle Aussagen trennen strikt zwischen **(a) belegten Fakten** (Code, Live-App-Audit auf `390×844`, externe Markt-/Review-Quellen), **(b) analytischen Experteneinschätzungen** (mit Unsicherheitsangaben) und **(c) offenen Hypothesen**, die durch echte Nutzertests zu validieren sind. Es wurden keine Nutzerzahlen, Stichprobengrößen oder Bewertungsquoten erfunden.

---

## 1. Executive Summary

Unsere App besitzt bereits heute einen **ungewöhnlich starken funktionalen und gestalterischen Kern**, der mehrere klassische Schwächen etablierter Krafttrainings-Apps besser löst als der Marktdurchschnitt: eine extrem ruhige, ästhetische iOS-OLED-Oberfläche mit 4 charakterstarken Stein-Themes, einen echten **3D-Muskelatlas (männlich & weiblich)** mit glühender Thermal-Heatmap, eine durchdachte **nicht-starre Wochenrotation** (Domino-Shift, Auto-Balance, 18h/42h-Erholungshinweise, Comeback-Modus), **Double Progression + Live-Satz-Coaching** (`Zu leicht`, `0 RIR · Limit (+30s Pause)`, `Gerät besetzt` mit Rücksprung, Geräte-Setup-Speicher) und einen klaren, schnellen **5-Sekunden-Satz-Loop** im aktiven Training.

Gleichzeitig verhindert eine kleine Zahl **kritischer struktureller und plattformbedingter Lücken** derzeit noch einen erfolgreichen kommerziellen Marktstart:

1. **Größter Produkt-Blocker (Plattform/Gym-Realität):** Als reine iOS-PWA friert WebKit den Rest-Timer-Ton im Hintergrund ein — sobald ein Nutzer zwischen den Sätzen zu TikTok, Instagram oder auf den Sperrbildschirm wechselt, **bleibt der Pausen-Ping stumm** und es gibt keine **iOS Live Activity / Dynamic Island**. Gerade dieser „Rein → Abhaken → Raus → Ping“-Loop ist aber der wichtigste Qualitätsfaktor der Zielgruppe.
2. **Größter Multi-User-Blocker (Daten & Fachlogik):** Obwohl lokales Onboarding, 6+ Vorlagen (inkl. Frauen-/Glute-Splits & PPL) und DE/EN-i18n bereits weit fortgeschritten sind, tragen Engine und Katalog noch **Ein-Personen-Altlasten** (nur 53 gerätelastige Übungen ohne Langhantel-Grundübungen wie Bankdrücken/Kniebeuge/Kreuzheben, harter 80-kg-Männer-Fallback in Kraftskala & Startgewichten, fehlende Cloud-Synchronisation/Konten, keine Übungs-Anleitungen/Animationen für Einsteiger, noch keine EN-Übersetzung im Onboarding).
3. **Konkrete Live-UX-Mängel:** Unser Browser-Audit auf `390×844` zeigte konkrete Reibungspunkte (z. B. 19,5 px kleine Link-Touch-Targets auf Home, widersprüchlicher `disabled`-Gewichts-Check-In im Empty-State des Dashboards, Text-Überlappungen im `Strength`-Accordion, doppelte Dropdown-Pfeile im `+ Übung`-Modal, interne „Plan V2“-Begriffe in den Einstellungen).

**Strategisches Gesamturteil:**  
Auf einer gewichteten Skala von 0–100 erreicht der aktuelle Trainingsbereich **69 / 100 Punkte** *(analytische Einschätzung, Unsicherheitsbereich ±4 Punkte)*. Damit liegt die App **visuell und in der Alltags-Planungslogik bereits über vielen etablierten Loggern**, liegt aber bei **Plattformreife (Native/Lockscreen/Watch), Übungskatalog-Breite, Datenportabilität/Sync und periodisierter Deload-/Fractional-Volume-Intelligenz** noch klar hinter den Marktführern zurück.

**Wichtigste strategische Chance im Markt 2025/2026:**  
Der Markt ist zweigeteilt zwischen **dummen, aber schnellen Loggern** (Hevy, Strong — kaum echte Trainingssteuerung) und **teuren, oft rigiden oder chaotischen Auto-Regulierern** (RP Hypertrophy ~$300/Jahr, MyoAdapt ~$220/Jahr, Fitbod ~$96/Jahr mit „Random Workout Generator“-Frust). Durch den Rückzug von **Gymshark Training** (inkl. Datenverlust-Frust) und hohe Abo-Müdigkeit entsteht eine klare, wirtschaftlich attraktive Lücke für einen **„Calm, Evidence-Based Gym Companion“**: *so schnell und ruhig wie Strong/Hevy, so intelligent und transparent regelbasiert wie Alpha Progression / MacroFactor Workouts — visuell eigenständig durch den 3D-Basalt-Muskelatlas, fair bepreist (~49–59 €/Jahr + Lifetime-Option) und für Männer wie Frauen gleichermaßen erstklassig.*

---

## 2. Analyse des aktuellen Produktstands

### 2.1 Tatsächlicher Entwicklungsstand vs. Dokumentation
Eine kritische Vorab-Beobachtung aus dem Code-Audit: **Die Projektdokumentation (`docs/PRODUCT_PLAN.md`, `docs/FEATURE_BACKLOG.md`, `docs/DESIGN_SYSTEM.md`, `docs/TECHNICAL_ARCHITECTURE.md`) hinkt dem echten Code deutlich hinterher.** Die Docs beschreiben noch `MarbleAppBackground`, 51 Übungen, kein Onboarding, keinen 3D-Atlas und keinen i18n-Support — im Code sind diese Module bereits umfangreich implementiert. Gleichzeitig sind mehrere Kernkomponenten stark angewachsen (`OnboardingFlow.tsx`: 2.988 Zeilen, `ActiveWorkoutView.tsx`: 1.620 Zeilen, `HomeView.tsx`: 1.467 Zeilen, `ProgressView.tsx`: 1.317 Zeilen), was die Wartbarkeit zunehmend belastet.

### 2.2 Funktionsmatrix (strikt getrennt nach Status)

| Funktionsbereich | Status | Ist-Stand im Code & Live-Audit (`390×844`) |
| :--- | :--- | :--- |
| **Visuelles System & Themes** | **Vollständig implementiert** | `StoneAppBackground` mit 4 Themes (*Graphit, Blau, Beige, Rosé*), sanftem Crossfade, `--app-action` / `--app-action-rgb`, GPU-Backdrop-Blur (SVG-Verzerrungsfilter bereits wegen Performance entfernt). |
| **Startseite (`HomeView`) & Wochenplaner** | **Vollständig implementiert** | 7-Tage-Leiste, flexibles „Woche planen“-Sheet, Domino-Verschieben + Undo, Auto-Balance, 3 Session-Modi (`Normal`, `Wenig Schlaf`, `Express`), 18h/42h-Erholungshinweise, optionaler Comeback-Modus, Live-Session-Karte bei minimiertem Training, Körper-Check-In. |
| **Aktiver Trainingsmodus (`ActiveWorkoutView`)** | **Vollständig implementiert** | Einhand-Stepper + Custom `NumberPadSheet`, Ghost-Pacer, Double Progression, Live-Coaching (`Zu leicht`, `0 RIR · Limit (+30s)`, `< minReps`-Reduktion), `Gerät besetzt` + Rücksprung, Geräte-Setup-Speicher, Aufwärmrechner, Minimieren/Fortsetzen, Spotify-sicherer Web-Audio-Pausentimer (Signalgrün), Screen Wake Lock, `WorkoutSummaryModal`. |
| **Fortschritt & 3D-Muskelatlas (`Dashboard`, `ProgressView`)** | **Vollständig implementiert** | Interaktiver CC0-3D-Muskelatlas (männlich & weiblich, Honed-Basalt-Shader + glühende Thermal-Heatmap), kompaktes Muskel-Detail-Sheet mit Übungs-Aggregation & Wochenschnitt, Wochenziel + Serie + einzeiliger Rekord-Marquee, Kraftentwicklung, konfigurierbare Körpermaße + Apple-Health-ähnliche SVG-Charts, Inline-Accordion unter *Kraft*, editierbare *Historie* inkl. Demo-Profile. |
| **Lokale Persistenz & Backup (`Dexie v2`)** | **Vollständig implementiert** | Offline-First IndexedDB (`training-partner-db`, Schema v2 mit atomarer v1→v2-Migration, Profile & unabhängige Plankopien), validierter JSON-Export/-Import. |
| **Multi-User-Onboarding & Plan-Vorlagen** | **Teilweise implementiert** | Geführtes lokales Onboarding (`OnboardingFlow.tsx`) inkl. Stil-/Körperansicht-Wahl, 6+ Vorlagen (u. a. Ganzkörper, Upper/Lower, Glutes/Frauen-Fokus, 6-Tage-PPL, Torso/Limbs), eigener Plan-Builder, Übungstausch & eigene Übung. **Fehlt:** echte Nutzerkonten/Auth, EN-Übersetzung im Onboarding, Körpergewicht-/Erfahrungs-Kalibrierung. |
| **Internationalisierung (DE / EN)** | **Teilweise implementiert** | Typsicheres Fundament (`src/i18n/de.ts`, `en.ts`, `catalog.ts` mit allen 53 Seed-Übungen & Einheitsnamen) greift in Home, Active Workout, Rest Timer, Summary, Progress/Dashboard/Atlas, Plan & Navigation. **Fehlt:** `OnboardingFlow`, dynamische Engine-Strings (`progression.ts`, `schedule.ts`), `Woche planen`-Sheet-Details. |
| **Übungskatalog & Trainingsintelligenz** | **Teilweise implementiert** | 53 Übungen (stark maschinen-/Technogym-lastig, historisch auf Top Sports Leinfelden zugeschnitten). Double Progression, 3-Session-Plateau, 80-kg-Skala. **Fehlt:** Langhantel-Grundübungen (Barbell Squat, Bench, Deadlift, OHP), Video-/Illustrations-Demos, Fractional Sets (`0,5` für Sekundärmuskeln), Deload-Steuerung, geschlechts-/gewichtsfaire Kraftstandards, Equipment-Filter beim Start/Swap. |
| **Hintergrund-Timer, Live Activities & Wearables** | **Fehlend** *(Plattform-Limit PWA)* | iOS friert PWA-WebKit im Hintergrund ein → kein Ton bei TikTok/Instagram/Sperrbildschirm, keine iOS Live Activity / Dynamic Island, keine Apple Watch / Wear OS App, kein Apple Health / Health Connect Sync. |
| **Cloud-Sync, Konten & Monetarisierung** | **Fehlend** *(Geplant)* | Keine Authentifizierung, kein Multi-Device-Sync, keine Paywall/Abo-Infrastruktur, kein CSV-Import von Strong/Hevy. |
| **Ernährungsbereich** | **Geplant** *(Phase 3, nicht bewertet)* | Bewusst ausgeklammert; `bodyMetrics` + `Dexie v2` legen erste Basis. |

### 2.3 Verifizierte Live-Audit-Befunde (`390×844` Mobile-Viewport)
Die direkte Inspektion der laufenden App (`http://localhost:5173/`, 0 Console-/WebGL-Fehler) zeigte neben einer insgesamt hochwertigen Optik folgende reale Defekte/Friction-Points:
- **Home (`Training`):** Text-Links (`Woche planen`, `Verschieben`, `Wechseln`) sind nur `19,5 px` hoch (zu klein für schwitzige Finger); lange Übungsnamen brechen mitten im Wort ab (`Rudermaschine mit Brustpolster (b...`).
- **Active Workout:** Chip `0 RIR · Limit (+30s Pause)` bricht unschön zweizeilig um; bei aktivem Timer + `BottomTabBar` sind ~135 px am unteren Rand belegt und verdecken initial `Vorherige / Nächste`.
- **Progress (Empty State):** Im leeren Zustand weist `Körperwerte` an *„Tippe auf ein Maß, um den ersten Wert einzutragen.“*, aber `Gewicht · 7-Tage-Ø` ist `disabled` (nur `Bauchumfang` ist klickbar) — klarer UX-Widerspruch.
- **Progress (`Strength`-Accordion):** Im aufgeklappten Balken überlappt `(Maßstab)` mit `noch +5 kg oder +4 Wdh. bis Fo...`; Stufen-Labels unter dem Balken werden abgeschnitten (`Durchsch...`, `Fortgesch...`).
- **Plan & Daten:** Im `+ Übung`-Modal rendern die `<select>`-Felder in WebKit/Chromium z. T. doppelte Dropdown-Pfeile (native `▼` + Chevron) und ungleiche Button-Höhen; im Plan-Accordion bricht `Schritt ±2,5 kg` unschön um; Reorder-Buttons (`↑`/`↓`) sind nur `32×32 px`; der Pausen-Ton-Switch hat kein `aria-label`; `"Plan V2 Standardwerte wiederherstellen"` zeigt Endnutzern interne Versions-Begriffe.

---

## 3. Marktanalyse und Markttrends

### 3.1 Marktgröße & Finanzdynamik (2025–2026)
- **Globales Marktvolumen:** Je nach Abgrenzung liegt der globale Fitness-App-Markt 2025/2026 zwischen **13,9 Mrd. USD und 15,9 Mrd. USD** (reine B2C-Fitness-Apps; inklusive breiterer Digital-Wellness- und Hardware-Ökosysteme über 28–29,5 Mrd. USD) *(Quellen: Grand View Research, Fortune Business Insights, Business of Apps, Statista via CompaniesHistory)*.
- **Wachstumsverlagerung von Downloads zu ARPU:** Weltweite Downloads stagnieren praktisch (~3,96 Mrd. in 2025, < 1 % Wachstum). Gleichzeitig stiegen die **In-App-Purchase-Umsätze (IAP) 2025 um ~13 % auf 4,5 Mrd. USD**. Der Markt wächst also nicht mehr über Masse, sondern über **höhere Zahlungsbereitschaft und Jahresabos** (~80 % des Umsatzes aus Abos, davon ~61 % aus Jahresplänen).

### 3.2 Retention, Churn & Abo-Müdigkeit (Brutale Marktrealität)
Fitness-Apps weisen eine der härtesten Abwanderungskurven der gesamten App-Ökonomie auf:
- **Retention-Benchmarks:** Day 1: **20–27 %** · Day 7: **7–15 %** · Day 30: **3–8 % Median** *(Quellen: RetentionCheck, Sahha, FitnessRefined, ASO Benchmarks)*.
- **Churn:** Median **9,2–11 % monatlicher Churn**; **55–68,4 % jährlicher Abo-Churn** (rund zwei Drittel der Jahresabonnenten verlängern nicht). Nach dem Januar-Peak (+46 % Installs am 1. Januar) springen 40–60 % bereits im Februar ab.
- **Hauptkündigungsgründe:** Motivationsverlust/fehlende sichtbare Ergebnisse (~38 %), kostenlose Alternativen (~25 %), Preis-Leistungs-Empfinden bei steigender Abo-Müdigkeit sowie Monotonie statischer Pläne.

### 3.3 Strukturelle Trends im Krafttrainings-Segment 2025/2026
1. **Utility schlägt Video-Content:** Krafttrainings-Tracker (Logbook + Progression) binden deutlich stärker als generische Workout-Video-Apps, weil sie ein **Daten-Ökosystem mit Wechselkosten** (Trainingshistorie, PRs, Gewichtsverlauf) aufbauen.
2. **Ernüchterung bei „Black-Box-KI“ → Trend zu transparenter, regelbasierter Intelligenz:** Über 28 % der Fitness-Apps werben mit „KI“, doch erfahrene Trainierende lehnen zufällige KI-Workout-Generatoren (Fitbod-Kritik) zunehmend ab. Der erfolgreiche Launch von **MacroFactor Workouts (Januar 2026)** bestätigt diesen Trend: transparent regelbasierte Progression statt intransparenter KI-Magie.
3. **Wachstum der weiblichen Krafttrainings-Zielgruppe:** Krafttraining & gezielter Unterkörper-/Glute-Aufbau gehören zu den am stärksten wachsenden Segmenten (Erfolg von *Ladder*, Diskussionen auf `r/xxfitness`). Klassische Tracker ignorieren diese Zielgruppe optisch wie inhaltlich, während klassische Frauen-Apps (*Sweat*) oft zu zirkellastig und zu wenig progressionsorientiert sind.
4. **Ökosystem-Erwartung (Lockscreen & Watch):** **iOS Live Activities / Dynamic Island** für den Pausen-Timer und **Apple Watch / Wear OS** sind 2025/2026 bei zahlenden iOS-Nutzern vom „Nice-to-have“ zum **hygienischen Kaufkriterium** geworden.
5. **Marktbewegung durch Ausfälle & Preis-Schocks:** Die Einstellung von **Gymshark Training** (inkl. Datenverlust-Berichten) setzt hunderttausende suchende Nutzer frei; gleichzeitig stoßen Extrempreise wie **RP Hypertrophy (~300 USD/Jahr)** und **MyoAdapt (~220 USD/Jahr)** auf breiten Community-Widerstand.

---

## 4. Zielgruppenanalyse

| Zielgruppe | Kernbedürfnis | Größte Frustration | Zahlungsbereitschaft (geschätzt) | Fit für unsere App |
| :--- | :--- | :--- | :--- | :--- |
| **1. Strukturierte Gym-Trainierende (6–36 Mon. Erfahrung, Hypertrophie / Ästhetik / Recomp, m & w)** | Schnelles Loggen, klare Gewichts-/Wdh.-Steigerung, flexibler Wochenplan, motivierende Fortschritts-Visualisierung | Hevy/Strong sagen nicht *wie* man steigert; Fitbod würfelt Übungen; RP kostet 300 $/J; Gym-App bricht Musik/Fokus | **Hoch** (40–75 €/Jahr oder 90–130 € Lifetime) | **Exzellent (Primärzielgruppe)** |
| **2. Berufstätige / Studierende mit Zeitdruck & wechselndem Alltag** | 30–50 Min. effektiv trainieren, Tage flexibel schieben, Express/Wenig-Schlaf-Option | Starre Mo/Mi/Fr-Pläne verfallen; besetzte Geräte zur Rushhour zerstören den Ablauf | **Mittel–Hoch** (35–60 €/Jahr) | **Sehr hoch (Primär-Untersegment)** |
| **3. Ambitionierte Frauen im Krafttraining (Glutes / Unterkörper / Ganzkörper)** | Evidenzbasierte, echte Kraftpläne (keine HIIT-Hüpf-Videos), ästhetisches UI, weiblicher Muskelatlas & relevante Körpermaße | Entweder „Bro-UI“ ohne passende Splits/Atlas oder „Sweat“-Zirkel ohne echtes Progressive Overload | **Hoch** (50–90 €/Jahr, vgl. Ladder) | **Sehr hoch (Wachstums-Hebel)** |
| **4. Datenorientierte All-in-One-Recomp-Nutzer (Training + später Ernährung)** | Training, Körpergewicht-Trend (7-Tage-Ø), Umfänge & künftig Ernährung in einer ruhigen App | Fragmentierung über 2–3 teure Abos (z. B. Hevy + MyFitnessPal/Yazio) | **Sehr hoch** (60–100 €/Jahr im Bundle, vgl. MacroFactor) | **Strategische Kernzielgruppe ab Phase 2/3** |
| **5. Absolute Anfänger (0–6 Mon.)** | Klare Führung, Übungs-Videos/Technik-Cues, sichere Startgewichte | Überforderung durch Fachbegriffe (RIR, e1RM), Angst vor falscher Ausführung | **Mittel** (hoher Churn nach 30 Tagen) | **Sekundär** (erst mit Übungs-Demos & sanfterem Tag-1-Onboarding) |
| **6. Hardcore-Powerlifter / Wettkampf-Bodybuilder** | %-1RM-Wellen, RPE-Tabellen, komplexe Mesocycles, Excel-Export, Desktop-Builder | Zu wenig Spezialisierung (keine komplexe Periodisierungs-Skriptsprache wie Liftosaur) | **Mittel–Hoch** (aber kleine Nische, sehr kritisch) | **Bewusst NICHT fokussieren** (erzeugt Feature Creep) |

**Klare Zielgruppen-Entscheidung (Fokus gegen Verwässerung):**
- **Primärzielgruppe:** **Ambitionierte, alltagsorientierte Kraft- & Ästhetik-Trainierende (männlich & weiblich, ~18–40 Jahre, 3–36 Monate Erfahrung)**, die im Fitnessstudio strukturiert Muskeln aufbauen / Recomp betreiben, **kein** Social-Media-Bloat wollen, schnelle 5-Sekunden-Bedienung zwischen den Sätzen erwarten und bereit sind, für ruhiges Premium-Design + transparente Progressions-Intelligenz fair zu zahlen.
- **Sekundärzielgruppe:** Wiedereinsteiger & fortgeschrittene Einsteiger mit klarem Planwunsch (sobald Übungs-Visualisierungen & realistische Startgewichte stehen).

---

## 5. Konkurrenzanalyse und Competitive Benchmarking

### 5.1 Überblick über 12 relevante Wettbewerber (Stand 2025/2026)

| App | Kategorie / Philosophie | Typische US-Preise (Richtwerte) | Kernstärke | Hauptschwäche |
| :--- | :--- | :--- | :--- | :--- |
| **Hevy** | Moderner Social-Logger („Strava für Gym“) | Free (4 Routinen); Pro ~24 $/J · ~75 $ Lifetime | Beste Free-Version, schnelles UI, Web/Watch, Social Feed | Kaum echte Progression/Auto-Regulation; Social-Bloat nervt Solo-Nutzer |
| **Strong** | Minimalistischer Klassiker-Logger | Free (3 Routinen); Pro ~30 $/J · ~100 $ Lifetime | Blitzschnelles, ablenkungsfreies Loggen, starke Live Activities & Watch | Lange stagnierende Entwicklung, harte 3-Routinen-Grenze, null Coaching |
| **Fitbod** | Vollautomatischer KI-Workout-Generator | Trial, dann ~16 $/M · ~96 $/J | Equipment-Filter, spontane Hotel-/Home-Workouts, Recovery-Heatmap | „Random Workout Generator“, chaotische Übungswechsel, teuer |
| **Alpha Progression** | Datengetriebener Hypertrophie-Coach | Eingeschränkt Free; Pro ~60–80 $/J | Sehr starke Satz-für-Satz-Progression (RIR), in DACH (`r/FitnessDE`) top bewertet | Nüchternes UI, aggressivere Paywall, teils harte Gewichtssprünge, kein Desktop |
| **RP Hypertrophy** | Wissenschaftliche Mesocycle-Auto-Regulation | Kein Free; ~35 $/M · ~300 $/J | Systematische Volumen-Wellen (MEV–MRV) & Deloads nach Biofeedback | Extrem teuer, Volume-Creep am Block-Ende, Web-Wrapper-Anmutung, Online-Zwang |
| **Boostcamp** | Kuratierte Experten- & Reddit-Programme | Starkes Free; Pro ~60 $/J | Riesige Bibliothek bewährter Programme (GZCLP, PPL, Coach-Pläne) | Wenig dynamische Alltags-Anpassung; Paywall beim freien Editieren nervt |
| **StrengthLog** | Werbefreier Powerlifting-/Kraft-Logger | Sehr starkes Free; Pro ~109 $/J | Unlimitiertes werbefreies Loggen, Videos, seriöse schwedische Coaches | Teures Pro-Abo für primär manuelles Logbuch; fehlender Warm-up-Rechner |
| **JEFIT** | Traditioneller Allround-Tracker + riesige DB | Free (2 Pläne, Werbung); Elite ~70 $/J | Riesige Übungsdatenbank, Körpermaße, Web-Sync | Überladenes, altbackenes UI, Werbung in Free, frustrierende Paywall-Shifts |
| **MacroFactor Workouts** *(Neu Jan 2026)* | Regelbasierter Science-Coach + Nutrition-Ökosystem | ~72 $/J standalone · ~90 $/J im Bundle mit Nutrition | Transparente Regel-Logik (kein KI-Hype), Jeff-Nippard-Demos, Killer-Bundle | Noch junge Split-Auswahl, weniger visuelle Emotion/Differenzierung |
| **Gravl** *(Aufstrebend)* | Moderne KI-Progressions-App | 3 Workouts Trial; ~60–90 $/J | Schönes UI, Equipment-Profile, Apple Watch + Wear OS + Garmin | Gelegentlich aggressive KI-Sprünge, Watch-Sync-Bugs |
| **MyoAdapt** *(Aufstrebend 2025)* | Premium-Hypertrophie-Autopilot (Dr. Pak/Wolf) | ~220 $/J (Duo ~330 $/J) | Tiefgehende wissenschaftliche Auto-Regulation | Massiver Preis-Backlash, Start-Probleme (Online-Abhängigkeit, UI) |
| **Freeletics** *(Indirekt)* | KI-Bodyweight/HIIT-Coach (DACH stark) | Abo-only (mehrere Monate, kein echtes Free) | Hohe Markenbekanntheit in DACH, gute Bodyweight-Journeys | Schwach bei klassischem Studio-Krafttraining; massive Trustpilot-Kritik zu Abo-Fallen |
| **Liftin' / Ladder** *(Nischen-Benchmarks)* | Liftin': iOS-Native-Perfektion; Ladder: Coach-Teams (stark bei Frauen) | Liftin': moderates Abo/Lifetime; Ladder: Premium-Abo | Liftin': beste iOS Live Activities & Watch; Ladder: Top Glute-/Ästhetik-Struktur | Liftin': kein Coaching; Ladder: teuer, Audio-Coach stört Musik-Hörer |
| **Gymshark Training** *(Marktsignal)* | Ehemals kostenlose Influencer-App | Ehemals Free → **eingestellt/aus Stores entfernt** | Hohe Reichweite | Massive Datenverluste, Abstürze — tausende Nutzer suchen neue Heimat |

### 5.2 Competitive Benchmark Matrix (Skala: ●●●● Stark · ●●● Gut · ●● Basis · ● Schwach · — Fehlt)

| Dimension | **Unsere App (Ist)** | **Hevy** | **Strong** | **Alpha Prog.** | **Fitbod** | **RP Hyper.** | **Boostcamp** | **MacroFactor W.** | **Gravl** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Aktives Logging & Tempo** | ●●● | ●●●● | ●●●● | ●●● | ●●● | ●● | ●●● | ●●● | ●●● |
| **Alltags-Flexibilität (Domino, Express, Besetzt)** | **●●●●** | ●● | ● | ●● | ●●● | ● | ● | ●● | ●●● |
| **Progressive Overload & Live-Coaching** | ●●● | ●● | ● | ●●●● | ●● | ●●●● | ●●● | ●●●● | ●●● |
| **Regeneration & Deload-Intelligenz** | ●● | — | — | ●●● | ●●● | ●●●● | ● | ●●● | ●●● |
| **Übungskatalog & Demos/Videos** | ● | ●●●● | ●●● | ●●●● | ●●●● | ●●● | ●●● | ●●●● | ●●●● |
| **Dashboard & Fortschritts-Visualisierung** | **●●●●** *(3D-Atlas)* | ●●● | ●● | ●●● | ●●● | ●● | ●●● | ●●● | ●●● |
| **Visuelles Design & Produktidentität** | **●●●●** | ●●● | ●●● | ●● | ●●● | ●● | ●●● | ●●● | ●●●● |
| **Onboarding & Multi-User-Passung** | ●● | ●●● | ●●● | ●●● | ●●●● | ●● | ●●●● | ●●●● | ●●●● |
| **Offline-Fähigkeit & Datenschutz** | **●●●●** | ●●● | ●●●● | ●●● | ●● | ● | ●● | ●●● | ●● |
| **Lockscreen-Timer / Live Activities / Watch** | **—** *(PWA-Limit)* | ●●●● | ●●●● | ●● | ●●● | ● | ●● | ●●● | ●●● |
| **Cloud-Sync & Multi-Device** | **—** | ●●●● | ●●●● | ●●● | ●●● | ●●● | ●●● | ●●●● | ●●● |
| **Frauen-/Glute-Eignung (UI + Pläne + Atlas)** | **●●●** | ●● | ●● | ●●● | ●● | ●●● | ●●● | ●●● | ●●● |
| **Preis-Leistung / Fair-Monetarisierung** | *(offen)* | ●●●● | ●● | ●●● | ●● | ● | ●●●● | ●●●● *(Bundle)* | ●●● |

**Kernaussage der Matrix:** Unsere App ist in **4 Dimensionen bereits auf Spitzen- oder Über-Marktniveau** (Alltags-Flexibilität im Gym, 3D-Visualisierung, ruhiges OLED/Stone-Design, lokale Privatsphäre/Offline-First), hat aber **3 massive Lücken**, die im direkten Vergleich sofort auffallen: **(1) Lockscreen/Background-Timer & Watch**, **(2) Übungskatalog + visuelle Ausführungshilfen**, **(3) Cloud-Sync/Konten**.

---

## 6. Review Mining und Voice-of-Customer-Analyse

> **Methodischer Hinweis:** Die Auswertung basiert auf öffentlich zugänglichen Nutzerdiskussionen und Test-/Store-Auswertungen (2025–2026) über Reddit (`r/Fitness`, `r/naturalbodybuilding`, `r/weightroom`, `r/FitnessDE`, `r/xxfitness`, `r/Hevy`, `r/alphaprogression`, `r/MacroFactor`), App Store / Google Play Reviews und Trustpilot. Da kein vollständiger API-Abzug aller Store-Bewertungen vorlag, werden keine fiktiven Fallzahlen erfunden; die Einordnung trennt klar zwischen *appübergreifenden Marktproblemen*, *wiederkehrenden Beschwerden* und *Einzelfällen*.

### 6.1 Systematische Problem- & Chancen-Matrix aus echten Nutzerstimmen

| Thema | Einordnung | Betroffene Wettbewerber | Schweregrad | Zielgruppe | Konkrete Lösung für unsere App |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **1. Hintergrund-/Lockscreen-Timer stirbt oder nervt** | **Appübergreifendes Marktproblem** | Diverse Tracker; Lob für Strong/Hevy/Liftin' wenn es klappt | **Kritisch** | Alle Gym-Nutzer (bes. TikTok/Musik-Hörer) | **Capacitor iOS/Android Wrapper + native lokale Notifications + iOS Live Activity / Dynamic Island** (Pausen-Countdown + `+15s/-15s` direkt am Sperrbildschirm). |
| **2. „Random Workout Generator“ zerstört Progression** | **Wiederkehrende Hauptbeschwerde** | Fitbod (massiv), z. T. KI-Apps | **Hoch** | Fortgeschrittene, Hypertrophie, Frauen (`r/xxfitness`) | **Kein Zufalls-Generator!** Feste, transparente Splits + Double Progression behalten — genau wie MacroFactor Workouts es 2026 erfolgreich vormacht. |
| **3. Extrempreise & aggressive Abo-Fallen / Paywall-Verschiebungen** | **Appübergreifendes Marktproblem** | RP Hypertrophy (~300 $/J), MyoAdapt (~220 $/J), Freeletics (Trustpilot), Strong (3-Routinen-Cap), Boostcamp/Alpha | **Kritisch** | Preisbewusste Studierende & Berufstätige | **Großzügiges, werbefreies Free-Logging** (keine künstliche 3-Plan-Strafe), faires Jahresabo (~49 €/J), **Lifetime-Option**, klare Erinnerungs-Mail vor Verlängerung, kein Web-Kündigungs-Labyrinth. |
| **4. Volume-Creep & Überforderung bei Auto-Regulation** | **Wiederkehrende Beschwerde** | RP Hypertrophy, Alpha Progression (teils aggressive Gewichtssprünge) | **Mittel–Hoch** | Hypertrophie-Sportler | **Konservative, transparente Progression** mit >15%-Sprung-Schutz (bereits vorhanden!) + optionale, nie aufgezwungene Deload-Woche alle 5–8 Wochen. |
| **5. Zu viele Taps, Social-Bloat & „Updates brechen Muscle Memory“** | **Appübergreifendes Marktproblem** | Hevy (Social Feed), JEFIT (Clutter/Ads), Strong/StrengthLog (UI-Umstellungen) | **Hoch** | Solo-Trainierende im Gym | **Kein Social-Feed-Zwang!** Ruhiges, stabiles Active-Workout-Layout mit 1-Tap-Satzabschluss und ≥44 px Touch-Targets dauerhaft schützen. |
| **6. Besetzte Geräte zur Rushhour zerstören den Plan** | **Appübergreifendes Marktproblem** | Strong, Boostcamp, RP, Gravl | **Hoch** | Commercial-Gym-Nutzer | **Unser bestehender `Besetzt`-Button inkl. 1:1-Ersatz & automatischem Rücksprung ist bereits ein echter Marktvorteil** — weiter stärken (Equipment-Filter + breiterer Katalog). |
| **7. Datenverlust beim Gerätewechsel / App-Logout** | **Wiederkehrende Beschwerde (Vertrauens-Killer)** | Gymshark Training (massiv), lokale Apps ohne Sync | **Kritisch** | Alle Nutzer mit >3 Monaten Historie | **Offline-First behalten**, aber optionalen **Cloud-Sync (Supabase/iCloud)** + Ein-Klick-Export (JSON/CSV) als Sicherheitsnetz ergänzen. |
| **8. Fehlende Historie & fehlender Aufwärmrechner mitten im Training** | **Wiederkehrende Beschwerde** | StrengthLog (kein Warm-up-Rechner, Historie versteckt), Boostcamp | **Mittel** | Kraft- & Hypertrophie-Sportler | **Bereits unsere Stärke** (Ghost-Pacer + Aufwärmrechner inline); noch verbessern durch 1-Tap-Verlaufskurve direkt aus dem aktiven Training heraus. |
| **9. Schwache/unpassende Programme & UI für Frauen** | **Unzureichend bedientes Bedürfnis** | Hevy/Strong (keine Pläne), Sweat (zu HIIT-lastig), Fitbod (chaotisch) | **Mittel–Hoch** | Ambitionierte weibliche Kraftsportlerinnen | **Bereits stark gestartet** (Rosé/Beige-Themes, weiblicher 3D-Atlas, Glute/Lower-Splits, Hüft-Maß) — konsequent ausbauen inkl. frauenspezifischer Kraftskalen & Übungs-Demos. |
| **10. Wechselhürde (Verlust alter Trainingshistorie)** | **Wiederkehrender Wechsel-Blocker** | Alle neuen Marktteilnehmer | **Hoch** | Wechsler von Hevy / Strong / FitNotes | **Strong- & Hevy-CSV-Importer** bauen! Wer 2 Jahre Hevy-Daten in 10 Sekunden importieren kann, wechselt 5× eher. |

### 6.2 Wofür Nutzer tatsächlich bezahlen (Evidenz aus Community & Reviews)
Nutzer zahlen **nicht** für bloßes Zahlen-Aufschreiben (dafür reicht Hevy Free / StrengthLog Free / Excel). Zahlungsbereitschaft entsteht nachweislich bei **vier konkreten Werttreibern**:
1. **Kognitive Entlastung durch vertrauenswürdige Progression:** *„Sag mir heute genau, welches Gewicht und wie viele Wiederholungen ich anpeilen soll — und warum.“* (Alpha Progression, MacroFactor Workouts).
2. **Sichtbarer, motivierender Langzeit-Fortschritt:** Tiefe Statistiken, Muskel-Balance, Körperentwicklung & Rekord-Historie ohne 3-Monats-Sperre (Hevy Pro).
3. **Nahtlose Ökosystem-Integration:** Lockscreen Live Activities, Apple Watch, Cloud-Sync & später das **Training + Ernährung Bundle** (MacroFactor-Beweis: 90 $/Jahr Bundle hat extrem hohe Akzeptanz).
4. **Abo-Vermeidung via Lifetime-Pass:** Gerade auf `r/FitnessDE` und `r/Hevy` greifen viele loyale Kraftsportler gezielt zur Einmalzahlung (~75–100 €).

---

## 7. UX/UI- und Product Audit

### 7.1 Informationsarchitektur & Navigation (Gesamtbild)
- **Stärke:** 3 klare Haupttabs (`Training`, `Verlauf`, `Plan`) statt überladener 5-Tab-Leisten mit Social Feed, Shop und Community. Die schwebende Pill-Tab-Bar und das ruhige Stone-Hintergrundsystem geben der App eine **eigenständige, hochwertige Markenidentität**, die klar aus der Masse grauer Tabellen-Apps heraussticht.
- **Schwächen:**
  - **Doppel-Identität zwischen `Home` und `Plan`:** Auf `Home` kann man Einheiten wechseln/verschieben und Wochen planen; unter `Plan` editiert man Slots und startet Onboarding. Das ist logisch, aber **die visuelle Qualität fällt im `Plan`-Tab sichtbar ab** (kleine `32×32`-Pfeile, weniger polierte Inputs/Selects, technischer Text „Plan V2 Standardwerte wiederherstellen“).
  - **Inkonsistente Internationalisierung:** Obwohl DE/EN in den Haupttabs bereits weitgehend funktioniert, fällt ein englischer Nutzer beim Öffnen von *Onboarding*, *Woche planen* oder bestimmten Coach-Headlines (`progression.ts`, `schedule.ts`) sofort wieder ins Deutsche zurück — im internationalen App-Store ein sicherer 1-Stern-Treiber.
  - **Code-Monolithen als UX-Risiko:** Durch 1.300–3.000 Zeilen pro View-Komponente schleichen sich leicht visuelle Regressions-Bugs ein (wie das überlappende `(Maßstab)` im `Strength`-Accordion oder der `disabled` Gewichts-Check-In im Empty-State).

### 7.2 Onboarding & Erster Eindruck (Time-to-Value)
- **Stärke:** Der neue Style-/Theme-Picker zu Beginn + der sanfte „Alles wird für dich vorbereitet“-Übergang schaffen echte **Emotion und Charakter** (ohne kindisches Maskottchen). Die Vorlagen-Auswahl (inkl. Glutes, Upper/Lower, PPL, Ganzkörper) und der Inline-Übungstausch sind inhaltlich sehr durchdacht.
- **Kritische Schwächen:**
  - **Körpergewicht & Trainingslevel werden nicht abgefragt**, obwohl die Engine später mit `80 kg` kalkuliert — ein vermeidbarer Vertrauensbruch am ersten Trainingstag.
  - **Kein schneller „Ich habe schon einen Plan / Import von Hevy/Strong“-Pfad** im Onboarding.
  - **Komplett auf Deutsch fest codiert** (`OnboardingFlow.tsx`).

---

## 8. Detaillierte Dashboard-Analyse (`HomeView` & `ProgressView / Dashboard`)

Da unsere App zwei zentrale Einstiegs-/Übersichtsflächen besitzt, bewerten wir beide getrennt:

### 8.1 Trainings-Startseite (`HomeView`) — „Was ist heute dran?“
- **Was hervorragend funktioniert:**
  - **Sofortige Handlungs-Klarheit (< 1 Sekunde):** Datum, Wochen-Ring, 7-Tage-Kalender mit Kürzeln (`GA`, `TA`, …), Hero-Karte mit Modus-Wahl (`Normal / Wenig Schlaf / Express`) und prominentem `Training starten`-Button.
  - **Minimiertes Training:** Die neue Live-Session-Karte ersetzt die Hero-Karte sauber ohne doppelte CTAs.
- **Was fehlt / unnötig ist / verbessert werden muss:**
  - **Touch-Targets zu klein (Verifiziert im Live-Audit):** `Woche planen`, `Verschieben` und `Wechseln` sind nur `19,5 px` hoch → auf mindestens `40–44 px` Hit-Area (mit negativem Margin / Padding) vergrößern.
  - **Redundanz beim Körper-Check-In:** Gewicht & Umfänge erscheinen sowohl auf `Home` als auch unter `Verlauf → Körperwerte`. Das ist grundsätzlich sinnvoll (Home = schneller 2-Sekunden-Eintrag, Verlauf = Trend/Chart), **aber** auf Home sollte klar sichtbar sein, ob heute bereits eingetragen wurde (z. B. dezenter Haken/Datum) und ein Tap auf `7-Tage-Ø` sollte direkt ins Chart führen.
  - **Fehlender „Schnellstart / Freies Training“-Ausweg:** Wenn jemand spontan nur 20 Minuten Arme oder Bauch machen will, zwingt die Hero-Karte immer über eine Plan-Vorlage.

### 8.2 Fortschritts-Dashboard (`ProgressView / Dashboard`) — „Werde ich wirklich besser?“
- **Was hervorragend funktioniert:**
  - **3D-Muskelatlas (Honed Basalt + Thermal Glow):** Echtes Alleinstellungsmerkmal! Visuell sofort verständlich, emotional motivierend, geschlechtsumschaltbar und Social-Media-/Viralitäts-tauglich (TikTok/Instagram Reels!).
  - **Kompaktes Muskel-Detail-Sheet:** Nach dem Refactoring (Wochenschnitt, Perioden-Delta, aggregierte Übungs-Balken) endlich ohne Endlos-Scroll.
  - **Ruhige Wochenziel-Karte:** Ring + Serie + einzeiliger Daten-Insight + Marquee-Rekord-Zeile.
- **Kritische Schwächen & Lücken:**
  1. **Empty-State-Bug (`Körperwerte`, live verifiziert):** Text fordert zum Antippen auf, aber `Gewicht` ist `disabled`! Muss im Empty-State direkt das `NumberPadSheet` öffnen.
  2. **Keine „Outside-the-Gym“-Öffnungsgründe über die ersten Wochen hinaus:** Außerhalb des Trainings fehlt ein **wöchentlicher Rückblick („Deine Woche im Überblick“)** (z. B. am Sonntagabend: geschaffte Einheiten, neue PRs, stärkste Muskelgruppe, Volumen-Balance).
  3. **`Strength`-Tab-Visualisierung (`Kraft`):** Das neue Inline-Accordion löst das Scroll-Problem, aber die **80-kg-Skala kollidiert visuell auf 390 px Breite** (`(Maßstab)` überlappt mit Text, Labels abgeschnitten) und wirkt mit den alten bunten Tier-Farben stilistisch noch wie eine ältere App-Generation im Vergleich zum edlen Basalt-Dashboard.
  4. **Fehlende Share-Card (Organisches Wachstum):** Der 3D-Muskelatlas + Wochen-PRs wären die perfekte 1-Tap-Share-Card für Instagram/TikTok/WhatsApp — derzeit nicht vorhanden.

### 8.3 Evidenzbasiertes Ziel-Konzept für das Dashboard
1. **Home (Operativ, < 5 Sekunden):** Header + Ring → 7-Tage-Leiste (`44 px` Targets) → Heute fällige Einheit (1 Tap Start) → kompakter Check-In (Gewicht/Fokus-Maß) → Look. *Keine langen Analysen auf Home.*
2. **Progress / Überblick (Reflektiv, 30–60 Sekunden):** Zeitraum-Steuerung → Wochenziel + Rekord → **3D-Muskelatlas (mit Fractional-Set-Toggle `0,5` für Sekundärmuskeln)** → Top-3-Kraftentwicklung (mit echten Verlaufs-Pfeilen) → Körperwerte (alle direkt antippbar, auch leer!) → 1-Tap-Wochenbericht / Share-Card.

---

## 9. Detaillierte Analyse des aktiven Trainingsmodus (`ActiveWorkoutView`)

Der aktive Trainingsmodus wurde gezielt gegen das reale Nutzungsszenario (**„Rein → 5 Sekunden Satz eintragen → TikTok/Musik → Ping → nächster Satz“**) auditiert.

### 9.1 Was bereits auf Top-Marktniveau ist
- **1-Tap-Satz-Abschluss mit Vorausfüllung:** Gewicht und Wiederholungen aus der letzten Session / Progression sind vorausgefüllt. Im Idealfall reicht **exakt 1 Tap** auf den großen `52×52 px` weißen Abhaken-Button → grüner Sweep + Haken-Animation + automatischer Start der grünen Satzpause.
- **Einhand-Stepper + Custom `NumberPadSheet`:** Große `−` / `+`-Zonen ohne lästige iOS-Systemtastatur; alle `<input>`-Felder nutzen `≥ 16 px` gegen iOS-Zoom.
- **Ghost-Pacer & Live-Coaching:** `Vorher: 80 × 10` direkt an jeder Satz-Karte, PR-Erkennung live im Satz, `Zu leicht (+Step)` passt Folgesätze sofort an, `0 RIR · Limit (+30s)` verlängert die laufende Pause.
- **„Gerät besetzt“-Flow:** 1:1-Ersatzwahl („Nur heute“ vs. „Dauerhaft Favorit“) behält eigenes Gewicht & Setup und springt nach Abschluss automatisch zur übersprungenen Übung zurück — besser als bei Hevy und Strong!
- **Ruhige Hierarchie:** Klarer, theme-getönter dunkler Hintergrund ohne ablenkende Steintextur; leiser Glas-`Beenden`-Button (leuchtet erst grün, wenn alle Sätze fertig sind); signalgrüner Pausentimer mit sofort lesbarer `17px`-Restzeit; Minimieren via `<` oder `Aktiv`-Tab.

### 9.2 Konkrete Friction Points & Lücken entlang der Gym-Journey

| Phase | Identifizierter Friction Point | Schweregrad | Konkrete Verbesserung |
| :--- | :--- | :---: | :--- |
| **Zwischen den Sätzen (TikTok / Lockscreen)** | **Kein Ton im Hintergrund & keine Live Activity** (iOS-PWA-Limit). Nutzer verpasst das Pausenende, scrollt 4 Minuten auf TikTok statt 90 s Pause. | **Kritisch** | Native Hülle via **Capacitor** + lokale `UNUserNotificationCenter`-Benachrichtigung + **iOS Live Activity / Dynamic Island** mit Countdown & `+15s`. |
| **Nach dem Satz abhaken** | Live-Feedback-Chip `0 RIR · Limit (+30s Pause)` bricht auf `390 px` zweizeilig um (`+30s` / `Pause`). | **Mittel** | Text kürzen auf **`Limit (+30s)`** und **`Zu leicht (+2,5 kg)`** — passt garantiert einzeilig und liest sich schneller. |
| **Viewport während laufendem Timer** | `FloatingRestTimer` + `BottomTabBar` belegen zusammen ~`135 px` unten; verdecken initial `Vorherige / Nächste`. | **Mittel** | Im aktiven Trainingsmodus die **`BottomTabBar` optional ausblenden** (man hat ja bereits `<` oben links zum Minimieren!) — gewinnt sofort **~72 px wertvolle Bildschirmhöhe** und macht den Trainingsmodus maximal ruhig und fokussiert! |
| **Fehlerkorrektur / Spontane Änderung** | Man kann im laufenden Workout **keine zusätzliche Übung spontan hinzufügen** (nur bestehende tauschen) und **keinen Satz-Typ** markieren (z. B. Dropset / Myo-Reps / Warm-up-Markierung im Log). | **Mittel** | Kompaktes `+ Übung`-Symbol am Ende der Übungs-Pill-Leiste; optionale Satz-Tags (Warm-up / Dropset) ohne Standard-Screen zu überladen. |
| **Technik-Check bei neuer Übung** | `Info`-Button zeigt nur Text-Stichpunkte (oft noch auf Deutsch) — kein visuelles Ausführungsbild / keine Muskel-Mini-Grafik. | **Mittel–Hoch** | Kompakte, minimalistische Vektor-/Lottie-Ausführungsgrafiken (kein schweres Video-Streaming nötig, 100 % offline-fähig!). |
| **Hantelscheiben / Freihanteln** | Kein **Plate Calculator** (Scheiben-Rechner) im `NumberPadSheet` bei Langhantel-Übungen. | **Niedrig–Mittel** | Dezenter, einblendbarer Scheiben-Streifen (`20 + 10 + 2,5 kg je Seite`) direkt im `NumberPadSheet` (nur bei Langhantel-Übungen). |
| **Abgebrochene / Teil-Sessions** | `TRAIN-001`: Wenn ein Nutzer nach 3 von 5 Übungen abbrechen muss, werden offene Sätze ignoriert, aber die Session zählt im Wochenplan voll als erledigt, ohne Markierung als „Gekürzt“. | **Mittel** | Option „Teilweise abgeschlossen“ / saubere Kennzeichnung in Historie & Wochen-Balance. |

---

## 10. Analyse der Trainingslogik und Trainingsintelligenz (Sportwissenschaftliche Bewertung)

### 10.1 Stärken (bereits evidenzbasiert)
- **Double Progression (`progression.ts`):** Sauber implementiert, inkl. Sonderlogik für `assisted`-Übungen (weniger Gegengewicht = schwerer!), `bodyweight_plus`, `per_hand` und >15%-Sprung-Schutz gegen Tippfehler.
- **Realistische RIR-Steuerung:** Standard-Ziel 1–2 RIR entspricht dem aktuellen sportwissenschaftlichen Konsens (0–3 RIR maximiert mechanische Spannung bei kontrollierbarer ZNS-Ermüdung).
- **Wochenrotation & Auto-Balance (`schedule.ts`):** Vermeidet den klassischen „Montag verpasst = Beintag gestrichen“-Fehler. Uhrzeit-bewusste 18h/42h-Richtwerte und Comeback-Lastanpassung nach ≥ 10 Tagen Pause sind alltagsnah und ehrlich nicht-blockierend kommuniziert.
- **Gerätegerechter Aufwärmrechner:** Berücksichtigt `minWarmupKg` und `stepKg` — ein Feature, das selbst *StrengthLog* fehlt.

### 10.2 Sportwissenschaftliche & algorithmische Schwächen (Handlungsbedarf)

1. **Veraltete Volumen-Zählung ohne Fractional Sets (Pelland et al. 2025):**
   - *Ist-Stand:* Der Muskelatlas und `recomp.ts` zählen indirekte/sekundäre Sätze (z. B. Trizeps beim Bankdrücken, Bizeps beim Rudern) aktuell mit **0,0** (nur als Hinweis „zusätzlich beteiligt“).
   - *Wissenschaftlicher Stand:* Die große Meta-Regression von **Pelland et al. (2025, *Sports Medicine*, 67 Studien, 2.058 Teilnehmer)** zeigt, dass **Fractional Sets (0,5 pro Sekundärsatz)** das Hypertrophie-Volumen am genauesten vorhersagen.
   - *Empfehlung:* Im Muskelatlas und der Volumen-Bilanz **0,5-Gewichtung für Sekundärmuskeln** einführen (mindestens als transparente Berechnung oder Option) — sofort ein starkes wissenschaftliches Differenzierungsmerkmal.

2. **Fehlendes Deload- & Ermüdungsmanagement:**
   - *Ist-Stand:* Es gibt eine 3-Session-Plateau-Warnung auf Übungsebene und den manuellen `Wenig Schlaf`-Modus, aber **keine systematische Deload-Erkennung oder -Woche**.
   - *Wissenschaftlicher Stand:* Bei konstantem Training nahe am Muskelversagen (0–2 RIR) akkumulieren ZNS- und Gelenkermüdung nach 4–8 Wochen. Ein geplanter oder reaktiver Deload (-30 bis -50 % Sätze bei moderater RIR 3–4) verhindert Plateaus und Verletzungen.
   - *Empfehlung:* **Reaktiver Deload-Vorschlag** (kein starrer RP-Zwang!): Wenn ≥ 2 Hauptübungen stagnieren *oder* der Nutzer 6+ Wochen ohne Pause durchtrainiert hat, bietet die App einmalig eine **1-Tap-Deload-Woche** (-40 % Sätze, gleiches Gewicht, +2 RIR) an.

3. **Unfaire / Ein-Personen-Kraftskala (`standards.ts`) & Startgewicht-Bias:**
   - *Ist-Stand:* Kraftskala und `calibrateStartWeight` fallen ohne Körpergewichtseintrag auf **80 kg (männlich)** zurück; es gibt **keine weibliche Kraftskala**. Eine 58-kg-Frau wird mit männlichen 80-kg-Werten bewertet (auch mit linearer Gewichtsskalierung ist die Oberkörper-Kraftrelation biologisch verzerrt — Frauen liegen relativ im Oberkörper typischerweise bei ~55–65 % und im Unterkörper bei ~75–85 % männlicher Relativstandards).
   - *Empfehlung:* **Geschlechts- und gewichtsabhängige Standards** (männlich / weiblich / neutral) und **keine vorausgefüllten 80-kg-Schätzwerte** ohne bekanntes Körpergewicht.

4. **Eingeschränkter Übungskatalog & fehlendes Equipment-Profil:**
   - *Ist-Stand:* 53 Übungen, stark auf Technogym-Geräte zugeschnitten. Klassische Basisübungen fehlen teilweise komplett (z. B. Langhantel-Bankdrücken, Langhantel-Kniebeuge, konventionelles/rumänisches Langhantel-Kreuzheben, Overhead Press, Dips frei, Klimmzüge frei, T-Bar-Row, Hip Thrust Langhantel getrennt von Maschine).
   - *Empfehlung:* Katalog gezielt auf **~120–150 kuratierte, qualitativ hochwertige Übungen** erweitern (Langhantel, Kurzhantel, Kabel, Maschine, Körpergewicht) + **Gym-/Equipment-Profil** (Homegym, Standard-Studio, Nur Kurzhanteln), damit `Besetzt`-Alternativen und Vorlagen automatisch passen.

5. **KI-Strategie (Klarer Grundsatz gegen Gimmicks):**
   - **Kein Chatbot, kein zufälliger KI-Workout-Generator.**
   - **Sinnvolle Intelligenz = transparente, deterministische Regeln + leichtgewichtige Personalisierung:** Double Progression, Fractional-Set-Balance, reaktiver Deload, kontextuelle Satz-Anpassung (Wenig Schlaf / Express), smarte Geräte-Substitution nach Equipment-Profil und später die **Training × Ernährung × Körpergewicht-Kopplung** (z. B. im Defizit Volumen automatisch moderat halten, um Regeneration zu schützen).

---

## 11. Wirtschaftliche und strategische Bewertung

### 11.1 Positionierung & USP
Unsere App hat das Potenzial, eine **sehr klare, noch nicht besetzte Mitte** einzunehmen:
- **Gegen Hevy / Strong:** Genauso schnell und ruhig, aber **mit echtem, transparentem Progressions-Coaching, Alltags-Flexibilität (Domino, Express, Besetzt) und emotionalem 3D-Muskelatlas** — ohne Social-Media-Lärm.
- **Gegen Alpha Progression / RP Hypertrophy / MyoAdapt:** Wissenschaftlich fundiert und regelbasiert, aber **deutlich schöner, ruhiger, schneller im Gym, ohne Volume-Creep-Stress und zu einem Bruchteil des Preises**.
- **Gegen Fitbod:** Strukturierte Pläne mit echtem Fortschritt statt zufälligem Übungs-Roulette.
- **Langfristiger Burggraben (Moat):** Sobald Phase 2 (**Ernährung**) integriert ist, entsteht ein **geschlossener Recomp- & Leistungs-Loop** (ähnlich wie das 2026 extrem gefeierte *MacroFactor*-Ökosystem — aber **in einer einzigen, nahtlosen App** statt zweier getrennter Apps und mit starkem visuellem 3D-Fokus).

### 11.2 Monetarisierungsmodell (Empfehlung gegen Abo-Müdigkeit)
Aus dem Review Mining und den 2025/2026-Marktdaten (61 % Umsatz aus Jahresabos, aber 55–68 % Annual Churn und starke Abneigung gegen künstliche Free-Sperren) ergibt sich ein **faires „Freemium + Fair Annual + Lifetime“-Modell**:

| Tier | Preis-Korridor (DACH/EU) | Enthaltene Funktionen | Strategische Begründung |
| :--- | :--- | :--- | :--- |
| **Free (Dauerhaft nutzbar, 0 Werbung)** | **0 €** | Unbegrenztes Workout-Logging, bis zu 1 aktiver Plan (aus allen Vorlagen oder eigenem Builder), Pausentimer + Live Activity, Ghost-Pacer, Basis-Historie (90 Tage), 3D-Muskelatlas (Standard-Ansicht). | Schlägt Strongs verhasste 3-Routinen-Sperre, vermeidet Frust-1-Sterne-Reviews, erzeugt echtes Vertrauen und Word-of-Mouth. |
| **Pro (Monatlich / Jährlich)** | **~6,99 €/Monat** oder **~49,99 €/Jahr** *(Einführung ~39,99 €/J)* | Unbegrenzte Historie & Langzeit-Charts, intelligente Progression + reaktiver Deload + Comeback-Steuerung, volle 3D-Atlas-Tiefenanalyse & Periodenvergleiche, alle Themes & Körpermaße, Cloud-Sync, CSV-Export & Hevy/Strong-Import. | Liegt klar unter Alpha Progression (~60–80 €), Fitbod (~96 €) und RP (~300 €) — süßer Spot für hohe Konversion & niedrigere Kündigungsrate. |
| **Lifetime (Einmalkauf)** | **~119–149 €** *(Early-Supporter ~89 €)* | Alle Trainings-Pro-Funktionen dauerhaft (exkl. etwaiger kostenintensiver KI-API-Zusatzfunktionen). | Starkes Kaufargument in DACH (`r/FitnessDE`) und bei Abo-müden Nutzern; bringt sofortigen Cashflow für ein kleines Team. |
| **Später: Pro+ Bundle (Training + Ernährung)** | **~79–89 €/Jahr** | Training Pro + komplettes Ernährungs-/Makro-/Recomp-Ökosystem. | Analog zu MacroFactors Erfolgsmodell (~90 $/J Bundle) — stärkster LTV- und Retention-Hebel. |

### 11.3 Risiken & Ressourcengrenzen (Kleines, KI-gestütztes Team)
- **Plattform-Risiko PWA vs. App Store:** Eine reine Web-PWA lässt sich extrem schwer monetarisieren (kein Apple In-App Purchase, keine App-Store-Auffindbarkeit, keine iOS Live Activities). **Capacitor-Wrapping + App Store / Play Store Release** ist wirtschaftlich zwingend.
- **Kopierbarkeit:** Der 3D-Muskelatlas und die Stone-Themes sind kurzfristig stark differenzierend, mittelfristig aber kopierbar. **Nicht leicht kopierbar** sind: (1) ein kompromisslos schneller, fehlerfreier Active-Workout-Flow, (2) langfristige Nutzerdaten-Bindung inkl. Import/Sync, (3) transparente Trainings- × Ernährungs-Kopplung und (4) authentischer Vertrauensaufbau (keine Abo-Fallen!).
- **Vermeidung von Überdehnung:** Ein kleines Team darf sich **nicht** in Social-Feeds, Coach-Marktplätzen, Video-Streaming-Hosting oder eigenem Wear-OS-Parallelbau verzetteln. Fokus: erst **iOS (Capacitor) + Android**, dann **Live Activities**, später gezielt **Apple Watch Companion**.

---

## 12. SWOT-Analyse

| **Stärken (Strengths)** | **Schwächen (Weaknesses)** |
| :--- | :--- |
| • Eigenständige, hochwertige Apple-OLED/Stone-Ästhetik (4 Themes) ohne Clutter | • Reine PWA: kein Hintergrund-Timer-Ton auf iOS, keine Live Activity, keine App-Store-Präsenz |
| • Interaktiver CC0-3D-Muskelatlas (männlich & weiblich) mit glühender Thermal-Heatmap | • Keine Cloud-Synchronisation / keine Konten (Datenverlust-Risiko bei Geräteverlust) |
| • Überlegene Alltags-Flexibilität (Domino-Shift, Auto-Balance, Express, Wenig Schlaf, Besetzt-Rücksprung) | • Zu kleiner, gerätelastiger Übungskatalog (53 Übungen) ohne Ausführungs-Grafiken/Demos |
| • Solide sportwissenschaftliche Basis (Double Progression, Ghost-Pacer, Warm-up-Rechner) | • Ein-Personen-Altlasten (80-kg-Männer-Kraftskala, fehlende Deloads & Fractional Sets) |
| • 100 % Offline-First, schnelle Bedienung, bereits gute Frauen-Grundlage (Atlas, Splits, Themes) | • Unvollständige EN-Lokalisierung (Onboarding, Engine-Strings) & große Monolith-Komponenten |

| **Chancen (Opportunities)** | **Risiken (Threats)** |
| :--- | :--- |
| • **MacroFactor-Effekt:** Steigende Nachfrage nach transparenter Regel-Intelligenz + späterem Training/Ernährung-Bundle | • **MacroFactor Workouts (2026)** und **Hevy** decken angrenzende Segmente bereits extrem stark ab |
| • **Gymshark-Vakuum & Abo-Müdigkeit:** Hunderttausende frustrierte Nutzer suchen faire, verlässliche Heimat | • Hohe Markt-Churn-Raten (D30: 3–8 % Median) und steigende Kundenakquise-Kosten (CAC) |
| • **Wachstumssegment weibliches Krafttraining:** Klarer Bedarf an ästhetischen, evidenzbasierten Glute-/Kraft-Apps | • Hohe Erwartungen an Apple Watch & Lockscreen-Widgets bei iOS-Premium-Nutzern |
| • **Organisches Social-Marketing (TikTok/Reels):** 3D-Basalt-Muskelatlas + Share-Cards sind visuell extrem teilbar | • App-Store-Review-Hürden bei Web-Wrappern (Capacitor-App muss sich nativ anfühlen + echten nativen Mehrwert bieten) |

---

## 13. Bewertung der aktuellen Wettbewerbsfähigkeit (0–100 Punkte)

> **Hinweis:** Alle Werte sind **analytische Experteneinschätzungen** auf Basis des Code-Audits, des Live-Audits (`390×844`) und der Wettbewerbsrecherche (Unsicherheitsbereich je Einzelkategorie ca. ±5 Punkte, Gesamtwert ±4 Punkte). Das Fehlen des Ernährungsbereichs fließt **nicht** negativ ein.

| Kategorie | Gewichtung | Score (0–100) | Gewichtet | Begründung & Vergleich zum Markt |
| :--- | :---: | :---: | :---: | :--- |
| **Aktiver Trainingsmodus** | 20 % | **72** | 14,4 | Sehr schneller 1-Tap-Satz-Loop, starkes `Besetzt`-Handling, Ghost-Pacer & Warm-ups (besser als Strong/StrengthLog). Abzug wegen fehlendem iOS-Background-Timer/Live Activity, 2-Zeilen-Chip-Wrap und fehlendem spontanen „+ Übung“. |
| **Trainingslogik & Trainingsqualität** | 15 % | **68** | 10,2 | Double Progression, Wochen-Auto-Balance und 18h/42h-Logik sind stark. Abzug für nur 53 gerätelastige Übungen, fehlende Fractional Sets (0,5), fehlende Deloads und fehlende Frauen-Kraftskala. |
| **Usability & Interaktionsdesign** | 15 % | **70** | 10,5 | Ruhige 3-Tab-Struktur, gute Einhand-Ergonomie im Satz, Inline-Accordion unter *Strength*. Abzug wegen kleiner Touch-Targets (`19,5 px` auf Home, `32 px` im Plan), Empty-State-Bug (`Gewicht disabled`), Text-Overlap im Strength-Balken und doppelter Select-Pfeile. |
| **Visuelles Design & Produktidentität** | 10 % | **84** | 8,4 | Klar über Marktdurchschnitt: Stone-Themes, edles OLED-Material, 3D-Basalt-Atlas mit Thermal Glow. Abzug für Stilbruch im `Plan`-Tab und ältere `StrengthTierBar`-Optik. |
| **Personalisierung & Trainingsintelligenz** | 10 % | **58** | 5,8 | Gutes Onboarding, 3 Session-Modi, Comeback-Modus. Abzug wegen fehlender Equipment-Profile, fehlender Körpergewichts-/Level-Kalibrierung beim Start und fehlender geschlechtsspezifischer Standards. |
| **Dashboard & Informationsarchitektur** | 10 % | **74** | 7,4 | Sehr klare Startseite + starker 3D-Atlas + kompaktes Muskel-Detail-Sheet. Abzug für Empty-State-Widerspruch, fehlenden Wochenrückblick und fehlende Share-Card. |
| **Fortschrittsanalyse & Statistiken** | 5 % | **66** | 3,3 | 7-Tage-Gewichtsschnitt, Umfänge, e1RM-Chart, editierbare Historie. Abzug für fehlenden CSV-Export in der Haupt-App, fehlende Muskel-Wochenvolumen-Ziele nach Fractional Sets und Strength-Balken-Bug. |
| **Motivation & Nutzerbindung** | 5 % | **64** | 3,2 | Wochen-Ring, Serie, PR-Marquee, 3D-Heatmap-Reveal, ehrliche Fortschritts-Insights. Abzug für fehlende Push-Erinnerungen, fehlenden Wochenrückblick und fehlende Share-Funktion. |
| **Differenzierung & Innovationspotenzial** | 5 % | **78** | 3,9 | Kombination aus 3D-Basalt-Atlas (m/w) + Alltags-Resilienz (Domino, Express, Besetzt) + ruhigem Design ist selten und stark positionierbar. |
| **Technische Produktreife** | 5 % | **44** | 2,2 | Starke Offline-DB (`Dexie v2`), 116 grüne Tests, sauberer TS-Build. Massiver Abzug für fehlende Native-App (Capacitor/App Store), fehlenden Cloud-Sync/Auth, unvollständiges i18n (Onboarding/Engine) und große Monolith-Komponenten. |
| **GESAMTBEWERTUNG** | **100 %** | — | **69,3 / 100** *(gerundet **69 / 100**, ±4)* | Gewichtete Summe über alle 10 Kategorien; starker Produktkern, aber 3–4 klare Marktstart-Blocker. |

### Standortbestimmung im Markt
- **Wo wir bereits besser sind als der Durchschnitt:** Alltags-Flexibilität (Domino-Verschieben, Auto-Balance, `Besetzt`-Rücksprung, Express/Wenig-Schlaf), visuelles Design & Ruhe, 3D-Muskelatlas (männlich & weiblich), lokale Privatsphäre.
- **Wo wir auf Marktniveau sind:** Schnelles Basis-Logging, Double Progression, Ghost-Pacer, Körpermaß-Verlauf, Basis-Onboarding.
- **Wo wir deutlich zurückliegen:** Native iOS/Android-Plattformreife (Lockscreen-Timer / Live Activities / App Store), Übungskatalog-Breite & Ausführungs-Demos, Cloud-Sync/Konten, CSV-Import von Wettbewerbern, geschlechts-/gewichtsfaire Kraftskalen & Deload-Steuerung.
- **Was aktuell einen erfolgreichen Marktstart verhindert:** (1) Fehlender Hintergrund-Timer/Live Activity auf iOS, (2) fehlender Cloud-Sync/Account, (3) zu enger maschinenlastiger Übungskatalog ohne Übungs-Demos, (4) noch unvollständiges Englisch (Onboarding/Engine) + die 5 verifizierten Live-UX-Bugs.

---

## 14. Gap Analysis

### Critical Gaps (Marktstart-Blocker — ohne diese nicht launchen)
1. **Native App-Hülle (Capacitor iOS/Android) + zuverlässiger Background-Rest-Timer & iOS Live Activity** — löst das #1-Gym-Problem („TikTok/Sperrbildschirm → Ping“) und ermöglicht App Store / Play Store + In-App-Käufe.
2. **Erweiterter Multi-User-Übungskatalog (~120–150 Übungen) + Equipment-Profil** — weg vom Top-Sports-Technogym-Bias hin zu Langhantel, Kurzhantel, Kabel, Maschine & Bodyweight (inkl. EN-Mapping).
3. **Konten & optionaler Offline-First Cloud-Sync (z. B. Supabase)** — verhindert Datenverlust bei Handywechsel (Lektion aus dem Gymshark-Debakel) und bereitet Multi-Device & Abo-Status vor.
4. **Live-UX- & Vertrauens-Fixes** — Empty-State `Gewicht` klickbar machen, `Strength`-Balken-Überlappung fixen, Touch-Targets ≥ `44 px`, `+ Übung`-Select-Pfeile bereinigen, `V2`-Jargon entfernen, `Limit (+30s)` einzeilig.
5. **100 % saubere DE/EN-Abdeckung** — inkl. `OnboardingFlow`, `Woche planen`-Sheet und Engine-Texte (`progression.ts`, `schedule.ts`).

### Must-haves (Nutzererwartung an eine Top-Trainings-App 2026)
6. **Kompakte, offline-fähige Übungs-Ausführungshilfen (Illustrationen / animierte Vektor-Demos)** + klare 2-Zeilen-Cues in DE/EN.
7. **Faire, geschlechts- & gewichtsabhängige Kraftskala + Onboarding-Abfrage (Gewicht/Erfahrung optional)** — eliminiert den 80-kg-Männer-Bias.
8. **CSV-Import von Hevy & Strong (+ eigener CSV-Export)** — senkt die Wechselhürde für bestehende Kraftsportler massiv.
9. **Spontanes `+ Übung` & flexible Satz-Typen im aktiven Workout** (Aufwärmsatz / Dropset optional markierbar).
10. **Sauberes Handling abgebrochener/gekürzter Trainings (`TRAIN-001`)**.

### Competitive Advantages (Hier schlagen wir die Konkurrenz)
11. **Fractional-Set-Muskelatlas (Pelland et al. 2025: 0,5 für Sekundärmuskeln)** — wissenschaftlich auf dem neuesten Stand, visuell im 3D-Basalt-Atlas umschaltbar/erlebbar.
12. **Reaktiver, nicht-nerviger Deload-Assistent** — erkennt nach 5–8 Wochen oder ≥ 2 Plateaus Ermüdung und bietet 1-Tap-Deload-Woche (schlägt RP Hypertrophy bei Ruhe & Flexibilität).
13. **Ultra-fokussierter Active-Workout-Screen ohne untere Tab-Bar** (spart ~72 px für den Rest-Timer; Minimieren bleibt via `<` oben links).
14. **1-Tap-Wochenrückblick & 3D-Atlas-Share-Card** — schafft einen echten Grund, die App sonntags zu öffnen, und liefert kostenlosen organischen Social-Media-Traffic (TikTok/Instagram Stories).

### Delighters (Emotionale Bindung ohne Kitsch)
15. **Kontextueller Scheiben-Rechner (Plate Calculator)** direkt im `NumberPadSheet` bei Langhantel-Übungen.
16. **Apple Health / Health Connect Sync** (Workouts + Körpergewicht automatisch bidirektional synchronisieren).
17. **Feine Taptic-Engine-Haptik (über Capacitor)** beim Abhaken von Sätzen, PRs und Pausenende.

### Nice-to-haves (Später, nach PMF)
18. **Apple Watch Companion App** (erst sinnvoll nach Capacitor-Release & stabilem Datenmodell — hohe Wartungskosten!).
19. **Weitere Sprachen (`es`, `fr`, `it`)** — durch unser neues `src/i18n/catalog.ts`-Design extrem günstig nachrüstbar.
20. **Lernende Trainingsdauer** aus den eigenen historischen Session-Zeiten.

### Avoid (Bewusst NICHT bauen — schützt Fokus & UX)
- **Kein Social-Media-Feed („Instagram fürs Gym“):** Einer der häufigsten Kritikpunkte an Hevy; bindet enorme Moderations-/Backend-Ressourcen und verwässert unsere ruhige Produktidentität.
- **Kein Black-Box-KI-Workout-Zufallsgenerator (Fitbod-Falle) & kein KI-Chatbot:** Hohe API-Kosten, niedrige Zufriedenheit bei seriösen Trainierenden, zerstört saubere Progression.
- **Kein schweres Video-Streaming-CMS** für hunderte Übungen: hohe CDN-Kosten, bricht Offline-First; leichte lokale Vektor-/SVG-Animationen sind schneller und ästhetischer.
- **Keine komplexe Powerlifting-Skriptsprache** (wie Liftosaur): kleine Nische, extrem hoher UX-Komplexitäts-Preis.
- **Keine versteckten Web-Abo-Fallen oder 3-Routinen-Free-Strafen:** Zerstören Trustpilot/App-Store-Ratings nachhaltig.

---

## 15. Priorisierte Verbesserungsvorschläge (RICE-Bewertung)

> **RICE-Skala (relativ für unser Produkt, analytische Einschätzung):**  
> **Reach** (1–10: Anteil betroffener Nutzer) · **Impact** (0,5–3: Hebel auf UX/Retention/Umsatz) · **Confidence** (50–100 %: Evidenzstärke) · **Effort** (1–10 Personenwochen für kleines KI-gestütztes Team).  
> `Score = (Reach × Impact × Confidence) / Effort`

| # | Maßnahme | Kategorie | Fachbereich | Reach | Impact | Conf. | Effort | **RICE** | Abhängigkeiten / Risiken |
| :-: | :--- | :--- | :--- | :-: | :-: | :-: | :-: | :-: | :--- |
| 1 | **5 verifizierte Live-UX-Bugs & Copy-Fixes** (`Gewicht` Empty-State, `Strength`-Overlap, `44px`-Targets, Select-Pfeile, `Limit (+30s)`, `V2`-Text) | Critical Gap | UX/UI, Eng | 10 | 2,0 | 100 % | 0,5 | **40,0** | Keine; sofort risikofrei umsetzbar |
| 2 | **Active-Workout-TabBar ausblenden + Fokus-Schärfung** | Comp. Adv. | UX/UI | 10 | 1,5 | 90 % | 0,4 | **33,8** | Prüfen, ob Nutzer `<` oben links sofort finden |
| 3 | **100 % DE/EN-Fertigstellung** (Onboarding, `Woche planen`, Engine-Strings) | Critical Gap | Eng, Product | 8 | 2,0 | 95 % | 1,0 | **15,2** | `src/i18n/*` bereits bereit |
| 4 | **Faire Kraftskalen (m/w/neutral) + Startgewichts-Fix** (kein 80-kg-Zwang) | Must-have | Sportwiss., UX | 9 | 2,0 | 90 % | 1,5 | **10,8** | Optional Gewicht im Onboarding abfragen |
| 5 | **Native Capacitor-Hülle (iOS/Android) + Background-Timer + Live Activity + Haptik** | Critical Gap | Arch, Eng | 10 | 3,0 | 95 % | 3,0 | **9,5** | Apple Developer Account (99 $/J), Swift-Plugin für Live Activity |
| 6 | **Erweiterter Übungskatalog (~130 Übungen) + Equipment-Profil** | Critical Gap | Sportwiss., Eng | 10 | 2,5 | 95 % | 2,5 | **9,5** | Kompatibel mit `catalog.ts` & `exercise.id` halten |
| 7 | **Fractional Sets (`0,5`) im 3D-Atlas & Volumen-Engine (Pelland 2025)** | Comp. Adv. | Sportwiss., UX | 8 | 2,0 | 85 % | 1,5 | **9,1** | Transparent in „So zählen die Sätze“ erklären |
| 8 | **Hevy- & Strong-CSV-Importer + eigener CSV-Export** | Must-have | Eng, Growth | 7 | 2,5 | 85 % | 2,0 | **7,4** | Übungsname-Matching (Fuzzy/Manual Fallback) |
| 9 | **1-Tap-Wochenrückblick & 3D-Atlas-Share-Card** | Comp. Adv. | Product, Growth | 8 | 2,0 | 80 % | 1,8 | **7,1** | Canvas/Image-Export ohne WebGL-CORS-Probleme |
| 10 | **Offline-First Cloud-Sync & Auth (Supabase) + Fair Paywall/Lifetime** | Critical Gap | Arch, BWL | 10 | 3,0 | 90 % | 4,0 | **6,8** | DSGVO/EU-Region, Konfliktlösung Offline↔Online |
| 11 | **Übungs-Ausführungsgrafiken (leichte Offline-Vektoren/Illustrationen)** | Must-have | Design, Sportwiss. | 8 | 2,0 | 85 % | 2,5 | **5,4** | Konsistenter minimalistischer Stil (kein Stock-Mix) |
| 12 | **Spontanes `+ Übung`, Satz-Typen & `TRAIN-001` (Teil-Workouts)** | Must-have | UX, Eng | 7 | 1,5 | 85 % | 1,8 | **5,0** | Progressions-Engine darf Teil-Sessions nicht fehlbewerten |
| 13 | **Reaktiver Deload-Assistent (nach Plateau / 6+ Wochen)** | Comp. Adv. | Sportwiss., UX | 6 | 2,0 | 80 % | 2,0 | **4,8** | Niemals zwangsweise aufdrängen (immer 1-Tap optional) |
| 14 | **Plate Calculator im `NumberPadSheet` & Apple Health Sync** | Delighter | UX, Eng | 6 | 1,5 | 80 % | 2,0 | **3,6** | Health Sync braucht Capacitor |
| 15 | **Code-Modularisierung (`OnboardingFlow`, `ActiveWorkoutView`, `docs/`-Sync)** | Tech Debt | Arch, Eng | 10 | 1,0 | 90 % | 2,5 | **3,6** | Wichtig vor Phase-3-Ernährungs-Integration |

---

## 16. Die zehn wichtigsten Maßnahmen mit dem größten erwarteten Mehrwert

1. **Capacitor iOS/Android-Release + echter Lockscreen-Pausentimer (Live Activity & Background-Ping):** Eliminiert den gravierendsten Blocker im realen 5-Sekunden-Gym-Loop und schaltet App Store + Monetarisierung frei. *(Architektur, Engineering)*
2. **Sofortige Beseitigung der 5 verifizierten Live-UX-Bugs + `44 px`-Touch-Targets:** Beseitigt sichtbare Qualitätsbrüche auf Home, Strength, Overview und Plan innerhalb weniger Tage. *(UX/UI, Engineering)*
3. **Katalog-Ausbau auf ~130 Übungen (inkl. Langhantel/Freihantel/Bodyweight) + Equipment-Profil:** Macht die App von einer persönlichen Technogym-App zu einer echten Multi-User-Gym-App. *(Sportwissenschaft, Engineering)*
4. **Offline-First Cloud-Sync (Supabase EU) + Konten + faires Preismodell (Free / ~49 € Pro / Lifetime):** Schützt vor Datenverlust, ermöglicht Gerätewechsel und schafft das wirtschaftliche Fundament. *(Architektur, BWL, PM)*
5. **100 % DE/EN-Fertigstellung (inkl. Onboarding & Engine-Texte):** Macht die App sofort international store-ready ohne Sprachbrüche. *(Engineering, Product)*
6. **Geschlechts- & gewichtsfaire Kraftstandards (m/w/neutral) + Abschaffung des 80-kg-Zwangs:** Schafft echte Glaubwürdigkeit bei weiblichen und leichteren/schwereren Trainierenden. *(Sportwissenschaft, UX)*
7. **Fractional-Set-Logik (`0,5` für Sekundärmuskeln) im 3D-Muskelatlas:** Positioniert die App sportwissenschaftlich auf dem Stand von 2025/2026 (Pelland et al.) und macht den 3D-Atlas noch aussagekräftiger. *(Sportwissenschaft, Product Design)*
8. **Hevy- & Strong-CSV-Importer:** Baut die wichtigste Wechselbrücke für erfahrene, zahlungsbereite Kraftsportler. *(Engineering, Growth)*
9. **Kompakte, offline-fähige Übungs-Ausführungsillustrationen:** Öffnet die App sicher für Wiedereinsteiger und fortgeschrittene Anfänger, ohne Videos streamen zu müssen. *(Product Design, Sportwissenschaft)*
10. **Wöchentlicher Fortschritts-Rückblick + 3D-Atlas-Share-Card:** Steigert D30-Retention durch wöchentlichen Dopamin-Anker außerhalb des Gyms und erzeugt organisches Social-Wachstum. *(Product Design, Marketing/BWL)*

---

## 17. Empfohlene Entwicklungsroadmap

> **Ressourcen-Prämisse:** Kleines, KI-gestütztes Team. Keine parallelen Großbaustellen — strikte Sequenzierung nach Risikoabbau und Wertschöpfung.

### Phase A — „Polish & Multi-User-Glaubwürdigkeit“ (ca. 2–3 Wochen)
- **Ziel:** App visuell, sprachlich und fachlich lückenlos auf Beta-Test-Niveau bringen (noch als PWA).
- **Inhalte:**
  1. Alle 5 Live-UX-Bugs fixen + Active-Workout ohne doppelte Bottom-Chrome.
  2. 100 % DE/EN-Abdeckung (Onboarding, `Woche planen`, Engine-Texte).
  3. Übungskatalog auf ~130 Übungen erweitern + Equipment-Profil + geschlechts-/gewichtsfaire Kraftskalen & Startgewichts-Fix.
  4. Fractional Sets (`0,5`) im Atlas + `TRAIN-001` (Teil-Sessions) + spontanes `+ Übung`.
  5. Docs (`docs/*`) aktualisieren & größte Monolithen (`OnboardingFlow.tsx`) sauber aufteilen.

### Phase B — „Native Gym-Perfektion & Beta-Launch“ (ca. 4–6 Wochen)
- **Ziel:** Echte Store-Tauglichkeit & Lösung des #1-Gym-Blockers.
- **Inhalte:**
  1. **Capacitor-Integration (iOS zuerst, dann Android):** Lokale Hintergrund-Notifications, Taptic-Engine-Haptik, **iOS Live Activity / Dynamic Island** für den Pausen-Timer.
  2. **Offline-First Cloud-Sync & Auth** (Supabase EU + Apple/Google Sign-In; anonyme lokale Nutzung bleibt zum Testen möglich!).
  3. **Hevy-/Strong-CSV-Importer** + eigener CSV-Export.
  4. Geschlossene TestFlight-Beta mit 20–50 echten Trainierenden (männlich & weiblich, verschiedene Gyms).

### Phase C — „Monetarisierung, Retention & Wachstum“ (ca. 4 Wochen)
- **Ziel:** Public Launch im App Store / Play Store mit nachhaltigem Geschäftsmodell.
- **Inhalte:**
  1. RevenueCat / StoreKit 2 + faires Preismodell (Free / ~49 € Pro/Jahr / Lifetime).
  2. Kompakte Offline-Übungsillustrationen (Top-130-Übungen).
  3. Wöchentlicher Rückblick + 3D-Muskelatlas-Share-Card (TikTok/Instagram-Launch-Assets).
  4. Reaktiver Deload-Assistent & Plate Calculator + Apple Health / Health Connect Sync.

### Phase D — „Training × Ernährung Ökosystem“ (Danach, strategisch vorbereitet)
- **Ziel:** Aufbau des langfristigen Burggrabens (All-in-One Recomp-App).
- **Inhalte:** Eigenständiger, ebenso ruhiger Ernährungsbereich (`Dexie v3`) + intelligente Kopplung zwischen Energiezufuhr, 7-Tage-Gewichtstrend, Erholung und Trainingsvolumen.

---

## 18. Langfristige Differenzierungsstrategie & Vorbereitung auf den Ernährungsbereich

### 18.1 Warum Training + Ernährung der stärkste Burggraben ist
Der Markt 2026 zeigt anhand von **MacroFactor Workouts** (~90 $/Jahr Bundle), dass ambitionierte Fitness-Nutzer extrem bereit sind, für ein **verbundenes System aus Training, Körperentwicklung und Ernährung** zu zahlen — vorausgesetzt, beide Bereiche haben das gleiche Qualitätsniveau und keinen Ballast.

### 18.2 Architekturentscheidungen, die wir JETZT richtig treffen müssen
Um die spätere Integration der Ernährung reibungslos zu machen (ohne heute schon Ernährung zu bauen), sollten im Trainingsbereich 4 Architektur-Prinzipien gelten:
1. **Zentrales `UserProfile` & `DailyCheckIn` (`Dexie v2` → `v3`):** Körpergewicht (`bodyMetrics`), Umfänge, Geschlecht, Zielrichtung (*Muskelaufbau / Recomp / Fettabbau / Erhalt*) und täglicher Zustand (`Schlaf / Stress / Energie`) gehören in ein **domainübergreifendes Profil-/Metrik-Modell**, nicht tief in Trainings-Komponenten vergraben.
2. **Stabile Zeitachsen-Konvention:** Unser `toLocalDateKey`-Standard (lokale Datumsschlüssel `YYYY-MM-DD`) ist bereits goldrichtig — Ernährungstagebücher müssen später exakt dieselben lokalen Tages-Keys nutzen.
3. **Klare Engine-Schnittstelle für „Energy & Recovery Context“:** Die Trainings-Engine (`progression.ts`, `schedule.ts`) sollte später optional einen einfachen Kontext-Parameter annehmen können (`energyPhase?: 'surplus' | 'maintenance' | 'deficit'`), um z. B. im Kaloriendefizit konservativer zu steigern und Deloads etwas früher vorzuschlagen — ohne Trainings- und Ernährungs-Code hart zu verkoppeln.
4. **Navigation vorbereiten:** Die 3-Tab-Bar (`Training · Verlauf · Plan`) skaliert später sauber auf 4 Tabs (`Training · Ernährung · Verlauf · Plan`), wobei **`Verlauf` zum gemeinsamen Cockpit** wird (3D-Muskelatlas + Kraft + Gewichtstrend + Kalorien/Protein-Adhärenz).

---

## 19. Offene Hypothesen und notwendige Nutzertests

Alle folgenden Annahmen sind **nicht durch eigene Nutzerdaten belegt** und sollten vor dem Public Launch gezielt in einer TestFlight-Beta (n = 20–50) validiert werden:

| # | Hypothese | Validierungsmethode / Test-Design | Erfolgskriterium |
| :-: | :--- | :--- | :--- |
| **H1** | Der 3D-Basalt-Muskelatlas erhöht die Öffnungsrate außerhalb des Trainings und die organische Weiterempfehlung messbar. | Event-Tracking (anonymisiert, Opt-in) in Beta: Öffnungen des *Verlauf*-Tabs an trainingsfreien Tagen + Share-Card-Nutzung; kurze Nutzerinterviews. | ≥ 40 % der aktiven Beta-Nutzer öffnen *Verlauf* mindestens 1×/Woche außerhalb eines Workouts. |
| **H2** | Das Ausblenden der `BottomTabBar` im aktiven Training verbessert den 5-Sekunden-Loop ohne Orientierungsverlust. | 5–8 moderierte Usability-Tests (Think-Aloud) + Beta-Feedback: Finden Nutzer den `<`-Zurück-Button intuitiv? | ≥ 85 % finden „Zurück zur Übersicht“ im ersten Versuch ohne Hinweis. |
| **H3** | Nutzer in unserer Primärzielgruppe sind bereit, 49 €/Jahr (oder 119 € Lifetime) zu zahlen, wenn das Basis-Logging kostenlos bleibt. | Fake-Door / Pricing-Survey (Van Westendorp) am Ende der 4-wöchigen Beta + echte Test-Paywall. | Zahlungsbereitschafts-Sweet-Spot im Korridor 40–60 €/Jahr; ≥ 6–8 % Free-to-Paid-Konversion in früher Kohorte. |
| **H4** | Weibliche Kraftsportlerinnen erleben die Kombination aus Glute-Splits, weiblichem 3D-Atlas und Rosé/Beige-Themes als überlegen gegenüber Hevy/Fitbod/Sweat. | Gezielte Rekrutierung von mindestens 40–50 % weiblichen Beta-Testerinnen (z. B. über Fitness-Communitys/Gym); NPS & qualitatives Interview. | NPS ≥ 40 in weiblicher Kohorte; ≥ 60 % D30-Retention bei aktiven Beta-Testerinnen. |
| **H5** | Ein Hevy-/Strong-CSV-Importer ist ein signifikanter Treiber für App-Wechsel. | Angebot des Importers im Beta-Onboarding; Messung der Nutzungsquote unter Wechslern. | ≥ 30 % der bestehenden Tracker-Nutzer importieren ihre Historie. |
| **H6** | Fractional Sets (`0,5` für Sekundärmuskeln) werden von normalen Gym-Nutzern verstanden und nicht als verwirrend empfunden. | A/B-Verständnistest der Atlas-Erklärung mit 5 Einsteigern & 5 Fortgeschrittenen. | ≥ 80 % können nach 10 Sekunden korrekt erklären, warum Trizeps beim Bankdrücken halb mitzählt. |

---

## 20. Quellenverzeichnis

### Interne Produkt- & Code-Quellen (verifiziert im Workspace)
- Quellcode & Engine: `src/App.tsx`, `src/db/database.ts`, `src/db/seedPlanV2.ts`, `src/engine/progression.ts`, `src/engine/schedule.ts`, `src/engine/standards.ts`, `src/engine/recomp.ts`, `src/engine/hardware.ts`, `src/engine/workoutActions.ts`, `src/i18n/*`, `shared/atlas/MuscleAtlas.tsx`, `shared/atlas/atlasRenderer.ts`, `src/components/workout/*`, `src/components/progress/*`, `src/components/plan/*`, `src/components/onboarding/*`.
- Projektdokumentation: `docs/PRODUCT_PLAN.md`, `docs/FEATURE_BACKLOG.md`, `docs/TECHNICAL_ARCHITECTURE.md`, `docs/DECISION_LOG.md`, `docs/DESIGN_SYSTEM.md`.
- Live-UX-Audit: Verifizierte Inspektion auf `http://localhost:5173/` im Mobile-Viewport `390×844` (24.12.2026, 0 Console-/WebGL-Fehler).

### Externe Markt-, Wettbewerbs-, Review- und Wissenschafts-Quellen (Recherche 2025–2026)
- **Marktgröße, IAP & Retention/Churn:** Grand View Research (*Fitness App Market Report*), Fortune Business Insights, Business of Apps (*Fitness App Revenue & Usage Statistics*), Statista / CompaniesHistory (2025 IAP-Umsatz 4,5 Mrd. USD, 3,96 Mrd. Downloads), RetentionCheck & Churnkey (D1/D7/D30-Retention, Monthly/Annual Churn, Kündigungsgründe), Sahha.ai & LifecycleArchitect.
- **Wettbewerber-Dokumentation & Preisvergleiche:** Offizielle Produktseiten und 2025/2026-Vergleichsberichte zu **Hevy** (`hevyapp.com`), **Strong** (`strong.app` / `rirlift.com`), **Fitbod**, **Alpha Progression**, **RP Hypertrophy** (`rpstrength.com` / `mesostrength.com`), **Boostcamp** (`boostcamp.app`), **StrengthLog** (`strengthlog.com`), **JEFIT** (`jefit.com`), **MacroFactor Workouts** (Release Jan. 2026, Stronger By Science / `mesostrength.com` / `outlift.com`), **Gravl** (`sensai.fit`), **MyoAdapt** (2025 Release & Preisanpassung), **Liftin'** (`liftinapp.co`), **Ladder**, **Freeletics**.
- **Review Mining & Voice of Customer:** Öffentliche Nutzer-Diskussionen und Erfahrungsberichte auf **Reddit** (`r/Fitness`, `r/naturalbodybuilding`, `r/weightroom`, `r/FitnessDE`, `r/xxfitness`, `r/Hevy`, `r/alphaprogression`, `r/MacroFactor`), **Apple App Store** & **Google Play Store** (Reviews zu Hevy, Strong, StrengthLog, JEFIT, Gymshark Training), sowie **Trustpilot** (insb. Abo-/Verlängerungs-Beschwerden bei Freeletics und Fitbod).
- **Sportwissenschaft:**
  - Pelland, J. C., Remmert, J. F., Robinson, Z. P., Hinson, S. R., & Zourdos, M. C. (2025). *The Resistance Training Dose-Response: Meta-Regressions Exploring the Effects of Weekly Volume and Frequency on Muscle Hypertrophy and Strength Gain* (*Sports Medicine*, 67 Studien, 2.058 Teilnehmer — Evidenz zu wöchentlichem Satzvolumen & Fractional Sets `0,5`).
  - Schoenfeld, B. J. et al. — Grundlagenarbeiten zu mechanischer Spannung, wöchentlichem Satzvolumen (10–20 Sätze/Woche), Double Progression und RIR-basierter Autoregulation.
