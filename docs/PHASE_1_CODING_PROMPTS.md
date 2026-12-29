# OMUS – Phase 1: Trainingsintelligenz

## Verwendung

Für jedes Feature einen eigenen Coding-Chat starten. Den gemeinsamen Auftrag und genau einen nummerierten Prompt kopieren. Für Bestandsaufnahme und Planung reicht GPT-6.2 Sol · Medium. Nach Freigabe den beim jeweiligen Prompt empfohlenen Modus verwenden. Vor dem nächsten Feature den aktuellen Stand testen und die Dokumentation aktualisieren. Die Aufgaben bauen aufeinander auf.

| Reihenfolge | Aufgabe | Implementierungsmodell |
|---|---|---|
| 1 | Kontextabhängige Progression und Gewichtskalibrierung | GPT-6.3 Astra · High |
| 2 | Erweiterte Progressionsstrategien | GPT-6.2 Sol · High |
| 3 | Intelligente und persönliche Übungsalternativen | GPT-6.2 Sol · Medium |
| 4 | Lernendes Zeitbudget | GPT-6.2 Sol · High |
| 5 | Adaptive Trainingsblöcke und Deload-Planung | GPT-6.3 Astra · High |
| 6 | Persönlicher Trainingsreport | GPT-6.2 Sol · High |
| 7 | Integrierte Qualitätsprüfung | GPT-6.2 Sol · High |

## Gemeinsamer Auftrag für alle Prompts

```text
Du entwickelst OMUS als Senior Software Engineer, Software Architect, Product Designer und Senior iOS UI/UX Engineer. Die App ist ein eigenständiger, hochwertiger, vollständig lokal arbeitender Trainingspartner. Ziel sind hoher realer Trainingsnutzen, langfristige Nutzerbindung und ein intuitives Premium-Erlebnis. Qualität, Datenschutz und Wartbarkeit haben Vorrang. Beurteile Vorschläge kritisch anhand realer Nutzerabläufe.

Beachte AGENTS.md. Lies nur relevante Codebereiche, docs/DESIGN_SYSTEM.md und gezielt die passenden Abschnitte von docs/TECHNICAL_ARCHITECTURE.md. Nutze apple-design für UI/Motion. Prüfe den tatsächlichen Ist-Stand und verwende vorhandene Komponenten, Tokens, Engine-Funktionen und Tests. Unterscheide bestehende Funktionen von tatsächlichen Lücken. Bei größeren Änderungen zuerst einen kurzen konkreten Plan mit Datenmodell, UI-Einstieg, Migration und Risiken vorlegen, danach auf mein Go warten.

UX ist Teil der Kernaufgabe. Halte die bestehende Navigation Training, Fortschritt, Plan klar und verwende Progressive Disclosure. Entscheide aus Sicht eines echten Nutzers im Gym, welche Information er vor, während und nach dem Training braucht, welche im Detail-Sheet sinnvoll ist und welche im Hintergrund bleiben kann. Die Standardbedienung soll ruhig, mit einer Hand und möglichst wenigen Interaktionen funktionieren. Halte den visuellen Charakter von OMUS, SF-Typografie, Stein-Farbwelten, bestehende Statusfarben, Hierarchie, Haptik und Motion ein. Vermeide zusätzliche Hauptnavigation, Karten- und Badge-Flut, dekorative Animationen und unnötige Pflichtabfragen. Begründe den UI-Entwurf anhand eines normalen und eines anspruchsvollen Nutzerablaufs. Beachte bestehende 44-pt-Touch-Targets, 16px+-Inputs, Safe Areas, Reduced Motion, Sheet-Portale, Scroll-Verhalten sowie alle vier Farbwelten.

Alles muss auf dem iPhone vollständig lokal funktionieren, auch beim Kaltstart ohne Internet. Keine Cloud, externen KI-APIs, Runtime-Downloads oder neuen npm-Abhängigkeiten ohne Freigabe. Verwende nachvollziehbare Regeln und echte Trainingsdaten. Fehlende Daten und Unsicherheit kenntlich machen. Sportwissenschaftliche Annahmen gezielt anhand seriöser Primärquellen überprüfen. Erhalte bestehende Features und Daten einschließlich älterer Backups, CSV-Import, Profile, aktiver Workouts, Progression, PRs und Live Activities. Kein unnötiger Umbau, keine eigenmächtigen Pro-/StoreKit-Änderungen. Teste Änderungen über die normalen App-Einstiegspunkte und ergänze zielgerichtete Regressionstests dort, wo nötig.

Nach Implementierung npm test und npm run build ausführen. Die betroffenen UI-Flows auf iPhone-Größe überprüfen, wenn möglich mit tatsächlicher Vorschau. Aktualisiere die relevanten Projekt-Docs kurz mit Entscheidungen und Datenformatänderungen. Melde knapp Ergebnis, wesentliche Dateien, Testergebnisse und verbleibende Punkte. Kein umfassender Repo-Scan und keine Änderung außerhalb der Aufgabe.
```

