# OMUS – Phase 2: Interaktiver 3D-Muskelatlas und Trainingsplanung

## Ausgangspunkt und Verwendung

Phase 1 ist laut Abschlussbericht (29.12.2026) umgesetzt: kontextabhängige Progression, vier Strategien, persönliche Alternativen, kalibriertes Zeitbudget, optionale Trainingsblöcke mit Snapshots und lokale Trainingsauswertung. Der letzte dokumentierte Lauf war mit 66/66 Testdateien, 652/652 Tests und erfolgreichem Build grün. Echte iPhone-/TestFlight-Prüfungen sind separat offen. Aktive Phase-1-Änderungen im Arbeitsbaum respektieren.

Phase 2 erweitert den vorhandenen Atlas um geplantes Training, persönliche Ziele, Soll-Ist-Vergleiche, interaktive Änderungsvorschau, Planvergleich, Muskelschwerpunkte und die Visualisierung vergangener Trainingszyklen. Geräteillustrationen/2D-Demonstrationen, vollständige Studioverwaltung, Apple Watch und Abo-Modell gehören zu späteren Phasen.

## UX-Leitentscheidung

- Der Plan-Tab bleibt eine schnelle Liste der Trainingseinheiten. Eine einzige gut sichtbare Zeile oberhalb davon führt zur vollflächigen „Muskelverteilung“.
- Fortschritt bleibt die Historie mit „Volumen | Erholung“. Ein kontextueller Link im Volumenatlas öffnet die gemeinsame Plananalyse direkt in „Umsetzung“. Beim Zurückgehen bleibt der ursprüngliche datumsbezogene Fortschrittskontext erhalten.
- Die Plananalyse hat jeweils eine klare Hauptaufgabe: „Plan“ für geplante Sätze, „Umsetzung“ für absolviertes und geplantes Volumen zum gleichen Zeitraum. Zahlenpaare und sichtbarer Zeitraum machen den Vergleich verständlich. Plan-A/B, Blockhistorie und Entwurf sind vertiefende Aktionen/Zustände.
- Eine sichtbare Aktion „Plan anpassen“ startet den Entwurf. Körper bleibt sichtbar und reagiert auf Änderungen; kompakte Muskel-Auswahl und häufige Satzänderungen möglichst inline, Details/Übungssuche bei Bedarf als einzelne Sheets. Entwurf bewusst übernehmen oder verwerfen.
- Prüfe Platzierung, Bezeichnungen und Bedienbarkeit in der echten iPhone-Vorschau. Abweichungen von dieser Navigationsstruktur vor Umsetzung begründen. Orientierungsquellen: https://developer.apple.com/design/human-interface-guidelines/sheets und https://developer.apple.com/design/human-interface-guidelines/segmented-controls

Für jede Aufgabe einen eigenen Coding-Chat starten. Direkt untereinander stehen jeweils **Prompt A (gemeinsamer Auftrag)** und **Prompt B (Aufgabe)**. Beide nacheinander in denselben Chat kopieren; ein separater Sprung zum Anfang des Dokuments entfällt. GPT-6.2 Sol · Medium genügt für die gezielte Planung. Nach dem Go bei Bedarf zum angegebenen Implementierungsmodell wechseln. Aufgaben nacheinander bearbeiten, da ihre Ergebnisse aufeinander aufbauen.

| Schritt | Aufgabe | Implementierungsmodell |
|---|---|---|
| 1 | Datenbasis und 3D-Planansicht | GPT-6.2 Sol · High |
| 2 | Persönliche Muskelziele und Soll-Ist-Vergleich | GPT-6.2 Sol · High |
| 3 | Interaktiver 3D-Plan-Simulator | GPT-6.3 Astra · High |
| 4 | Trainingspläne vergleichen | GPT-6.2 Sol · High |
| 5 | Intelligente Planung nach Muskelschwerpunkt | GPT-6.3 Astra · High |
| 6 | Vergangene Trainingszyklen im Atlas und Fortschritts-UX | GPT-6.2 Sol · High |
| 7 | Integrierte Atlas- und Planer-Qualitätsprüfung | GPT-6.2 Sol · High |

## 1. Datenbasis und 3D-Planansicht

**Modell nach Planfreigabe:** GPT-6.2 Sol · High. Die reine Berechnung kann auf bestehende Atlas- und Block-Engine aufbauen.

### Prompt A – Gemeinsamer Auftrag

```text
Du entwickelst OMUS als Senior Software Engineer, Software Architect, Product Designer und Senior iOS UI/UX Engineer. Ziel ist eine konkurrenzfähige, ruhige Premium-Trainings-App mit realem Nutzen und vollständig lokaler Datenverarbeitung. Den konkreten Auftrag erhältst du im nächsten Prompt. Bestätige diesen Rahmen kurz und beginne erst danach mit der Bestandsaufnahme.

Beachte AGENTS.md. Lies nur relevante Codebereiche, docs/DESIGN_SYSTEM.md und die passenden Phase-1-Abschnitte in docs/TECHNICAL_ARCHITECTURE.md, docs/DECISION_LOG.md und docs/FEATURE_BACKLOG.md. Phase 2 meint die aktuelle 3D-Atlas-Roadmap. Die sechs Phase-1-Funktionen und ihre Tests bleiben Grundlage. Nutze apple-design für UI/Motion. Verwende bestehende Engine-Funktionen, Datenmodelle, Komponenten, Tokens und Tests. Prüfe den Ist-Stand und nenne nur tatsächliche Lücken. Bei größeren Änderungen zuerst einen kurzen konkreten Plan mit Datenmodell, UI-Einstieg, Migration und Risiken vorlegen, danach auf mein Go warten.

UX ist Teil der Aufgabe. Entwirf aus Sicht eines echten Nutzers: ein intuitiver Standardweg, bei Bedarf vertiefbare Details, ruhige Hierarchie und sinnvolle Einhand-Bedienung. Bewahre OMUS' eigenständige Apple-Ästhetik, echte Stein-Themes, Typografie, ModalSheets, Motion und Haptik. Keine neue Hauptnavigation, Karten- oder Badge-Flut. Atlas-UX: eine kompakte Zeile „Muskelverteilung“ im Plan-Tab öffnet eine gemeinsame vollflächige Detailansicht mit Rücknavigation. Fortschritt behält „Volumen | Erholung“ und erhält in der Volumenkarte einen dezenten Zugang zu derselben Ansicht. Dort „Plan | Umsetzung“ als einzige reguläre Ansichtsumschaltung; Plan-A/B-Vergleich, Blockverlauf und Simulator sind gezielte Aktionen, keine weiteren permanenten Segmente. „Plan anpassen“ muss im Plan-Modus direkt auffindbar sein. Nur ein aktiver 3D-Renderer; einzelne Sheets für kurze Aufgaben, keine gestapelten Hauptdialoge. Bewahre beim Zurückgehen die Ausgangsansicht. Prüfe, welche vorhandenen Informationen zusammengefasst werden können. Achte auf 44-pt-Touch-Targets, 16px+-Inputs, Safe Areas, Reduced Motion, DE/EN, alle vier Farbwelten und stabile Scroll-/Portal-Mechanik.

Alles läuft lokal auf dem iPhone. Keine Cloud, externen KI-APIs, Runtime-Downloads, neue Abhängigkeiten oder StoreKit-Änderungen ohne Freigabe. Verwende belegbare Trainingsregeln, kennzeichne Schätzungen und fehlende Daten, keine medizinischen oder garantierten Ergebnisclaims. Schütze historische Logs, aktive Workouts, Plan-/Blockrevisionen, Profile, Backups, CSV-Import, Progression und die bisherigen Atlas-/Share-Funktionen.

Bei Live-Preview oder Live View IMMER http://localhost:5173/ verwenden, die echte App in iPhone-Größe prüfen und eine vorhandene Dev-Server-Instanz weiterverwenden. Bei Bedarf dort den normalen Vite-Dev-Server starten, sofern der Port frei ist. Keine alternative Preview auf einem anderen Port und keine fiktive UI. Vorschautests nur mit geeigneten Test-/Demo-Daten, keine unbeabsichtigten Änderungen an persönlichen Daten. Nach Code-Änderungen npm test und npm run build ausführen, gezielte Regressionstests ergänzen, relevante Docs kurz aktualisieren. Knapp berichten, was tatsächlich geprüft wurde und was noch offen ist.
```

