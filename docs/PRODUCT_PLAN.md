# Product Plan

> **Hinweis:** Die vom Nutzer angekündigte Datei `Fitness_App_Produkt_und_UX_Planung.md` liegt derzeit **nicht** im Workspace (`/Users/uni/Documents/Training`). Sobald sie bereitgestellt wird, muss sie mit diesem Dokument, `DESIGN_SYSTEM.md` und `FEATURE_BACKLOG.md` abgeglichen werden.

## 1. Produktvision & Zielgruppe
- **Produkt:** Aktuell eine persönliche, auf den Hauptnutzer zugeschnittene **Offline-First Gym-PWA** („Training“). **Langfristiges Ziel:** eine Multi-User-App; die Ein-Personen-Variante ist der Startpunkt, nicht das Endziel. Optional zusätzlich als native iOS-App (Capacitor) mit System-Benachrichtigungen und Haptik.
- **Zielgruppe (Primärnutzer):** Männlich, ~23 Jahre, 183 cm, ~80 kg, Wiedereinsteiger im Krafttraining (**Top Sports Leinfelden**, Technogym-Geräte + Kabelzüge + Kurzhanteln).
- **Körperliches Ziel:** **Body Recomposition** — Priorität 1: ästhetischer Muskelaufbau (obere Brust, V-Form, runde/breite Schultern, Arme, athletischer Unterkörper/Gesäß, Bauch); Priorität 2: langsamer Fettabbau.
- **Alltags-/Gym-Kontext:** iPhone 16 Pro, hört während des Trainings Musik (Spotify/Apple Music), sperrt das Handy während der Sätze, nutzt es in den Satzpausen, nutzt **kein** Technogym-Mywellness-System.

## 2. Grundlegende Produktprinzipien
- **Einfachheit zuerst:** App öffnen → sofort wissen, was heute dran ist → mit 1 Tap starten.
- **Evidenzbasiert statt Hype:** Double Progression, 2× Frequenz pro Muskelgruppe/Woche, realistische RIR-Steuerung (1–2 RIR Standard), ehrliche 80-kg-Kraftskala ohne „Schmeichel-Bias“.
- **Flexibel im Alltag:** Keine starren Wochentage, die verpasste Einheiten verschlucken. Verschieben, Ausfallen lassen und Tauschen ohne Muskelgruppen-Ungleichgewicht.
- **Offline-First & lokal:** Alle Daten liegen lokal in IndexedDB (`Dexie.js`), Export/Import per JSON-Backup.
- **Schrittweiser Ausbau:** Erst Training perfektionieren, dann Ernährung (Phase 2) und optional native iOS-Hülle (Phase 3).