## 1. Kontextabhängige Progression und Gewichtskalibrierung

**Modell nach Planfreigabe:** GPT-6.3 Astra · High. Datenidentität, historische Migration und Gewichtslogik beeinflussen alle weiteren Features.

```text
Erweitere die bestehende Progressions-Engine von OMUS, damit sie zuerst wirklich vergleichbare Trainingsleistungen verwendet. Ausgangspunkte sind src/engine/workoutActions.ts (getHistoryForExercise, buildActiveSetsForExercise, Speicherung), src/engine/progression.ts, src/types/training.ts, ActiveWorkoutView, database.ts und relevante Backup-/CSV-Tests. Der bisherige History-Helper filtert primär nach Übungs-ID. Prüfe, wie stabiler Plan-/Übungsslot, Rep-Bereich, Gerätevariante und Session-Modus sinnvoll in die Historie einfließen. Das Schema kennt bereits templateId, planId, planRevision und slotId im aktiven Training; prüfe, welche Kontextinformationen im Log noch fehlen.

Entwickle eine klar priorisierte Auswahl vergleichbarer Datensätze. Dieselbe Übung auf einem schweren und einem volumenorientierten Trainingstag soll sinnvoll referenziert werden können, ohne dass unverbundene Kontexte die Empfehlung verfälschen oder Nutzer Duplikat-Übungen erstellen müssen. Bei wenig Kontextdaten auf vorhandene geeignete Historie zurückfallen und die Herkunft ehrlich anzeigen. Ein normales Plan-Edit darf eine gültige Historie nicht grundlos zurücksetzen.

Verbessere die individuelle Lastkalibrierung auf Basis tatsächlicher Arbeitssätze und verfügbarer Gewichtsschritte. Bestehende Geräte-Setup-Felder, Kurzhantelraster, kg/lbs, per-hand, assistierte Übungen, Körpergewicht und zeitbasierte Übungen respektieren. Bei Bedarf eine kleine stabile Geräte-/Kontextkennung als Grundlage für spätere Studio-Profile vorsehen; Phase 3 (vollständige Studio-Verwaltung) jetzt noch auslassen. Unbekannte Altwerte nicht erraten oder rückwirkend umrechnen.

Prüfe die bekannten Progressionsrisiken gezielt: Teil-Workouts, reduzierte Modi, Aufwärmsätze, zu große Gewichtssprünge und Live-Anpassungen. Verifizierte Fehler im Umfang beheben. Ein abgebrochenes Training darf erfüllte gültige Übungen nicht entwerten oder unerfüllte Sätze als erfolgreich zählen. Empfehlungen sollen mit tatsächlichem Kontext und nachvollziehbarem Grund im bestehenden Trainingsfluss erscheinen; Detailerklärungen über bestehende Muster auf Abruf. Keine Pflicht-Kontextwahl bei jedem Satz.

Abnahme: Tests für dieselbe Übung in zwei Trainingskontexten, alte/importierte Logs ohne Slot-Kennung, Gerätewechsel, kg/lbs, Assistenz, Teil-Workouts, reduzierte Modi, manuelle Anpassungen, abgeschlossene Sets nach Übungstausch sowie erneutes Öffnen und Backup-Restore. Dokumentiere die Vergleichs- und Fallback-Regeln. Die bisherige Standard-Double-Progression bleibt erhalten.
```