### Prompt B – Datenbasis und 3D-Planansicht

```text
Schaffe die gemeinsame, testbare Berechnungsgrundlage für geplantes Muskelvolumen und eine erste lesbare 3D-Planvorschau. Nutze src/components/progress/dashboardData.ts (region, dashboardData), shared/atlas/data.ts (regionKeys, summarize, band), shared/atlas/muscleFocus.ts, src/engine/trainingBlock.ts (computePlannedWeeklyFocusVolume), trainingReview.ts und schedule.ts. Verwende die vorhandene MuscleAtlas-/AtlasView-/AtlasRenderer-Architektur. Prüfe den tatsächlichen Ist-Stand gezielt.

Ermittle die geplanten Arbeitssätze je Atlasregion aus echten TemplateSlots und dem bestehenden Plan-/Kalenderkontext. Die bisherige Heatmap verwendet direkte Sätze; der Report verwendet zusätzlich die bestehende fraktionale Modellierung (1,0 primär, 0,5 sekundär). Beide Werte nachvollziehbar und konsistent ableiten, Doppelzählung der gleichen Region vermeiden. Bezeichne fraktionale Werte als Modellschätzung; historische Heatmap-Semantik nicht stillschweigend ändern. Alternativübungen zählen nur bei tatsächlicher Auswahl im Szenario, Warm-ups und Cardio nicht als Kraft-Arbeitssätze. Unbekannte oder nicht zuordenbare Übungen ausweisen.

Klare Zeitbasis festlegen: einzelne Einheit, vollständige Trainingsrotation und/oder Wochenansicht entsprechend dem vorhandenen Plan. Bei einer Rotation über mehr als eine Kalenderwoche darf kein Wochenvolumen aus bloß gleichzeitiger Ausführung aller Templates entstehen. Nutze bestehende Queue, Wochenplanung, Blockphase und Tagesüberschreibungen. Kennzeichne gegebenenfalls einen rechnerischen Wochendurchschnitt. Geplante Werte als eigene Datenquelle modellieren, niemals fiktive WorkoutLogs als Trainingshistorie speichern. Abgegrenzte, vergleichbare Berechnung für spätere Soll-Ist- und Szenariofunktionen vorsehen.

UX: Platziere im Plan-Tab oberhalb von „Deine Einheiten“ die kompakte, gut sichtbare Zeile „Muskelverteilung“ mit 44-pt-Touch-Target. Eine aussagekräftige Unterzeile (z. B. tatsächliche Zahl geplanter Arbeitssätze mit Zeitraum) nur, wenn sie Orientierung bietet. Sie öffnet eine vollflächige Detailansicht innerhalb der bestehenden Navigation, mit Titel und Rücknavigation, deutlich erkennbarer Zeitbasis, Originalatlas und reduzierter Zahlen-/Listenansicht. Der Nutzen muss vor dem ersten Workout sichtbar sein. Falls noch kein aktiver Plan vorhanden ist, führe zur vorhandenen Planerstellung. Grundlage für spätere Umsetzung, Vergleiche und Entwurf im selben Detailbereich schaffen; keine leeren Controls für noch nicht implementierte Schritte. Der Fortschritts-Tab behält „Volumen | Erholung“. Technisch vorhandene Renderer-/Lifecycle-Mechanik so nutzen, dass beim Einstieg aus Fortschritt kein zweiter interaktiver Atlas parallel aktiv bleibt, der ursprüngliche Scroll-/Ansichtszustand aber bei Rückkehr erhalten wird. Halte Material, Modell, Perspektive, Kamerainteraktion, Shader und Farben bei.

Abnahme: Tests für 2-/4-/6-Tage-Pläne, unterschiedlich lange Rotationen, alternative Übungen, einseitige Sätze, sekundäre Beteiligung, unbekannte/archivierte Übungen, leeren neuen Plan, Deload/Tagesüberschreibungen und exakte Übereinstimmung mit den bestehenden Kennzahlen bei identischen Eingangsdaten. Die geplante Heatmap muss vor dem ersten Workout funktionieren.
```

## 2. Persönliche Muskelziele und Soll-Ist-Vergleich

**Modell nach Planfreigabe:** GPT-6.2 Sol · High. Neue optionale Ziele, aber große Teile der Berechnung stammen aus Schritt 1 und dem Trainingsreport.

### Prompt A – Gemeinsamer Auftrag

```text
Du entwickelst OMUS als Senior Software Engineer, Software Architect, Product Designer und Senior iOS UI/UX Engineer. Ziel ist eine konkurrenzfähige, ruhige Premium-Trainings-App mit realem Nutzen und vollständig lokaler Datenverarbeitung. Den konkreten Auftrag erhältst du im nächsten Prompt. Bestätige diesen Rahmen kurz und beginne erst danach mit der Bestandsaufnahme.

Beachte AGENTS.md. Lies nur relevante Codebereiche, docs/DESIGN_SYSTEM.md und die passenden Phase-1-Abschnitte in docs/TECHNICAL_ARCHITECTURE.md, docs/DECISION_LOG.md und docs/FEATURE_BACKLOG.md. Phase 2 meint die aktuelle 3D-Atlas-Roadmap. Die sechs Phase-1-Funktionen und ihre Tests bleiben Grundlage. Nutze apple-design für UI/Motion. Verwende bestehende Engine-Funktionen, Datenmodelle, Komponenten, Tokens und Tests. Prüfe den Ist-Stand und nenne nur tatsächliche Lücken. Bei größeren Änderungen zuerst einen kurzen konkreten Plan mit Datenmodell, UI-Einstieg, Migration und Risiken vorlegen, danach auf mein Go warten.

UX ist Teil der Aufgabe. Entwirf aus Sicht eines echten Nutzers: ein intuitiver Standardweg, bei Bedarf vertiefbare Details, ruhige Hierarchie und sinnvolle Einhand-Bedienung. Bewahre OMUS' eigenständige Apple-Ästhetik, echte Stein-Themes, Typografie, ModalSheets, Motion und Haptik. Keine neue Hauptnavigation, Karten- oder Badge-Flut. Atlas-UX: eine kompakte Zeile „Muskelverteilung“ im Plan-Tab öffnet eine gemeinsame vollflächige Detailansicht mit Rücknavigation. Fortschritt behält „Volumen | Erholung“ und erhält in der Volumenkarte einen dezenten Zugang zu derselben Ansicht. Dort „Plan | Umsetzung“ als einzige reguläre Ansichtsumschaltung; Plan-A/B-Vergleich, Blockverlauf und Simulator sind gezielte Aktionen, keine weiteren permanenten Segmente. „Plan anpassen“ muss im Plan-Modus direkt auffindbar sein. Nur ein aktiver 3D-Renderer; einzelne Sheets für kurze Aufgaben, keine gestapelten Hauptdialoge. Bewahre beim Zurückgehen die Ausgangsansicht. Prüfe, welche vorhandenen Informationen zusammengefasst werden können. Achte auf 44-pt-Touch-Targets, 16px+-Inputs, Safe Areas, Reduced Motion, DE/EN, alle vier Farbwelten und stabile Scroll-/Portal-Mechanik.

Alles läuft lokal auf dem iPhone. Keine Cloud, externen KI-APIs, Runtime-Downloads, neue Abhängigkeiten oder StoreKit-Änderungen ohne Freigabe. Verwende belegbare Trainingsregeln, kennzeichne Schätzungen und fehlende Daten, keine medizinischen oder garantierten Ergebnisclaims. Schütze historische Logs, aktive Workouts, Plan-/Blockrevisionen, Profile, Backups, CSV-Import, Progression und die bisherigen Atlas-/Share-Funktionen.

Bei Live-Preview oder Live View IMMER http://localhost:5173/ verwenden, die echte App in iPhone-Größe prüfen und eine vorhandene Dev-Server-Instanz weiterverwenden. Bei Bedarf dort den normalen Vite-Dev-Server starten, sofern der Port frei ist. Keine alternative Preview auf einem anderen Port und keine fiktive UI. Vorschautests nur mit geeigneten Test-/Demo-Daten, keine unbeabsichtigten Änderungen an persönlichen Daten. Nach Code-Änderungen npm test und npm run build ausführen, gezielte Regressionstests ergänzen, relevante Docs kurz aktualisieren. Knapp berichten, was tatsächlich geprüft wurde und was noch offen ist.
```

