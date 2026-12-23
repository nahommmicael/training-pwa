# Training & Workout Engine

## Zweck

Arbeitsbereich für Analysen und Vorschläge zu Trainingsplanung, Workout-Abläufen und Trainingslogik. Bestehende Engine-Funktionen und Tests vor Empfehlungen gezielt prüfen.

## Vorschläge

Neue Vorschläge mit der gemeinsamen Vorlage dokumentieren. Bei fachübergreifendem Review den Eintrag in `REVIEW_QUEUE.md` verlinken. Beschlossene Anforderungen gehören nach Nutzerfreigabe in die offiziellen Produktdokumente.

## TRAIN-001 Unvollständige und modifizierte Sessions in Progression und Queue abbilden
- **Status:** VORSCHLAG
- **Beschreibung:** Aktive Sessions können durch Modus, Übungstausch, manuelle Satzänderungen oder vorzeitiges Beenden vom Template abweichen. Beim Abschluss werden nur erledigte Sätze gespeichert; der Log enthält den Session-Modus, aber keinen expliziten Abschlussstatus und keine geplante Satzanzahl pro Übung. Sobald mindestens ein Satz geloggt ist, wird die Queue weitergeschaltet. Vor einer automatischen Progressionsanpassung ist daher nicht durchgängig unterscheidbar, ob eine Session planmäßig gekürzt, bewusst modifiziert oder abgebrochen wurde.
- **Begründung:** Die Progression vergleicht den letzten Satzverlauf mit der aktuellen Ziel-Satzanzahl. Moduswechsel und vorzeitige Abschlüsse können dadurch unterschiedlich umfangreiche Datensätze liefern, ohne dass die Trainingslogik den Grund zuverlässig kennt.
- **Vorteile:** Progressionsvorschläge und Trainingshistorie können Session-Abweichungen verständlicher behandeln; Nutzer behalten Kontrolle darüber, ob eine angefangene Einheit als erledigt zählt.
- **Nachteile und Risiken:** Zusätzliche Status- und Plan-Ist-Daten erhöhen Modell- und UI-Komplexität. Alte Logs besitzen diese Angaben nicht und brauchen eine kompatible Interpretation. Eine neue Abschlusslogik darf reguläre, bewusst verkürzte Einheiten nicht unnötig erschweren.
- **Betroffene Bereiche:** Workout-Abschluss, `WorkoutLog`-Datenmodell, Queue-Rotation, Progression, Verlauf und aktive Workout-UX.
- **Benötigte Reviews:** Sports Science: Welche Mindestinformationen und Kriterien sollten eine Session für Progressionsentscheidungen repräsentativ machen? Architecture: Reicht ein expliziter Abschlussstatus plus Plan-Ist-Satzanzahl, und wie bleiben bestehende Logs kompatibel? UI/UX: Wie sollen regulär, bewusst verkürzt und abgebrochen verständlich unterschieden werden?
- **Empfehlung:** Zuerst Statusbegriffe und Progressionsfolgen fachlich festlegen; bis dahin keine automatische Deload- oder Kompensationslogik aus unvollständigen Logs ableiten.

