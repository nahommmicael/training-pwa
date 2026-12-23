# Architecture, Nutrition & iOS

## Zweck

Arbeitsbereich für Softwarearchitektur, Datenmodelle, technische Skalierbarkeit, Ernährung und iOS. Lokale Kosten und bestehende Offline-Fähigkeit in Architekturvorschlägen berücksichtigen.

## Vorschläge

Neue Vorschläge mit der gemeinsamen Vorlage dokumentieren. Bei fachübergreifendem Review den Eintrag in `REVIEW_QUEUE.md` verlinken. Beschlossene Anforderungen gehören nach Nutzerfreigabe in die offiziellen Produktdokumente.

## ARCH-001 Architekturgrundlage für Ernährung und spätere Profile
- **Status:** VORSCHLAG
- **Beschreibung:** Aktuell Schema v1 mit sechs Dexie-Stores, zentralem Live-Query-Laden in `App.tsx`, verstreuten direkten DB-Zugriffen und Ein-Personen-IDs (`app`, `current`). Ernährung kann als additive Schema-Version beginnen. Noch keine Profil-ID-, Konto- oder Sync-Infrastruktur einführen. Vor einem Mehrprofil-Umbau sind Datenbesitz, Profillebenszyklus und Backup-Kompatibilität festzulegen.
- **Begründung:** Bewahrt heutige Offline-PWA und begrenzt Kosten, während Nutzerzuordnung später als bewusste Datenmodelländerung möglich bleibt. Lokale Profile, geräteübergreifende Konten/Synchronisierung und Cloudbetrieb sind getrennte Produkt- und Architekturziele.
- **Vorteile:** Kein unnötiges Backend; Ernährungsbereich bleibt modular; spätere Sync-Anforderungen werden nicht durch voreilige Anbieterbindung festgelegt.
- **Nachteile und Risiken:** Ein späterer Profilumbau bleibt Migration mit Aufwand. Direkter Dexie-Zugriff und unversionierter Backup-Inhalt erschweren Austausch und Migration. `ensureSeeded()` mischt Initialisierung und Plan-Kalibrierung; Seed-Upgrades können nicht alle editierbaren Felder erhalten.
- **Betroffene Bereiche:** `src/db/database.ts`, `src/types/training.ts`, `src/App.tsx`, Datenzugriff in Views, Backup/Import, künftige Ernährung.
- **Benötigte Reviews:** Nutrition: prüfen, ob Tages-/Mahlzeit-/Lebensmittelmodell und Snapshot-Nährwerte zu geplantem MVP passen. Main: entscheiden, ob Multi-User zuerst lokale Profile oder direkt Konten mit Sync meint. iOS/Training: derzeit kein blockierendes Review.
- **Empfehlung:** Ernährung fachlich getrennt und offline in Dexie ergänzen; Backup-Format versionierbar machen, wenn es ohnehin bearbeitet wird; Datenzugriff nur inkrementell kapseln. Profil- und Sync-Modell erst bei konkretisierten Produktanforderungen festlegen.

## ARCH-002 Native iOS als abgegrenzter SwiftUI-Pilot
- **Status:** VORSCHLAG
- **Beschreibung:** PWA als Hauptprodukt vorerst behalten. Für das iOS-Modul einen klar abgegrenzten SwiftUI-Ablauf mit nativer Persistenz/Interaktionen bauen; Produktregeln über Spezifikation und Tests angleichen, statt TypeScript künstlich als gemeinsamen Core zu erzwingen. Capacitor bleibt Option für spätere native APIs, ist aber keine vollständige SwiftUI-Architektur.
- **Begründung:** SwiftUI und Web-UI haben unterschiedliche Laufzeit-, UI- und Persistenzmodelle. Gemeinsame fachliche Regeln sind möglich, direkte Code-Wiederverwendung zwischen TypeScript und Swift dagegen nicht ohne zusätzliche Komplexität.
- **Vorteile:** Unterstützt iOS-Lernziel, echte native Interaktionen und schrittweise Bewertung des Plattformnutzens.
- **Nachteile und Risiken:** Zwei Clients bedeuten doppelte UI-Arbeit und später Synchronisationsaufwand, falls beide dieselben Daten nutzen sollen.
- **Betroffene Bereiche:** PWA, iOS-Modul, spätere lokale Datenhaltung und mögliche Synchronisierung.
- **Benötigte Reviews:** Main: konkreten Pilotnutzen und Verhältnis zu Capacitor festlegen, wenn iOS-Arbeit priorisiert wird.
- **Empfehlung:** Erst bei konkretem iOS-Scope pilotieren; native Benachrichtigungen, Haptik und Hintergrundverhalten separat gegen Anforderungen prüfen.

## ARCH-003 Lokales Profil und persönliche Pläne