## 2. Erweiterte Progressionsstrategien

**Modell nach Planfreigabe:** GPT-6.2 Sol · High.

```text
Baue auf der kontextabhängigen Historie aus Aufgabe 1 auf und erweitere die bestehende Progressionslogik um wenige klar unterscheidbare, tatsächlich nutzbare Strategien. Prüfe progression.ts, setDetails.ts, workoutActions.ts, die Plan-Slot-Editoren und die vorhandenen Plateau-/Coach-Auswertungen. Verwende eine gemeinsame, testbare Empfehlungslogik, die von Workout-Erstellung, aktiver Einheit und relevanten Analysen konsistent genutzt wird. Erhalte die bestehende Double Progression als Standard. Unterstütze fachlich begründet weitere Optionen, insbesondere lineare Last-/Wiederholungsprogression, optionale RIR-Ziele und für erfahrene Nutzer Lastziele auf Basis eines definierten bzw. geschätzten 1RM, soweit die jeweilige Übungsart geeignet ist. Unterscheide Trainingsziel, Progressionsstrategie, Satztyp und Tagesform. Verifiziere die mathematischen Regeln anhand belastbarer Quellen, statt scheinpräzise Trainingswerte zu erfinden.

Empfehlung und tatsächlicher Satzwert bleiben getrennt. Nutzer können Gewicht und Reps weiterhin schnell selbst ändern. Optionale RIR-Daten verbessern die Entscheidung bei ausreichender Information; fehlende RIR-Werte dürfen die Nutzung nicht blockieren. Bestehende qualitative Live-Rückmeldungen, Gewichtsgrenzen, Assistenzrichtung, Rep-/Zeit-Übungen, Warmups und Satztypen bleiben korrekt. Jede Empfehlung kann kurz erklären, warum sie aufrechterhalten, erhöht oder verringert wird. Vermeide widersprüchliche Plateau-Hinweise; falls unterschiedliche Auswertungen berechtigt sind, definiere ihre Semantik und verwende eindeutige Labels.

UX: Die normale Workout-UI soll praktisch unverändert einfach bleiben. Prüfe, ob die Strategie als optionaler Planstandard oder gezielte Übungseinstellung am sinnvollsten ist. Geübte Nutzer erhalten mehr Kontrolle bei Bedarf, Anfänger keine verpflichtende Entscheidung. Prüfe Rückkehr zur Standardstrategie und Wechsel einer Strategie während eines bestehenden Plans ohne Verlust der Historie.

Abnahme: Alle Strategien deterministisch, fachlich begründet, mit nachvollziehbaren Grenzfällen und Legacy-Fallback. Unterschiedliche Zielbereiche, fehlende RIR-Werte, mehrere Sätze, extreme Gewichtsschritte, Assisted/Bodyweight, Dauerübungen, Tagesformwechsel und manuelle Übersteuerung testen.
```

## 3. Intelligente, persönliche Übungsalternativen

**Modell nach Planfreigabe:** GPT-6.2 Sol · Medium. High bei komplexer Kopplung an Plan-/Historienmigration.