## TRAIN-002 Review SCI-001: Heuristiken knapp einordnen, Volumenmodell nicht vorschnell verkomplizieren
- **Status:** FREIGABE AUSSTEHEND
- **Beschreibung:** Review von [SCI-001](SPORTS_SCIENCE.md#sci-001-wissenschaftliche-einordnung-der-workout-heuristiken) und [UI-002](UI_UX.md#ui-002-review-train-002-heuristiken-knapp-und-nicht-absolut-formulieren) bestätigt: Die 18-/42-Stunden-Hinweise beruhen auf Zeit seit dem letzten Log und der Torso-/Limbs-Kategorie, nicht auf individueller Erholungsmessung. Die Volumenansicht zählt nur Sätze der primären Muskelgruppe gegen feste Bucket-Ziele. UI/UX schlägt kurze Texte zu Erholung, Wechseloption, Volumenzählung und Comeback sowie die Umbenennung von „Optimal“ zu „Zielbereich“ vor. Trainingslogik-Caveat: Comeback ist nicht für alle Gewichtstypen eine 10-%-Reduktion; bei assistierten Übungen wird die Unterstützung um einen Geräteschritt erhöht.
- **Begründung:** Die vorgeschlagenen Formulierungen beschreiben vorhandene Regeln genauer, ohne Engine oder Datenmodell zu ändern. Eine 2025 online veröffentlichte Meta-Regression modelliert indirekte Sätze anteilig, validiert aber keine konkreten Gewichte für diesen Übungskatalog ([Pelland et al.](https://pubmed.ncbi.nlm.nih.gov/41343037/)). Eine 2024 Meta-Regression zu Nähe zum Muskelversagen weist darauf hin, dass die RIR-Werte in den analysierten Studien geschätzt wurden und die genaue Beziehung unklar bleibt ([Robinson et al.](https://pubmed.ncbi.nlm.nih.gov/38970765/)). Das stützt die Verwendung von RIR als Feedback, nicht als alleinigen Auslöser automatischer Anpassungen.
- **Vorteile:** Kleine, überprüfbare Änderung mit wenig Implementierungsaufwand; Nutzer sehen klarer, was gezählt wird und warum ein Hinweis erscheint.
- **Nachteile und Risiken:** Text allein ändert weder die festen Bucket-Zielwerte noch deren fachliche Grundlage. Zu viel Erklärung könnte die Workout-Ansicht überladen; UI/UX sollte die Erläuterung knapp halten. Die Formulierung „Startlast um ca. 10 % senken“ wäre für assistierte Übungen ungenau: dort steigt das eingestellte Hilfsgewicht um einen Schritt, dessen Anteil an der effektiven Last je nach Übung und Nutzer variiert.
- **Betroffene Bereiche:** Erholungshinweise in `schedule.ts`/`HomeView.tsx`, Comeback-Auswahl in `HomeView.tsx`/`workoutActions.ts`, Volumenanzeige in `recomp.ts`/`ProgressView.tsx`, RIR-Erfassung und Coaching in `ActiveWorkoutView.tsx`.
- **Benötigte Reviews:** UI/UX: Review abgeschlossen; Comeback-Text wegen Assistenz-Logik ggf. verallgemeinern („Startlast anpassen“) oder nach Gewichtstyp unterscheiden. Training Engine: bestätigt die Split-Kategorie sowie das Zählen der primären Muskelzuordnung. Nutzer: vorgeschlagene Texte einschließlich „Zielbereich“ freigeben oder ablehnen, bevor Code oder offizielle Produktdokumente geändert werden.
- **Empfehlung:** Die UI-Textvorschläge sind grundsätzlich passend. Für Comeback entweder eine allgemeine Formulierung wie „Startlast anpassen“ verwenden oder die Lastreduktion und erhöhte Unterstützung getrennt benennen; die pauschale 10-%-Aussage nicht auf assistierte Übungen ausdehnen. Keine gewichtete indirekte Satzanrechnung oder automatische RIR-/Erholungssteuerung daraus ableiten. TRAIN-001 bleibt eigenständig.

## TRAIN-003 Flexible Pläne und wiederholbare Einheiten

- **Status** — VORSCHLAG zu [MAIN-001](MAIN_STRATEGY.md#main-001-persönlicher-trainingsplan-und-einstieg). Codebasis `9c34351` einschließlich lokaler Änderungen an App und Workout-Views. Statische Analyse.
- **Beschreibung** — Aesthetic Torso/Limbs vollständig und direkt startbar erhalten. Daneben Vorlagenwahl, geführte Anpassung und leere Pläne anbieten. Mehrere lokale Pläne pro Person, zunächst einer aktiv.
- **Begründung** — Der Kalender kann Einheiten bereits zyklisch wiederholen. Er verliert aber absichtlich wiederholte Positionen und vermischt ohne Planfilter alle Vorlagen.
- **Vorteile** — Freie Reihenfolge und Wochenfrequenz bei weiterverwendbarer Satzlogik, Geräteverwaltung und Historie.
- **Nachteile und Risiken** — Migration, widersprüchliche Terminwünsche und Vergleiche nach Planänderungen sind die größten Risiken. Die geführte Auswahl deckt anfangs nur geprüfte Fälle ab.
- **Betroffene Bereiche** — Lokale Daten, Planeditor, Kalender, Workout, Auswertung und Backup.
- **Benötigte Reviews** — Konkrete Fragen an Sports Science, Architecture und UI/UX am Ende.
- **Empfehlung** — Schrittweise erweitern. Zuerst Planbesitz, stabile Identität und unveränderte Standardabläufe absichern, dann freie Planung und Personalisierung öffnen.

### Befunde im Arbeitsstand

Pfade relativ zu `src/`. Die letzte Spalte enthält Vorschläge.

| Datei und Funktion | Heutige Annahme | Auswirkung | Anpassung |
|---|---|---|---|
| `types/training.ts` · `WorkoutTemplate`, `AppSettings`, `WeeklyPlanOverride` und `App.tsx` · Live-Abfragen | Alle Einheiten global, eine Queue, eine Einheits-ID je Datum | Planwechsel vermischt Termine und Fortschritt | Aktiven Plan filtern, Kalenderzustand pro Plan halten, Verlauf separat laden |
| `db/seedPlanV2.ts` · `SEED_TEMPLATES` und `db/database.ts` · `ensureSeeded` | Vier Standard-IDs, globale Kalibrierung. Upgrade rekonstruiert Slots aus dem Standard. Start kann offene Nullgewichte ersetzen | Eigene Reihenfolge, Laststufen oder bewusste 0 kg gefährdet | Originalvorlage von persönlichen Kopien und aktiven Daten trennen |
| `engine/schedule.ts` · `normalizeTemplateQueue`, `reorderQueueForChoice`, `advanceQueueAfterCompletion` | Entfernt doppelte IDs, ergänzt alle Vorlagen, ordnet zwei Kategorien abwechselnd | A–B–A–C wird A–B–C. Inaktive Pläne könnten mitlaufen | Nur Positionen des gewählten Zyklus fortschreiben |
| `schedule.ts` · `getSplitCategory`, `evaluateWeekBalance`, `checkTimeRecoveryStatus` | Alles außer `limbs*` gilt als Torso. Nur letzter Log, erste Gegenkategorie als Alternative | Ganzkörper und Push/Pull/Legs erhalten falsche Warnungen | Explizite Planregeln und belegbare Überschneidungen verwenden |
| `schedule.ts` · `computeWeeklySchedule` | Standardzählung bis Fr, Sonderstart ab Do mit B, Montag als Rückfall. Soll aus erledigten und noch sichtbaren Tagen | Wochenendpläne scheitern, verpasste Tage können das Soll senken | Alle sieben lokalen Tage, festgehaltenes Wochenziel, Sonderstart nur für Standard |
| `schedule.ts` · `applyDominoShiftInWeek` und `components/workout/HomeView.tsx` · `handleDominoShiftToday` | Verschiebt nur Daten, weist danach neu zu. Ohne freien Folgetag entfällt ein Datum | Manuelle Wahl oder offener Termin kann verschwinden | Termin samt Zuordnung verschieben, Konflikt anzeigen |
| `HomeView.tsx` · Wochenleiste und Tageswahl, `components/progress/ProgressView.tsx` · `dayFilter`, `WorkoutSummaryModal.tsx` | TORSO/LIMBS-Ersetzung, alle Optionen nebeneinander, `torso_a` vorbelegt, Titel an „·“ getrennt | Lange oder gleiche Namen unklar, falscher Filter | Eigene Kürzel, volle Namen in Auswahl, aktive Plan-ID und getrennte Anzeigefelder |
| `components/plan/PlanAndDataView.tsx` · `saveSlotEdit`, `moveSlot`, `handleResetPlanOnly` | Bearbeitet bestehende Plätze, schreibt Gewichtsschritt global, verschiebt einzeln, Reset überschreibt auch Seed-Übungen | Andere Pläne, Supersatzpartner und Geräte-Setups betroffen | Planlokale Bearbeitung, stabile Paare, Reset nur für gewählte Kopie |
| `ActiveWorkoutView.tsx` · `currentSlot`, `swapExercise`, Supersatznavigation | Live-Vorlage und Index neben gespeicherten Werten, Tausch ersetzt alle Sätze, Partner ist Nachbar | Umbau oder Wechsel kann falsche Partner, leere Ansicht oder Satzverlust erzeugen | Startzustand speichern, Partner prüfen, erledigte Sätze beim Original belassen |
| `engine/workoutActions.ts` · `startWorkoutFromTemplate`, `HomeView` und `standards.ts` · `getTodayTargetsInReach` | Modusregeln doppelt, Aufwärmflag bestimmt Express-Kürzung, Tagesziele aus Normalplan, Dauer pauschal | Express kann 1 Satz mit 30 s Pause auf 2 mit 60 s erhöhen | Gemeinsame Berechnung für Vorschau, Ziele, Zeit und Start |
| `workoutActions.ts` · `getHistoryForExercise`, `finishActiveWorkout`, `engine/progression.ts` · `computeProgressionTarget`, `App.tsx` · Abschluss | Letzter Übungseintrag und heutige Satzvorgabe, Ghost nach Satzindex, Queue ab einem gültigen Satz | Zwei Plätze derselben Übung wirken wie zwei Sessions. Moduswechsel kann Steigerung auslösen | Vergleichbare Ausführungen pro Session auswählen, Abschluss separat werten |
| `engine/standards.ts` · `calculateWeeklyStreak`, `compareWithPreviousTemplateSession`, `WorkoutSummaryModal.tsx` | Serie ab 3 Logs, Ring bis 4, Kalender zählt Tage. Volumenvergleich nur nach Vorlagen-ID | 2/2 erscheint unvollständig, Umbau wie Leistungsänderung | Ein Wochenziel für alle Ansichten, Vergleich nach Inhalt und Modus |
| `engine/recomp.ts` · `calculateWeeklyMuscleVolume`, `standards.ts` · `getThresholdsForExercise`, `ProgressView` · `handleEditLoggedSet` | Feste Gruppenziele, aktuelle Übungsdaten und Körpergewicht, Ersatzstandards für eigene Übungen | Historie kann sich verschieben, unbegründete Kraftstufen | Historische Werte verwenden, nur passende Referenzen anzeigen |
| `workoutActions.ts` · `exportFullBackup`, `importFullBackup` | Format 1 ohne laufendes Workout, Import leert dieses und prüft Version nur auf Zahl | Verlust bei Wiederherstellung | Version und Verweise vorab prüfen, aktive Session schützen |

### Zielmodell und Regeln für V1

- **Plan und Einheit.** Plan (`planId`, Name, Revision) mit Einheiten (`templateId`, Name, Kürzel, optionale Kategorie) und geordnetem Zyklus (`positionId → templateId`). Jeder Platz verknüpft `slotId`, `exerciseId`, Vorgaben und Alternativen. Eine neue Kopie erhält neue IDs für alle kopierten Elemente. Die Übungs-ID bleibt bei gleicher Ausführung erhalten. Umbenennen ändert keine Identität oder Kategorie. Doppelte und lange Namen erlauben, kompakte eindeutige Kürzel pro Plan vorschlagen, in der Auswahl zusätzlich Reihenfolge und erste Übung zeigen.
- **Zyklus und Woche.** Die gewählten Wochentage bestimmen die Häufigkeit. Für V1 empfehle ich maximal einen geplanten Termin pro Tag. Zusätzliche Logs bleiben möglich. Eine Ganzkörpereinheit G kann Mo/Mi/Fr dreimal erscheinen. Ober-/Unterkörper an drei Tagen ergibt O–U–O, danach U–O–U. Push/Pull/Legs an vier Tagen setzt nach Push mit Pull fort. A–B–A–C hat drei Einheiten und vier Positionen. Der Standard behält seine vier Einheiten, Startregel, Nachrücklogik und Balance.
- **Termine.** Jeder Termin hat eine `occurrenceId` und verweist auf Plan, Zyklusposition und lokales Datum. Manuelle Festlegungen kennzeichnen. Pro Plan die nächste offene Position speichern. Vorschau verbraucht nichts. Vorziehen verschiebt die gewählte offene Ausführung nach vorn, die übrigen bleiben bei freien Plänen in Reihenfolge. Ein freiwilliger Zusatztermin verbraucht keine Position. Domino verschiebt offene Termine in Reihenfolge, wahrt feste Termine und meldet Platzmangel. Ohne Platz bleibt die Einheit offen. Montags endet nur die Wochenausnahme. Keine stillen Fortschritte durch Verpassen oder Zusatzlogs.
- **Bestand und laufendes Workout.** Alte Einheiten samt IDs, Anpassungen, aktueller Queue und Wochenwahl einmalig als persönlichen Bestandsplan übernehmen. Original dauerhaft separat wählbar halten. Beim Start Namen, Kürzel, Revision, Termin, Plätze, Alternativen, Muskelzuordnung, Lasttyp, Geräteschritt, verwendetes Körpergewicht und Soll vor/nach Modus festhalten. Session samt Timer daraus fortsetzen. Änderungen gelten ab nächstem Start. Aktivierung eines anderen Plans bis zum Abschluss vormerken. Löschen entfernt künftige Verweise nach Vorschau, archiviert referenzierte Einheiten und verwendet IDs nie erneut. Historische Titel und Werte bewahren, fehlende Altdaten als unbekannt behandeln.
- **Abschlussvorschlag zu TRAIN-001.** Null gültige Sätze erzeugen keinen Fortschritt. Vollständig nach Modus zählt direkt. Bei Teilabschluss geleistete Arbeit speichern und „Einheit offen lassen“ oder „Als erledigt zählen“ anbieten. Log und Fortschritt im Ursprungsplan in einer Transaktion genau einmal je Session verbuchen. Ein offener Teil zählt zum Ist-Volumen. Für neue Pläne empfehle ich 2/2 als erfüllte Zweitagewoche. Standardserie ab drei Einheiten zunächst erhalten und vom Wochenziel unterscheiden. Geplante Ruhewoche ohne künstlichen Erfolg.
- **Auto-Balance und Erholung.** Kategorien allein übersehen Überschneidungen wie Armarbeit an Limbs-Tagen. Muskelanteile allein verraten die gewünschte Reihenfolge nicht. Deshalb explizite Wechselregel nur für dafür konfigurierte Pläne, sonst freie Folge respektieren. Tatsächlich absolvierte Sätze je Hauptmuskel aus den letzten Einheiten auch über Planwechsel hinweg mit geplanten Muskeln vergleichen und Überschneidungen beschreiben. Bei unbekannter Zuordnung, Ganzkörper ohne Alternative oder widersprüchlichen Daten keinen automatischen Tausch anbieten. 18/42 Stunden im Standard als unverbindliche Hinweise bewahren (TRAIN-002). Keine neuen physiologischen Grenzwerte ableiten.
- **Progression und PRs.** Übungsverlauf je Person über Pläne hinweg erhalten. PR je vergleichbarer Ausführung und Lasttyp aus erledigten Arbeitssätzen, pro Session das beste Ergebnis. Ghost-Pacer, Plateau und Steigerung nur bei gleicher Übungsrolle, gleicher Satzvorgabe und gleichem Wiederholungsbereich. Nach 3/3 Drücksätzen und 1/3 Rudersätzen käme nur Drücken für eine Steigerung bei gleicher Vorgabe infrage (SCI-002). 2/2 Express belegt kein 3/3 Normal. Fehlt ein eindeutiger Vergleich, nur Verlauf zeigen. Voreingestelltes `optimal` ist keine gemeldete RIR. Sprungschutz, Assistenzumkehr und Gerätestufen erhalten. D-05 erfordert Klärung. Beim Beinheben sind nur mehr Wiederholungen vorgesehen. Der allgemeine `bodyweight_plus`-Pfad erlaubt Zusatzgewicht.
- **Modi und Dauer.** Normal übernimmt die Vorgaben. Wenig Schlaf streicht im Standard je Übung einen Satz, solange mindestens einer bleibt. Express darf Sätze und Pausen nie verlängern, kürzt nur geeignete Plätze und verwendet eine eigene Priorität. Comeback ab zehn Tagen Pause optional anbieten. Nur für bekannte Übungen das vorgeschlagene Gewicht gerätegerecht reduzieren oder die Unterstützung um eine Stufe erhöhen. Dauer als Spanne aus Aufwärmen, Satzzeit je Seite, tatsächlichen Pausen, Supersatzwechseln und Gerätewechseln. Keine garantierten 35 Minuten. Ohne belastbare Daten keine individuelle Startlast oder präzise Zeit versprechen.
- **Auswertung.** Rollierende sieben Tage mit Primärsätzen und die Erfüllung der Kalenderwoche getrennt zeigen. Freie Pläne erhalten Ist-Werte, ohne vereinbarten Bezug keine Zielzone. Bei fehlender Kraftreferenz persönlichen Verlauf zeigen. Keine anteilige Zählung indirekter Arbeit.

### Einstieg, Editor und Reihenfolge

| Offline-Option | Nutzen und Aufwand |
|---|---|
| Feste Vorlagen | Günstig zu pflegen und vollständig prüfbar, geringe Passung bei Ausschlüssen |
| Regelbasierte Anpassung | Verständlich und lokal testbar, mit Zahl der Ausnahmen wächst der Prüfaufwand |
| Freie dynamische Generierung | Lokal technisch möglich, hohe Kosten für Übungsdaten, Konfliktlösung und fachliche Abnahme |
| Empfohlene Kombination | Geprüfte Vorlage wählen, begrenzte Alternativen begründen, Vorschau frei bearbeiten. Keine laufenden Serverkosten erforderlich |

1. **Bestand schützen.** Standardverhalten anhand bestehender Tests festhalten. Planfilter, wiederholbare Migration und versioniertes Backup zuerst. Alte Importe vor dem Schreiben konvertieren. Wiederherstellung während laufender Session zurückstellen.
2. **Freie Planung und Editor.** Plan anlegen, wählen, umbenennen und archivieren. Einheiten anlegen, umbenennen, duplizieren, löschen und sortieren. Zyklus und Tage separat bearbeiten. Übungen hinzufügen, entfernen, tauschen, sortieren und persönliche Alternativen wählen. Sätze, Wiederholungsbereich, Pause, Aufwärmautomatik an/aus und einfache Supersatzpaare konfigurieren. Paare gemeinsam verschieben oder bewusst lösen. Leere Entwürfe erlauben, Start erst mit gültigen Übungen, Werten und Paaren. Bestehende Geräte-Setups, „Besetzt“, Rücksprung, Timer und Einhandbedienung erhalten.
3. **Geführte Wahl.** Direktstart und freie Erstellung jederzeit zugänglich. Tage, Zeitfenster, Ausstattung, Ausschlüsse, Ziel und Erfahrung nutzen. Nur passende geprüfte Vorlagen vorschlagen. Fehlt eine passende Alternative, Lücke nennen und Auswahl korrigierbar lassen. Der Umfang von 1–4 Tagen pro Woche für Empfehlungen aus [SCI-002](SPORTS_SCIENCE.md#sci-002-planwahl-und-einstieg-für-unterschiedliche-nutzer) ist ein Prüfauftrag. Freie Planung bleibt unabhängig davon.
4. **Später.** Individuelle Aufwärmfolgen, größere Übungsgruppen, mehrere geplante Einheiten pro Tag, lernende Dauer und freie Generierung erst bei belegtem Bedarf.

### Regressionen und offene Gegenprüfungen

- **Bestehende Tests** in `engine/__tests__/{schedule,progression,standards}.test.ts` als Grundlage erhalten. Besonders Do-Start B, Wochenwechsel, Tauschen, Domino, Zeithinweise, Comeback, Warm-up, Sprungschutz, Assistenz, Kraftstufen und Standardserie sichern.
- **Neue Prüffälle** – Nach Umbenennen und Verschieben von G bleiben Kategorie und Termin-ID erhalten. A–B–A–C bleibt nach Neustart erhalten. Sa/So als einzige Tage, volle Woche, Sommerzeit, Mitternacht, zwei Logs am Tag, 2/2 und Ruhewoche prüfen. Doppelnamen mit „·“, letzter Supersatzpartner gelöscht, Übung zweimal, Tausch nach erledigtem Satz, Teilabschluss, Doppelabschluss und Express mit einem Satz und 30 s Pause abdecken. Altbackup zweimal migrieren, Plan während Timer ändern, archivieren und gleichnamig neu anlegen. Historie, Gerätewerte und laufende Sätze müssen erhalten bleiben.
- **Sports Science** — Welche Übungen dürfen trotz gekürzter Session als vergleichbar gelten? Welche Pausen und Hauptübungen bleiben je Vorlage geschützt? Für welche Ausstattungen und Zeitfenster sind Vorlagen fachlich freigegeben?
- **Architecture** — Wie bleiben Alt-IDs, manuelle Termine und aktive Nullgewichte bei Migration und Import erhalten? Wie verhindert die Transaktion doppelten Fortschritt nach Planwechsel oder Wiederholung?
- **UI/UX** — Können Nutzer „erneut einplanen“ von „unabhängig duplizieren“ unterscheiden, zwei gleichnamige Einheiten sicher wählen und beim Teilabschluss die nächste Einheit vor dem Bestätigen erkennen?

## TRAIN-004 Technische Gegenprüfung der Studiozyklen aus SCI-003

- **Status** — VORSCHLAG zu [MAIN-001](MAIN_STRATEGY.md#main-001-persönlicher-trainingsplan-und-einstieg). Statische Prüfung von `9c34351` inklusive Arbeitsstand. Keine Laufzeit- oder Studiomessung.
- **Beschreibung** — [SCI-002](SPORTS_SCIENCE.md#sci-002-planwahl-und-einstieg-für-unterschiedliche-nutzer) und [SCI-003](SPORTS_SCIENCE.md#sci-003-zwei-und-drei-studiotage-und-eignung-des-standards) mit TRAIN-001, TRAIN-003, [ARCH-003](ARCHITECTURE_NUTRITION_IOS.md#arch-003-lokales-profil-und-persönliche-pläne) und [UI-004](UI_UX.md#ui-004-einstieg-und-persönliche-trainingspläne) abgeglichen.
- **Begründung** — Alle Übungs-IDs existieren. Die vorgeschlagenen Zyklen fehlen in der App. Neue Einheiten einfach zu den vier Standard-Einheiten hinzuzufügen würde ihre Rotation vermischen.
- **Vorteile** — Drei gemeinsame Einheitsdefinitionen und vier Satzfolgen reichen für beide Vorlagen. Nur den gewählten Entwurf als persönliche Kopie speichern.
- **Nachteile und Risiken** — Wochenendtermine, Gerätekonflikte, Moduswechsel und vermischte Übungsverläufe können Empfehlungen verfälschen.
- **Betroffene Bereiche** — Planwahl, Katalog, Kalender, Workout, Verlauf und Wochenziel.
- **Empfehlung** — Beide Entwürfe für die Vorschau weiterverfolgen. Automatische Auswahl erst nach den unten genannten Korrekturen. Standard separat direkt wählbar halten.
- **Benötigte Reviews** — Entscheidungsfragen am Ende.

### Sieben Profile als Abnahmekriterien

Minuten je Einheit nach SCI-003. „Voll“ setzt bestätigte Geräte und keine weiteren Ausschlüsse voraus. Bei vollständigen Terminen wiederholt sich die Folge in Woche zwei.

| Anwendungsfall | Erwartetes Ergebnis | Bestehende Unterstützung | Fehlende Funktion | Technisches Risiko | Empfehlung für V1 |
|---|---|---|---|---|---|
| Lea · Mo/Do · 45 · Fitness, neu | A/B Einstieg 8+8, 3–4 RIR, 30–45 min | Sätze, Pausen und Last erfasst die App | Einstieg, freie Erstlast, Rückmeldung | Express kann 10 Sätze erzeugen | Einstieg bestätigen, Basis erst nach vollständigem, gut vertragenem Zyklus anbieten |
| Sam · Di/Sa · 60 · Aufbau, regelmäßig, keine Schrägpresse | A/B Aufbau 13+13, B1 horizontal, 1–3 RIR, 35–55 min | Beide Pressen vorhanden, manuelle Wochenwahl | Samstag im Regelsoll und getrennte Vergleiche | Nur ein regulärer Tag. A2 und B1 nutzen dieselbe Übungs-ID | Fokuswechsel bestätigen, Verlauf gemeinsam, Steigerung je Slot |
| Jo · Mo/Mi/Fr · 45 · Aufbau nach Pause, nur liegender Beinbeuger | A/B/C Einstieg 3×8, Platz 4 überall liegend, 3–4 RIR, 30–45 min | Beide Varianten vorhanden | Ersatz an allen drei Tagen und Einstieg ohne Logs | Comeback erkennt keine externe Pause | Alle drei Plätze prüfen, Last neu bestätigen, keine automatische Erhöhung |
| Kim · Di/Do/So · 45 · Fitness, regelmäßig | A/B/C Basis 3×10, 2–3 RIR, 25–45 min | Zyklische Verteilung möglich | Sonntag im Soll und Vorschau über Montag hinaus | Regulär 2 statt 3, Text nennt Montag | So C → Di A. Fällt C aus, bleibt C als Nächstes offen |
| Alex · Mo/Mi/Fr · 60 · Aufbau, regelmäßig | A/B/C Aufbau 3×11, 1–3 RIR, 30–50 min | Satzanzahl pro Platz einstellbar | Zusatz nur an Platz 1 und Vergleich nach Rolle | B3 und C1 sind derselbe Latzug mit 2 bzw. 3 Sätzen | 3/2/2/2/2 je Einheit, B3 und C1 trennen |
| Robin · Mo/Di/Do/Fr · 90 · Ästhetik, Umfang gewohnt, kein Reverse Butterfly | Standard direkt, 16+22+20+22, TB6 Face Pulls 3×12–16, 75 s | TB6 hat diese Alternative | Dauerhafte Geräteprüfung und Zeitspanne im Hauptbereich | Lab blendet TB6 aus. Seil allein genügt nicht | Kabelzug auf Gesichtshöhe und Seil bestätigen, persönlich tauschen, keine automatische Vier-Tage-Wahl |
| Toni · Mo/Do · 60 · Fitness, regelmäßig, kein Latzug | Kein Treffer für B3 | Mehrere Zugübungen vorhanden | Verbindliche Geräte- und Ersatzprüfung | Gleicher Hauptmuskel könnte Rudern zulassen | Fehlenden vertikalen Zug benennen, Angaben ändern oder frei planen |

### Katalog, Geräte und Ersatz

[Seed](../../src/db/seedPlanV2.ts) enthält 51 Übungen (Doku 47). Alle zehn Hauptübungen und acht weiteren Ersatzübungen der Ganzkörperpläne lassen sich mit Lastart, Schritt, Sätzen, Wiederholungen und Pause protokollieren. Keine davon hat eine vollständige automatische Eignungsprüfung. [Exercise und TemplateSlot](../../src/types/training.ts) fehlen strukturierte Voraussetzungen, Bewegungsgruppe, Pflichtstatus und Kürzungsregel. Setup-Notizen und `minWarmupKg` belegen weder Verfügbarkeit noch tatsächliche Laststufen.

| Platz | Hauptübung → zulässiger Kandidat | Bedingung für die Auswahl |
|---|---|---|
| A1/C2, B2 | `leg_press_mid` → `hack_squat`, `leg_press_high` → `leg_press_mid` | Hackenschmidt separat prüfen. Beide Fußpositionen brauchen die Presse. Ohne Presse scheitert B2 auch bei verfügbarer Hackenschmidt. Wechsel Gesäß → Quadrizeps anzeigen |
| A2/C3, B1 | `horizontal_chest_press` ↔ `incline_chest_press` | Druckwinkel und Schwerpunkt ändern sich. Ausschluss aller Druckvarianten respektieren |
| A3 | `chest_supported_machine_row` → `seated_cable_row_close` | Sitzender Kabelzug mit engem Griff. Bruststütze entfällt, Hauptmuskel wechselt von oberem Rücken zu Lat. Bei benötigter Stütze kein Ersatz |
| B3/C1 | `lat_machine` → `lat_pulldown_wide` oder `close_grip_pulldown` | Latzugstation mit passender Stange bzw. Griff. Kein Rudern oder assistierter Klimmzug als Automatik |
| A4/B4/C4 | `seated_leg_curl` → `lying_leg_curl` | Liegendes Gerät und Variante bestätigt. Bewegungsausschluss sperrt beide |
| A5 | `machine_lateral_raise` → `incline_db_lateral_raise` | Kurzhanteln und Schrägbank, kg pro Hand statt Gesamtlast |
| B5 | `ab_crunch_machine` → `kneeling_cable_crunch` | Hohe Rolle, Seil und kniende Ausführung möglich |
| C5 | `standing_calf_raise` → `leg_press_calf_raise` | Stehende Gerätevariante präzisieren, Wadenheben an konkreter Presse bestätigen |

Ersatzlisten je Platz explizit hinterlegen. Heute bietet „Besetzt“ auch denselben Hauptmuskel an und ersetzt beim Tausch alle Sätze. Vor Auswahl, Übernahme und Tausch den gesamten Zyklus prüfen. Geräteausfall und Bewegungsausschluss trennen, auch Alternativen filtern, ausgeführte Sätze erhalten. Last und Geräteschritt je Variante neu prüfen. Im Standard weder LA3 durch den schon in LA4 enthaltenen Beinbeuger noch LB5 durch Beinstrecken automatisch ersetzen.

### Modi und Zeit je Einheit

[Workoutstart](../../src/engine/workoutActions.ts#L116) rechnerisch auf die Entwürfe angewandt. Rechenannahme für die nicht hinterlegten Vorlagen ist ein Aufwärmflag an Plätzen 1–3, sonst aus. Auch nur mit Flag an Platz 1 bleiben beim Einstieg 10 Express-Sätze, da Platz 4 und 5 von je einem auf zwei steigen. Jede Zelle enthält Sätze und Minuten nach SCI-003, keine Messwerte. Die letzte Spalte zeigt den V1-Vorschlag nach bestätigtem Wegfall von Platz 5.

| Variante | Normal | Express heute | Wenig Schlaf heute | V1 ohne Platz 5 |
|---|---|---|---|---|
| Einstieg | 8 · 30–45 | 10 · 30–50 | 5 · 20–35 | 7 · 25–40 |
| Basis | 10 · 25–45 | 10 · 25–45 | 5 · 15–30 | 8 · 25–40 |
| Aufbau A/B | 13 · 35–55 | 13 · 30–50 | 8 · 25–40 | 11 · 30–50 |
| Aufbau A/B/C | 11 · 30–50 | 11 · 25–45 | 6 · 20–35 | 9 · 25–40 |

- **Rechnung.** 8–12 min inklusive Aufwärmen, beim Einstieg zusätzlich 5 min. Je Arbeitssatz 40–60 s pro nacheinander trainierter Seite, je Übung (Sätze − 1) × Pause und je Wechsel 1,5–3 min einschließlich Erholung. Erst am Ende auf 5 min nach außen runden. Beispiel Basis mit 10 Sätzen, vier Wechseln und 9 min Pause ergibt 29:40–43:00. Einstieg trotz weniger Sätze 30:20–43:00. Für feste Budgets jede Einheit an ihrer Obergrenze prüfen. Ohne Platz 5 einen Wechsel abziehen. Wartezeiten, Kalibrierung und zusätzliche Aufwärmsätze im Studio gegenmessen.
- **Standard.** Normal TA/LA/TB/LB ergibt wie in SCI-003 45–65 / 50–80 / 55–80 / 55–85 min ohne Supersatzrabatt. Der Timer startet auch nach dem letzten Satz und beim ersten Partner. Endpause und Wechsel dürfen sich zeitlich überlappen. Anders als in SCI-003 beschrieben hat LB3 im Seed kein Aufwärmflag. Bei `bodyweight_plus` liefert `calculateWarmupSets` selbst mit Flag nichts. Die vorgeschlagene Rückkehrkopie mit höchstens zwei Sätzen ergibt 10/16/14/16 und braucht eine eigene Auswahl.
- **V1.** Ein gemeinsamer Berechnungsschritt vor Vorschau, Tageszielen und Start. Die Satzvorschau stimmt heute mit dem Start überein, Tagesziele verwenden immer das normale Soll. Home dupliziert die Satzlogik, zieht bei Express pauschal 17 min ab (mindestens 30), das Lab rechnet mit 70 s und die Engine mit 90/60 s. „Wenig Schlaf“ streicht heute überall einen Satz bis mindestens eins. Stattdessen bei beiden neuen Vorlagen Plätze 1–4 und 120/120/120/90 s erhalten. Express bietet nur den sichtbaren Verzicht auf Platz 5 an. Bei wenig Schlaf dort höchstens einen Satz streichen, Belastungshinweis zeigen. Kein zweites Kürzen bei fehlendem Platz 5. Kein 35-Minuten-Versprechen. Aufwärmen unabhängig von Kürzung steuern, bei unbekannter Last leichte Vorbereitung ohne kg-Vorgabe anzeigen.
- **Comeback** ist ein zusätzlicher Schalter ab zehn Tagen seit dem letzten Log, heute vorausgewählt. Gleiche Satzzahl und Pausen. Mit Historie reduziert die Engine die bereits vorgeschlagene Last um rund 10 % gerundet oder erhöht die Hilfe eine Stufe. Nach einer geplanten Steigerung kann das die alte Last ergeben. V1 bei Pause letzte tatsächlich vergleichbare Last prüfen, Aufbau aussetzen, keine doppelte Reduktion beim Einstieg. Ohne Logs die Angabe zur Trainingspraxis nutzen.

### Kalender und Abschluss

- **Zwei Wochen prüfen.** Bei zwei Tagen Mo A / Do B, danach A / B. Bei drei Tagen gemäß SCI-003 Mo A / Mi B / Fr C, danach A / B / C. A–B an drei Tagen wäre eine andere Vorlage mit A–B–A, danach B–A–B. Die aktuelle Modulo-Zuweisung kann das bereits isoliert. `normalizeTemplateQueue` ergänzt jedoch alle geladenen Einheiten und entfernt doppelte IDs. Explizites A–B–A–C braucht vier Positionen. Nur den aktiven Plan zur Planung übergeben, Namen unabhängig von IDs halten, Torso/Limbs-Balance, B-Start und Kategoriehinweise auf konfigurierte Standardpläne begrenzen.
- **Verschieben.** Heute zählt die reguläre Planung bevorzugte Tage nur bis Freitag. Domino verschiebt Daten, Home berechnet die Belegung neu. Am Sonntag kann ein Termin entfallen. V1 plant Mo–So. Termin-ID und zugehörige Position gemeinsam verschieben, feste Termine respektieren, Folge über die Wochengrenze erneut prüfen. Bei Platzmangel nächste Position offen lassen, keine stillen Zusatztage. Wochenziel beim Bestätigen festhalten. Heute zählen Kalender belegte Tage, Serie ab drei Logs, Abschlussring bis vier. Für neue Pläne überall erfüllte Termine gegen 2 bzw. 3 zählen, alte Standardserie erhalten. Beispiel Mo A / Mi B / Fr C bei Verschiebung von B auf Do mit Fr-Konflikt. Sa für C anbieten, falls verfügbar, sonst C offen lassen.
- **Teilabschluss nach TRAIN-001 und UI-004.** Heute genügt ein abgehakter Satz mit positiven Wiederholungen für Fortschritt. Auch ein offener Teillog würde in `schedule.ts` als erledigter Tag gelten. V1 speichert geleistete Arbeit getrennt vom Terminstatus. Kein gültiger Arbeitssatz → kein Fortschritt. Vollständiges Modus-Soll → Termin erfüllt. Bei Teilabschluss A₁–B–A₂–C zeigt „offen“ wieder A₁ bzw. A₂, „erledigt“ B bzw. C. Beim Fortsetzen Rest statt doppelter Sätze anbieten. Zusatztraining verbraucht keinen Termin. Pro Session nur ein Log und je Termin höchstens ein Fortschritt, auch bei Doppeltipp oder Abschluss nach Mitternacht (ARCH-003).

### Progression

`getHistoryForExercise` liefert alle Einträge derselben Übungs-ID. `computeProgressionTarget` nimmt den jüngsten und die **heutige** Satzzahl. So können 1/2 gestern bei einem Satz heute eine Steigerung auslösen. Zwei Einträge aus einem Training können als zwei Plateau-Beobachtungen gelten.

V1 vergleicht je Person dieselbe Ausführung, Lastart, Rolle, Satzvorgabe und Wiederholungsspanne. Ein später gekürzter Platz 5 entwertet frühere, unverändert absolvierte Plätze nicht. Gleiche Übungs-ID allein reicht bei Sam und Alex nicht. Bei 2/2 Drücken und 1/2 Rudern nur Drücken prüfen, unabhängig vom Fortschritt des Termins. Gleiche Übung je Session für das Plateau höchstens einmal berücksichtigen. Keine Steigerung aus 2/2 für 3/3, einem kürzeren Soll, unklaren Altdaten oder einem vorbelegten `optimal`. Bei Ersatz eigene Historie nutzen. Erst am oberen Ende aller Zielsätze bei gleicher Last die kleinste bestätigte Stufe vorschlagen, bei Assistenz Hilfe reduzieren. Über 15 % Sprung gilt heute meist Maximum +2, ein letztes „zu leicht“ kann dies umgehen. Diese Ausnahme für neue Vorlagen vor Freigabe klären. Bei Gleichstand 8/8 im Bereich 8–12 gibt der Code trotz „+1“ erneut 8 vor. V1 z. B. 9/8 als konkretes nächstes Ziel zeigen.

Startlast ohne passende Referenz offenlassen. Heute skaliert die Engine Seed-Werte und setzt bei fehlendem Körpergewicht 80 kg an. „Noch nicht eingetragen“ muss von echten 0 kg unterscheidbar sein, auch beim Neustart mit `ensureSeeded`. Bei unbekannter Laststufe bleibt manuelles Eintragen möglich.

Die drei Rückmeldungen `too_easy`, `optimal` und `limit` bilden keine numerischen RIR-Bereiche ab. Für V1 die Zielspanne je Variante als Hinweis zeigen. Zum Wechsel vom Einstieg zur Basis nach einem vollständigen Zyklus einmal ausdrücklich nach Verträglichkeit fragen. Aus „als erledigt zählen“ bei Teilabschluss lässt sich diese Freigabe nicht ableiten.

### Fünf Angaben und Grenzen der Automatik

Heute existiert keine geführte Auswahl. Nur Wochentage fließen direkt in den Kalender ein. V1 nutzt **Häufigkeit** für A/B oder A/B/C und konkrete Tage für die Kalenderprüfung, **Ausstattung** für die zugelassenen Varianten und **Zeit** für die Auswahl nach Ersatz. **Praxis** aktiv fragen. Neu, unsicher oder nach längerer Pause führt zum Einstieg, regelmäßig zur Basis. **Ziel** als änderbare Vorgabe reicht. Nur regelmäßig Trainierende mit Muskelaufbauziel und passendem Budget erhalten die Aufbauvariante. Bei Zeitmangel Basis ausdrücklich anbieten. UI-004 sollte keinen eigenen Kraftschwerpunkt oder eine andere Reihenfolge versprechen. Bei den Zeitstufen 30/45/60/75+ unterscheiden sich 50 und 55 min in der Auswahl nicht. Beide benötigen die 60-Minuten-Stufe.

**Wann die automatische Empfehlung im Pilot ausbleibt**

1. Außerhalb des geprüften Umfangs von SCI-003, etwa andere Frequenz, ungeprüfte Heimvariante, Spezialziel, Rehabilitation oder individuell abzuklärende Einschränkung.
2. Pflichtangaben fehlen oder widersprechen sich. Bei unbestätigten Geräten, Griffen oder unklaren Ausschlüssen zunächst nachfragen. Ohne konkrete Wochentage einen Entwurf mit vorgeschlagenen Tagen zeigen. Bei ausschließlich aufeinanderfolgenden Tagen keine automatische Zusage ohne geprüfte Variante. Das ist eine vorsichtige Produktgrenze, kein allgemeines Trainingsverbot.
3. Ein Pflichtplatz 1–4 an irgendeinem Tag bleibt ohne zulässige Ausführung. Platz 5 fehlt und sein Wegfall wurde nicht bestätigt. Ein Schwerpunktwechsel ist ungeklärt oder nach Ersatz entstehen ungültige Verweise, Werte, Paarungen oder unbeabsichtigte Doppelungen.
4. Eine Einheit hat keine belastbare Schätzung oder selbst die passende Einstiegs- bzw. Basisvariante überschreitet das Budget. Platz 5 nicht still zur Zeiteinhaltung streichen. Ein dauerhaftes Zeitproblem nicht über Express lösen.

Betroffene Stelle nennen, Korrektur oder freie Planung anbieten. Ein fehlender automatischer Treffer lässt die manuelle Wahl offen.

**Offene Reviews**

- **Sports Science** – Ist die Kürzung nur an Platz 5 auch im Einstieg vertretbar, und wann entfällt der Kalibrierungszuschlag?
- **Main** – Sind aufeinanderfolgende Tage und 40-Minuten-Varianten ohne Platz 5 im Pilot zulässig?
- **UI/UX** – Lassen sich bei Sam der Wechsel der Druckrichtung, bei Toni die fehlende Station und bei Teilabschluss die nächste Position vor Übernahme erkennen?

## TRAIN-005 Schneller Trainingsstart, flexible Wochen und verlässliche Vergleiche

- **Status** — VORSCHLAG zu [MAIN-002](MAIN_STRATEGY.md#main-002-trainingsbereich-premium-ux-und-marktpositionierung). Statische Prüfung von `9c34351` mit lokalem Arbeitsstand einschließlich UX-Labor V1.0. Grundlage sind TRAIN-001 bis TRAIN-004 und [SCI-004](SPORTS_SCIENCE.md#sci-004-flexible-trainingsplanung-übungskatalog-markt-und-faire-fortschrittsbewertung) mit SCI-001 bis SCI-003.
- **Beschreibung** — Plan, Termine und tatsächlich geleistete Arbeit getrennt führen. Auf Home zuerst „Fortsetzen“, sonst die nächste offene Einheit mit direktem Start. Nur konkrete Konflikte zur Entscheidung vorlegen.
- **Begründung** — Der Pilot aus MAIN-001 begrenzt automatische Empfehlungen auf verteilte Studiotage. Das Labor macht daraus eine Sperre im geführten Einstieg. Die Haupt-App bietet mehr Freiheit, kann aber Termine und Umfang falsch zählen.
- **Vorteile** — Weniger wiederholte Eingaben, weniger verlorene Zuordnungen, nachvollziehbare Vorschläge.
- **Nachteile und Risiken** — Bestandsschutz bei Migration, unvollständige Gerätedaten und Vergleichbarkeit nach Änderungen bestimmen den Aufwand.
- **Betroffene Bereiche** — Home, Kalender, Planwahl, Übungskatalog, Workout, Historie, Dashboard.
- **Empfehlung** — Bestehende Engine weiterverwenden. Vor einer Übernahme aus dem Labor die folgenden Fälle getrennt absichern.
- **Benötigte Reviews** — Entscheidungen am Ende. Die Queue koordiniert Main.

### Haupt-App und UX-Labor V1.0

| Ablauf | Haupt-App im Arbeitsstand | Labor und Empfehlung |
|---|---|---|
| Home | `HomeView` zeigt drei Übungen mit aufklappbarem Rest, letzte Durchführung, Tagesziele, Moduswahl und Wochenplan. Verschieben liegt im Wochenblatt. | `screens/Home.tsx` zeigt alle Übungen, immer die erste Einheit und 0 erledigt. Start endet bewusst bei Übung 1. Satzsumme, Zeitspanne und Planbearbeitung übernehmen. Drei Übungen, „Woche planen“ und direktes Verschieben mit Rückgängig vorsehen. |
| Planwahl | Bestehende Plätze, Reihenfolge, Wiederholungen, Sätze und Pausen editierbar. Eigene Übungen, Geräte-Setup, temporärer und dauerhafter Tausch vorhanden. | Geführte A/B- und A/B/C-Auswahl, Vorlagen, Namen, Geräteprüfung und Ersatzvorschau nützlich. Freier Entwurf wiederholt eine Einheit mit 2 × 8–12 und 90 s. Mit dem vorhandenen Editor verbinden. |
| Kalender | `schedule.ts` zählt regulär bis Freitag. Domino verschiebt Daten, `HomeView` belegt sie neu. Datum bleibt beim geöffneten Home auf dem Mount-Zeitpunkt. | `weekProblem` sperrt Nachbartage inklusive So/Mo. `WeekStrip` leitet die Position aus Tagen ab. Beim Übergang Mo=0 im Labor und So=0 in der App explizit umrechnen. Nur ein Kalender berechnet Vorschau und Start. |
| Workout | Persistente Sätze, Ghost-Pacer, RIR, Warm-up, Supersatzwechsel, Rücksprung, Timer und Abschluss vorhanden. | Im isolierten Labor absichtlich ohne Aufzeichnung. Dort nur Bedienung simulieren. Reale Daten bleiben in der Haupt-App. |

### Kalender und offene Pausen

1. **Auswahl.** Alle sieben Tage zulassen. Fehlende Pflichtangaben, zeitliche Überschneidungen und fachliche Empfehlbarkeit getrennt behandeln. Bei Mo/Di/Do, Fr/Sa, Sa/So oder So/Mo Wahl behalten. Verteilte Alternative nur auf verfügbaren Tagen anbieten. Sonst bewusste Vorlagenwahl mit Hinweis ermöglichen. Die automatische Zusage für benachbarte Tage bleibt bis zur Freigabe offen.
2. **Umplanung.** Regelwoche, einmalige Sperrtage, erlaubte Ausweichtage und fest zugesagte Termine speichern. Bei „Heute verschieben“ den frühesten erlaubten freien Tag suchen. Bewegliche Folgetermine nur so weit wie nötig mitnehmen. Feste Termine und absolvierte Einheiten schützen. Bei Konflikt mit einer Fixierung, neuer Belastungsüberschneidung oder Wochenwechsel die geänderten Termine gemeinsam bestätigen lassen. Sonst direkt verschieben und Rückgängig anbieten. Ohne Platz bleibt die Position offen.
3. **Ausfall.** Verpasster Tag verbraucht keine Position. Am nächsten freien Termin die offene Einheit vorziehen, keine Sätze stapeln. „Einmal überspringen“ rückt bewusst ohne Leistungseintrag weiter. Bei Ausfall von So C folgt Di C, danach A. Terminverschiebung ändert das bestätigte Wochensoll nur nach ausdrücklicher Anpassung. Übertrag belegt einen Termin der neuen Woche und zählt nur einmal.
4. **Pause bis auf Weiteres.** Startdatum und optionales Ende, nächste Position und offene Restsätze sichern. Laufendes Workout zuerst fortsetzen, abschließen oder ausdrücklich verwerfen. Künftige Termine aussetzen, keine Rückstände, Hinweise oder Serienverluste erzeugen. Ganze Pausenwochen neutral, angebrochene Wochen mit bereits erbrachter Arbeit anzeigen und ohne bestätigtes Teilsoll neutral lassen. „Wieder einsteigen“ zeigt offene Position, heutige oder nächste Verfügbarkeit und optional Comeback. Nach langer Pause gespeicherte Teilsätze als Historie erhalten und Neustart separat anbieten. Keine automatische Rückkehr ohne Enddatum.
5. **Erholung.** Letzte tatsächliche Arbeit einschließlich Teil- und Zusatzlogs über Wochen- und Plangrenzen betrachten. Primäre Überschneidungen konkret benennen, indirekte qualitativ ergänzen, etwa Arme bei Torso → Limbs. Aktuell prüft die App nur das letzte Training, unter zwei Stunden kommt gar kein Hinweis. 18/42 h im Standard als Zeitangaben behandeln. Keine Erholungsquote oder Pflichtabfrage. Bei Bedarf „Heute leichter“ anbieten. Datum und Hinweise bei Rückkehr und lokalem Tageswechsel aktualisieren.

### Workout und SCI-004

- **Mo/Di/Mi.** A8/B4/C8 ist ein ungeprüfter Entwurf. B4 als eigene leichte B-Variante mit je einem Arbeitssatz auf B1–B4, ohne B5, 3–4 RIR als Ziel, Aufwärmen an den ersten drei Plätzen nach Bedarf und regulären 120/120/120/90 s Pausenvorgaben. Keine weiteren Kürzungen. `ux-lab/data/catalog.ts::estimate` zählt bei vier Einzelsätzen null Satzpausen. Mit Einstiegszuschlag ergeben sich rechnerisch 20–30 min. Bei nur 90 s Wechselzeit fehlen bis zu 30 s pro 120-s-Pause. Wenn die Pausen auch beim Wechsel gelten, je Übergang das Maximum aus Pause und Wechselzeit rechnen. Kein 30-Minuten-Versprechen.
- **Modi.** Eine Berechnung für Vorschau, Tagesziele, Start und Abschluss. Express macht aus dem Einstieg 2/2/2/1/1 derzeit 2/2/2/2/2, Wenig Schlaf macht daraus 1/1/1/1/1. Kürzungen nur nach Vorlagenregel, nie mehr Sätze oder längere Pausen durch Express. Keine feste 35-Minuten-Zusage. Comeback ab zehn Tagen anhand letzter vergleichbarer Last prüfen, bei Assistenz Hilfsstufe erhöhen. Keine Kombination aus geplanter Steigerung und anschließendem Abschlag oder doppelter Einstiegsreduktion.
- **Progression.** Präzisierung zu TRAIN-004 nach SCI-004. Vollständige Plätze eines Teiltrainings bleiben für Verlauf und persönliche Rekorde nutzbar. Bis zur fachlichen Klärung keine automatische Normalsteigerung aus Teiltraining, Express oder B4. Ghost und Plateau nur bei vergleichbarer Variante, Gerät, Rolle, Satz- und Wiederholungsvorgabe. Pro Training höchstens eine Plateau-Beobachtung. Bei 8/8 im Bereich 8–12 ein konkretes Ziel wie 9/8 statt erneut 8/8 anzeigen. „Zu leicht“ darf einen großen unbestätigten Gerätesprung nicht allein freigeben.
- **Timer.** `endsAt`, ±15 s, Web Audio und Neuberechnung bei Sichtbarkeit erhalten. Abhaken startet heute auch nach dem letzten Satz einen Timer, Zurücknehmen lässt ihn laufen, „Limit“ verlängert den aktuell vorhandenen Timer. An Session, Satz und Timer-ID binden. Nur den zugehörigen Timer ändern oder löschen. Nach letztem Arbeitssatz Abschluss anbieten, beim Supersatz Partnerwechsel und Rundenpause trennen. Nach langer Abwesenheit abgelaufene Pause still anzeigen. Kein garantierter iOS-Hintergrundton. In `App.tsx` und `ActiveWorkoutView` jeweils aktuelle Daten transaktional ändern, damit parallele Timer- und Satzeingaben keine alten Komplettstände zurückschreiben.
- **Abschluss.** Heute genügt ein gültiger Satz für den Queue-Fortschritt. Modus-Soll vollständig → direkt abschließen. Sonst nur geleistete Arbeit sichern, „Rest offen lassen“ oder „Als erledigt zählen“ mit nächster Einheit anbieten. Beim Fortsetzen nur offene Sätze. Null Arbeit, Zusatztraining oder Doppeltipp dürfen keinen falschen Fortschritt erzeugen. Übungswechsel nach Satz 1 erhält diesen bei der ursprünglichen Variante.

### Katalog, eigene Geräte und Ersatz

- **Abdeckung.** 51 vorhandene Übungen zuerst strukturieren. Katalogmatrix aus SCI-004 nach Knie- und Hüftbewegungen, horizontalem und vertikalem Drücken/Ziehen, Isolation und Rumpf pflegen. Zuerst Lücken bei Langhantel und Rack, verstellbaren Kurzhanteln und Bank, Kabelhöhe und Griffen, Liegestütz, Klimmzug, Bandrudern und Heimvarianten ohne Maschine schließen. Suchbegriffe und Filter für Ort, verfügbare Ausstattung, Bewegung und Favoriten. Neue Einträge einzeln prüfen, vollständige Heimvorlagen gesondert bewerten.
- **Erfassung.** Übung, ausführbare Variante und lokale Geräteinstanz getrennt identifizieren. Eigene Station mit Name, Typ und Ort anlegen. Übersetzung, Laststufen, Einheit, Zubehör und Sitz-/Griffwerte bei Bedarf ergänzen. Eigene Übung mit Name und Messart anlegen, je nach Typ Seite, Gesamtlast, je Hand, Zusatzlast, Hilfe, Zeit oder Bandstufe klären. Unbekannte Zuordnungen zulassen und nur betroffene Automatik aussetzen. Gerätewechsel mit anderer Übersetzung beginnt eine eigene Vergleichsreihe.
- **Präferenzen.** Verfügbarkeit je Ort, vorübergehend besetzt, ausgeschlossene Übung, Bewegung und bevorzugte Alternative getrennt speichern. `data/equipment.ts` leitet Bewegungsfamilien aus Alternativlisten ab. Diese Kopplung lösen. Ein abgelehnter hoher Fußstand lässt mittleren Stand zu, eine fehlende Presse sperrt beide. Ein Bewegungsausschluss gilt auch bei eigenem Gerät und nach einem gespeicherten Tausch.
- **Entscheidung.** Erst Pflichtfunktion und alle Voraussetzungen prüfen, dann passende bestätigte Kandidaten nach Präferenz, bekanntem Setup und Zeit sortieren. Bei fehlender Station direkt „Ersatz wählen“ am betroffenen Platz. Mehrere identische Konflikte zusammen bestätigen, jeden Platz separat validieren. Sitzender → liegender Beinbeuger ist ein Kandidat, veränderter Druckwinkel braucht Zustimmung, Rudern erfüllt keinen vertikalen Zug. Bei Lücke Gerät korrigieren, optionalen Platz bestätigt auslassen oder frei ändern. Last neu bestimmen. „Nur heute“, „dauerhaft“ und Rücksprung erhalten. Reverse Butterfly bleibt im Standard, Face Pulls erst bei persönlichem Bedarf mit geprüftem Seil und Kabelhöhe anbieten.

### Dashboard und faire Entwicklung

Bereits beim Logging Planrevision, Termin, Soll und Änderungen, Pause, Abschlussart, Modus, tatsächliche Satzzeiten, Aufwärmstatus, Lastkonvention, Seite, Variante, Station, damaliges Körpergewicht soweit relevant und Muskelzuordnung festhalten. Ziel-RIR, tatsächliches Feedback und fehlende Eingabe trennen. Historische Lücken sichtbar lassen. Korrekturen müssen nachfolgende PRs und Wochenwerte aktualisieren.

Planerfüllung je bestätigter Woche (2/2 und 3/3 gleichwertig), Primärsätze und Häufigkeit über 7/28 Tage, Last bei gleichen Wiederholungen und umgekehrt, weniger Hilfe, Dauer und persönliche Rekorde getrennt zeigen. Erste Ausführung ist Ausgangspunkt. Keine kg-Schätzung für Bandfarbe oder Zeit. Die heutige 80-kg-Skala mit Ersatzwerten für eigene Übungen und wechselndem Übungsmix eignet sich nicht als allgemeines Fitnesslevel. Persönliche Meilensteine optional, maximal ein Schritt pro erfüllter Woche, ohne Bonus für Mehrtraining oder Abwertung durch Pausen. Alte Wochen ohne bekanntes Soll bleiben unbewertet. Materialwahl unabhängig ermöglichen.

### Reihenfolge und Abnahme

Relativer technischer Aufwand einschließlich Datenfolgen. M steht für Änderungen über mehrere Komponenten, L für neue persistente Zustände mit Migration. Die Fälle sind vorgeschlagen, nicht ausgeführt.

| Rang | Paket | Risiko | Konkreter Prüffall und Erwartung |
|---|---|---|---|
| P0 · M | Start und Labor | Sperre durch pauschale Empfehlung ersetzt | Mo/Di/Do auswählen, Tage behalten, Hinweis statt Abbruch, keine ungeprüfte Zusage. Fünf Übungen zeigen zunächst drei. Aktives Workout öffnet vor Neustart. |
| P0 · L | Termine und Pause | Verlorene Position, falsches Soll | Sa/So und So/Mo über Sommerzeit prüfen. So C fällt aus, Di bleibt C. Fixiertes Mi bleibt beim Verschieben erhalten. Drei Wochen offen pausieren, App neu öffnen, mit gleicher Position ohne Rückstau fortsetzen. |
| P0 · L | Satzdaten, Timer, Abschluss | Datenverlust und doppelte Fortschritte | Satz abhaken, +15 s, nächsten Satz starten, alten zurücknehmen. Neuer Timer bleibt. Nach Sperre keine Tonserie. Tausch nach Satz 1, Teilabschluss, Fortsetzen und Doppeltipp nach Mitternacht ergeben korrekte Sätze und einen Fortschritt. |
| P0 · M | Ersatz an Pflichtplätzen | Ungeeignete Alternative | Jo bestätigt liegenden Beinbeuger für A4/B4/C4 gemeinsam. Späterer Bewegungsausschluss sperrt alle drei. Toni ohne vertikalen Zug erhält keinen automatischen Treffer. |
| P1 · M | Modi und Vergleich | Falsche Steigerung | Mo/Di/Mi ergibt im B4-Entwurf 8/4/8 mit Warm-up und normalen Pausen. Kein B5, kein automatisches Lastplus. Beim Aesthetic-Wechsel Armbeteiligung berücksichtigen. |
| P1 · L | Eigene Stationen und Katalog | Vermischte Lasten | Zwei gleichnamige Kabelzüge mit anderer Übersetzung behalten eigene Werte. Band und Plank erzeugen keine kg-PRs. |
| P2 · L | Dashboard und Level | Benachteiligung durch Planwechsel | 2/2 und 3/3 bringen denselben Fortschritt, Zusatztraining keinen weiteren. Logkorrektur entfernt falschen PR. Pausen und fehlende Altdaten erzeugen keinen Verlust. |

**Gegenprüfungen**

- **Main** — Bewusste Übernahme benachbarter Termine trotz begrenzter Pilotempfehlung erlauben? Angebrochene Pausenwochen ohne bestätigtes Teilsoll neutral behandeln?
- **Sports Science** — Gelten bei B4 die Pausen auch beim Gerätewechsel? Welche Bedingungen erlauben eine spätere Steigerung nach unverändert vollständigen Plätzen aus Teiltrainings?
- **Technische Strategie** — Wie bleiben Gerätevarianten und Altdaten beim Import unterscheidbar und parallele Satz-, Timer- und Abschlussaktionen verlustfrei?
- **Designleitung** — Gelingt der reguläre Start mit einem Tipp und lassen sich Ersatz, Verschieben und Wiedereinstieg ohne erneute Einrichtung bedienen?