- **Status:** VORSCHLAG zu [MAIN-001](MAIN_STRATEGY.md#main-001-persönlicher-trainingsplan-und-einstieg). Statische Prüfung von `9c34351` einschließlich lokaler Änderungen.
- **Beschreibung:** Ein Profil pro lokaler Datenbank, mehrere persönliche Pläne möglich, höchstens einer aktiv. Aesthetic Torso/Limbs bleibt direkt wählbar.
- **Begründung:** Mit persönlicher Planwahl gibt es jetzt einen konkreten Grund für die in ARCH-001 zurückgestellte Profil-ID. Ein Profilwechsel auf demselben Gerät bringt vorerst wenig Zusatznutzen.
- **Vorteile:** Offline ohne Konto. Eigene Pläne überstehen Vorlagenupdates und lassen sich unabhängig bearbeiten.
- **Nachteile und Risiken:** Kopien übernehmen Verbesserungen nur bewusst. Fehler bei Migration, Abschluss oder Import können persönliche Daten überschreiben.
- **Betroffene Bereiche:** Einstieg, Planeditor, Kalender, Workout, Auswertung und Backup.
- **Benötigte Reviews:** Main, Training und UI/UX zu den Fragen unten.
- **Empfehlung:** Erst Bestandsdaten und Wiederherstellung absichern, dann freie Bearbeitung und geführte Wahl öffnen.

### Befund und Modellwahl

Dexie v1 hat sechs globale Tabellen. `App.tsx` lädt alle Einheiten, Logs und Messwerte. `templates` enthält bereits bearbeitete Einheiten. Ein zusätzliches `profileId` lässt den Primärschlüssel `torso_a` unverändert. Ein zweites `put` unter derselben ID ersetzt die erste Einheit. Selbst ein Schlüssel aus Profil und Einheit kollidiert bei zwei Kopien im selben Profil.

**Persönliche Kopie.** Geprüfte Vorlagen versioniert in der App ausliefern. Erst nach Auswahl einen Plan mit eingebetteten Einheiten, Slots und optionaler Herkunft aus Vorlagen-ID und Version speichern. Updates und Reset als neue Kopie anbieten. Eine Änderungsliste pro Vorlage spart Platz, braucht aber Konfliktregeln für gelöschte oder verschobene Slots. Separate Tabellen je Slot lohnen sich erst bei unabhängigem Zugriff.

```mermaid
erDiagram
    Vorlage o|--o{ Plan : Ursprung
    Profil ||--o{ Plan : besitzt
    Plan ||--o{ Einheit : enthaelt
    Plan ||--o{ Position : ordnet
    Position }o--|| Einheit : wiederholt
    Einheit ||--o{ Slot : enthaelt
    Slot }o--|| Uebung : Hauptuebung
    Profil ||--o{ Praeferenz : speichert
    Uebung ||--o{ Praeferenz : betrifft
    Profil ||--o| AktivesWorkout : fuehrt
    Plan ||--o| AktivesWorkout : Ursprung
    Plan o|..o{ Log : Herkunft
    Profil ||--o{ Log : behaelt
    Profil ||--o{ Messwert : erfasst
```

### Identitäten und Zuständigkeiten

- **Profil.** Lokal erzeugte UUID, `activePlanId?`, persönliche Backup-Erinnerung und ggf. Kreatinstart. `settings/app` behält Ton, Lautstärke und Installationshinweis. Körperwerte separat mit Profil und lokalem Datum. Die 80 kg aus `getLatestUserBodyweightKg` sind ein Rechenstandard und kein Messwert.
- **Einstieg nach [SCI-002](SPORTS_SCIENCE.md#sci-002-planwahl-und-einstieg-für-unterschiedliche-nutzer).** Gewählte Tage und bestätigtes Ziel am Plan speichern. Zeitbudget, Erfahrung, Ausstattung und Zwischenantworten nach der Empfehlung verwerfen, sofern keine weitere Funktion sie braucht. Dauerhafte Ausschlüsse ausdrücklich bestätigen und profilweit bei Vorschlägen und Alternativen beachten. Bestehende Pläne bei Konflikten markieren.
- **Übungen.** Stabile Katalog-IDs für dieselbe Ausführung erhalten. Eigene Übungen mit UUID und Profil. Setup, Geräteschritt und Ausschluss je `[profileId, exerciseId]`. Planbezogener Tausch ändert nur den Slot. Bei anderer Lastdefinition neue Ausführung anlegen. Verlauf je Profil und Ausführung planübergreifend lesen.
- **Plan nach [TRAIN-003](TRAINING_ENGINE.md#train-003-flexible-pläne-und-wiederholbare-einheiten).** Neue UUIDs für Plan, Einheiten, Slots und Zykluspositionen. Erneut einplanen erzeugt nur eine Position, Duplizieren neue Einheiten- und Slot-IDs. A–B–A–C behält vier Positionen. Kalender und offene Reihenfolge je Plan, feste Termine mit eigener ID, Datum und Position. Anzeigename und Kürzel frei ändern. Standardwechsel und B-Start explizit konfigurieren. `schedule.ts` entfernt heute Wiederholungen und liest Kategorien aus IDs. Auch Präfixe in Home, Filter `torso_a` in Progress und Titelzerlegung in der Zusammenfassung ablösen.
- **Workout und Log.** Pro Profil ein aktiver Datensatz mit eigener `sessionId`. Beim Start Plan-ID, Inhaltsrevision, Einheit, ggf. Termin, Titel, Slots, Alternativen, Paarung und Soll vor/nach Modus einfrieren. Im Log Herkunft, Vorgaben, damaliges Körpergewicht samt Quelle, Lasttyp und Faktoren für spätere Korrekturen erhalten. Tatsächliche Sätze auch nach Tausch der ausgeführten Übung zuordnen. Abschlussstatus und Fortschrittsentscheidung trennen (TRAIN-001). RIR je Satz mit Herkunft „Vorgabe“, „gemeldet“ oder „unbekannt“. Alte Werte wie `optimal` belegen keine Eingabe.

### Migration und Schutz vor Datenverlust

1. **Reihenfolge.** Wenn MAIN-001 zuerst kommt, Dexie v2 dafür nutzen, Ernährung danach mit der nächsten freien Version. D-12 beschreibt eine Planung. Kalibrierung 2, Vorlagenversion, Planrevision und Backup-Format getrennt halten. Neuinstallation direkt initialisieren. Beim Upgrade alle v1-Daten vor jedem Seed in einer Transaktion umwandeln, prüfen und bei Fehler abbrechen. Kein automatischer Reset.
2. **Bestand.** Ein Profil und einen Bestandsplan ohne Fragebogen erzeugen. `torso_a`, `limbs_a`, `torso_b`, `limbs_b` und Slot-IDs innerhalb dieses Plans erhalten. Reihenfolge, Vorgaben, Tausche, Alternativen und Supersätze aus dem Ist-Stand übernehmen. Queue in Positionen überführen, bei fehlender Queue ab `nextTemplateId` rotieren. Startdatum, Wochenwahl, Verschiebungen und `dayTemplates` samt Datum erhalten. Automatisch erzeugte und manuelle Zuordnungen sind in v1 nicht sicher unterscheidbar. Bestehende Belegung für diese Woche schützen.
3. **Persönliche Daten.** Gespeicherte Setups und `stepKg` vor Katalogabgleich sichern. `ensureSeeded` bewahrt heute nur Setup bei Standardübungen, Kalibrierung rekonstruiert Slots und Plan-Reset schreibt auch Übungen. Eigene Übungen, Messwerte und Logs mit IDs übernehmen. Historische Titel und Ergebnisse bewahren, fehlende Angaben offenlassen. `current` auf Profilschlüssel übertragen, einmalig Session-ID vergeben, Index, Sätze, bewusste 0 kg und `endsAt` unverändert lassen. Keine nachträgliche Lastkorrektur durch Seeding.
4. **Korrektur zu ARCH-001.** `workoutActions.ts` exportiert bereits `schemaVersion: 1`, ohne laufendes Workout. Der Import akzeptiert jede Zahl, leert fünf Tabellen inklusive Workout und kann alte Settings behalten. Neues Format mit eigener Hülle, die der alte Import ablehnt. Ein Profil samt aktiver Session konsistent in einer Lesetransaktion exportieren. Alte Dateien über dieselbe v1-Konvertierung einlesen. Fehlende Einstellungen aus dem Importbestand ableiten.
5. **Wiederherstellung.** Version, Werte, doppelte IDs, Eigentümer und Verweise vorab prüfen. Unbekannte Formate und fremde Schlüsselkollisionen abweisen. Auf leerem Gerät gesicherte Profil-ID übernehmen, für v1 neu erzeugen. Bei bestätigtem Ersetzen Daten an die Ziel-ID binden. Bei laufendem Ziel-Workout zurückstellen. In der Schreibtransaktion Ziel erneut prüfen und ausschließlich dessen persönliche Daten ersetzen. Kein globales `clear()`, kein Überschreiben des Katalogs oder fremder Profile.

### Umsetzung und Abnahme nach Freigabe

| Schritt | Aufwand | Nutzen und prüfbares Ergebnis |
|---|---|---|
| 1. Konvertierung und Backup | hoch | v1 zweimal öffnen bzw. dieselbe Datei zweimal ersetzen ergibt keine Duplikate. Defekte Datei oder Schreibfehler lässt Altbestand intakt. Fremdes Profil bleibt unverändert. |
| 2. Profilzugriff und Workout | hoch | Offline-Neustart mit Timer und 0 kg gelingt. Doppelklick oder zweiter Tab erzeugt höchstens einen Log und einen Fortschritt. |
| 3. Planeditor und Kalender | hoch | Zwei gleichnamige Kopien unabhängig ändern. A–B–A–C, manuelle Termine und Standardstart am Donnerstag überstehen Neustart. Reset bewahrt Setup und Historie. |
| 4. Geführte Wahl | mittel je geprüfter Vorlage | Ausschluss korrigierbar, Direktstart möglich, keine erfundenen Messwerte oder RIR-Antworten. |

`useLiveQuery` behalten. Kalender nach Profil und Plan filtern, Übungsverlauf und Messwerte nach Profil. Zuerst Import, Reset und Workout-Schreibzugriffe bündeln, dann Kalender, Logkorrektur und doppelte Messwerterfassung. Kleine Dexie-Funktionen genügen.

Heute berechnet `finishActiveWorkout` die Queue vor der Transaktion und vergibt die Log-ID nach Uhrzeit. Künftig bei jeder Satz- und Timeränderung die aktive Session erneut prüfen. In einer Abschlusstransaktion Session und Ursprungsplan frisch lesen, Identitäten prüfen, Log mit Session-ID als Schlüssel einmalig per `add` einfügen, nur den zugehörigen Termin bei bestätigtem Fortschritt verbuchen und genau diese Session entfernen. Ohne gültigen Satz weder Log noch Fortschritt. Planwechsel bis zum Abschluss zurückstellen.

Später bei Bedarf lokale Profilwahl. Für Gerätesync ein internes Konto separat mit Profil und Anbieteridentität aus Aussteller und Nutzerkennung verknüpfen. Synchronisierung braucht eigene Konflikt- und Löschregeln. Zentraler Cloudbetrieb bleibt eine separate Option.

### Offene Fragen

- **Main** – Sollen Nutzer von Anfang an mehrere Pläne archivieren und reaktivieren können? Darf eine Wiederherstellung das ausgewählte Profil vollständig ersetzen?
- **Training** – Wie soll ein Teilabschluss bei zwei A-Positionen wirken? Darf eine strukturelle Änderung die laufende Position entfernen oder erst nach Abschluss greifen?
- **UI/UX** – Können Nutzer „erneut einplanen“ von „duplizieren“ unterscheiden und vor Reset oder Import erkennen, welcher Plan bzw. welches Profil betroffen ist?

## ARCH-004 Isolation des interaktiven UX-Labors

- **Status** — VORSCHLAG zu [MAIN-001](MAIN_STRATEGY.md#main-001-persönlicher-trainingsplan-und-einstieg) und [UI-005](UI_UX.md#ui-005-visuelles-konzept-für-planwahl-und-editor). Statische Prüfung von `9c34351` einschließlich Arbeitsstand. Umsetzung offen.
- **Beschreibung** — Eigener Vite-Einstieg im selben Repository. Lokal eigener, bisher ungenutzter Port, später eigener HTTPS-Host. `?lab=ux` kann auf der Vorschauadresse als Alias dienen.
- **Begründung** — Ältere App-Versionen kennen nur `?lab=v3`. Liefert ein bestehender Worker für `?lab=ux` die alte Startseite, startet die produktive App mit Datenbankzugriff, bevor neuer Code eingreifen kann.
- **Vorteile** — Der Browser trennt die Speicherbereiche. Gemeinsame UI, keine neuen Pakete oder laufenden Dienste nötig.
- **Nachteile und Risiken** — Eigene Vorschauadresse. Ohne eigenen Worker ist ein Offline-Neustart des Labors nicht zugesichert.
- **Betroffene Bereiche** — Vorschau-Build, gemeinsame UI, Browser-Speicher und PWA-Regression.
- **Empfehlung** — V1.0 als reine Browser-Vorschau ohne PWA-Registrierung. Produktive Migration und Trainingslogik bleiben außerhalb des Labors.
- **Benötigte Reviews** — Main entscheidet über eigene Adresse und Bedarf an Offline-Neustart bzw. Fortsetzung nach Tab-Schluss.

### Einstiege im Vergleich

| Variante | Aufwand | Bewertung |
|---|---|---|
| Frühe Auswahl in `src/main.tsx` | gering | Im aktuellen Build machbar, wenn sowohl App als auch Labor ausschließlich dynamisch importiert werden. Vor jedem Import eindeutigen Parameter prüfen. Bei Konflikt oder Ladefehler neutrale Fehlerseite. Gemeinsamer Speicher und Alt-Worker bleiben Risiken. |
| Zweites HTML im selben Pages-Build | mittel | Getrennter Modulbaum. Gleicher Host teilt IndexedDB, der Worker kann Navigation abfangen und das PWA-Plugin Registrierung injizieren. |
| Eigenständige Vorschau mit eigener Origin | gering lokal, mittel für Veröffentlichung | Empfohlen. Eigene HTML-Wurzel und eigener Ausgabeordner, gemeinsame Quelldateien. Auch bei entfernter Query bleibt es die Vorschau. |
| V3 erweitern | gering für UI, hoch für Isolation | Ungeeignet. V3 erhält echte Daten erst nach App-Start. Entkopplung würde bestehende Abläufe berühren. |

### Technische Grenzen

- [main.tsx](../../src/main.tsx) importiert [App](../../src/App.tsx#L37) statisch. [database.ts](../../src/db/database.ts#L43) erzeugt beim Import `new GymDatabase()`. Instanz und Öffnen sind getrennt. Dexie richtet bereits Listener und ggf. einen BroadcastChannel ein. Beim Mount laufen sechs Live-Abfragen und `ensureSeeded()` mit Schreibtransaktion, möglicher Korrektur offener Nullgewichte und Speicheranfrage vor V3. `[seeded]` ist keine Ausführungssperre.
- **Ausschließen** — App, produktive Views, V3 und `StrengthTierBar`. Letztere zwei erreichen über [standards.ts](../../src/engine/standards.ts#L15) → `workoutActions.ts` → `database.ts` Dexie. Keine Sammelimporte. `FloatingRestTimer` ist DB-frei, aktiviert aber ggf. Audio und Rückrufe. Auch Wake Lock, Backup, Dateiauswahl und Teilen nur simulieren.
- **Direkt nutzbar** — `ModalSheet`, `NumberPadSheet`, `BottomTabBar`, `ActivityRing`, `TactileNumber`, `RollingNumber`, `SparkleBadge`, `VolumeZoneBar` und `MuscleHeatmap` (nur Typimport aus Standards). `WorkoutSummaryModal` zählt fest bis vier. `seedPlanV2.ts` enthält statische Daten mit Typimport. Für den Standard nur benötigte Felder in frische Kopien übernehmen, keine persönlichen Setups oder Startlasten ableiten.
- **Darstellung** — Tailwind-Tokens und `src/index.css` teilen. Beide SVG-Glasfilter stehen in App. Für V1 einfachen Blur verwenden. `MarbleAppBackground` und `marbleTexture.ts` sind lokal ungetrackt. Nur bei gesicherter Verfügbarkeit einmal je Ansichtshülle erzeugen. Canvas-Kosten auf dem iPhone prüfen.

### Aufbau und Zustand

Nach Freigabe genügt `ux-lab/` neben `src/`. Dort laden `index.html` und `main.tsx` nur `PreviewApp`. `scenarios.ts` liefert synthetische Profile und feste Ergebnisse. `state.ts` bündelt Navigation und Entwurf mit `useReducer`, `storage.ts` kapselt nur die Vorschau. `screens/` enthält V1.0 inklusive freiem Plananfang und simulierter Home-Ansicht. Erst V1.1 ergänzt Editor, V1.2 Workout und Abschluss. Gerätezeile und Planvorschau erhalten Werte und Aktionen über Props. Unbekannte Kombinationen bleiben ohne simulierten Treffer.

React hält den Arbeitsstand. Optional nur Profilkennung, Schritt und Entwurf unter `training.ux.preview` mit Versionsfeld in [sessionStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage) für Reload im selben Tab. Ungültige Daten verwerfen, bei Speicherfehler im RAM bleiben. `localStorage` nur für ausdrücklich gewünschte Fortsetzung über Sitzungen hinweg. Eigene IndexedDB ist für kleine Entwürfe unnötig.

Reset stoppt ausstehende Speicherungen und Timer, schließt Portale, entfernt ausschließlich den Laborschlüssel und erzeugt frischen Zustand. Veraltete Schreibvorgänge dürfen ihn nicht zurückbringen. Bei Rückkehr über den Browser-Verlauf veraltete Zustände verwerfen. Profilwechsel startet eine frische Kopie. „Verlassen“ endet auf neutraler Laborseite oder per Tab-Schluss. Kein automatischer Wechsel zur App, keine Übergabe an Produktfenster, kein globales Löschen oder Abmelden von Workern.

### Build, Pages und iPhone

- Eigene Vite-Konfiguration oder Modus mit eigener Wurzel, festem Port und separatem Ausgabeziel außerhalb von `dist`. Gemeinsame PostCSS- und TypeScript-Einstellungen nutzen, Laborquellen für Tailwind und Typprüfung im Vorschaubuild ergänzen. Aktuell decken beide nur `src` bzw. die Haupt-HTML ab. Produktive `main.tsx`, App, V3, DB, Manifest und Pages-Workflow brauchen dafür keine Änderung.
- [Pages](../../.github/workflows/deploy.yml) setzt `VITE_BASE_PATH=/training-pwa/`. Vorschau verwendet ihren eigenen Basispfad und relative bzw. basisbezogene Assets. Ein weiterer Pfad oder ein zweites Projekt auf demselben Pages-Host schafft [keine Speichergrenze](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy). Protokoll, Host oder Port müssen sich unterscheiden. Nur die Laboradresse verteilen, keinen Link über die produktive Startseite.
- [VitePWA](../../vite.config.ts) verwendet `autoUpdate`, `skipWaiting`, `clientsClaim` und breites Precaching. Das vorhandene lokale `dist` mit Basis `/` zeigt `registerSW.js` außerhalb Reacts und [Navigationsfallback](https://developer.chrome.com/docs/workbox/modules/workbox-routing) auf `index.html`. Dynamische Imports verschieben die Ausführung, Workbox kann trotzdem beide Bundles vorladen. Updates können alte HTML-Seiten und fehlende Chunks zusammentreffen lassen. Bei Fehler nur Labor erneut laden. Offline-Bedarf später mit eigenem Worker auf der Vorschau-Origin lösen.
- Das produktive Manifest setzt [`start_url`](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/start_url) auf den Basispfad. Auf iOS Labor direkt in Safari öffnen. Keine Abhängigkeit von Query-Erhalt beim Homescreen-Start oder fortbestehendem Tab. `viewport-fit=cover`, Safe Areas, 16-px-Eingaben, Scroll-Reset, Portale und reduzierte Bewegung einschließlich Ring prüfen.

### Nachweis nach Implementierungsfreigabe

1. **Import- und Buildprüfung** — Alle erreichbaren Laufzeitimporte einschließlich dynamischer Module auf gesperrte Pfade prüfen. Kein Dexie, App, V3 oder Produktions-Worker im Labor-Build. Kein Labor-JS im produktiven Precache. JS/CSS-Größe, Netzlast und Startzeit mit Ausgangsstand vergleichen.
2. **Beobachtung vor dem ersten Skript** — Im isolierten Testbrowser Aufrufe von `IDBFactory.open`, `deleteDatabase`, `databases`, Storage-Zugriffen und Worker-Registrierung protokollieren. Mit separatem Kontrolllauf die Erkennung belegen. Im Labor null IndexedDB-Aufrufe, keine Worker-Registrierung oder aktive Worker-Kontrolle, nur der eigene Speicherschlüssel. Ein unveränderter Datenbestand allein schließt Lesezugriffe nicht aus.
3. **Lebenszyklus** — Mit leerem Speicher sowie synthetischem Kontrollbestand inklusive laufendem Workout, Timer und 0 kg prüfen. Lea, Sam, Toni und Standard durchlaufen. Reload, Profilwechsel, Reset während Speicherung, erneuter Reload, Verlassen, Zurück/Vorwärts und Wiederaufnahme prüfen. Extern vor/nachher alle sechs Stores vergleichen. Keine produktive DB neu angelegt, Kontrollbestand und fremde Schlüssel unverändert.
4. **Fehler und Regression** — Gesperrter Speicher, defekter Entwurf, fehlende Assets, offline, alter Worker und Versionswechsel im Testprofil. Labor oder neutrale Fehlermeldung. Produktive PWA und V3 getrennt mit Testdaten online und offline prüfen. Auf iPhone 16 Pro Tastatur, Sheets, Hintergrundwechsel und Reset gegenprüfen.

## ARCH-005 Technische Grundlagen der Premium-Fitness-App

- **Status** — VORSCHLAG zu [MAIN-002](MAIN_STRATEGY.md#main-002-trainingsbereich-premium-ux-und-marktpositionierung). Statische Prüfung von `9c34351` einschließlich Arbeitsstand.
- **Beschreibung** — PWA als gemeinsame Produktbasis weiterentwickeln. Fachlogik, Sprachtexte, Darstellung und Plattformfunktionen gezielt entkoppeln. Capacitor bei konkretem Native-Bedarf evaluieren.
- **Begründung** — React/TypeScript, Dexie und Vite sind etabliert. Haupt-App und UX-Labor haben getrennte Einstiege, das Labor enthält bereits eigene Plan- und Gerätefunktionen. Der größte kurzfristige Nutzen liegt in Training, Katalog und Bestandsschutz.
- **Vorteile** — Hohe Wiederverwendung, geringe laufende Kosten, schrittweise Erweiterung auf Android und iOS.
- **Nachteile und Risiken** — WebViews bleiben plattformspezifisch zu prüfen. Native Verteilung, Datenübernahme und Geräteintegration erfordern eigene Arbeit.
- **Betroffene Bereiche** — Trainingsengine, Persistenz, Katalog, UI, Sprache, Plattformintegration, spätere Fachbereiche.
- **Benötigte Reviews** — Main, Training und UI/UX zu den Entscheidungen unten.
- **Empfehlung** — Architekturgrenzen bei den nächsten ohnehin geplanten Änderungen einführen. ARCH-003 und ARCH-004 bleiben Grundlage.

### Plattformstrategie und Kosten

| Variante | Wiederverwendung des Bestands | Aufwand und Eignung |
|---|---|---|
| PWA | Sehr hoch | Aktuell gering. Offline und schnelle Updates; eingeschränkte Haptik und Hintergrundausführung. |
| Capacitor | Sehr hoch für React, CSS und TypeScript | Mittel. Native iOS-/Android-Projekte mit WebView und Plugins. Native Funktionen, Store-Prozesse und Datenübernahme separat prüfen. Bevorzugter Kandidat für den späteren Store-Pilot. |
| SwiftUI + Android (Compose) | Datenformate, Regeln und Testfälle | Hoch. Zwei Oberflächen und Implementierungen der Fachlogik; maximale native Integration. SwiftUI-Lernpilot aus ARCH-002 möglich. |
| React Native/Expo | Teile der UI-unabhängigen TypeScript-Logik | Hoch. DOM, Tailwind-Weboberflächen und IndexedDB-Zugriffe müssen angepasst werden. |
| Flutter | Datenspezifikation, Assets und Tests | Sehr hoch. Neue Oberfläche und Fachlogik in Dart. |

Grundlage sind die offiziellen Dokumentationen zu [Capacitor](https://capacitorjs.com/docs), [React Native](https://reactnative.dev/docs/intro-react-native-components) und [Flutter](https://docs.flutter.dev/platform-integration). Kein Plattformwechsel allein wegen Animationen. Vor einer Store-Version einen vertikalen Pilot mit Satzprotokollierung, Timer, Offline-Neustart, einem nativen Haptiksignal und Web-Backup übernehmen. Messwerte und Entwicklungsaufwand entscheiden. WebView-Speicher ist getrennt vom bisherigen Safari-/Chrome-Speicher und braucht einen ausdrücklich getesteten Import. Native Assets sollten lokal gebündelt sein; Worker-Updates und native Release-Zyklen getrennt prüfen.

PWA und lokales Labor bleiben auf der bestehenden Infrastruktur. Store-Verteilung verursacht nach aktuellen Angaben 99 USD jährlich bei [Apple](https://developer.apple.com/help/account/membership/program-enrollment/) und einmalig 25 USD für die reguläre Veröffentlichung bei [Google Play](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en-en). Regionale Preise, Geräteanforderungen, Tests und Wartungsaufwand bei Veröffentlichung erneut prüfen. Kein bezahltes Backend nötig.

### Motion, Haptik und Design

- Heute liegen Animationen in CSS und Komponenten, Hardwarefunktionen in `engine/hardware.ts`. Kleine semantische Aktionen wie Auswahl, Satz gespeichert, Timer beendet und Fehler definieren. UI sendet Feedback erst bei akzeptierter Aktion, Persistenz bleibt unabhängig von dessen Erfolg. Web ohne unterstützte Haptik zeigt visuelles Feedback. Später Capacitor Haptics für Standardmuster, iOS Core Haptics für präzise Intensität und Schärfe, Android native Feedback-APIs nach Gerätefähigkeit. Keine Doppelimpulse und kein Feedback bei bloßem Rendern. Haptik-Einstellung, Unterbrechung und Hintergrundwechsel beachten. [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/playing-haptics), [Core Haptics](https://developer.apple.com/documentation/corehaptics), [Capacitor Haptics](https://next.capacitorjs.com/docs/v8/apis/haptics), [Web Vibration API](https://developer.mozilla.org/en-US/docs/Web/API/Vibration_API).
- Weiter mit CSS-Transitions und vorhandenen Komponenten. Animationen bevorzugt über opacity und kurzzeitige transform-Änderungen; keine dauerhaft transformierten Scrollcontainer. Reduzierte Bewegung, Touch-Reaktion, Scrollen und GPU-Kosten auf iPhone 16 Pro und einem durchschnittlichen Android-Gerät messen. Marmortextur einmal generieren bzw. als Asset cachen, teure Filter und Maskottchen auf sichtbare Ansichten begrenzen.
- Tailwind enthält feste Farbwerte und `index.css` schwarze Flächen. Semantische CSS-Variablen für Hintergrund, Oberfläche, Text, Trennlinie, Auswahl und Status einführen. Separates Set für Fitnesslevel-Materialien und Akzente. `themeId` als lokale Einstellung (z. B. Graphit, Beige, Rosé). Level bleibt berechnete Fachinformation; Farbe ist Darstellung. Kontrast, Auswahl und Status müssen in jeder Kombination lesbar sein, auch ohne Farberkennung. Portal-Sheets erben Tokens vom Dokumentstamm. Keine individuellen Farbschemata pro Komponente.

### Sprache und Katalog

- Ist-Stand: Deutsch direkt in JSX, `MUSCLE_LABELS`, Engine-Hinweisen und Seed-Namen. Mehrere Formatierer setzen fest `de-DE`. Künftig stabile Nachrichten- und Katalogschlüssel, kleine typisierte Textwörterbücher (DE zunächst, EN als erster Prüfmarkt), Argumente für Plural, Zahl und Datum. Neue Logik liefert Statuscodes mit Parametern. Spracheinstellung `system | de | en`; System über bevorzugte Gerätesprachen, unterstütztes Sprachgebiet und dokumentierten Fallback auf Deutsch auflösen. Bei manueller Wahl sofort umstellen, HTML-lang aktualisieren, Wahl lokal speichern. `Intl` für Formatierung, Zahlenfeld gemäß Eingabesprache validieren. Lokale Datumsschlüssel, kg-Werte, IDs und historische Daten bleiben sprachunabhängig; Nutzernamen und eigene Übungen wörtlich erhalten. Neue Texte bereits in diesem Muster anlegen, Alttexte screenweise überführen. Keine Übersetzungs-API oder Bibliothek für wenige Sprachen erforderlich.
- Heute kombiniert `Exercise` Stammdaten, Lastlogik, Geräteschritt und persönliches Setup. Das Labor modelliert Geräte teilweise mittels Übungs-ID und leitet Bewegungsfamilien aus Alternativen ab. Das ist für die Vorschau ausreichend, aber für echte Ausschlüsse unzuverlässig. Künftig getrennte stabile IDs für Bewegungsmuster, konkrete Übungsausführung und Geräteart. Gemeinsame Definitionen mit Muskelzuordnung, Lastart, ein-/beidseitig, Progressionsart, Voraussetzungen und lokalisierbaren Texten. Mehrere Geräte inkl. Zubehör als erforderliche Kombination ausdrücken (z. B. Kurzhanteln + Schrägbank). Eigengewicht ohne Gerät abbilden. Für V1 keine umfassende Geräteontologie; kleine explizit geprüfte Listen.
- Persönliche Ausstattung als Bestand je Profil/optional Trainingsort mit Verfügbarkeit und konkreter Geräte-ID, bestätigter Laststufe, Setup sowie Ausschlüssen für Übung oder Bewegung. Eigene Übungen und eigene Geräte mit UUID und Profilbesitz. Übungs-ID über Umbenennung und Sprachwechsel konstant halten. Bei anderer Lastdefinition oder nicht vergleichbarer Maschine neue Ausführung bzw. Vergleichsgruppe wählen. Bei Archivierung historische Verweise und Snapshots erhalten. Explizite Ersatzlisten gemäß TRAIN-004, vollständigen Plan gegen Geräte und Ausschlüsse prüfen. Katalogversion getrennt von Profil und Planversion halten; Seed darf persönliche Daten nie überschreiben.

### Fachbereiche, Maskottchen und lokale Daten

- Eine modulare React-App mit vorhandener Engine. Neue UI erhält Daten und Aktionen über Props/Hooks, reine Berechnung arbeitet auf übergebenen Typen. Persistenzschreibvorgänge nach Fachbereich bündeln; bei Bedarf kleine Schnittstellen für eine native Datenquelle. Kein zweiter State-Store oder Microservice nötig. Das isolierte Labor führt weiterhin synthetische Szenarien; übernommene Bausteine erst nach Fachprüfung in gemeinsame UI bzw. reine Engine verschieben.
- Training bleibt Kern. Spätere Dashboards lesen fachübergreifende Zusammenfassungen aus Trainingslogs, Körperwerten und später Ernährung, Cardio und Schlaf. Fachbereiche besitzen eigene Tabellen und Regeln. Gemeinsame Profil-ID, lokale Tageszuordnung, Einheiten und Zeitstempel reichen als Basis. Rohwerte und historisch gültige Vorgaben erhalten; Aggregate zunächst berechnen, bei gemessener Last indizieren oder cachen. Aktuell liest App alle Logs über `useLiveQuery`; bei großer Historie Zeitfenster und Profil gezielt abfragen.
- Optionales Maskottchen als eigene Darstellungskomponente mit auswählbarem Charakter, Sichtbarkeit und sparsamer Animation. Persönliche Meilensteine aus bestehenden nachvollziehbaren Ereignissen ableiten, gleiche Regeln unabhängig vom Charakter. Keine Strafe für Ruhetage. Assets nur bei Sichtbarkeit laden, Bewegung bei Hintergrundwechsel/Fokusverlust und Reduced Motion beenden. Im Workout bleibt es ausgeblendet. Erst Prototyp mit wenigen lokalen Assets, später ggf. spezialisierte Animationsbibliothek nach gemessenem Bedarf. Kein Server und keine parallele Fortschrittsdatenbank notwendig.
- Lokal Dexie beibehalten, Profil- und Planmodell sowie atomare Migration nach ARCH-003 zuerst absichern. App-/Geräteeinstellungen (Sprache, Haptik), persönliche Präferenzen (Theme, Charakter, Geräte), Fachlogs und späteres Benutzerkonto getrennt modellieren. Versionierter, validierter Backup-Import mit laufender Session und stabilen IDs. Kostenlose lokale Nutzung ohne Konto erhalten. Weitere lokale Profile, spätere authentifizierte Konten und Mehrgeräte-Sync sind getrennte Vorhaben. Vor Sync Konflikte, Löschungen, Export, Kontosicherheit und Datenschutz konzipieren. Anbieterwahl und native SQLite-Migration erst bei nachgewiesenem Bedarf.

### Prioritäten und Abnahme

| Zeitpunkt | Maßnahme | Aufwand/Nutzen |
|---|---|---|
| Jetzt bei MAIN-001/002 | Bestandsschutz, stabile Übungs-/Geräte-/Plan-Identitäten, explizite Kataloganforderungen und profilbezogene Zugriffe | Hoch / vermeidet Folgemigrationen |
| Jetzt bei UI-Überarbeitung | Semantische Farben, stabile Sprachschlüssel für neue Texte, reduzierte Bewegung und Plattformgrenzen | Gering bis mittel / gute Wiederverwendung |
| Nach Produktvalidierung | Alttexte lokalisieren, zwei Sprachen und mehrere Themes vollständig prüfen | Mittel / direkter Nutzerwert |
| Native Pilot | Capacitor, Import, Timer, Haptik und Plattformmessungen | Mittel / entscheidet über Store-Strategie |
| Später | Dashboard, Maskottchen, Ernährung und weitere Bereiche, Konten/Sync bei Bedarf | Je Feature separat bewerten |

Prüffälle: unveränderte Standardworkouts, Backup-Rundlauf inkl. eigener Übungen/Geräte, Geräte- und Sprachwechsel ohne Verlust von Verlauf/IDs, unbekannte Ausstattungen ohne ungültige Empfehlung, Theme × Level × Status lesbar, Deutsch/Englisch mit langen Labels und Dezimaleingaben, Offline-Neustart, Reduced Motion, Hintergrundwechsel sowie Satzabschluss ohne doppelte Haptik oder Logs. Auf realen Geräten messen, bevor eine native Plattform gewählt wird.

### Offene Entscheidungen

- **Main** – Ist EN die erste zusätzliche Sprache? Wann soll Store-Verteilung gegenüber PWA einen konkreten Mehrwert liefern? Sollen mehrere Trainingsorte im ersten Katalogumfang enthalten sein?
- **Training** – Welche Gerätevarianten sind für Progressionsvergleiche äquivalent, welche Ausschlüsse gelten bewegungsweit und welche Katalogdaten sind verpflichtend?
- **UI/UX** – Welche semantischen Farbrollen gelten in jeder Farbwelt unabhängig vom Level? Welche Feedback-Ereignisse benötigen spätere native Haptik? Maskottchen und Dashboard als getrennte Konzepte bewerten.