```text
Verbessere den bereits existierenden Übungstausch und die Geräte-besetzt-Logik. Prüfe TemplateSlot.alternativeExerciseIds, beginnerAlternatives, homeExerciseAlternatives, swapCandidates und swapRemaining in src/types/training.ts, src/db/seedPlanV2.ts, src/components/workout/ActiveWorkoutView.tsx, src/components/plan/PlanAndDataView.tsx und src/engine/workoutActions.ts. Viele Grundlagen bestehen bereits; erweitere sie gezielt.

Der Nutzer soll im Plan pro Übung geeignete persönliche Alternativen festlegen und diese im Training schnell auswählen können. Eine Empfehlung soll bevorzugt auf bestätigten Geräteoptionen, primärer Muskelgruppe/Bewegungsmuster, bisherigen Übungspräferenzen und eigener Leistungshistorie beruhen. Berücksichtige ausgeschlossene Übungen. Bei belegtem Gerät oder unbekannter Verfügbarkeit nachvollziehbare, wenige gute Vorschläge statt einer unübersichtlichen Liste; bei fehlender geeigneter Alternative sichere manuelle Suche anbieten. Die Anwendung darf keine Geräteverfügbarkeit vortäuschen. Eine alternative Bewegung ist nicht automatisch biomechanisch gleichwertig, daher relevante Unterschiede transparent machen. Geschätzte Ersatzlasten müssen weiterhin konservativ, gekennzeichnet und vom Nutzer kontrollierbar sein.

UX: Untersuche das aktuelle Tausch-Sheet und den Plan-Slot-Editor. Die häufigste Aktion im Gym soll möglichst direkt bleiben, die langfristige Konfiguration außerhalb der aktiven Einheit. Nutzer entscheidet zwischen einmaligem Tausch und dauerhafter Änderung. Erledigte Sätze bleiben der ursprünglichen Übung zugeordnet, eigene Progressionshistorien der Alternativen bleiben separat und ein einmaliger Tausch verändert die Vorlage nicht.

Abnahme: Persönlich gespeicherte Alternativen, Auswahl im Workout, Rücksprung nach belegtem Gerät, temporärer/dauerhafter Tausch und sichere Bestätigung, Ausschlüsse, kein passendes Gerät, teilweise erledigte Sätze, konsistente Historie und Backups testen. Bestehende Seed-Alternativen und individuelle Präferenzen erhalten.
```

## 4. Lernendes Zeitbudget

**Modell nach Planfreigabe:** GPT-6.2 Sol · High.

```text
Erweitere das gemeinsame Zeitmodell und den vorhandenen Express-Modus zu einem persönlichen Trainingszeitbudget. Prüfe src/engine/workoutActions.ts (estimateWorkoutMinutes, resolveSlotForSessionMode), HomeView, ActiveWorkoutView, PlanAndDataView, WorkoutLog/ActiveSet und bestehende Onboarding- und Scheduling-Abhängigkeiten. Die heutige Schätzung arbeitet mit Sätzen, Wiederholungen, Pausen, Warmups, Supersets und Wechselkosten. Trainingsdauer ist bereits im Log vorhanden, einzelne historische Zeitwerte nur insoweit tatsächlich persistiert.

Ziel: Vor einer Einheit soll eine realistische persönliche Dauerschätzung verfügbar sein. Lerne aus vergleichbaren absolvierten Einheiten, robust gegen Unterbrechungen, ungewöhnliche Tage und veraltete Daten. Beginne bei der vorhandenen Schätzung und passe sie nur bei ausreichenden Daten an. Falls für sinnvolle feinere Auswertung nötig, speichere minimale lokale Zeitinformationen für neue Workouts; ältere fehlende Werte bleiben unbekannt. Schätzungen als Schätzung oder plausiblen Zeitbereich anzeigen.

Ermögliche auf Wunsch ein frei wählbares Zeitbudget für eine einzelne Einheit. Nutze den bestehenden Session-Modus-Flow und vorhandene Optionen; bevorzuge die Trainingsprioritäten des Nutzers, behalte sinnvolle Satzpausen und schlage geeignete optionale Kürzungen oder Alternativen vor. Wenn die gewünschten Vorgaben zeitlich nicht zusammenpassen, erkläre es kurz und überlasse die Auswahl. Eine gekürzte Einheit darf den regulären Plan nicht dauerhaft verändern. Während eines Workouts darf eine aktualisierte Restdauer bei Bedarf eine Vorschau auf sinnvolle Änderungen liefern. Niemals bereits absolvierte Sätze umschreiben. Keine hektische Countdown-Steuerung oder zusätzlichen Pflichtinteraktionen.

Abnahme: Normal/Express/Wenig Schlaf und Zeitbudget wirken konsistent mit Kalender, Cardio, Supersets, Warmups und Workout-Start. Kurze und lange Einheiten, wenig Historie, Ausreißer, Abbruch, Pause und spontane Tausche testen. Progression berücksichtigt tatsächlich gültige, absolvierte Arbeitssätze. Die Nutzerführung bleibt schnell und einfach.
```