## 3. Bereits implementierte Hauptfunktionen (Ist-Stand)
- **Kuratierter Multi-User-Übungskatalog & Vorlagen:** 80 Übungen über alle Geräteklassen (Maschine, Langhantel, Kurzhantel, Kabel, Körpergewicht) inkl. 1:1-Alternativen, Equipment-Filter und 8 geprüfter Vorlagen-Splits (u. a. *Aesthetic Torso / Limbs*, *Ganzkörper*, *Upper/Lower*, *Unterkörper & Glutes*, *6-Tage-PPL*) + freier Plan-Builder im lokalen Onboarding (`OnboardingFlow.tsx`).
- **Intelligenter Wochenplaner („Woche planen“):** 7-Tage-Übersicht, Kippschalter `Mo–So`, Auto-Balance (Oberkörper ↔ Unterkörper), Einzel-Tageszuweisung, Domino-Verschieben inkl. Wochenende & Undo, automatischer Reset ab Montag.
- **Uhrzeit-bewusste Erholungslogik:** 18h-Richtwert nach spätem Abendtraining (nicht blockierend), 42h-Richtwert mit Wechseloption, ≥10 Tage optionaler Comeback-Modus (`Startlast anpassen`).
- **Aktives Workout (Fokus-Modus ohne Bottom-Tab-Bar):** Aufwärmrechner, Double Progression, Ghost-Pacer, Live-Coaching (`Zu leicht`, `Limit (+30s)`, Reduktionsvorschlag `< minReps`), spontanes `+ Übung` mit Equipment-Filter, `Gerät besetzt`-Wechsel mit Rücksprung, Geräte-Setup-Speicher, 3 Session-Modi (`Normal`, `Wenig Schlaf`, `Express`), Teil-Sessions (`isPartial`), Minimieren/Fortsetzen, signalgrüner schwebender Pausen-Timer mit Spotify-sicherem Web-Audio-Dreiklang.
- **Verlauf, 3D-Muskelatlas & Motivation:** Interaktiver CC0-3D-Muskelatlas (männlich & weiblich, Honed-Basalt-Shader + glühende Thermal-Heatmap) mit **0,5× Fractional Sets** (Pelland et al. 2025) und kompaktem aggregiertem Detail-Sheet; geschlechts- & gewichtsfaire Kraftstandards (m/w) im Inline-Accordion; Wochenziel + Serie + Rekord-Marquee; konfigurierbare Körpermaße + 7-Tage-Gewichtsschnitt & SVG-Charts; editierbare Historie.
- **Visuelle Ebene & Internationalisierung:** `StoneAppBackground` mit 4 Themes (*Graphit, Blau, Beige, Rosé*), GPU-Backdrop-Blur (ohne SVG-Verzerrungsfilter), typsichere DE/EN-Architektur (`src/i18n/de.ts`, `en.ts`, `catalog.ts` mit allen 80 Übungen & Einheitsnamen) sowie Dexie `version(2)` inkl. JSON-Backup.
- **Strategische Roadmap:** Vollständige Marktanalyse, Benchmark-Matrix, Review Mining & priorisierte Phasen A–D siehe `MARKET_AND_COMPETITIVE_ANALYSIS.md`.

## 4. Geplante Funktionen & Entwicklungsphasen

| Phase | Fokus | Inhalt |
| :--- | :--- | :--- |
| **Phase 1 (Laufend)** | **Training Feinschliff & UX-Labor** | Dauerhaftes Modus-Tag (`Normal`/`Wenig Schlaf`/`Express`) im Workout-Header, sauberes System für abgebrochene/unvollständige Trainings (`TRAIN-001`), persönliche/geräteabhängige Ersatzlösung (z. B. für Reverse Butterfly), UX-Labor-Iteration `V1.0.1` (`MAIN-002`) |
| **Phase 2 (Freigegebene Strategie)** | **Persönliche Pläne & Lokales Profil** | Geführter 2-/3-Tage-Ganzkörper-Einstieg + freie Planerstellung + lokales Profil & unabhängige Plankopien (`MAIN-001` / `ARCH-003`) — **Dexie `version(2)`** |
| **Phase 3 (Geplant)** | **Ernährung & Supplements** | Kalorien-/Makro-Ziele (ca. 2.300–2.400 kcal, 130–150 g Protein, 65–80 g Fett als bisherige Orientierung), günstige & einfache Alltagsroutine (laktosefrei, ohne Thunfisch/Tofu/Skyr/Magerquark), Kreatin-Erinnerung & Gewichtskontext — **Dexie `version(3)`** |
| **Phase 4 (Langfristig)** | **Native iOS-App (Capacitor)** | Verpackung der bestehenden App per **Capacitor** + Xcode / SideStore oder TestFlight für echte Lockscreen-Timer-Benachrichtigungen im Hintergrund & Taptic-Engine-Haptik (separater SwiftUI-Pilot verworfen/geparkt) |
| **Phase 5 (Langfristig)** | **Multi-User & Ausbau** | Schrittweiser Ausbau über lokale Profile/faire Fortschrittsbewertung bis hin zu optionalen Multi-User-Funktionen |
