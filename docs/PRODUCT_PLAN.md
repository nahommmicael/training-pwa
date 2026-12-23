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
- **Master-Plan V2 „Aesthetic Torso / Limbs“** (4-Tage-Split: `TORSO A`, `LIMBS A`, `TORSO B`, `LIMBS B`; 51 Übungen inkl. 1:1-Alternativen, sportwissenschaftlich kalibrierte Sätze/Wdh./Startgewichte).
- **Intelligenter Wochenplaner („Woche planen“):** 7-Tage-Übersicht, Kippschalter `Mo–So`, Auto-Balance (Oberkörper ↔ Unterkörper bei 2-/3-Tage-Wochen), Einzel-Tageszuweisung (`TA/LA/TB/LB`), Domino-Verschieben inkl. Wochenende, frischer Do/Fr-Start (`TORSO B → LIMBS B`), automatischer Reset auf Standard-Rhythmus ab Montag.
- **Uhrzeit-bewusste Erholungslogik:** 18h-Richtwert nach spätem Abendtraining (nicht blockierend), 42h-Richtwert nach Torso-/Limbs-Kategorie mit Wechseloption, ≥10 Tage optionaler Comeback-Modus (gerätegerechte Startlast-Anpassung inkl. `+1` Stufe Unterstützung bei `assisted`).
- **Aktives Workout:** Aufwärmrechner (gerätebezogen mit `minWarmupKg`), Double Progression, Ghost-Pacer (Vergleich mit letzter Session), Live-Coaching (`Zu leicht`, `0 RIR · Limit (+30s Pause)`, Reduktionsvorschlag unter `minReps`), „Gerät besetzt“-Wechsel mit Rücksprung, Geräte-Setup-Speicher (Sitz/Polster/Rolle/Griff/Notiz), 3 Session-Modi (`Normal`, `Wenig Schlaf`, `Express`) mit gemeinsamer dynamischer Zeit-/Satzberechnung, schwebender Pausen-Timer mit Spotify-sicherem Web-Audio-Dreiklang und Lautstärkeregler (`10–100 %`).
- **Verlauf & Motivation:** 5-stufige 80-kg-Kraftskala (`Einsteiger` → `Elite`), Muskelgruppen-Levels, Wochen-Serie (≥3 Trainings/Woche), „Seit Tag 1“-Bilanz, PR-Badges, 7-Tage-Körpergewichtsschnitt & Bauchumfang-Tracking, Muskel-Heatmap, Volumen-Zonen (primäre Muskelzuordnung, `Zielbereich`), editierbare Historie.
- **Plan & Daten:** Plan-Editor (Übungen/Reihenfolge/Sätze/Wdh.), eigene Übungen, JSON-Backup Export/Import (inkl. Erinnerungs-Banner ab 4 neuen Trainings), Audio-Einstellungen.
- **Visuelle Ebene & Labore:**
  - **Haupt-App:** Persistenter Marmor-Hintergrund (`MarbleAppBackground` in `App.tsx`, im aktiven Workout per `visibility` ausgeblendet, um Textur-Neuberechnung zu vermeiden).
  - **Design-Labor V3 (`?lab=v3`):** Read-only Materialstudie für 4 Glas-Modi (`Riffelglas`, `Liquid Lens`, `Antikglas`, `Matt-Kristall`) und 5 Metall-Ader-Stufen.
  - **Isoliertes UX-Labor (`ux-lab/`):** Eigenständige Vite-Vorschau (`npm run dev:ux` / `build:ux`) zur Erprobung von Multi-User-Onboarding, Planwahl, Geräteauswahl und Designrichtungen ohne Zugriff auf die produktive IndexedDB.

## 4. Geplante Funktionen & Entwicklungsphasen

| Phase | Fokus | Inhalt |
| :--- | :--- | :--- |
| **Phase 1 (Laufend)** | **Training Feinschliff & UX-Labor** | Dauerhaftes Modus-Tag (`Normal`/`Wenig Schlaf`/`Express`) im Workout-Header, sauberes System für abgebrochene/unvollständige Trainings (`TRAIN-001`), persönliche/geräteabhängige Ersatzlösung (z. B. für Reverse Butterfly), UX-Labor-Iteration `V1.0.1` (`MAIN-002`) |
| **Phase 2 (Freigegebene Strategie)** | **Persönliche Pläne & Lokales Profil** | Geführter 2-/3-Tage-Ganzkörper-Einstieg + freie Planerstellung + lokales Profil & unabhängige Plankopien (`MAIN-001` / `ARCH-003`) — **Dexie `version(2)`** |
| **Phase 3 (Geplant)** | **Ernährung & Supplements** | Kalorien-/Makro-Ziele (ca. 2.300–2.400 kcal, 130–150 g Protein, 65–80 g Fett als bisherige Orientierung), günstige & einfache Alltagsroutine (laktosefrei, ohne Thunfisch/Tofu/Skyr/Magerquark), Kreatin-Erinnerung & Gewichtskontext — **Dexie `version(3)`** |
| **Phase 4 (Langfristig)** | **Native iOS-App (Capacitor)** | Verpackung der bestehenden App per **Capacitor** + Xcode / SideStore oder TestFlight für echte Lockscreen-Timer-Benachrichtigungen im Hintergrund & Taptic-Engine-Haptik (separater SwiftUI-Pilot verworfen/geparkt) |
| **Phase 5 (Langfristig)** | **Multi-User & Ausbau** | Schrittweiser Ausbau über lokale Profile/faire Fortschrittsbewertung bis hin zu optionalen Multi-User-Funktionen |