## 5. Adaptive Trainingsblöcke und Deload-Planung

**Modell nach Planfreigabe:** GPT-6.3 Astra · High. Diese Aufgabe verbindet Planversionen, Scheduler, Progression und langfristige Datenkonsistenz.

```text
Entwickle auf Basis der bestehenden lokalen Plan-Empfehlung, Wochenplanung und Progressionsstrategien eine optionale langfristige Trainingsblock-Funktion. Prüfe src/components/onboarding/onboardingEngine.ts, coachPlan.ts, src/engine/schedule.ts, progression.ts, workoutActions.ts, PlanAndDataView, HomeView, src/types/training.ts und die aktuelle Plan-Persistenz. Bestehende einfache Routinen und rotierende Trainingsfolgen unverändert weiter unterstützen.

Ein Trainingsblock soll ein selbst gewähltes Ziel, einen flexiblen Zeitraum bzw. eine definierte Folge von Einheiten, bestehende Übungen, Muskelprioritäten und optional eine Erholungsphase zusammenhalten. Nutze die kontextbezogene Progression, abgeschlossene Arbeitssätze und freiwilliges Feedback, um nachvollziehbare Anpassungsvorschläge zu Volumen, Intensität und Übungsauswahl zu erstellen. Stelle keine unvalidierten physiologischen Messungen oder garantierten Trainingsergebnisse dar. Recherchiere geeignete sportwissenschaftliche Grundlagen für die konkret vorgeschlagenen Regeln. Bei zu wenig Historie, widersprüchlichen Daten oder ungeplantem Ausfall keine automatische Überkorrektur. Deload ist eine kontrollierbare Option mit nachvollziehbarem Anlass und realistischen Alternativen.

Planänderungen als verständliche Vorschau mit konkretem Warum anbieten und vom Nutzer bestätigen lassen. Frühere Blockstände und absolvierte Einheiten müssen rekonstruierbar bleiben. Änderungen sollen zukünftige Einheiten betreffen, niemals historische Logs. Berücksichtige verschobene Einheiten, verpasste Wochentage, Planrevisionen, manuelle Auswahl, Zeitbudget und Wechsel des Profils. Kein paralleler zweiter Kalender oder separater Planungs-Workflow. Nutzende mit normalem Plan behalten ihren einfachen Ablauf. Anfänger sollen ohne Wissen über Periodisierung trainieren können, Fortgeschrittene bekommen optionale Details (Blockdauer, Progressionsstrategie, Phasen, Prioritäten und Bearbeitung).

Abnahme: Blockstart aus einem existierenden Plan, abgestimmte Änderungen, Blockabschluss, Verlängerung/Abbruch, Deload-Vorschlag annehmen/ablehnen, ein ausgelassenes Training, Planwechsel, Wiederaufnahme nach App-Neustart und Backup-Restore. Datenmigration und lokale App-Funktion müssen robust sein. UI-Einstieg begründen und bestehende Fortschritts-/Plan-Navigation nutzen.
```

## 6. Persönlicher Trainingsreport

**Modell nach Planfreigabe:** GPT-6.2 Sol · High.