### Prompt B – Persönliche Muskelziele und Soll-Ist-Vergleich

```text
Erweitere die gemeinsame Atlas-Datenbasis aus Schritt 1 um individuelle Muskelvolumenziele und einen verständlichen Soll-Ist-Vergleich in den Modi „Plan | Umsetzung“. Prüfe, welche Ziel- und Prioritätsdaten in TrainingPlan, aktiven Trainingsblöcken (priorityMuscles), trainingReview.ts und der Plan-/Atlas-Detailansicht bereits existieren. Wiederverwende die Berechnung und UI; baue keine unabhängige zweite Muskelanalyse.

Nutzer können für einzelne Muskelgruppen freiwillig einen persönlichen Satz-Zielwert oder Zielbereich auf einer eindeutig definierten Zeitbasis konfigurieren, sinnvollerweise im Kontext des betreffenden Plans. Begründe das Speicher- und Änderungsmodell nach Sichtung der bestehenden Plan-/Blockstruktur. Ziele dürfen fehlen; null bzw. unset muss von bewusst null Sätzen unterscheidbar bleiben. Bestehende grobe Blockprioritäten bleiben gültig, feine Atlasziele und Blockprioritäten sinnvoll zuordnen. Kein universelles Optimum, keine pauschalen Defizite und keine Überlastungsdiagnose aus Farben. Wissenschaftlich begründete Richtwerte allenfalls als optionale, nachvollziehbare Orientierung.

Zeige tatsächliche und geplante Sätze sowie optional die Differenz zum persönlichen Ziel in derselben erkennbaren Kennzahl und auf derselben Zeitbasis. Bei laufender Woche tatsächliche Leistung bis heute, Planung bis heute und gegebenenfalls verbleibende Planung klar trennen; künftige Sätze sind nicht verpasst. Ungeplante Trainings und Änderungen am Kalender berücksichtigen. Fehlt für historische Zeiträume ein gespeicherter Planstand, den aktuellen Plan nicht rückwirkend als historischen Soll-Wert behaupten. Fraktionale Nebenbeteiligung weiterhin gesondert kennzeichnen.

UX: In der gemeinsamen Detailansicht nur zwei reguläre Modi „Plan | Umsetzung“. „Plan“ zeigt die geplante Volumen-Heatmap, „Umsetzung“ die tatsächliche Volumen-Heatmap mit kompakter Paarung geplanter und absolvierter Sätze. Erkennbarer, vergleichbarer Zeitraum (z. B. diese Woche); bei Wechsel von einer reinen Planrotation zur Kalenderwoche Umfang/Zeitraum ausdrücklich ausweisen. Keine dritte Vergleichs-Heatmap: der Vergleich entsteht aus gleich skalierten Plan-/Ist-Werten, sichtbaren Zahlenpaaren und Details, nicht aus missverständlichen Defizitfarben. Die vorhandene Listenansicht kann die gleichen Zahlenpaare pro Muskelgruppe zeigen, ohne eine weitere Dashboard-Karte zu erzeugen. Ein kompakter Hinweis auf geplante Sätze bis heute und verbleibende Einheiten genügt. Bei noch keinem Workout erklärenden Leerzustand statt scheinbar schlechter Werte zeigen. Ergänze einen dezenten Link „Mit Plan vergleichen“ ausschließlich im passenden Volumen-Kontext des Fortschrittsatlas (kein neuer permanenter Regler); er öffnet die gemeinsame Ansicht direkt in „Umsetzung“. Bei Rückkehr ursprünglichen Fortschrittszeitraum und Atlaszustand bewahren. Modell, Rotation und Kamera bleiben beim Moduswechsel stabil. Tap auf eine Muskelregion aktualisiert einen kompakten Detailbereich, tiefe Analyse und Zielbearbeitung sind optional über vorhandene Muster erreichbar. Kein neues Dashboard.

Abnahme: Neue, bestehende und geänderte Ziele, nicht gesetzte Ziele, Wochenwechsel, unvollständige Woche, unterschiedliche Anzahl absolvierter Einheiten, wechselnde Planslots, Teil-Workouts, importierte Historie und Backups testen. Bei historischen Vergleichen nur belegbare Ziel-/Planstände verwenden.
```

## 3. Interaktiver 3D-Plan-Simulator

**Modell nach Planfreigabe:** GPT-6.3 Astra · High. Hier treffen reaktive 3D-Vorschau, veränderlicher Entwurf und konsistente Plantransaktionen aufeinander.

### Prompt A – Gemeinsamer Auftrag