```text
Erstelle eine vollständig lokal berechnete, persönliche Trainingsauswertung auf Grundlage der bestehenden Fortschrittsansicht. Prüfe src/components/progress/Dashboard.tsx, dashboardData.ts, exerciseHistory.ts, src/engine/progression.ts, recomp.ts, healthFusion.ts, shared/atlas/data.ts und die dazugehörigen Tests. Nutze vorhandene Kennzahlen, Komponenten und die neuen Kontext-/Blockdaten aus den vorherigen Aufgaben. Die Auswertung soll entscheidungsrelevante Fragen beantworten: Macht der Nutzer bei vergleichbaren Einheiten Fortschritte? Wie gut wurde der Trainingsplan umgesetzt? Welche Übungen stagnieren? Welche konkrete nächste Handlung könnte sinnvoll sein?

Berechne robuste Wochen-, Monats- und gegebenenfalls Blockvergleiche, konsistent mit lokalem Datum, Workset- und Muskelzählung, vorhandenen PRs und Progressionsregeln. Vergleiche vergleichbare Übungen, Geräte, Rep-Bereiche und geeignete Session-Modi. Planeinheiten und tatsächlich absolvierte Einheiten sauber unterscheiden. Erkläre Abweichungen anhand vorhandener Werte. Unterscheide Beobachtung, modellbasierte Schätzung und Handlungsvorschlag. Bei fehlender belastbarer Historie ehrlich auf die begrenzte Datenlage hinweisen. Vermeide unbelegte Behauptungen über Muskelfortschritt, Fettverlust, Erholung oder Ursachen. Zusammenhang in Trainingsdaten nicht als kausale Wirkung darstellen.

UX: Entwickle eine sehr ruhige, in den bestehenden Fortschritts-Tab integrierte Report-Erfahrung. Ein kurzer Überblick mit wenigen wirklich relevanten Erkenntnissen und vertiefbaren Details; keine zweite Sammlung redundanter Charts oder eine Wand aus Zahlen. Zeige dem Nutzer bei Bedarf, welche Daten die Aussage stützen, und biete eine konsistente Navigation zur betreffenden Übung bzw. zum Plan. Nutze die echte OMUS-Designhierarchie. Der 3D-Plan-Simulator aus Phase 2 bleibt ein separates späteres Vorhaben.

Abnahme: Leeres/neues Profil, importierte ältere Daten, wenige Vergleichseinheiten, Teil-Workouts, verschiedene Pläne/Zeiträume, konstante, steigende und fallende Trends, gewichtete Sekundärbeteiligung, aktive Trainingsblöcke und lokale Wochen-/Monatsgrenzen. Prüfe DE/EN, alle vier Themes und sinnvolle Darstellung auf iPhone-Größe. Keine externe Analyse oder KI erforderlich.
```

## 7. Integrierte Qualitätsprüfung

**Modell:** GPT-6.2 Sol · High. Astra · High nur für einen gezielten komplexen Befund.

```text
Prüfe die Implementierungen der Phase 1 gemeinsam über ihre tatsächlichen Nutzerabläufe. Verwende die kurzen Implementierungsnotizen und gezielt betroffene Codepfade/Tests. Keine neue Funktion und kein allgemeines Redesign. Achte besonders auf widersprüchliche Progressions-/Plateau-Ausgaben, Kontext- und Gerätemigration, Planänderungen nach abgeschlossenen Einheiten, alternative Übungen, unvollständige oder gekürzte Einheiten, Kalender-/Blockwechsel, Datenbackup und Wiederherstellung sowie Konsistenz zwischen Workout und Report.

Bewerte die UX als Senior iOS Product Designer mit apple-design. Betrachte einen Erstnutzer, einen Stammnutzer mit eigener Routine und einen fortgeschrittenen Nutzer mit Trainingsblock. Prüfe reale visuelle Zustände im Workout, in Plan und Fortschritt, Detail-Sheets, Einhand-Bedienung, Rücknavigation und vier Themes. Prüfe sichtbare Informationsüberlastung, zu viele konkurrierende Aktionen und unnötige Interaktionen. Achte darauf, dass keine neue Funktion den primären Workout-Ablauf verschlechtert. Wenn konkrete in-scope Regressionen auftreten, behebe sie gezielt nach den Projektregeln und führe Tests erneut aus.

Teste npm test und npm run build. Prüfe in geeigneter Vorschau die Kernpfade im Offline-Zustand, nach simuliertem Neustart sowie mit alten/importierten Daten und optionalem Pro-Zustand, ohne echte Kauftransaktionen auszulösen. Halte kurz fest, was du tatsächlich geprüft hast, welche Probleme behoben sind und welche Punkte reale iPhone-/TestFlight-Tests erfordern. Dokumentiere verbleibende Risiken als konkrete Aufgaben.
```