```text
Du entwickelst OMUS als Senior Software Engineer, Software Architect, Product Designer und Senior iOS UI/UX Engineer. Ziel ist eine konkurrenzfähige, ruhige Premium-Trainings-App mit realem Nutzen und vollständig lokaler Datenverarbeitung. Den konkreten Auftrag erhältst du im nächsten Prompt. Bestätige diesen Rahmen kurz und beginne erst danach mit der Bestandsaufnahme.

Beachte AGENTS.md. Lies nur relevante Codebereiche, docs/DESIGN_SYSTEM.md und die passenden Phase-1-Abschnitte in docs/TECHNICAL_ARCHITECTURE.md, docs/DECISION_LOG.md und docs/FEATURE_BACKLOG.md. Phase 2 meint die aktuelle 3D-Atlas-Roadmap. Die sechs Phase-1-Funktionen und ihre Tests bleiben Grundlage. Nutze apple-design für UI/Motion. Verwende bestehende Engine-Funktionen, Datenmodelle, Komponenten, Tokens und Tests. Prüfe den Ist-Stand und nenne nur tatsächliche Lücken. Bei größeren Änderungen zuerst einen kurzen konkreten Plan mit Datenmodell, UI-Einstieg, Migration und Risiken vorlegen, danach auf mein Go warten.

UX ist Teil der Aufgabe. Entwirf aus Sicht eines echten Nutzers: ein intuitiver Standardweg, bei Bedarf vertiefbare Details, ruhige Hierarchie und sinnvolle Einhand-Bedienung. Bewahre OMUS' eigenständige Apple-Ästhetik, echte Stein-Themes, Typografie, ModalSheets, Motion und Haptik. Keine neue Hauptnavigation, Karten- oder Badge-Flut. Atlas-UX: eine kompakte Zeile „Muskelverteilung“ im Plan-Tab öffnet eine gemeinsame vollflächige Detailansicht mit Rücknavigation. Fortschritt behält „Volumen | Erholung“ und erhält in der Volumenkarte einen dezenten Zugang zu derselben Ansicht. Dort „Plan | Umsetzung“ als einzige reguläre Ansichtsumschaltung; Plan-A/B-Vergleich, Blockverlauf und Simulator sind gezielte Aktionen, keine weiteren permanenten Segmente. „Plan anpassen“ muss im Plan-Modus direkt auffindbar sein. Nur ein aktiver 3D-Renderer; einzelne Sheets für kurze Aufgaben, keine gestapelten Hauptdialoge. Bewahre beim Zurückgehen die Ausgangsansicht. Prüfe, welche vorhandenen Informationen zusammengefasst werden können. Achte auf 44-pt-Touch-Targets, 16px+-Inputs, Safe Areas, Reduced Motion, DE/EN, alle vier Farbwelten und stabile Scroll-/Portal-Mechanik.

Alles läuft lokal auf dem iPhone. Keine Cloud, externen KI-APIs, Runtime-Downloads, neue Abhängigkeiten oder StoreKit-Änderungen ohne Freigabe. Verwende belegbare Trainingsregeln, kennzeichne Schätzungen und fehlende Daten, keine medizinischen oder garantierten Ergebnisclaims. Schütze historische Logs, aktive Workouts, Plan-/Blockrevisionen, Profile, Backups, CSV-Import, Progression und die bisherigen Atlas-/Share-Funktionen.

Bei Live-Preview oder Live View IMMER http://localhost:5173/ verwenden, die echte App in iPhone-Größe prüfen und eine vorhandene Dev-Server-Instanz weiterverwenden. Bei Bedarf dort den normalen Vite-Dev-Server starten, sofern der Port frei ist. Keine alternative Preview auf einem anderen Port und keine fiktive UI. Vorschautests nur mit geeigneten Test-/Demo-Daten, keine unbeabsichtigten Änderungen an persönlichen Daten. Nach Code-Änderungen npm test und npm run build ausführen, gezielte Regressionstests ergänzen, relevante Docs kurz aktualisieren. Knapp berichten, was tatsächlich geprüft wurde und was noch offen ist.
```

### Prompt B – Interaktiver 3D-Plan-Simulator

```text
Baue das Kernfeature: ein interaktives Szenario, in dem Nutzer die Auswirkungen von Änderungen am Trainingsplan sofort im Original-3D-Muskelatlas sehen können. Nutze die Berechnung aus Schritt 1/2, vorhandene Plan-Editoren und ModalSheets, getSwapRecommendations aus exerciseSwap.ts, das gemeinsame Zeitmodell, src/db/planSync.ts und die Block-Revisionslogik in src/engine/trainingBlock.ts und src/db/blockActions.ts. Prüfe saveSlotEdit und die bestehende Atlas-Übungsübernahme.

Szenario: Bestehender Plan als Ausgangspunkt. Nutzer kann vorübergehend Arbeitssätze anpassen, eine Übung hinzufügen, entfernen oder gegen eine vorhandene geeignete Alternative austauschen. Zeige die Veränderung des geplanten Muskelvolumens unmittelbar, optional die Auswirkungen auf gewählte Muskelziele, Einheitenzahl und realistische Trainingsdauer. Eine Person soll erkennen können, welche konkreten Änderungen den Unterschied erzeugen. Verwende vorhandene Semantik für Alternativen, Zeitbudget und Trainingsrotation. Keine Prognose von Muskelwachstum oder physiologischer Erholung aus einer Planvorschau.

Entwurfsänderungen sind bis zur ausdrücklichen Übernahme flüchtig und dürfen keinen Plan, keine Historie, kein aktives Workout und keinen Block verändern. Biete eine verständliche Vorher/Entwurf-Übersicht mit Übernehmen oder Verwerfen. Übernahme über bestehende Plan-Mutationen mit konsistenter Transaktion und Konfliktprüfung gegen den Ausgangsstand. Erhalte stabile Slot-IDs und gültige Progressionsparameter. Bei Ersatzübungen bestehende Strategie-Eignung, reference1RmKg-Bereinigung und Alternativen-Sanitierung beachten. Aktualisiere auch die Dauer-Fallbacks, sofern durch diese Mutation betroffen. Aktive Trainingsblöcke müssen korrekt neue Planrevisionen/Snapshots erhalten. Alte Logs bleiben unverändert.

UX: Im Plan-Modus der vollflächigen Detailansicht ist „Plan anpassen“ direkt sichtbar, auch ohne vorherige Muskelwahl. Der Nutzer kann außerdem aus einem ausgewählten Muskelbereich denselben Entwurf mit passendem Fokus öffnen. Wechsle innerhalb der Ansicht in einen klar erkennbaren Entwurfszustand. Häufige Satzänderungen (+/−) und die ausgewählte Übung möglichst kompakt neben/unter dem weiterhin sichtbaren Atlas anbieten; bestehende Übungssuche oder Detail-Sheet nur für einzelne kurze Aufgaben öffnen und zum Entwurf zurückkehren. Komplexe bestehende Slot-Einstellungen nicht duplizieren. Fixe oder leicht erreichbare Übernehmen-Aktion, erst bei tatsächlichen Änderungen aktiv; Rücknavigation und Verwerfen klar handhaben und bei ungesicherten Änderungen bestätigen. Der Körper bleibt stabil, nur Farben und relevanter Detailinhalt ändern sich; Auswahl, Rotation, Perspektive und Entwurfsstand erhalten. Kein Reinitialisieren je Satz-Step. Nutze die vorhandene Geräte-/Farbästhetik und Haptik, respektiere Reduced Motion. Eine Live-Vorschau auf iPhone-Größe muss belegen, dass die Wirkung einer Änderung sichtbar bleibt, während sie vorgenommen wird.

Abnahme: Schnelle Mehrfachänderungen, Ansicht/draft wechseln, Abbruch, Übernahme, parallele Planänderung, aktive Einheit, aktiver Block, veraltete IDs, Restore und beide Körpermodelle testen. Prüfe echte UI sowie WebGL-/Render-Lifecycle auf unnötige Neuladevorgänge.
```

## 4. Trainingspläne vergleichen

**Modell nach Planfreigabe:** GPT-6.2 Sol · High. Auswertung und Visualisierung können auf dem fertigen Simulator und den gemeinsamen Kennzahlen aufbauen.

### Prompt A – Gemeinsamer Auftrag

```text
Du entwickelst OMUS als Senior Software Engineer, Software Architect, Product Designer und Senior iOS UI/UX Engineer. Ziel ist eine konkurrenzfähige, ruhige Premium-Trainings-App mit realem Nutzen und vollständig lokaler Datenverarbeitung. Den konkreten Auftrag erhältst du im nächsten Prompt. Bestätige diesen Rahmen kurz und beginne erst danach mit der Bestandsaufnahme.

Beachte AGENTS.md. Lies nur relevante Codebereiche, docs/DESIGN_SYSTEM.md und die passenden Phase-1-Abschnitte in docs/TECHNICAL_ARCHITECTURE.md, docs/DECISION_LOG.md und docs/FEATURE_BACKLOG.md. Phase 2 meint die aktuelle 3D-Atlas-Roadmap. Die sechs Phase-1-Funktionen und ihre Tests bleiben Grundlage. Nutze apple-design für UI/Motion. Verwende bestehende Engine-Funktionen, Datenmodelle, Komponenten, Tokens und Tests. Prüfe den Ist-Stand und nenne nur tatsächliche Lücken. Bei größeren Änderungen zuerst einen kurzen konkreten Plan mit Datenmodell, UI-Einstieg, Migration und Risiken vorlegen, danach auf mein Go warten.

UX ist Teil der Aufgabe. Entwirf aus Sicht eines echten Nutzers: ein intuitiver Standardweg, bei Bedarf vertiefbare Details, ruhige Hierarchie und sinnvolle Einhand-Bedienung. Bewahre OMUS' eigenständige Apple-Ästhetik, echte Stein-Themes, Typografie, ModalSheets, Motion und Haptik. Keine neue Hauptnavigation, Karten- oder Badge-Flut. Atlas-UX: eine kompakte Zeile „Muskelverteilung“ im Plan-Tab öffnet eine gemeinsame vollflächige Detailansicht mit Rücknavigation. Fortschritt behält „Volumen | Erholung“ und erhält in der Volumenkarte einen dezenten Zugang zu derselben Ansicht. Dort „Plan | Umsetzung“ als einzige reguläre Ansichtsumschaltung; Plan-A/B-Vergleich, Blockverlauf und Simulator sind gezielte Aktionen, keine weiteren permanenten Segmente. „Plan anpassen“ muss im Plan-Modus direkt auffindbar sein. Nur ein aktiver 3D-Renderer; einzelne Sheets für kurze Aufgaben, keine gestapelten Hauptdialoge. Bewahre beim Zurückgehen die Ausgangsansicht. Prüfe, welche vorhandenen Informationen zusammengefasst werden können. Achte auf 44-pt-Touch-Targets, 16px+-Inputs, Safe Areas, Reduced Motion, DE/EN, alle vier Farbwelten und stabile Scroll-/Portal-Mechanik.

Alles läuft lokal auf dem iPhone. Keine Cloud, externen KI-APIs, Runtime-Downloads, neue Abhängigkeiten oder StoreKit-Änderungen ohne Freigabe. Verwende belegbare Trainingsregeln, kennzeichne Schätzungen und fehlende Daten, keine medizinischen oder garantierten Ergebnisclaims. Schütze historische Logs, aktive Workouts, Plan-/Blockrevisionen, Profile, Backups, CSV-Import, Progression und die bisherigen Atlas-/Share-Funktionen.

Bei Live-Preview oder Live View IMMER http://localhost:5173/ verwenden, die echte App in iPhone-Größe prüfen und eine vorhandene Dev-Server-Instanz weiterverwenden. Bei Bedarf dort den normalen Vite-Dev-Server starten, sofern der Port frei ist. Keine alternative Preview auf einem anderen Port und keine fiktive UI. Vorschautests nur mit geeigneten Test-/Demo-Daten, keine unbeabsichtigten Änderungen an persönlichen Daten. Nach Code-Änderungen npm test und npm run build ausführen, gezielte Regressionstests ergänzen, relevante Docs kurz aktualisieren. Knapp berichten, was tatsächlich geprüft wurde und was noch offen ist.
```

### Prompt B – Trainingspläne vergleichen

```text
Erweitere den 3D-Plan-Simulator um den Vergleich zweier Trainingspläne bzw. nachvollziehbarer Planstände. Prüfe die vorhandenen TrainingPlan-Listeneinstiege, PlanAndDataView.tsx, gegebenenfalls Vorlagen/Plan-Finder, die Plan-/Snapshot-Strukturen und die in Schritt 1–3 geschaffene Projektion. Nutze den existierenden Simulator für Entwurf vs. Ausgangsplan, statt diese Funktion zu duplizieren.

Nutzer können einen bestehenden eigenen Plan mit einem anderen verfügbaren Plan vergleichen (z. B. archivierter Plan, ausgewählte Vorlage oder vorbereiteter Entwurf, falls tatsächlich vorhanden). Zeige Muskelvolumen je Region, Trainingsfrequenz/Rotation, wesentliche Übungen, und sofern möglich die normalisierte Zeitbelastung. Rechne nur vergleichbare Betrachtungszeiträume gegeneinander; bei unterschiedlichen Rotationen einen ausgewiesenen Wochenmittelwert oder gezielt eine vergleichbare Auswahl verwenden. Keine pauschale Punktwertung oder universelle Sieger-Klassifizierung. Der Vergleich soll helfen, selbst zu entscheiden, welcher Plan zu den eigenen Zielen und zur verfügbaren Zeit passt.

UX: „Pläne vergleichen“ als gezielte sekundäre Aktion im Plan-Modus (z. B. Mehr-Menü oder passende Zeile), nicht als drittes permanentes Segment. Nach Auswahl des Vergleichsplans wechselt dieselbe Detailansicht vorübergehend in einen eindeutig beschrifteten A/B-Kontext mit Planbezeichnungen, vergleichbarem Zeitraum und kompakten Zahlenpaaren. A/B-Regler ersetzt in diesem Kontext die normale Umschaltung, statt sich mit ihr zu stapeln. Nur ein Modell, keine nebeneinanderliegenden 3D-Karten. Rückkehr zum Ausgangsplan leicht zugänglich. Vergleichen ist lesend; ein tatsächlicher Planwechsel erfolgt ausschließlich über den bestehenden ausdrücklich bestätigten Ablauf, falls angeboten.

Abnahme: Unterschiedliche Anzahl Einheiten, identische Pläne (Differenz 0), verschiedene Alternativen, leerer Plan, verworfener Entwurf, archivierte Pläne, unterschiedliche Blockphasen und fehlende historische Metadaten testen. Keine Datenveränderung beim bloßen Vergleich; eigene und fremde Profile dürfen nicht vermischt werden.
```

## 5. Intelligente Planung nach Muskelschwerpunkt

**Modell nach Planfreigabe:** GPT-6.3 Astra · High. Die Aufgabe verbindet Ausstattungs-/Zeitrestriktionen, persönliche Ziele, Progression, Planrevisionen und Coaching-Empfehlungen.

### Prompt A – Gemeinsamer Auftrag

```text
Du entwickelst OMUS als Senior Software Engineer, Software Architect, Product Designer und Senior iOS UI/UX Engineer. Ziel ist eine konkurrenzfähige, ruhige Premium-Trainings-App mit realem Nutzen und vollständig lokaler Datenverarbeitung. Den konkreten Auftrag erhältst du im nächsten Prompt. Bestätige diesen Rahmen kurz und beginne erst danach mit der Bestandsaufnahme.

Beachte AGENTS.md. Lies nur relevante Codebereiche, docs/DESIGN_SYSTEM.md und die passenden Phase-1-Abschnitte in docs/TECHNICAL_ARCHITECTURE.md, docs/DECISION_LOG.md und docs/FEATURE_BACKLOG.md. Phase 2 meint die aktuelle 3D-Atlas-Roadmap. Die sechs Phase-1-Funktionen und ihre Tests bleiben Grundlage. Nutze apple-design für UI/Motion. Verwende bestehende Engine-Funktionen, Datenmodelle, Komponenten, Tokens und Tests. Prüfe den Ist-Stand und nenne nur tatsächliche Lücken. Bei größeren Änderungen zuerst einen kurzen konkreten Plan mit Datenmodell, UI-Einstieg, Migration und Risiken vorlegen, danach auf mein Go warten.

UX ist Teil der Aufgabe. Entwirf aus Sicht eines echten Nutzers: ein intuitiver Standardweg, bei Bedarf vertiefbare Details, ruhige Hierarchie und sinnvolle Einhand-Bedienung. Bewahre OMUS' eigenständige Apple-Ästhetik, echte Stein-Themes, Typografie, ModalSheets, Motion und Haptik. Keine neue Hauptnavigation, Karten- oder Badge-Flut. Atlas-UX: eine kompakte Zeile „Muskelverteilung“ im Plan-Tab öffnet eine gemeinsame vollflächige Detailansicht mit Rücknavigation. Fortschritt behält „Volumen | Erholung“ und erhält in der Volumenkarte einen dezenten Zugang zu derselben Ansicht. Dort „Plan | Umsetzung“ als einzige reguläre Ansichtsumschaltung; Plan-A/B-Vergleich, Blockverlauf und Simulator sind gezielte Aktionen, keine weiteren permanenten Segmente. „Plan anpassen“ muss im Plan-Modus direkt auffindbar sein. Nur ein aktiver 3D-Renderer; einzelne Sheets für kurze Aufgaben, keine gestapelten Hauptdialoge. Bewahre beim Zurückgehen die Ausgangsansicht. Prüfe, welche vorhandenen Informationen zusammengefasst werden können. Achte auf 44-pt-Touch-Targets, 16px+-Inputs, Safe Areas, Reduced Motion, DE/EN, alle vier Farbwelten und stabile Scroll-/Portal-Mechanik.

Alles läuft lokal auf dem iPhone. Keine Cloud, externen KI-APIs, Runtime-Downloads, neue Abhängigkeiten oder StoreKit-Änderungen ohne Freigabe. Verwende belegbare Trainingsregeln, kennzeichne Schätzungen und fehlende Daten, keine medizinischen oder garantierten Ergebnisclaims. Schütze historische Logs, aktive Workouts, Plan-/Blockrevisionen, Profile, Backups, CSV-Import, Progression und die bisherigen Atlas-/Share-Funktionen.

Bei Live-Preview oder Live View IMMER http://localhost:5173/ verwenden, die echte App in iPhone-Größe prüfen und eine vorhandene Dev-Server-Instanz weiterverwenden. Bei Bedarf dort den normalen Vite-Dev-Server starten, sofern der Port frei ist. Keine alternative Preview auf einem anderen Port und keine fiktive UI. Vorschautests nur mit geeigneten Test-/Demo-Daten, keine unbeabsichtigten Änderungen an persönlichen Daten. Nach Code-Änderungen npm test und npm run build ausführen, gezielte Regressionstests ergänzen, relevante Docs kurz aktualisieren. Knapp berichten, was tatsächlich geprüft wurde und was noch offen ist.
```

### Prompt B – Intelligente Planung nach Muskelschwerpunkt

```text
Nutze die neuen Atlas-Ziele und den Simulator, damit der Nutzer auf Basis eines freiwillig gewählten Muskelschwerpunkts seinen bestehenden Trainingsplan gezielt weiterentwickeln kann. Prüfe src/components/onboarding/coachPlan.ts, onboardingEngine.ts, shared/atlas/muscleFocus.ts (filterExercisesForAtlasRegion, FocusBreakdown), src/engine/exerciseSwap.ts, trainingBlock.ts, timeBudget.ts und die bestehenden Plan-Mutationswege. Nutze vorhandene Übungszuordnungen und Planersteller; baue keinen zweiten konkurrierenden automatischen Trainingsgenerator.

Beispiel: Nutzer wählt im Atlas seitliche Schulter oder obere Brust aus und möchte dort einen Schwerpunkt setzen. OMUS liefert wenige nachvollziehbare, tatsächlich umsetzbare Vorschläge, etwa eine Anpassung von Arbeitssätzen, eine passende Zusatzübung oder den Tausch einer bestehenden Übung. Zeige im Simulator, wie sich entsprechende Änderungen auf die übrige Verteilung und die geschätzte Zeit auswirken. Berücksichtige vorhandene Trainingshistorie, freiwillig gesetzte Ziele, Blockprioritäten, geeignete Geräte, persönliche Alternativen, Ausschlüsse, verfügbare Zeit, aktuelle Progressionsstrategie und bereits eingeplantes Volumen. Keine automatische Priorisierung dunkler Muskelzonen oder Annahme gleichmäßiger Verteilung als allgemeines Ideal. Prüfe fachliche Regeln anhand seriöser Primärquellen. Wenn Optionen einander ausschließen oder zu wenig Informationen vorliegen, erläutere den Konflikt und lasse den Nutzer entscheiden.

UX: Schwerpunktwahl als gezielte Aktion im kompakten Detailbereich einer ausgewählten Muskelregion (z. B. „Schwerpunkt planen“), ohne dauerhafte dritte Navigations- oder Modus-Ebene. Keine neue zwingende Onboarding-Abfrage und kein komplexer Generator auf der Startseite. Vorschläge mit konkretem Warum und sichtbarer Vorher-/Nachher-Vorschau im bestehenden Entwurfszustand. Nutzer prüft und bestätigt einzelne Änderungen. Änderungen nutzen genau denselben sicheren Entwurfs-/Übernahmeweg aus Schritt 3, greifen nur auf künftige Einheiten zu und respektieren bestehende Blockrevisionen. Wenn eine Umstellung keine sinnvolle Verbesserung bietet, genügt eine ehrliche Erklärung.

Abnahme: Anfänger ohne Verlauf, bestehende Muskelprioritäten, bereits hoher vorgeschriebener Umfang, inkompatible Geräte, kurze Zeitbudgets, ausgeschlossene Übungen, aktiver Deload, neue/alte Daten und Ablehnung von Vorschlägen. Prüfe, dass ungeänderte Slots ihre Progressionshistorie behalten und Teil-Workouts/Erholung korrekt berücksichtigt werden.
```

## 6. Vergangene Trainingszyklen im Atlas und Fortschritts-UX

**Modell nach Planfreigabe:** GPT-6.2 Sol · High. Die Block-Snapshots und der Report sind vorhanden; der Schwerpunkt liegt auf korrekter Einordnung und ruhiger Nutzerführung.

### Prompt A – Gemeinsamer Auftrag

```text
Du entwickelst OMUS als Senior Software Engineer, Software Architect, Product Designer und Senior iOS UI/UX Engineer. Ziel ist eine konkurrenzfähige, ruhige Premium-Trainings-App mit realem Nutzen und vollständig lokaler Datenverarbeitung. Den konkreten Auftrag erhältst du im nächsten Prompt. Bestätige diesen Rahmen kurz und beginne erst danach mit der Bestandsaufnahme.

Beachte AGENTS.md. Lies nur relevante Codebereiche, docs/DESIGN_SYSTEM.md und die passenden Phase-1-Abschnitte in docs/TECHNICAL_ARCHITECTURE.md, docs/DECISION_LOG.md und docs/FEATURE_BACKLOG.md. Phase 2 meint die aktuelle 3D-Atlas-Roadmap. Die sechs Phase-1-Funktionen und ihre Tests bleiben Grundlage. Nutze apple-design für UI/Motion. Verwende bestehende Engine-Funktionen, Datenmodelle, Komponenten, Tokens und Tests. Prüfe den Ist-Stand und nenne nur tatsächliche Lücken. Bei größeren Änderungen zuerst einen kurzen konkreten Plan mit Datenmodell, UI-Einstieg, Migration und Risiken vorlegen, danach auf mein Go warten.

UX ist Teil der Aufgabe. Entwirf aus Sicht eines echten Nutzers: ein intuitiver Standardweg, bei Bedarf vertiefbare Details, ruhige Hierarchie und sinnvolle Einhand-Bedienung. Bewahre OMUS' eigenständige Apple-Ästhetik, echte Stein-Themes, Typografie, ModalSheets, Motion und Haptik. Keine neue Hauptnavigation, Karten- oder Badge-Flut. Atlas-UX: eine kompakte Zeile „Muskelverteilung“ im Plan-Tab öffnet eine gemeinsame vollflächige Detailansicht mit Rücknavigation. Fortschritt behält „Volumen | Erholung“ und erhält in der Volumenkarte einen dezenten Zugang zu derselben Ansicht. Dort „Plan | Umsetzung“ als einzige reguläre Ansichtsumschaltung; Plan-A/B-Vergleich, Blockverlauf und Simulator sind gezielte Aktionen, keine weiteren permanenten Segmente. „Plan anpassen“ muss im Plan-Modus direkt auffindbar sein. Nur ein aktiver 3D-Renderer; einzelne Sheets für kurze Aufgaben, keine gestapelten Hauptdialoge. Bewahre beim Zurückgehen die Ausgangsansicht. Prüfe, welche vorhandenen Informationen zusammengefasst werden können. Achte auf 44-pt-Touch-Targets, 16px+-Inputs, Safe Areas, Reduced Motion, DE/EN, alle vier Farbwelten und stabile Scroll-/Portal-Mechanik.

Alles läuft lokal auf dem iPhone. Keine Cloud, externen KI-APIs, Runtime-Downloads, neue Abhängigkeiten oder StoreKit-Änderungen ohne Freigabe. Verwende belegbare Trainingsregeln, kennzeichne Schätzungen und fehlende Daten, keine medizinischen oder garantierten Ergebnisclaims. Schütze historische Logs, aktive Workouts, Plan-/Blockrevisionen, Profile, Backups, CSV-Import, Progression und die bisherigen Atlas-/Share-Funktionen.

Bei Live-Preview oder Live View IMMER http://localhost:5173/ verwenden, die echte App in iPhone-Größe prüfen und eine vorhandene Dev-Server-Instanz weiterverwenden. Bei Bedarf dort den normalen Vite-Dev-Server starten, sofern der Port frei ist. Keine alternative Preview auf einem anderen Port und keine fiktive UI. Vorschautests nur mit geeigneten Test-/Demo-Daten, keine unbeabsichtigten Änderungen an persönlichen Daten. Nach Code-Änderungen npm test und npm run build ausführen, gezielte Regressionstests ergänzen, relevante Docs kurz aktualisieren. Knapp berichten, was tatsächlich geprüft wurde und was noch offen ist.
```

### Prompt B – Vergangene Trainingszyklen im Atlas und Fortschritts-UX

```text
Mache die Entwicklung vergangener Trainingsblöcke und ihrer Planstände im Atlas verständlich nachvollziehbar. Nutze TrainingPlan.activeBlock, blockHistory, BlockPlanSnapshot, WorkoutLog.blockId/blockPhase/planRevision, summarizeTrainingBlock, buildTrainingReview, TrainingBlockSheet und TrainingReviewCard. Die Phase-1-Snapshots enthalten historische Planstände, nicht jeder Zeitraum besitzt solche Daten. Prüfe das vorhandene Datenmodell und die Phase-1-Regeln zur Vergleichbarkeit.

Nutzer soll einen abgeschlossenen/abgebrochenen Block oder eine relevante frühere Phase auswählen und die tatsächlich absolvierten Arbeitssätze je Muskelgruppe sehen. Falls belegbare Snapshots existieren, vergleiche geplante Verteilung und tatsächliche Umsetzung für denselben Zeitraum bzw. klar ausgewiesene Rotation. Weise fehlende Historie, nicht erfasste Revisionen und eingeschränkte Datenbasis ehrlich aus. Kein rückwirkender Soll-Bezug aus dem heutigen Trainingsplan. Trennt sich die Blockphase in regulär und Deload, verwende jeweils den damaligen gültigen Planstand. Verwende die bereits konsistente Kontext-, Plateau- und Fortschrittslogik, statt unpassende Krafttrends aus zusammengelegten Gerätevarianten zu erzeugen. Muskelvolumen bleibt Trainingsvolumen, keine Darstellung gemessenen Muskelwachstums.

UX: Nutze den bestehenden Block- und Report-Kontext als primären Einstieg für vergangene Trainingszyklen (z. B. aus TrainingReviewCard/Block-Detail). Öffne dieselbe Atlas-Detailansicht im klar beschrifteten, lesenden historischen Kontext; ergänze dafür kein drittes permanentes Segment. Erhalte bei der Rückkehr den Block-/Report-Kontext. Überprüfe die in FEATURE_BACKLOG.md dokumentierten Phase-1-Reste: aktive Block-Verknüpfung am Ende der Fortschrittsseite, inhaltliche Überlappung zwischen Trainingsauswertung und Kraftentwicklung, wachsende Scroll-Länge. Bündele die Atlas-Verlaufsfunktionen mit passenden vorhandenen Einstiegen und korrigiere diese konkreten Reibungspunkte dort, wo sie den neuen Ablauf betreffen. Zeige nur den wichtigsten Einblick standardmäßig und lagere Detailvergleiche in bestehende Ansichten aus. Bewahre die vorhandenen Atlas-, Recovery-, Share-, Kraft-, Health- und Körperwerte-Funktionen sowie deren normale Navigation. Kein allgemeines Dashboard-Redesign.

Abnahme: Kein Block, aktiver und abgeschlossener Block, manueller Abbruch, Deload, mehrere Revisionen, wechselnde Pläne, abgebrochene Einheiten und ältere Daten ohne Snapshots. Prüfe bei langen Historien flüssige UI, stabile Atlas-Interaktion und korrekte lokale Datumsgrenzen. Prüfe das Ziel, dass die Fortschrittsansicht durch Phase 2 weder länger noch unruhiger als nötig wird.
```

## 7. Integrierte Atlas- und Planer-Qualitätsprüfung

**Modell nach Planfreigabe:** GPT-6.2 Sol · High. Astra · High gezielt für komplizierte Renderer-, Daten- oder Revisionsbefunde einsetzen.

### Prompt A – Gemeinsamer Auftrag

```text
Du entwickelst OMUS als Senior Software Engineer, Software Architect, Product Designer und Senior iOS UI/UX Engineer. Ziel ist eine konkurrenzfähige, ruhige Premium-Trainings-App mit realem Nutzen und vollständig lokaler Datenverarbeitung. Den konkreten Auftrag erhältst du im nächsten Prompt. Bestätige diesen Rahmen kurz und beginne erst danach mit der Bestandsaufnahme.

Beachte AGENTS.md. Lies nur relevante Codebereiche, docs/DESIGN_SYSTEM.md und die passenden Phase-1-Abschnitte in docs/TECHNICAL_ARCHITECTURE.md, docs/DECISION_LOG.md und docs/FEATURE_BACKLOG.md. Phase 2 meint die aktuelle 3D-Atlas-Roadmap. Die sechs Phase-1-Funktionen und ihre Tests bleiben Grundlage. Nutze apple-design für UI/Motion. Verwende bestehende Engine-Funktionen, Datenmodelle, Komponenten, Tokens und Tests. Prüfe den Ist-Stand und nenne nur tatsächliche Lücken. Bei größeren Änderungen zuerst einen kurzen konkreten Plan mit Datenmodell, UI-Einstieg, Migration und Risiken vorlegen, danach auf mein Go warten.

UX ist Teil der Aufgabe. Entwirf aus Sicht eines echten Nutzers: ein intuitiver Standardweg, bei Bedarf vertiefbare Details, ruhige Hierarchie und sinnvolle Einhand-Bedienung. Bewahre OMUS' eigenständige Apple-Ästhetik, echte Stein-Themes, Typografie, ModalSheets, Motion und Haptik. Keine neue Hauptnavigation, Karten- oder Badge-Flut. Atlas-UX: eine kompakte Zeile „Muskelverteilung“ im Plan-Tab öffnet eine gemeinsame vollflächige Detailansicht mit Rücknavigation. Fortschritt behält „Volumen | Erholung“ und erhält in der Volumenkarte einen dezenten Zugang zu derselben Ansicht. Dort „Plan | Umsetzung“ als einzige reguläre Ansichtsumschaltung; Plan-A/B-Vergleich, Blockverlauf und Simulator sind gezielte Aktionen, keine weiteren permanenten Segmente. „Plan anpassen“ muss im Plan-Modus direkt auffindbar sein. Nur ein aktiver 3D-Renderer; einzelne Sheets für kurze Aufgaben, keine gestapelten Hauptdialoge. Bewahre beim Zurückgehen die Ausgangsansicht. Prüfe, welche vorhandenen Informationen zusammengefasst werden können. Achte auf 44-pt-Touch-Targets, 16px+-Inputs, Safe Areas, Reduced Motion, DE/EN, alle vier Farbwelten und stabile Scroll-/Portal-Mechanik.

Alles läuft lokal auf dem iPhone. Keine Cloud, externen KI-APIs, Runtime-Downloads, neue Abhängigkeiten oder StoreKit-Änderungen ohne Freigabe. Verwende belegbare Trainingsregeln, kennzeichne Schätzungen und fehlende Daten, keine medizinischen oder garantierten Ergebnisclaims. Schütze historische Logs, aktive Workouts, Plan-/Blockrevisionen, Profile, Backups, CSV-Import, Progression und die bisherigen Atlas-/Share-Funktionen.

Bei Live-Preview oder Live View IMMER http://localhost:5173/ verwenden, die echte App in iPhone-Größe prüfen und eine vorhandene Dev-Server-Instanz weiterverwenden. Bei Bedarf dort den normalen Vite-Dev-Server starten, sofern der Port frei ist. Keine alternative Preview auf einem anderen Port und keine fiktive UI. Vorschautests nur mit geeigneten Test-/Demo-Daten, keine unbeabsichtigten Änderungen an persönlichen Daten. Nach Code-Änderungen npm test und npm run build ausführen, gezielte Regressionstests ergänzen, relevante Docs kurz aktualisieren. Knapp berichten, was tatsächlich geprüft wurde und was noch offen ist.
```

### Prompt B – Integrierte Atlas- und Planer-Qualitätsprüfung

```text
Prüfe die sechs Phase-2-Aufgaben gemeinsam gegen die vorhandenen Phase-1-Funktionen. Nutze die Dokumentation und konkret betroffenen Codepfade/Regressionstests. Vergleiche die Volumenwerte im Atlas, Plan-Simulator, persönlichen Zielen, Report und Blockvergleich anhand derselben Testdaten; Unterschiede müssen genau erklärbar sein. Prüfe insbesondere korrekte Rotation/Zeitbasis, direkte und fraktionale Sätze, Warm-ups/Cardio, alternative Übungen, Teil-Workouts, unbekannte Übungszuordnungen, Profil- und Planwechsel, aktuelle/archivierte Pläne, alte Backups, Blockrevisionen und konkurrierende Planänderungen. Ein Entwurf, bloßer Vergleich oder eine verworfene Empfehlung darf keine Nutzerdaten verändern.

Prüfe in der realen App unter http://localhost:5173/ die neuen Abläufe in iPhone-Größe, beide 3D-Modelle, vier Stein-Themes, DE/EN und die bestehende Listen-/Fallback-Funktion. Beurteile aus Senior-UI/UX-Sicht insbesondere Verständlichkeit beim Erstnutzer, Einhand-Bedienung, Karte-/Scroll-Dichte, Lesbarkeit, Bedienung ohne Farbe, Motion/Reduced Motion, Haptik und Rücknavigation. Die visuellen Zustände Geplant, Trainiert, Ziel/Differenz und Erholung dürfen nicht verwechselt werden. Prüfe drei klare Nutzeraufgaben: neuer Nutzer sieht die geplante Verteilung, Stammnutzer findet im Fortschritt den Soll-Ist-Vergleich für denselben Zeitraum, ambitionierter Nutzer erhöht einen Satz im Entwurf und sieht die Wirkung unmittelbar am Körper. Prüfe Auffindbarkeit von „Plan anpassen“, Verwerfen/Übernehmen, A/B-Rückkehr, Block-/Fortschrittszeitraum und Scrollzustand bei Rücknavigation, sowie keine gestapelten Hauptdialoge. Achte auf maximal einen aktiven 3D-Renderer und stabile 3D-Rotation, reagierende Heatmap ohne unnötige Mesh-/WebGL-Neuladungen, korrekte Freigabe beim Tabwechsel und reduzierte Last. Teste auch bestehende Atlas-Sheets, Progress-Gating, Share-Card-Vorschau und aktives Training nach Planänderung.

Prüfe die dokumentierten offenen Phase-1-Punkte, soweit sie von Phase 2 berührt sind (estimatedMinutes-Fallback, Block-Verknüpfung, Kartendichte, aria-label und möglicher horizontaler Überhang). Behebe bestätigte Regressionen gezielt; kein umfassender Refactor. Führe npm test und npm run build aus und wiederhole betroffene Tests nach Korrekturen. Unterscheide tatsächliche Browser-Tests von notwendigen echten iPhone-/TestFlight-Prüfungen. Echter Offline-Kaltstart, SQLite-WAL-Recovery, native Live Activity/Haptik und StoreKit-Sandbox bleiben als Geräteprüfung offen, sofern sie nicht auf echter Hardware verifiziert wurden. Dokumentiere konkrete verbleibende Risiken im Backlog und Ergebnisse knapp in den passenden Docs.
```

