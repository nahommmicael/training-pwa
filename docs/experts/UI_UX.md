# UI/UX & Design System

## Zweck

Arbeitsbereich für Nutzerführung, visuelle Gestaltung, Interaktionen, Motion und DesignLab. Bestehendes Designsystem und mobile Gym-Nutzung bei Empfehlungen berücksichtigen.

## Vorschläge

Neue Vorschläge mit der gemeinsamen Vorlage dokumentieren. Bei fachübergreifendem Review den Eintrag in `REVIEW_QUEUE.md` verlinken. Beschlossene Anforderungen gehören nach Nutzerfreigabe in die offiziellen Produktdokumente.

## UI-001 Levelabhängige Marmoradern im V3-Lab
- **Status:** UMGESETZT
- **Beschreibung:** Im V3-Lab ist die Marmorstruktur an die vom Nutzer gezeigte Referenz angelehnt: dunkler, fließender Schiefer mit schärferen organischen Metalladern. Eine Lab-Auswahl testet fünf Metalltöne (Basis-Silberweiß, Bronze, Silber, Gold, kühl irisierendes Platin) ausschließlich in den Adern. Bevorzugte Startwerte: Blur 2 px, Kartendimmung 81 %, Verzerrung 32 %, Marmorhelligkeit 55 %.
- **Begründung:** Der Nutzer bevorzugt das abstrakte Antikglas, bemängelte aber die geringe Trennung von Hintergrund und Vordergrund. Ein heller, ruhiger Stein verbessert die Flächentrennung dunkler Glas-Karten; eine auf Adern begrenzte Level-Farbe testet die gewünschte Progressionsidee, ohne das gesamte UI einzufärben.
- **Vorteile:** Direkt vergleichbare Level-Akzente, erhaltene Materialstruktur und ruhigere Kartenfläche. Der CTA wird im Lab zusätzlich als weicheres silbriges Off-White statt Vollweiß erprobt; kein Einfluss auf die Haupt-App.
- **Nachteile und Risiken:** Mittlere Hintergrundhelligkeit kann je nach Glas-Dimmung weiterhin zu wenig Kontrast liefern. Platin ist im Browser nur als kühler Metallic-Farbton simulierbar, nicht als echte RGB-Chrom-Reflexion.
- **Betroffene Bereiche:** Ausschließlich `src/components/lab/DesignLabV3View.tsx`.
- **Benötigte Reviews:** Nutzerfeedback im V3-Lab: Ist der Rauchstein hell genug, heben sich Antikglas-Karten ausreichend ab und sind fünf Level-Farben unterscheidbar?
- **Empfehlung:** Die fünf Varianten und den weniger grellen CTA als visuelle Studie testen. Die Level-Namen/Farbzuordnung bleiben ein Lab-Konzept und sind keine Produktentscheidung.

## UI-002 Review TRAIN-002: Heuristiken knapp und nicht absolut formulieren
- **Status:** VORSCHLAG
- **Beschreibung:** Die Erholungshinweise zeitbasiert und nicht als Erholungsmessung formulieren. Der 42-Stunden-Fall wird nach der Torso-/Limbs-Split-Kategorie ausgelöst, nicht nach derselben konkreten Muskelgruppe. Die Volumenanzeige zählt Sätze nur zur hinterlegten Hauptmuskelgruppe. Der Comeback-Schalter ist optional und reduziert vorgeschlagene Startlasten; die UI sollte keine Wirkung auf Muskelkater versprechen.
- **Begründung:** Die Hinweise stehen direkt bei der Startaktion. Sie sollen Orientierung geben, ohne wie eine Sperre oder medizinische Aussage zu wirken. Bei Wochenvolumen lassen sich indirekte Belastung und feste Bucket-Ziele aus den Balken allein nicht ablesen. „Optimal erholt“ und „schützt vor starkem Muskelkater“ behaupten mehr, als die vorhandene Zeitregel beziehungsweise Lastanpassung belegt.
- **Vorteile:** Knappere, sachlich passende Hinweise; Nutzer verstehen, wann gewechselt werden kann, was in den Balken gezählt wird und dass Comeback eine Wahl bleibt.
- **Nachteile und Risiken:** Die Volumen-Erklärung kann auf schmalen Displays umbrechen. Sie gehört als kurze Unterzeile unter die Überschrift, nicht zusätzlich in jede Zeile.
- **Betroffene Bereiche:** `HomeView.tsx`: Erholungskarte vor der Workout-Karte, Comeback-Schalter und Hinweis direkt vor „Training starten“. `ProgressView.tsx`: Unterzeile der Karte „Wochenvolumen (letzte 7 Tage)“. `VolumeZoneBar.tsx`: Statusname „Optimal“.
- **Benötigte Reviews:** Training Engine: bestätigen, dass der 42-Stunden-Hinweis auf der Torso-/Limbs-Kategorie beruht und die Volumen-Buckets nur die hinterlegte Hauptmuskelgruppe zählen. Nutzer: vorgeschlagene Texte und den neutraleren Status „Zielbereich“ freigeben, bevor sie in UI-Code übernommen werden.
- **Empfehlung:** Texte an den vorhandenen Stellen: (1) Unter-18-Stunden-Hinweis in der Workout-Karte, direkt vor dem Start-Button: Titel „Letztes Training vor {hours} Std.“; Detail „18-Std.-Richtwert um ca. {clock} Uhr erreicht. Du kannst jetzt starten.“ (2) bestehende Wechselkarte oberhalb der Workout-Karte: Titel „{area} vor {hours} Std. trainiert“; Detail „42-Std.-Richtwert: {suggestedCode} als Wechseloption. Starten bleibt möglich.“ (3) Comeback-Schalter in der Workout-Karte, nach den Modusoptionen: Titel „Startlast um ca. 10 % senken“; Unterzeile „Nach {days} Tagen Pause · optional.“ (4) direkt unter „Wochenvolumen (letzte 7 Tage)“: „Jeder Satz zählt nur für den hinterlegten Hauptmuskel · Zielwerte sind Richtwerte.“ Die vorhandene Rot/Blau/Grün-Erklärung passt nicht vollständig zu den vier angezeigten Zonen; die Zeilenstatuswerte „Offen“, „Start“ und „Aufbau“ beibehalten und „Optimal“ in „Zielbereich“ umbenennen.

## UI-003 Hintergrund beim Workout-Wechsel ohne Neuladen anzeigen
- **Status:** UMGESETZT
- **Beschreibung:** Die Antikglas-Marmor-Ebene bleibt in `App` gemountet, wird im aktiven Workout unsichtbar geschaltet und beim Zurückkehren sofort wieder eingeblendet. Dadurch wird die Canvas-Textur nicht bei jedem Screen-Wechsel neu berechnet.
- **Begründung:** Der vorherige Bedingungs-Render hat `MarbleAppBackground` beim Öffnen des aktiven Workouts entfernt. Beim Zurückkehren erzeugte der `useEffect` die beiden Textur-Layer erneut; die Berechnung ist auf Mobilgeräten sichtbar verzögert.
- **Vorteile:** Kein erneutes Textur-Rendering beim Wechsel zwischen Start- und Workout-Ansicht; aktive Trainingsansicht behält weiterhin ihren ruhigen dunklen Hintergrund.
- **Nachteile und Risiken:** Die Textur-Layer bleiben während des Workouts im DOM und belegen weiter Bildspeicher, werden aber nicht sichtbar gezeichnet.
- **Betroffene Bereiche:** `src/App.tsx`, `src/components/ui/MarbleAppBackground.tsx`.
- **Benötigte Reviews:** Keine; isolierte Render-Lifecycle-Korrektur ohne Produktentscheidung.
- **Empfehlung:** Den Hintergrund über `visibility` verbergen statt aus dem React-Baum zu entfernen. Nach Änderung Unit-Tests und Produktionsbuild ausführen.

## UI-004 Einstieg und persönliche Trainingspläne

- **Status** — VORSCHLAG zu [MAIN-001](MAIN_STRATEGY.md#main-001-persönlicher-trainingsplan-und-einstieg).
- **Beschreibung** — Ein kurzer geführter Einstieg, direkte Vorlagenwahl und ein leerer Editor führen zur gleichen Planvorschau. Ein lokales Profil ohne Konto, mehrere persönliche Pläne, einer aktiv.
- **Begründung** — Im Arbeitsstand `9c34351` inklusive lokaler Änderungen lädt `App` alle Einheiten. `HomeView` und Lab kürzen Torso/Limbs per Textersetzung. `schedule.ts` entfernt Wiederholungen und leitet Kategorien aus IDs ab. `PlanAndDataView` ändert bestehende Übungsplätze und schreibt Geräteschritte global. Freie Namen allein lösen diese Probleme nicht.
- **Vorteile** — Sofortiger Standardstart, überprüfbare Vorschläge, freie Bearbeitung ohne Verlust des bisherigen Plans.
- **Nachteile und Risiken** — Begrenzte Vorlagen und fehlende strukturierte Geräteangaben schränken Empfehlungen ein. Verknüpfte Einheiten können überraschend mehrere Tage ändern.
- **Betroffene Bereiche** — Erster Start, Training, Plan & Daten, Verlauf, Zusammenfassung, Lab V3 und lokale Sicherung.
- **Benötigte Reviews** — Entscheidungsfragen am Ende. Main koordiniert die Queue.
- **Empfehlung** — Variante A mit drei sichtbaren Wegen und einer hervorgehobenen Empfehlung. Die folgenden Abläufe sind Entwürfe.

### Einstieg und Planwahl

| Variante | Nutzerwert und Bedienung | Komplexität und Entwicklungsaufwand |
|---|---|---|
| A · Erst den Weg wählen | „Welcher Plan passt zu dir?“ mit „Plan finden“, „Vorlagen ansehen“ und „Eigenen Plan erstellen“. Einsteiger sehen einen klaren Anfang. Erfahrene kommen direkt zum Ziel. Ein zusätzlicher Schritt zum Standard. | Gering für den Einstieg, mittel je geprüfter Vorlage |
| B · Direkt bei Training beginnen | Sofort erste Standard-Einheit samt „Training starten“ und „Anderen Plan wählen“. Schnellster Start für Kenner. Einsteiger könnten vier Studiotage als persönliche Empfehlung verstehen. Eigene Pläne liegen einen Schritt tiefer. | Mittlere Komplexität durch vorläufigen Plan, Wochenziel und Bestätigung beim Start. Mittlerer Aufwand |

**Ablauf A** gemäß [SCI-002](SPORTS_SCIENCE.md#sci-002-planwahl-und-einstieg-für-unterschiedliche-nutzer). Nur die geführte Empfehlung braucht drei Angaben.

| Ansicht | Text und Aktion | Wirkung |
|---|---|---|
| 0 · Willkommen | „Finde einen Plan für deine Woche. Ohne Anmeldung, jederzeit änderbar.“ Neben „Plan finden“ und „Eigenen Plan erstellen“ zeigt „Vorlagen ansehen“ direkt den Zusatz „Standard · Aesthetic Torso/Limbs“. „Überspringen“ öffnet Training mit Standardvorschau. „Backup laden“ führt zur Importprüfung. | „Mit Standardplan starten“ aktiviert die persönliche Kopie und startet die gezeigte Einheit. Überspringen allein legt keinen Plan fest. |
| 1 von 3 · Woche | „Wie oft schaffst du es meistens?“ 1, 2, 3, 4, 5+ Mal. Optional „Tage festlegen“ mit Mo–So. | Häufigkeit filtert Vorlagen. Ohne Tageswahl verschiebbare Terminvorschläge zeigen. Bei 5+ direkt freie Planung oder Vorlagen anbieten. |
| 2 von 3 · Zeit | „Wie viel Zeit hast du pro Training?“ 30, 45, 60, 75+ Min. | Umfang und Varianten nach geschätzter Dauer inklusive Aufwärmen, Pausen und Wechseln filtern. |
| 3 von 3 · Ausstattung | „Womit kannst du trainieren?“ Studio, Zuhause oder beides als Auswahlhilfe. Verfügbare Geräte bestätigen. „Was möchtest du vermeiden?“ optional. | Geräte begrenzen die Übungsauswahl. Ausschlüsse gelten zunächst für diesen Vorschlag. „Auch künftig ausschließen“ ausdrücklich bestätigen. |
| Angaben prüfen | „2× pro Woche · 45 Min. · Studio“. Jede Zeile änderbar. „Dein Ziel“ mit „Allgemeine Kraft und Fitness“ vorbelegt, alternativ „Muskelaufbau“ oder „Kraft“. „Wie hast du zuletzt trainiert?“ mit „Neu oder unsicher“ vorbelegt, alternativ „Nach Pause“ oder „Regelmäßig“. | Ziel beeinflusst Schwerpunkt und Reihenfolge, Erfahrung den Einstiegsumfang. Nur unterstützte Optionen zeigen. „Vorschlag anzeigen“ erzeugt einen Entwurf. |
| Planvorschau | „Warum dieser Plan?“ mit zwei konkreten Gründen. „Anpassen“, „Andere Pläne“, „Plan übernehmen“. Danach Training mit „Training starten“. | Vor Aktivierung Tage, nächste Einheit, Übungen, mögliche Konflikte und geschätzte Zeit prüfen. Keine Verpflichtung, sofort zu trainieren. |

„Zurück“ erhält Eingaben. „Später fortsetzen“ speichert Schritt und Entwurf lokal, „Verwerfen“ löscht nur diesen Entwurf. Beim nächsten Öffnen unaufdringlich „Einrichtung fortsetzen“ anbieten. Fehlt eine Pflichtangabe, bleibt „Ohne Empfehlung zu den Vorlagen“ erreichbar. Ziel und Tage am Plan behalten, übrige Antworten nach Übernahme verwerfen, sofern nicht ausdrücklich als Präferenz gespeichert. Keine Pflicht für Name, Körperdaten oder Konto.

**Empfehlung** — Nur fachlich geprüfte Kombinationen anbieten. Für 1–4 Tage beispielsweise Ganzkörper, Ganzkörper A/B, drei Einheiten im Wechsel oder Oberkörper/Unterkörper. Aesthetic Torso/Limbs bleibt als Original direkt wählbar und kommt bei passenden vier Studiotagen infrage. Geräte und Ausschlüsse zuerst prüfen, dann Zeit, Ziel und Erfahrung. Bevorzugte Geräte entscheiden zwischen passenden Alternativen. Bei einer Lücke „Für diese Übung fehlt ein Kabelzug.“ Direkt „Alternative wählen“ oder „Ausstattung ändern“, danach zurück zur betroffenen Zeile. Ohne Treffer „Kein passender Plan für diese Angaben“ mit „Angaben ändern“ und „Selbst zusammenstellen“. Keine stillen Ausnahmen.

Beispiel für die Vorschau einer noch zu prüfenden Vorlage. Zeitspanne und Übungen illustrieren die Darstellung.

```text
Ganzkörper A/B                   Anpassen
2× pro Woche · ca. 35–45 Min. je Einheit
Du hast zwei Tage Zeit. Beide Einheiten
nutzen Geräte aus deiner Auswahl.

Mo   Ganzkörper A                       ⌄
Beine · Brust · Rücken
Beinpresse                       2 × 8–12
Brustpresse                      2 × 8–12
Latzug                           2 × 8–12
Mehr anzeigen (2)
Do   Ganzkörper B                       ›
            [Plan übernehmen]
              Andere Pläne
```

In der Vorlagenliste zuerst „Aesthetic Torso/Limbs · Standard · 4 Tage · Studio“. Jede Einheit aufklappbar, einschließlich Armtraining bei Limbs. Dauer als Spanne oder „Noch keine Zeitschätzung“. Nach Tausch oder Moduswechsel dieselben Vorgaben für Vorschau und Start verwenden. „Express“ ohne Zeitgarantie. Erste Last ohne persönliche Referenz als „Gewicht eintragen“.

### Plan bearbeiten und trainieren

Nach [TRAIN-003](TRAINING_ENGINE.md#train-003-flexible-pläne-und-wiederholbare-einheiten) bestimmt die Reihenfolge, was als Nächstes kommt. Die Tage bestimmen, wann trainiert wird. Eine Vorschau über zwei Wochen macht den Unterschied sichtbar.

```text
‹ Pläne          Mein Plan ✎        •••
Trainingstage    Mo · Mi · Fr         ›
Reihenfolge                    Sortieren
1  Oberkörper A       5 Übungen        ›
2  Beine              4 Übungen        ›
+ Einheit hinzufügen

Diese Woche       Mo OA · Mi BE · Fr OA
Nächste Woche     Mo BE · Mi OA · Fr BE
         [Änderungen prüfen]
```

1. **Plan** — „Leer beginnen“ oder „Vorlage kopieren“. Name direkt editierbar, Menü mit Umbenennen, Archivieren und Wiederherstellen. „Einheit hinzufügen“ bietet „Neue Einheit“, „Vorhandene erneut einplanen“ und „Unabhängige Kopie erstellen“. Bei A–B–A–C auf Mo/Di/Do/Fr steht vor dem Bearbeiten von A „Du änderst Montag und Donnerstag.“ Mit „Nur Donnerstag separat bearbeiten“ wird eine unabhängige Kopie mit eigenem Kürzel angelegt. „Nur diesen Platz entfernen“ und „Einheit aus dem Plan entfernen“ zeigen die betroffenen Termine vorab.
2. **Einheit** — Frei benennen, Übungen suchen, nach Geräten filtern und gesammelt hinzufügen. Fehlender Treffer führt zu „Eigene Übung anlegen“ mit Name, Hauptmuskel, Gewichtsart, Schritt und ggf. je Seite. Zurück zur Auswahl mit markierter Übung. Einheiten und Übungen per Griff oder „Nach oben / unten“ sortieren. Entfernen mit „Rückgängig“.
3. **Übung** — Bestehendes Sheet für Sätze, Wiederholungen von/bis und Pause. „Ersetzen“ gilt für diesen Platz. Unter „Weitere Optionen“ Alternativen sortieren, Aufwärmsätze automatisch oder aus, „Supersatz mit …“ samt Partner und Pause nach dem Paar. Paar zusammen verschieben, vor Entfernen „Paar lösen“ anbieten. Geräteschritt und bevorzugte Geräte als persönliche Einstellungen klar kennzeichnen. Im Training „Nur heute“ oder „Ab nächstem Training im Plan“, erledigte Sätze erhalten.
4. **Prüfen** — Lokaler Entwurf mit Rückgängig bis zur Übernahme. „Mindestens eine Übung hinzufügen“ oder „Höchstwert muss mindestens 8 sein“ am Feld mit Sprung zur Korrektur. Leere Entwürfe behalten. Aktivierung erst mit gültiger Folge, Tag, Übungen, Werten und Paaren. Änderungen, Konflikte und nächste Einheit vor „Änderungen übernehmen“ zeigen. Fehlende Muskelabdeckung als Hinweis. „Woche planen“ verändert nur diese Woche. Ist kein Tag frei, bleibt der Termin offen.
5. **Abschluss** — Beispiel für einen Teilabschluss nach TRAIN-001 bei A–B–A–C an Position 1. „3 von 5 Übungen abgeschlossen. Deine Sätze werden gespeichert.“ Wahl zwischen „Offen lassen · Weiter mit A“ und „Als erledigt zählen · Weiter mit B“, dann „Speichern“. Ohne gültigen Satz kein Fortschritt. Bei vollständigem Training wie bisher direkt abschließen. Wochenziel auf Home und in der Zusammenfassung identisch, beispielsweise 2/2. Serie separat ausweisen.

### Namen und kleine Displays

| Stelle | Regel |
|---|---|
| Editor und Auswahl | Volle Namen zulassen, auch doppelte und solche mit „·“. Eindeutige, änderbare Kürzel pro Plan vorschlagen, z. B. Push → PU, Beine → BE, Oberkörper A → OA, Brust, Schulter & Trizeps → BS, Mein Montagstraining → MM. Zweimal Push → P1/P2 mit erster Übung und Position. Wiederholtes A behält sein Kürzel. Bei Umbenennung Kürzel behalten, Kollision mit freier Alternative lösen. |
| Wochenleiste und Planer | Wochentag, Datum, darunter Kürzel wie im Lab. Tippen öffnet die Tagesliste mit vollem Namen, erster Übung und Status. Bei Platzmangel eine gemeinsame Schaltfläche „Woche planen“ und große Tageszeilen im Sheet. Freie Pläne ohne automatische Torso/Limbs-Farbe oder Balance. |
| Home und aktives Workout | Home maximal zwei Titelzeilen, „Wechseln“ bei Bedarf darunter. Aktiv eine Zeile mit Kürzel und gekürztem Namen. Antippen zeigt überall den vollständigen Namen mit Umbruch auch in langen Wörtern. Modus, Timer und „Beenden“ behalten Platz. |
| Historie, Zusammenfassung und Statistik | Beim Start gesicherten Namen und Plan anzeigen, alten Gesamttitel ungeteilt lassen. Keine Trennung an „·“. Filter „Alle Einheiten“ und Auswahl nach Plan und stabiler Einheit statt festem `torso_a`. Planübergreifende Übungshistorie erhalten. Ohne passende Referenz nur eigene Entwicklung zeigen. |
| Lab V3 | Dieselben Kürzel, Leerzustände, gleichnamige Einheiten und lange Titel in der Vorschau. Persönliche Ausschlüsse wie Reverse Butterfly explizit simulieren. |

### Profil, Bestand und Gestaltung

- **Drei Tabs behalten.** Training/Aktiv bleibt der kürzeste Weg zum Workout, Verlauf bündelt Ergebnisse. „Plan & Daten“ zeigt zuerst den aktiven Plan mit „Bearbeiten“, dann „Meine Pläne“, „Profil & Ziele“, „Einstellungen“ und „Backup“. „Plan neu abstimmen“ öffnet die prüfbare Zusammenfassung mit gespeicherten Werten und fragt fehlende Angaben erneut ab. Änderungen als Entwurf vergleichen. Ein vierter Tab lohnt sich erst für einen regelmäßig eigenständig genutzten Bereich.
- **Bestand schützen** gemäß [ARCH-003](ARCHITECTURE_NUTRITION_IOS.md#arch-003-lokales-profil-und-persönliche-pläne). Vor Begrüßung lokalen Bestand prüfen, auch ohne Logs. Laufendes Workout zuerst mit Timer, Satzstand und 0 kg fortsetzen. Sonst direkt zur gewohnten Startseite. Reihenfolge, Wochenwahl, eigene Übungen, Geräte, Messwerte und Historie erhalten. „Plan neu abstimmen“ bleibt freiwillig. Änderungen greifen ab nächstem Start, vorgemerkten Planwechsel nach Abschluss nochmals bestätigen. Bei Übernahmefehler „Daten konnten nicht geladen werden · Erneut versuchen“, kein automatischer Reset.
- **Wiederherstellung** — „Standard als neuen Plan anlegen“ zeigt „Mein Plan bleibt erhalten“ und aktiviert erst nach Wahl. Import separat mit Quelle, Datum, Zielprofil, Plan- und Trainingsanzahl vorher/nachher, „Vorher sichern“ und „Lokale Profildaten ersetzen“. Ungültige Dateien vorab ablehnen. Bei aktivem Training Import zurückstellen.
- **Gestaltung** — OLED `base`, `apple-surface`, flache Zeilen, Systemschrift 34/22/15 px, Eingaben ab 16 px. Eine primäre Aktion unten mit 54 px Höhe, `pt-safe` und `pb-safe`, genug Abstand zu Tastatur, Tabs und Timer. Auf iPhone 16 Pro und schmaler ab 320 px bei großer Schrift Zeilen stapeln. Ziele mindestens 44 px, Auswahl mit Text und Haken, vollständige Sprachausgabe für Datum, Einheit und Status. Portal-Sheets mit Fokusführung und Rückkehr zum Auslöser. Auswahl sofort bestätigen, Sheets mit `--apple-spring`, bei Reduced Motion direkt wechseln.
- **Material offen** — Lokal bereits Marmor auf Übersichten und ruhiger Blur im Workout (UI-003). Lab V3 nutzt Antikglas mit 2 px, 81 % Dimmung, Verzerrung 32 und 55 % Marmorhelligkeit. UI-001 bleibt Studie. Die Abläufe müssen auch auf einfarbigen Flächen lesbar sein. Hinweise nach UI-002 zurückhaltend formulieren.

### Priorität und offene Entscheidungen

| Reihenfolge | Nutzerwert und Bedienung | Komplexität / Aufwand |
|---|---|---|
| V1 zuerst · Bestand, Backup, aktive Session | Sehr hoch. Ohne Einrichtung weitertrainieren, Wiederherstellung vorab prüfen | hoch / hoch |
| V1 · Planverwaltung, freie Folge, Namen und Editor einschließlich einfacher Paare | Hoch. Kurze Standardbearbeitung, Details auf Wunsch. Verknüpfungen erfordern klare Vorschau | hoch / hoch |
| V1 · Drei Tabs, lokales Profil und Vorlagenwahl | Hoch. Gewohnte Wege, direkter Start, Profil etwas weniger sichtbar | gering / mittel |
| V1 · Geführte Wahl für geprüfte Kombinationen | Hoch für Einsteiger. Drei Angaben und korrigierbare Vorschau | mittel / mittel je Vorlage |
| Später · Einzelne Aufwärmsätze mit Last und Wiederholungen, größere Gruppen, mehrere Termine täglich, lernende Dauer | Mehr Kontrolle für erfahrene Nutzer, zusätzliche Eingaben nur bei Bedarf | hoch / hoch |

- **Main** — Variante A und mehrere lokale Pläne mit Archiv ab V1? Gilt 2/2 auch für die Serie neuer Pläne, während die bisherige Standardserie erhalten bleibt?
- **Training Engine** — Kann die Vorschau bei A–B–A–C für beide Teilabschlussoptionen die richtige nächste Position zeigen, auch nach Verschieben? Stimmen Zeitspanne und Satzanzahl in jedem Modus mit dem Start überein?
- **Architecture** — Wie lassen sich Neuinstallation, Altbestand ohne Logs und pausierter Entwurf eindeutig unterscheiden? Bleiben bei Planänderung während eines Timers Abschluss und Historie dem ursprünglichen Plan zugeordnet?
- **Sports Science** — Welche Kombinationen aus Tagen, Zeit, Geräten und Erfahrung sind für V1 geprüft? Welche Übungen dürfen bei Ausschlüssen ersetzt werden und wann muss die Empfehlung entfallen?

## UI-005 Visuelles Konzept für Planwahl und Editor

- **Status** — VORSCHLAG zur freigegebenen Strategie [MAIN-001](MAIN_STRATEGY.md#main-001-persönlicher-trainingsplan-und-einstieg). Gestaltung, Automatik und Umsetzung bleiben offen.
- **Beschreibung** — Drei Einstiege führen zur selben bearbeitbaren Vorschau. Die Folgeprüfung aktualisiert [UI-004](#ui-004-einstieg-und-persönliche-trainingspläne). Vier aktive Angaben, zwei Ziele, Empfehlungen nur für zwei oder drei verteilte Studiotage. Aesthetic Torso/Limbs bleibt direkt wählbar.
- **Begründung** — Im lokalen Stand `9c34351` samt uncommittierten Änderungen initialisiert `App` die Datenbank bereits vor dem V3-Lab. Home und Lab berechnen Zeiten unterschiedlich. Das Lab blendet Reverse Butterfly aus. Die Zusammenfassung zählt noch bis vier. Diese Annahmen würden den Entwurf verfälschen.
- **Vorteile** — Der Nutzer sieht früh, ob der Vorschlag passt, korrigiert einzelne Angaben und erkennt vor der Übernahme, was sich ändert.
- **Nachteile und Risiken** — Unbekannte Geräte bremsen den Einstieg. Zwei Wochen Vorschau kosten Platz, zeigen aber die Folgen verknüpfter Änderungen. Die Zeiten sind ungemessene Schätzungen.
- **Betroffene Bereiche** — Erster Start, Training/Aktiv, Verlauf, Plan & Daten, lokale Sicherung und künftige UX-Vorschau.
- **Empfehlung** — Willkommen mit „Plan finden“ als Hauptaktion. Die Beispielwoche als gleichrangige Einstiegsvariante kann wie eine Vorauswahl wirken. Deshalb die erste Woche erst mit den eigenen Angaben zeigen.
- **Benötigte Reviews** — Konkrete Fragen am Ende. Die Koordination bleibt bei Main.

### Weg zum ersten Training

| Station | Inhalt und Verhalten |
|---|---|
| Willkommen | „Wie möchtest du starten?“ mit „Plan finden“, „Vorlagen ansehen“ samt Aesthetic-Hinweis, „Eigenen Plan erstellen“ und „Backup laden“. „Später“ führt zur unverbindlichen Standardvorschau. |
| 1 · Deine Woche | Studio, Zuhause oder beides als erste Weiche der Ausstattung. Häufigkeit und Zeit je Einheit aktiv wählen. Tage optional. Bei fehlender Abdeckung früh Vorlagen oder freie Planung anbieten. Bei gemischten Orten klären, ob alle Plantermine im Studio möglich sind. |
| 2 · Bisheriges Training | Neu, nach Pause, regelmäßig oder unsicher ohne Vorauswahl. Nur „Allgemeine Kraft und Fitness“ als Ziel vorbelegen, änderbar zu „Muskelaufbau“. |
| 3 · Ausstattung | Nur benötigte Geräte des gesamten Zyklus nach Beinen, Oberkörper und Ergänzungen gruppieren. Einmal bestätigte Angaben wiederverwenden. Vor Abschluss offene Punkte und alle Antworten direkt bearbeitbar anzeigen. |
| Vorschau | Variante, Begründung, Zeitspanne, Tage, Muskeln, Geräte, Änderungen und aufklappbare Einheiten mit Sätzen, Wiederholungen und Pausen. „Anpassen“ öffnet den Editor. „Plan übernehmen“ führt zu Training. Erst „Training starten“ beginnt die Einheit. |

Drei Abschnitte mit festen Titeln, Folgefragen am betroffenen Eintrag. Zurück erhält Antworten und Fokus. „Später“ sichert lokal, „Fortsetzen“ führt zur ersten offenen Stelle. Nur betroffene Entscheidungen neu prüfen. Widersprüche neben der Auswahl lösen, auch Sonntag/Montag. Ohne feste Tage Terminfolge vorschlagen und bestätigen lassen.

### Geräte und fachliche Prüffälle

„Vorhanden“, „Fehlt“, „Unsicher“ und „Passt für mich nicht“ getrennt halten. Erkennungshilfe mit geprüfter Abbildung und Bewegungsbeschreibung. Ein Bewegungsausschluss sperrt alle passenden Varianten, eine unerwünschte Übung nur diese Ausführung. Präferenzen ordnen zulässige Alternativen. „Für mein Studio merken“ speichert nach Zustimmung genau einen Bestand. Bei Änderungen Konflikte in anderen Plänen anzeigen.

Nach [SCI-003](SPORTS_SCIENCE.md#sci-003-zwei-und-drei-studiotage-und-eignung-des-standards) und [TRAIN-004](TRAINING_ENGINE.md#train-004-technische-gegenprüfung-der-studiozyklen-aus-sci-003) jede Alternative samt Zubehör, Lastart und Schwerpunkt prüfen. Bei offener Pflichtangabe Entwurf behalten. Keine automatische Übernahme bei ungeklärtem Ersatz. Nach jedem Wechsel alle Einheiten gegen das Zeitbudget prüfen. „Basis verwenden“ bei zu knappem Aufbau ausdrücklich wählen. Platz 5 nur mit Zustimmung und nach fachlicher Klärung weglassen.

| Beispiel | Sichtbares Ergebnis im Normalmodus |
|---|---|
| Lea | Mo/Do, A/B Einstieg, 8 Sätze je Einheit, ca. 30–45 Min. Startgewicht offen. Nach vollständigem Durchlauf Verträglichkeit erfragen. |
| Sam | Di/Sa, A/B Aufbau, je 13, ca. 35–55 Min. Vor B1 „An der horizontalen Brustpresse liegt weniger Fokus auf der oberen Brust.“ Alternative bestätigen. A2 und B1 getrennt vergleichen. |
| Toni | B3 ohne Latzugmaschine oder passenden Kabelzug. „Ausstattung prüfen“ oder „Selbst weiterplanen“ mit markierter Lücke. |
| Bestand und Robin | Bestand direkt öffnen. Beim persönlichen Tausch in Torso B Kabelzug auf Gesichtshöhe und Seil prüfen. Robin wählt den Standard direkt und bestätigt Face Pulls an Platz 6. |
| Jo, Kim, Alex | Jo nach Pause dreimal liegender Beinbeuger, je 8 Sätze. Kim Basis je 10, So C → Di A, bei Ausfall Di C. Alex Aufbau je 11, Zusatz nur bei Übung 1. |

### Bearbeiten, wechseln, abschließen

- „Plan & Daten“ behält seinen Platz. Oben aktiver Plan und „Bearbeiten“, darunter Pläne mit Archiv, Erstellen, Vorlagen, Profil und Ziele, Ausstattung, Einstellungen und Backup. Ein reaktivierter Plan wird erst durch „Plan aktivieren“ zum aktiven Plan. Löschen nur im Archiv mit Vorschau der betroffenen Daten.
- Im Editor Namen direkt bearbeiten, Übungen in einer durchsuchbaren Liste sammeln, Werte im Sheet ändern. Alternativen, Aufwärmen und Supersatz unter „Weitere Optionen“. Paare gemeinsam verschieben, Sortierung auch per Tasten. Entwurf lokal sichern, Entfernen rückgängig machen, Fehler am Feld korrigieren.
- Nach [TRAIN-003](TRAINING_ENGINE.md#train-003-flexible-pläne-und-wiederholbare-einheiten) Tage und Reihenfolge separat zeigen. A/B an drei Tagen ergibt A–B–A, dann B–A–B. Bei A–B–A–C bearbeitet „Beide Einträge ändern“ auch das andere A. „Nur diesen Platz ändern“ legt eine unabhängige Kopie an. „Nur heute“ betrifft den einzelnen Termin. Zwei Wochen mit Datum und betroffenen Tagen vor Übernahme zeigen.
- Kürzel je Plan eindeutig vorschlagen und änderbar lassen. Gleiche Namen mit erster Übung und Kürzel unterscheiden. Volltext auch bei großer Schrift erreichbar halten. Historische Titel beim Start sichern. Identität und Vergleich bleiben unabhängig von Namen.
- Bestand nach [ARCH-003](ARCHITECTURE_NUTRITION_IOS.md#arch-003-lokales-profil-und-persönliche-pläne) vor Initialisierung erkennen, auch ohne Logs. Laufende Einheit samt Timer, Geräteeinstellungen und echten Nullwerten fortsetzen. Änderungen ab nächstem Start, Wechsel nach Abschluss bestätigen. Vor Import Quelle, Ziel und Umfang des Ersatzes zeigen. Während des Trainings zurückstellen.
- Vorschlag zu TRAIN-001 bei 5/8 Sätzen in A. „Offen lassen · Weiter mit A, 3 Sätze übrig“ oder „Als erledigt zählen · Danach B“. Beides speichert die fünf Sätze. Nur der konkrete Termin kann weiterzählen. 2/2 schließt den Wochenring, die bisherige Standardserie bleibt getrennt.

### Material, Bewegung und spätere Vorschau

Marmor am oberen Rand, ruhige Flächen für Inhalte, im Workout schlichter Blur. Systemschrift 34/22/16 px, 16 px Seitenrand, mindestens 44 px je Ziel, Hauptaktion 54 px über der Safe Area. Vorhandene Portal-Sheets, Zahlenfeld, Tabbar und Wochenring nutzen. Ergänzen um Gerätezeile mit Zuständen, Vorher/Nachher-Vergleich und Zweiwochenansicht. Vor/zurück 220/180 ms horizontal, Haken 120 ms, Vorschau 240 ms mit bestehender Federkurve. Eingabe sofort möglich. Bei reduzierter Bewegung direkte Zustandswechsel einschließlich Ring und Lab.

Separates UX-Labor vor dem normalen App-Start mit synthetischen Profilen, eigenem Speicher und Reset. Keine produktiven Datenzugriffe. Wirklich bedienbar sein müssen Auswahl, Korrektur, Entwurf, Vorschau, Tausch, Sortieren, Kopieren, Wochenfolge, Start und Teilabschluss. Backup, Zeitmodell, Fortschrittsberechnung und Timer zunächst simulieren. Auf dem iPhone prüfen, ob Nutzer Sams Schwerpunktwechsel, Tonis Lücke und die nächste Einheit vor dem Bestätigen erklären können.

- **Main** — Soll „Später“ eine unverbindliche Standardvorschau öffnen? Darf „Für mein Studio merken“ bestätigte Geräte profilweit speichern?
- **Sportwissenschaft** — Wann darf die fünfte Übung entfallen, wann endet der Zeitaufschlag zum Einstieg und welche Geräteabbildungen sind eindeutig?
- **Trainingslogik** — Stimmen Umfang, Zeit und nächste Position nach Ersatz, Moduswechsel und Teilabschluss auch beim zweiten A überein?
- **Technische Strategie** — Wie lässt sich nachweisen, dass beim Laborstart, Neuladen und Zurücksetzen keine produktive Datenbank geöffnet wird?

## UI-006 Premium-Redesign und UX-Audit

- **Status:** VORSCHLAG zu [MAIN-002](MAIN_STRATEGY.md#main-002-trainingsbereich-premium-ux-und-marktpositionierung).
- **Beschreibung:** Drei Material- und Layoutkonzepte, anschließend gemeinsame Interaktionsregeln für den Trainingsalltag, die Einrichtung und ein persönliches Fortschrittsdashboard.
- **Begründung:** Arbeitsstand `9c34351` einschließlich lokaler Änderungen und tatsächlich implementiertem `ux-lab/`. Haupt-App live auf 5173 (Home, Verlauf, Plan & Daten), Labor auf 5180 (Willkommen, Mo/Di/Do, Sam bis Home). Weitere Zustände statisch geprüft. Keine physische iPhone-Messung.
- **Vorteile:** Weniger Korrekturwege, bessere Lesbarkeit, eine wiedererkennbare Materialwelt und planunabhängige persönliche Gestaltung.
- **Nachteile und Risiken:** Ungeklärte Trainingsregeln, mehr Gerätevarianten und die Vergleichbarkeit historischer Daten begrenzen den Umfang. Glas kann auf kleinen Displays Kontrast und Performance beeinträchtigen. Begehrlichkeit ist eine zu prüfende Designhypothese.
- **Betroffene Bereiche:** UX-Labor V1.0, Home, Workout, Wochenplanung, Planeditor, Verlauf, Designsystem und langfristig native Apps.
- **Benötigte Reviews:** Fachfragen am Ende; Queue durch Main.
- **Empfehlung:** Monolith als erste gestalterische Richtung prüfen, Atelier und Prism als echte Alternativen vergleichen. Erst die täglichen Abläufe im isolierten Labor verbessern, dann Material, Dashboard und Begleiter separat zur Auswahl stellen.

### Befunde und kurzfristige UX-Verbesserungen

| Ist-Stand | Empfehlung |
|---|---|
| Labor `planning.ts:59` sperrt benachbarte Tage; Mo/Di/Do live bestätigt. | Alle Tage auswählbar. Bei Überschneidung konkrete Hinweise und passende, fachlich geprüfte Variante anbieten. Bis Freigabe ungeprüfte Empfehlung als Entwurf kennzeichnen; freie Wahl bleibt erreichbar. So/Mo und drei Folgetage testen. |
| Auswahlrahmen in `lab.css` 2 optische Konturen, kräftiges Blau; Hauptaktion reinweiß. | Neutrale gefüllte Auswahl mit Haken; blau auf Fokus, Status und Navigation begrenzen. Satinhellen Primärbutton mit dunkelgrauer Schrift bzw. dunklen Satinbutton mit Weiß testen. |
| Geräteprüfung zählt bestätigte Eingaben, noch ungeklärte Alternativen erscheinen erst nach Zusammenfassung; Haken kann „Fehlt“ überschreiben. | Explizite Zustände Vorhanden/Fehlt/Unsicher; Ausschluss separat. Pro Gerät eine Zeile, Detail bei Bedarf. Sammelbestätigung nur für offene, bekannte Geräte. Nach „Weiter“ unmittelbar Ersatz prüfen, dann Ergebnis mit kompakt änderbaren Angaben. |
| Geräte/Übungen hauptsächlich aus der jeweiligen Studiovorlage; freier Editor kann nur katalogisierte Übungen und eine wiederholte Einheit anlegen. | Ausstattung profilweit: Maschinen, Kabel einschließlich Zubehör, Kurzhantel, Lang-/SZ-Hantel, Rack, Bank, Bänder, Körpergewicht. Eigene Station und Übung aus Suche heraus anlegen. Messart, Lastkonvention, Seite, Muskeln/Bewegung (unbekannt zulassen); Setups optional. Heimempfehlungen erst nach fachlicher Vorlagenprüfung. |
| `Plans.tsx:201` zeigt Reverse-Butterfly-Aktion in jeder Standardvorschau. | Standard neutral; kontextbezogener Tausch in Übungszeile oder bei persönlichem Ausschluss. Robin bestätigt Face Pulls erst mit geeigneter Station/Seil. |
| `Home.tsx:12,55` erste Einheit fest, alle Übungen, Ring 0, kein Wochenplaner/Modus. Haupt-App hat funktionale Woche, drei Übungen und schnellen Start. | Labor an diese Stärken angleichen. Drei Übungen, „Weitere N Übungen“, Modus mit tatsächlicher Vorschau; „Verschieben“ und „Woche planen“ neben der nächsten Einheit. Nächste offene Position, Datum und persönliches Ziel aus Szenario. StartSheet derzeit lediglich Vorschau. |
| Haupt-App: Home wiederholt Datum, Status, Trainingsname und Soll; „35-Min Express“ pauschal. Plan & Daten führt alle Übungen und Backup zugleich. | Ein Status über Hero, kompakte Woche mit Datum und Kürzel. Dauer als Spanne, Modus ohne Garantie. Plan & Daten mit aktivem Plan oben, Meine Pläne, Vorlagen, Ausstattung, Profil, Einstellungen, Backup. Editor gemäß UI-005 und TRAIN-003. |
| Verlauf zeigt 80-kg-Referenz, feste Bucket-Ziele und Muskelatlas vor persönlicher Leistung. | Persönlichen Trend, Zielerfüllung und Primärsätze priorisieren. SCI-004 beachten; fehlende Referenzen offen lassen. |
| Aktives Workout bietet bereits Gerätesetup, vorige Werte, Aufwärmen, Zahlenfeld und Timer. Tausch schreibt Sätze neu; Abschluss und Modus-Soll benötigen TRAIN-001/004. | Diese Arbeitsoberfläche weiterverwenden. Vorbelegte RIR als Vorschlag markieren, unbekannte Last als offen, absolvierte Sätze bei Tausch behalten. Timer und Abschluss priorisieren. |
| V3 ist Materiallabor mit Antikglas, Levelregler und global ausgeblendeter Reverse Butterfly. Haupt-App nutzt bereits Marmor und verschiedene Blur-Kontexte; UX-Labor nutzt eine vorberechnete Textur. | V3 für Materialtests erhalten, persönliche Ausschlüsse über Beispieldaten simulieren. Statisches Texturbild und ruhige, deckende Eingabeflächen als Ausgangspunkt für das UX-Labor nutzen. |

Verkürzter Ablauf: Willkommen → Woche/Ort/Zeit → Praxis/Ziel → benötigte Ausstattung → ggf. Ersatz → Planvorschau mit änderbaren Angaben → Plan übernehmen → Home → Start. Ausstattung und manuelle Planung unabhängig vom Funktionsumfang der Automatik. Bei geeignetem Ersatz ursprüngliche und neue Übung, Schwerpunkte, Lastreferenz, Satzvorgabe und Geltung („Nur heute“/„Im Plan“) anzeigen. Keine ungeprüfte Gleichwertigkeit. Bei Toni fehlt B3 weiterhin; bezogen auf die geprüfte Vorlage erklären.

### Material und Motion

| Richtung | Gestaltungsachse | Abwägung |
|---|---|---|
| Monolith | Polierter Graphit, gezielte feine mineralische Adern, klare kräftige Systemtypografie, eine dominante Trainingseinheit, flache Listen | Wiedererkennbarkeit aus bestehendem Material; gut lesbar, Gefahr monotone schwarze Karten |
| Atelier | Redaktionelles Layout, dunkler warmer Stein, großzügiger Titel und offene Zeilen, cremefarbene Typografie | Mode-/Objektcharakter; mehr Platz für Titel, Kontrast sorgfältig prüfen |
| Prism | Optischer Glaskörper als einzelnes Hero-Objekt, ruhige inky Flächen, freistehende Glasnavigation | Größte visuelle Differenzierung, höherer Aufwand und Risiko auf Safari |

Palette als erste Entwurfswerte: Graphit (#101115, #24262D, #C5C9D2), Beige auf dunklem Taupe (#191512, #302820, #DFCCB3), Rosé auf dunklem Auberginegrau (#1B1418, #34272E, #D9B6C5). Hintergrund und Oberflächen als Theme-Tokens, Metalladern als unabhängige Level-Tokens, Statusfarben semantisch fest. OLED-Schwarz im Workout. Lesbare Schrift auf realer Glasfläche prüfen, normale Texte mindestens 4,5:1 als Ziel; Eingaben 16 px+, Ziele 44 px+, große Schrift, Safe Areas, lokalisierte Beschriftungen. Glasnavigation/Sheets gezielt einsetzen; inhaltliche Flächen ruhiger. [Apple Materials](https://developer.apple.com/design/human-interface-guidelines/materials).

Motion-Review nach apple-design, emil-design-eng, animate, review-animations, gestures und prototype (konzeptionell): `transition-all` in BottomTabBar/ActiveWorkoutView begrenzen; TactileNumber bei häufigem Tippen direkt aktualisieren; Ripple 480 ms, Sweep 520 ms und Pop 270 ms bei Satzabschluss durch einen klaren Zustandswechsel kürzen. Ring und Volumen-/Kraftbalken (620–680/700 ms, Breite/Position) gezielt auf Änderung animieren, keine Wiederholung beim Tabwechsel, Reduced Motion auch bei Inline-Transitions. Lab-Schrittbalken `width` und gemountete Keyframes durch konkrete, unterbrechbare Eigenschaften ersetzen. `ModalSheet` hat Griff, aber keinen Drag; später Sheet mit direktem 1:1-Tracking und richtungs-/geschwindigkeitsabhängiger Rückführung, Klickalternative und Fokusführung prüfen. Bestehende Portals und Easing-Token erhalten. Druckfeedback 100–160 ms, Schritte/Listen 180–240 ms, Sheet 320 ms mit `--apple-spring`; nach Loslassen ggf. Spring mit bounce 0 bzw. 0.2 bei Flick. Keine laufenden Textur- oder Blur-Animationen. Haptik später nativer Auswahl-/Snap-/Erfolgstakt, optional und systemkonform; Zahlenrad ohne dekorative Bewegung. Motion-Verdikt: vor Premium-Abnahme überarbeiten, physischer Test offen.

### Dashboard, Level und Begleiter

Auf Grundlage [SCI-004](SPORTS_SCIENCE.md#sci-004-flexible-trainingsplanung-übungskatalog-markt-und-faire-fortschrittsbewertung) und Marktbeobachtung: Hevy (Historie, Muskelverteilung, Teilen), Strong (zügiges Logging), Fitbod (Geräte/Präferenzen), Alpha Progression und MacroFactor (konkrete Empfehlungen und Vergleichbarkeit). Produktmerkmale sind keine Wirkungsnachweise. Dashboard: Zeitraum 7/28/90 Tage; historisch bestätigtes persönliches Soll, 2/2 oder 3/3 gleichwertig; Ruhewoche neutral. Vergleichbare Last/Wdh. je Übung mit Zeitachse und Rohwerten, bei fehlenden Daten Ausgangspunkt/„Noch wenige Daten“; e1RM nur geeignete Sätze als Schätzung. Muskelkarte mit Primärarbeitssätzen, neutralem Nullzustand und optionalem Plansoll. PRs mit vergleichbarer Technik, Lastart, Geräteinstanz. Körperwerte freiwillig und kompakt. Kein universeller Kraftscore aus der 80-kg-Referenz.

Levelmaterial über persönliche Meilensteine als Vorschlag, unabhängig von absoluter Kraft und Geschlecht; SCI-004 testet 4/12/24/52 kumulativ erfüllte Wochen als Hypothese. Kein Downgrade, keine Extrapunkte fürs Übertrainieren. Optionaler Begleiter: mineralisches rundes Wesen, stilisierter Fuchs oder geometrischer Roboter. Frei wählen oder ausblenden. 36–44 px neben Wochenring, größer im Dashboard (ca. 96–120 px), kein Begleiter im aktiven Training. Entwicklung durch Material/Gravur/Accessoire bei gleicher Körperform, einmaliges kurzes Feedback bei Meilenstein, neutral bei Pause. Finch als Referenz für freiwillige Personalisierung; geringe allgemeine Gamification-Effekte belegen keine Bindung im Krafttraining ([Meta-Analyse](https://pubmed.ncbi.nlm.nih.gov/39764571/)). Teilbare Wochen-/PR-Karten mit Material und freiwillig eingeblendeten Daten, keine öffentliche Rangliste erforderlich. Wiedererkennung, Teilrate und subjektive Qualität mit unterschiedlichen Zielgruppen prüfen.

### Reihenfolge und Reviews

1. Labor zuerst: Tage, Auswahl, Kontext-Ersatz, Home-Parität und Startvorschau, Rücknavigation; Szenarien Lea, Sam, Toni, Kim, Bestand, Mo/Di/Do, Mo/Di/Mi, Sa/So. Keine echte Datenmigration im Labor.
2. Editor und Workout-Vorschau vertiefen: freie Folge, Mehrfachpläne, eigene Übungen, Undo, Modus und Teilabschluss. Bestandsschutz und konsistente Historie vor Produktübernahme.
3. Drei statische Richtungen, später isolierte Variantenwahl; reale Geräte, Kontrast/Schrift und schnelle Wiederholung testen. Danach Dashboard, Level, Themes und Begleiter einzeln entscheiden.

- Main: Kalenderempfehlungsgrenze und freiwillige kosmetische Auszeichnungen freigeben? Welche Richtung zuerst vergleichen?
- Trainingslogik: Welche Vorschau für Mo/Di/Mi, Verschiebekonflikt und Ersatz nach absolvierten Sätzen ist fachlich korrekt? Wie stimmen Modus-Soll und Zeit beim Start überein?
- Sports Science: SCI-004-Kandidaten für Heimvarianten, Ersatz und persönliche Meilensteine gegenprüfen; verständliche Erklärung bei fehlendem Vergleich.
- Architektur: Getrennte Theme-, Level- und Statustokens, Sprachwahl mit Systemvorgabe, stabile Geräte-/Übungsidentität und Haptik je Plattform klären. Neue Abhängigkeiten erst bei konkretem Bedarf prüfen.

## UI-007 UX-Labor V1.0.1
- **Status:** UMGESETZT im isolierten Labor zu [MAIN-002](MAIN_STRATEGY.md#main-002-trainingsbereich-premium-ux-und-marktpositionierung) und UI-006. Praktische Abnahme offen.
- **Beschreibung:** Monolith mit Graphit und Mint als Einstieg. Atelier und Prism lassen sich am selben Beispiel vergleichen. Graphit, Blau, Beige und Rosé sind je Design im Tab wählbar. Auswahl über Füllung und Markierung. Semantische Farbrollen und zentralisierte deutsche Texte als Grundlage für Übersetzungen.
- **Begründung:** Hintergrund, Auswahl und Handlungsfarbe erfüllen getrennte Aufgaben. Der nächste Trainingsstart bleibt auch bei persönlicher Farbwahl klar erkennbar.
- **Vorteile:** Alle Wochentage mit Erholungshinweisen, mehr Ausstattung einschließlich Heimtraining, eigene Übungsentwürfe und direkter Ersatzschritt mit geprüften Alternativen. Reverse Butterfly nur kontextbezogen anpassen. Home zeigt Wochenziel, nächste Einheit, drei Übungen plus Restzahl, Modus und Verschiebung mit Vorschau und Rückgängig.
- **Nachteile und Risiken:** Ungeprüfte Kombinationen bleiben manuelle Entwürfe. Fehlender geprüfter Ersatz bleibt offen. Start, Abschluss und Kalender sind Simulationen. Keine produktiven Trainingsdaten.
- **Betroffene Bereiche:** `ux-lab/` mit eigenem Sitzungsspeicher. 67 Tests und beide Builds erfolgreich. Chromium bei 320, 375, 390, 402 und 430 px, zusätzlich größere Schrift und reduzierte Bewegung geprüft. Im getesteten Ablauf keine externen Anfragen, Datenbankzugriffe oder Service-Worker-Registrierungen.
- **Benötigte Reviews:** Nutzer prüft am iPhone, ob der Start in allen vier Farbwelten sofort auffällt und die Folgen einer Verschiebung vor der Bestätigung verständlich sind.
- **Empfehlung:** Monolith als Ausgangspunkt beibehalten. Für eine spätere Begleiterauswahl Stein/Kugel und Fuchs aus der ursprünglichen Illustration unverändert als Vorlage verwenden. Animationen separat beurteilen.

**Motion-Review** · Für das Labor geeignet. Haptik und Verhalten auf iOS bleiben offen.

| Vorher | Jetzt | Grund |
|---|---|---|
| Schrittbalken animiert die Breite | `styles/motion.css:10` skaliert 180 ms | Keine Layoutänderung pro Frame |
| Einheitlicher Einstieg | `styles/motion.css:15` vorwärts 220 ms, zurück 180 ms, Sheet 320 ms | Richtung und Ebene erkennbar |
| Bewegte Übergänge | `styles/motion.css:71` bei reduzierter Bewegung nur kurzes Einblenden der Seite, Tastatur ohne Animation | Schnelle Bedienung ohne räumliche Bewegung |

**Nachtrag – Farbwelten und Akzente:** Akzentrollen folgen jetzt der Steinfarbe, auch in Sheets und im Designvergleich. Graphit/Mint (#8DE1D6), Blau/Eisblau (#B8E5F2), Beige/Champagner (#E8CAA2), Rosé/Altrosa (#E7B6C8). Startbutton, Links, Auswahl und Kalender verwenden die abgestimmte Palette; Erfolgs- und Warnfarben behalten ihre semantische Rolle. Alle vier Varianten bei 402 px sowie Sheets und Vergleich in Chromium geprüft. 67 Tests und beide Builds bestanden.

## UI-008 Farbwelten im Onboarding und in den Einstellungen
- **Status:** VORSCHLAG zu MAIN-002 / UI-007.
- **Beschreibung:** Nach der Planübernahme, unmittelbar vor dem erstmaligen Home, optionales „Dein Look“-Sheet mit den vier bestehenden Farb-Vorschaukarten. Graphit vorausgewählt, direkte Live-Vorschau einschließlich Akzenten, ein Weiter-Button. Später dieselbe Auswahl unter Einstellungen → Erscheinungsbild; für bestehende Nutzer bei Einführung einmalig sichtbar machen.
- **Begründung:** Entdeckbarkeit der Personalisierung und ein persönlicher Einstieg bei geringer zusätzlicher Interaktion.
- **Vorteile:** Vorschau zeigt tatsächlichen Look; jederzeit änderbar.
- **Nachteile und Risiken:** Ein zusätzlicher Onboarding-Schritt; daher überspringbar und ohne Pflichtentscheidung. Keine Theme-abhängige Statussemantik.
- **Betroffene Bereiche:** Onboarding, Einstellungen, Farbrollen und spätere Profilpersistenz.
- **Benötigte Reviews:** Nutzer entscheidet über Platzierung nach Planübernahme. Vor Produktübernahme Architecture zur Profilpersistenz.
- **Empfehlung:** Monolith-Home vor Dashboard-Konzeption in einem unabhängigen Review prüfen, insbesondere Start/Weitertrainieren, Ruhetage, Verschiebungen, Wochenwechsel, Schriftvergrößerung und alle vier Farbwelten. Danach Dashboard auf den freigegebenen visuellen Grundlagen konzipieren.

## UI-009 Abschlussreview der Trainingsstartseite

- **Status:** IN REVIEW · [MAIN-002](MAIN_STRATEGY.md#main-002-trainingsbereich-premium-ux-und-marktpositionierung) · UI-006 bis UI-008
- **Beschreibung:** UX-Labor 1.0.1, Arbeitsstand auf `9c34351` mit lokalen Änderungen. Chromium auf 320–430 px, große Schrift bis 200 % über Root-Schriftgröße, Tastatur, reduzierte Bewegung, erhöhter Kontrast und Desktopvergleich. Lokale Testtage ab 21.12.2026 simuliert.
- **Begründung:** Wochenziel, nächste Einheit und Modus müssen in Planvorschau, Home, Start und späterem Dashboard dieselbe Bedeutung haben.
- **Vorteile:** Monolith beibehalten. Ruhige Steinstruktur, lesbare dunkle Karten, rechtsbündige Satzwerte und drei Übungen mit Restzahl tragen die Hierarchie. Modusvorschau, Mo/Di/Do als Entwurf, Ersatz bei Jo, offene Lücke bei Toni, freie Zeitübung und Rückgängig funktionieren im geprüften Ablauf.
- **Nachteile und Risiken:** Start endet bei Übung 1. Fortsetzen, echtes Logging, VoiceOver und Einhandbedienung auf einem physischen iPhone bleiben offen.
- **Betroffene Bereiche:** `ux-lab/`, gemeinsamer Wochenring und Dialog. Pfade unten relativ zum Labor, außer `src/`.
- **Benötigte Reviews:** Training Engine prüft mit TRAIN-005, welchen Platz ein Übertrag belegt und wie eine angebrochene erste Woche zählt. Main und Nutzer entscheiden über die Farbwahl in der Planvorschau.
- **Empfehlung:** Dashboard-Entwürfe beginnen. Home erst nach den notwendigen Korrekturen abnehmen. Bis zur Klärung der Zählweise Wochenwerte im Dashboard nur als Beispiele verwenden.

| Vorher | Nachher | Warum |
|---|---|---|
| **Nötig** · Bestand, Fr 25.12. auf Mo 28.12. verschoben. Fünf Termine Mo–Fr. Fünf Haken, Ring 4/4, zugänglicher Name 5/4 (`state/calendar.ts:54`, `screens/Home.tsx:87`, `src/components/ui/ActivityRing.tsx:71`). | Übertrag belegt einen regulären Platz. Vor Bestätigung beide Wochen mit Soll und Belegung zeigen. Zusatzeinheit nur bewusst wählen und separat ausweisen. | Der bestehende Test `tests/calendar.test.ts` prüft nach dem ersten Abschluss. Auch die gesamte Folgewoche prüfen. |
| **Nötig** · Lea startet Di. Vorschau Do B, danach Home Do A (`screens/Plans.tsx:65`, `screens/Home.tsx:47`). Am Ruhetag öffnet „Training starten“ den Zukunftstermin. | Erste konkrete Termine durchgängig aus derselben Folge anzeigen. „Heute Ruhetag · Donnerstag Ganzkörper A“ mit „Einheit ansehen“ und „Heute vorziehen“. | Vermeidet überraschende Wechsel von Einheit und simuliertem Datum. |
| **Nötig** · Mo „Wenig Schlaf“, dann nur Fr auf Sa ändern. Dieselbe Einheit springt von 11 auf 16 Sätze (`PreviewApp.tsx:93`, `screens/Home.tsx:258`). Bei 3/4 gewählten Tagen zeigt die Liste alte Termine (`:299`). | Modus an die offene Einheit binden. Bis zur vollständigen Wahl alte Liste ausblenden oder als bisherigen Plan kennzeichnen. | Der Start muss der letzten bewussten Auswahl entsprechen. |
| **Nötig** · Mo mit Erholungshinweis bei 390 × 844. Mit „Wenig Schlaf“ wandert der Start von y 779 auf 825, nur 19 von 54 px sichtbar. Auch ausgeblendet belegt die Laborleiste Platz (`styles/lab.css:62`, `screens/Home.tsx:201`). | Leeren Kopfbereich auflösen. Moduswirkung bei Satzsumme und Dauer zeigen. Bei Platzmangel denselben Startbutton am unteren sicheren Rand halten, Scrollraum reservieren. | Beim Moduswechsel bleibt das Ziel erreichbar. |
| **Nötig** · Bei 320 px und 200 % überlappen Tageskürzel. Bei 375 px und 160 % bricht „Express“ im Wort. Helle Fokuslinie innen auf hellem Startbutton (`styles/lab.css:27,419,685`). | Kompakte Terminliste mit ausgeschriebenen Einheiten und gestapelte Modi bei Platzmangel. Zweifarbiger Außenfokus. | Kontrast der Beschriftung an den Verlaufsstopps mindestens 7,81 zu 1, Fokus dort nur 1,09–1,98 zu 1. |
| **Empfohlen** · Blau auf dem Dokument färbt auch die beige Vergleichsspalte mit (`styles/materials.css:290`). | Licht nur auf die direkt zugehörige blaue Fläche begrenzen. | Dieselbe Richtung soll bei jedem Einstieg gleich aussehen. |
| **Empfohlen** · Sheet kommt in 320 ms, verschwindet sofort. Griff ohne Ziehfunktion (`styles/motion.css:44`, `PreviewApp.tsx:253`, `src/components/ui/ModalSheet.tsx:40`). | Griff bis zur echten Geste ausblenden. Bei Touch aus aktueller Position in 200 ms nach unten schließen. Tastatur und reduzierte Bewegung direkt lassen. | Ein- und Ausgang bleiben nachvollziehbar, auch bei frühem Schließen. |

**Motion-Urteil · Block für die finale Abnahme.** Der abrupte Abbruch beim Schließen und der Sprung des Startziels stören den Ablauf. Druckfeedback mit 160/100 ms, gerätespezifisches Hover und Fokus-Rückgabe beibehalten. Tastatur und reduzierte Bewegung öffneten das Wochenblatt im Test ohne Bewegung. Optional den sehr hellen Eisblau-Verlauf etwas abdunkeln.

**Farbwahl als Alternative zu UI-008.** Beim Willkommen konkurriert die Wahl mit „Plan finden“. Ein automatisches Blatt nach der Planübernahme verzögert den ersten Start. Empfehlung für alle Planwege unmittelbar vor „Plan übernehmen“ eine Zeile „Dein Look · Graphit“ mit vier Steinminiaturen. Antippen öffnet die bestehenden 2 × 2 Karten mit Namen, Haken und sichtbarer Vorschau von Kopf, Kalender und Startbutton. Zum Vergleichen bleibt die Auswahl offen. „Übernehmen“ speichert, Abbrechen stellt den vorherigen Look wieder her. Ohne Interaktion direkt zum Training. Später dieselbe Auswahl unter Einstellungen → Erscheinungsbild, pro Profil und unabhängig von Status- und Leveltönen. Im Labor schließt jeder Tipp sofort und speichert im Tab (`PreviewApp.tsx:137`, `state/storage.ts:130`).

## UI-010 Trainingsstart und Farbwahl im Labor
- **Status:** UMGESETZT · [MAIN-002](MAIN_STRATEGY.md#main-002-trainingsbereich-premium-ux-und-marktpositionierung) · UI-009 · 23.12.2026
- **Beschreibung:** Planvorschau und Home zeigen dieselbe Terminfolge. An Ruhetagen sind Ansehen und Vorziehen getrennt. Der Modus bleibt bis zum Abschluss der offenen Einheit erhalten. „Dein Look“ vor der Planübernahme und Einstellungen → Erscheinungsbild bieten vier Vorschauen mit Übernehmen und Abbrechen je Testprofil und Stil im Tab.
- **Begründung:** Der Übertrag belegt im Labor den ersten noch verfügbaren Platz ab dem Zieldatum. Vor der Bestätigung sind beide Wochen sichtbar. Die Startwoche zeigt die verbleibenden Termine bei unverändertem Ziel. Bewusst simulierte Zusatztrainings zählen separat.
- **Vorteile:** Der Start bleibt oberhalb der gemessenen Navigation. Große Schrift wechselt zu Terminliste und gestapelten Modi. Zweifarbiger Fokus, ruhigeres Eisblau und getrennte Lichtflächen. Dialoge schließen bei Berührung in 200 ms, per Tastatur und mit reduzierter Bewegung direkt.
- **Nachteile und Risiken:** Simulation bis Übung 1, keine echten Trainingsdaten. Bei 320 px und 200 % Schrift brechen die Tabnamen im separaten Overlay im Wort um. iPhone und VoiceOver offen. Der Labor-Build meldet 765 kB für das Three.js-Modul.
- **Betroffene Bereiche:** Nur `ux-lab/`. 73 Tests und beide Builds erfolgreich. Chromium mit 320–430 px, bis 200 % Schrift, simulierten sicheren Rändern, Tastatur und reduzierter Bewegung. Fr 25.12. → Mo 28.12. bis zum vierten Abschluss geprüft. Ring und zugänglicher Name zeigen 4/4.
- **Benötigte Reviews:** Main und Training Engine vor Produktübernahme prüfen, ob der Übertrag einen regulären Platz ersetzt und das Ziel der ersten Teilwoche unverändert bleibt.
- **Empfehlung:** Neues Dashboard, Maskottchen und Overlay separat nach Freigabe prüfen. Die vom Nutzer vermisste Muskelgruppenansicht mit dem bisherigen Stand vergleichen. Sports Science soll klären, welche Belastung je Muskelgruppe die vorhandenen Daten belegen. Nutzerbedarf und Zahlungsbereitschaft getrennt prüfen.

## UI-011 Dashboard und Muskelatlas
- **Status:** IN REVIEW · [MAIN-002](MAIN_STRATEGY.md#main-002-trainingsbereich-premium-ux-und-marktpositionierung) · UI-006/010, SCI-004, TRAIN-005 · 23.12.2026
- **Beschreibung:** Chromium, Labor mit Bestand und Lea, 320–402 px, bis 160 % Schrift. Haupt-App wegen UI-012 als isolierte Originalkomponente mit Testdaten geprüft. Maskottchen und Overlay ausgeklammert.
- **Begründung:** Der Atlas ist in `src/components/progress/ProgressView.tsx:371` erhalten. Fünf Sätze Wadenheben markieren im alten Atlas auch den Bauch (`calves_abs` in `src/engine/recomp.ts`). Im Labor fehlen beide Regionen. Die fünf Balken vergleichen Zielquoten. 10 Brust- und 14 Beinsätze erscheinen gleich lang.
- **Vorteile:** Übersicht und Historie, Übungsvergleich mit Rohwerten, Hinweis bei nur einer Einheit und freiwillige Körperwerte beibehalten. Die Übungsebene ist aussagekräftiger als ein gemeinsamer Kraftwert.
- **Nachteile und Risiken:** Die gekennzeichnete Demo mischt feste und simulierte Werte. Historie enthält fremde Beispieldaten, keine bearbeitbaren Logs. Die Anzeige „Ruhewochen neutral“ hat keine entsprechende Berechnung. Zielwerte und Körperwerte wirken persönlicher, als die Daten erlauben.
- **Betroffene Bereiche:** `ux-lab/screens/Dashboard.tsx` und `ux-lab/styles/lab.css`. Analyse ohne Codeänderungen.
- **Benötigte Reviews:** Sports Science prüft, welche Gruppen getrennt erfassbar sind und ob „direkte Arbeitssätze · zusätzlich beteiligt“ fachlich genügt. Training Engine prüft planbezogenes Soll, Zusatztraining, Modus und Logkorrektur über alle Zeiträume. Main entscheidet über den Atlas als erste Detailkarte.
- **Empfehlung:** Oben die wichtigste vergleichbare Veränderung und eine kompakte Wochenbilanz. Darunter Vorder- und Rückansicht mit gemeinsamer Satzskala und gleichwertiger Liste. Region → direkte Sätze, Trainingstage, letzte Einheit und beitragende Übungen. Plansoll separat, nur wenn belegt. Null, unbekannte Zuordnung und fehlende Logs unterscheiden. Keine Wachstums- oder Erholungsprozente.

| Priorität und Befund | Abnahmekriterium | Nutzen |
|---|---|---|
| Nötig · Lea bei 28 Tagen gleichzeitig 8/8 im Ring, 14/8 und 175 % im Text. 90 Tage pauschal als zwölf Wochen (`Dashboard.tsx:161–189,246–253`). | Ein bestätigtes Soll pro Zeitraum. Zusatztraining separat. Ohne belastbares Soll nur Ist-Wert. Kalenderwoche und letzte sieben Tage eindeutig beschriften. | Keine widersprüchliche Bilanz. |
| Nötig · Nach „Wenig Schlaf“ steht „Modus Normal“. Historie und Kraftkurve bleiben bei 7/28/90 identisch. Beinpresse 120 kg × 12, Schätztext 10 Wdh. (`:73–84,339,405–420`). | Aus einem konsistenten Beispielverlauf ableiten. Datum, Modus, Übung und Rohwerte stimmen. Bei gleicher Last den Sprung 10 → 12 Wdh. hervorheben. Körperwerte bleiben nach Tabwechsel verborgen, wenn abgewählt. | Jede Aussage ist prüfbar. |
| Nötig · 320 px trennt „Fortschritt“ und „Einheiten“ im Wort. Zeitraumtasten 34 px hoch (`lab.css:1215`). | Zeitraum unter dem Titel, Kennzahlen mit eigener Zeile, mindestens 44 px Bedienhöhe. Atlas auch über Text bedienbar. | Lesbarkeit und sichere Auswahl. |
| Empfohlen · Balken animieren 260 ms über `width` (`lab.css:1420`). Reduzierte Bewegung funktioniert. | Werte direkt wechseln. Falls Bewegung hilft, nur die Füllung mit links verankertem `scaleX` animieren. | Weniger Layoutarbeit. Motion-Abnahme bis dahin offen. |

**Marktsignal.** [Hevy Pro](https://help.hevyapp.com/hc/en-us/articles/45003437872151-How-Does-Sets-per-Muscle-Group-Work) bietet Gruppenvergleiche, [StrengthLog](https://www.strengthlog.com/) eigene Wochenziele. [Einzelne Nutzer](https://www.reddit.com/r/Hevy/comments/1tkcuu9) fragen, welche Übungen mitzählen. Die [Metaregression von Pelland et al.](https://pubmed.ncbi.nlm.nih.gov/41343037/) unterstützt die Unterscheidung direkter und indirekter Arbeit. Eine individuelle Reizmessung folgt daraus nicht. Atlas als Basis, längerfristige Vergleiche als Kaufhypothese testen.

## UI-012 Haupt-App bleibt beim Start im Ladezustand
- **Status:** UMGESETZT · behoben in UI-018 · Nebenbefund zu UI-011 · 23.12.2026
- **Beschreibung:** Wiederholt in getrennten frischen Chromium-Kontexten auf dem lokalen Vite-Server der Haupt-App, auch nach Reload. Ladeindikator bleibt, IndexedDB meldet `NotFoundError` beim Zugriff auf einen Object Store.
- **Begründung:** `ensureSeeded` öffnet in `src/db/database.ts:138–141` eine Transaktion ohne `profiles`, `bodyMetrics` und `plans`, greift ab Zeile 241 auf diese Stores zu. `src/App.tsx:35–38,159` wartet auf erfolgreichen Abschluss.
- **Vorteile:** Ein Starttest würde den tatsächlichen Einstieg zusätzlich zur Migration absichern.
- **Nachteile und Risiken:** Der reguläre Zugang zum Verlauf war im Test blockiert. Bestehende Nutzerbestände und iOS wurden nicht getestet.
- **Betroffene Bereiche:** Initialisierung der Haupt-App, unabhängig vom Labor.
- **Benötigte Reviews:** Architecture prüft Transaktionsumfang und Start mit leerer, migrierter und bestehender v2-Datenbank. Erreicht die App in allen Fällen die Startseite ohne Datenverlust?
- **Empfehlung:** Vor Produktübernahme prioritär reproduzieren und getrennt beheben. Keine Änderung im Review.

## UI-013 Fortschritt im UX-Labor
- **Status:** UMGESETZT · [MAIN-002](MAIN_STRATEGY.md#main-002-trainingsbereich-premium-ux-und-marktpositionierung) · [UI-011](#ui-011-dashboard-und-muskelatlas) · [SCI-005](SPORTS_SCIENCE.md#sci-005-muskelatlas-und-belastbare-leistungsvergleiche) · 23.12.2026
- **Beschreibung:** Kalenderwoche und Zusatztraining folgen der Startseite. Für 7, 28 und 90 lokale Tage zeigen Übersicht und Historie dieselben Einheiten. Der Atlas zeigt 14 Bereiche vorn und hinten sowie als Liste. Details trennen Hauptziel und zusätzliche Beteiligung nach Übung und Tag. Erste Arbeitssätze, Rekorde und Satzsummen reagieren auf Korrekturen.
- **Begründung:** Feste Beispielquoten und ungesicherte Sollwerte entfallen. Die Farbskala zeigt direkte Arbeitssätze. Wachstum, Erholung und eine Bewertung des Körpergewichts lassen sich daraus nicht ableiten.
- **Vorteile:** Grau bei null, Datenlücken separat. Für sieben Tage gelten versuchsweise Blau 1–3, Mint 4–6, Violett 7–9 und Apricot ab 10 Sätzen, für längere Zeiträume proportional. Gold kennzeichnet Rekorde, Grün einen vergleichbaren Zuwachs. Der Atlas leuchtet beim ersten Sichtkontakt und nach 15 Minuten Abwesenheit auf. Reduzierte Bewegung zeigt sofort den Endzustand.
- **Nachteile und Risiken:** Nur Labor. Datierte Beispiele im Bestandsprofil, simulierte Abschlüsse mit Satzanzahlen ohne gemessene Leistung. Keine reale Trainingshistorie oder historische Plansoll-Berechnung. Ein Abschluss pro Kalendertag. Fuchs als statischer Originalausschnitt mit Themenfarbe, 3D-Vorschau separat. Schwanzkontakt und Bewegungsqualität bleiben offen.
- **Betroffene Bereiche:** `ux-lab/` einschließlich Abschluss, Historie, Dashboard und Tests. Chromium mobil 320–430 px, vier Farbwelten, Rückkehr und reduzierte Bewegung. Kein physischer iPhone-Test.
- **Benötigte Reviews:** Training Engine prüft vor Übernahme, wie Planwechsel, zwei Einheiten am selben Tag und historische Muskelzuordnungen erhalten bleiben. Nutzer prüft, ob die Farben Mengen vermitteln und Hauptziel sowie Beteiligung unterscheidbar sind.
- **Empfehlung:** Übersicht schlank lassen. Als Nächstes einen erklärten Blockvergleich gegen die einfache Kurve testen. Für die spätere Fuchsstudie ruhige [Halteposen](https://www.animationmentor.com/blog/why-all-animators-need-to-master-the-moving-hold/) mit kurzen Reaktionen auf echte Meilensteine und [zeitversetzter Bewegung](https://www.animationmentor.com/blog/tutorial-how-to-animate-secondary-motion/) von Ohren und Schwanz testen.

## UI-014 Drehbarer Muskelatlas
- **Status:** UMGESETZT · UX-Labor · UI-013 · SCI-005
- **Beschreibung:** Zwei wählbare Körperformen, 360° per Wischen, Vierteldrehungen per Pfeil, Muskel antippen für Details. Dieselben 14 Regionen und Farbstufen wie in 2D.
- **Begründung:** Seitliche Konturen lassen sich im Raum besser zuordnen. Das Labor erfasst kein Geschlecht.
- **Vorteile:** Gemeinsame Datenquelle. Liste und 2D-Vergleich bleiben erreichbar. Automatischer Wechsel auf 2D bei fehlendem WebGL2, Kontextverlust oder anhaltend langsamer Animation.
- **Nachteile und Risiken:** Stilisiertes Modell. Leistungsschwelle und Treffflächen am echten Gerät offen.
- **Betroffene Bereiche:** Atlas und Darstellungspräferenz im Labor. 85 Tests und beide Builds bestanden. Touch, Drehung und fehlendes WebGL2 in Chromium geprüft.
- **Benötigte Reviews:** Sports Science prüft die Grenzen von Schulter, Rücken und Hüfte in Seitenansicht. Nutzer prüft Drehung und Scrollen am iPhone.
- **Empfehlung:** Vor Produktübernahme Gerätevergleich durchführen.

## UI-015 Dashboard vor Übernahme
- **Status:** IN REVIEW · MAIN-002 · UI-013/014 · SCI-005
- **Beschreibung:** Chromium mit Beispielprofil und Lea, 320/402/430 px, Stand 23.12.2026. Atlas per Touch, Wochenwahl, Kraftdetail, Gewicht und reduzierte Bewegung geprüft. Haupt-App im Code verglichen.
- **Begründung:** Bei 402 × 874 px beginnt die 376 px hohe Bühne bei y=642, die Tabbar bei y=808. Wochentasten messen bei 320 px nur 17 × 22 px. Gewicht zeigt −0,4 kg in der Übersicht und −0,2 kg im Detail. Letzteres beginnt mit einem Einzelwert. Die zwölf Wochen enthalten die laufende Woche, beginnen also elf Wochen zuvor.
- **Vorteile:** Antippen führt von der Heatmap bis zu den Übungen. Gleichwertige Liste und neutrale Gewichtsrichtung erhalten. [Hevy](https://www.hevyapp.com/features/muscle-group-workout-chart/) zeigt Satzverteilungen, [LumaFit](https://apps.apple.com/us/app/lumafit-ai-strength-coach/id6767283263) bewirbt eine 3D-Heatmap. Erklärbarkeit und Vergleich als Differenzierung testen.
- **Nachteile und Risiken:** Aktuelles Soll bewertet alte Wochen neu. Einträge sind pro Tag eindeutig. „Plateau“ umfasst Rückgänge. Der Hinweis „1 Wdh. erzwingen“ und pauschale Laststeigerung ab zwölf Wiederholungen umgehen den individuellen Plan. Zusatzbeteiligung schimmert trotz null direkter Sätze ohne eigenes Legendenzeichen.
- **Betroffene Bereiche:** Dashboard, MuscleAtlas, ProgressDetails, progress.ts und dashboard.css im Labor. Kein App-Code geändert.
- **Benötigte Reviews:** Training Engine und Sports Science prüfen die 18 Zuordnungen, Aussagekraft der Balance und Freigabe von Steigerungshinweisen. Architecture prüft stabile Einheits-IDs und historisches Soll. Main klärt den Erhalt von Kraftverlauf, Bearbeiten, Löschen und Recomp-Radar.
- **Empfehlung:** Erst Daten und Bedienung korrigieren. Wochenverlauf im Detail, Atlas früher sichtbar, Leuchten nur beim ersten bzw. längeren Wiedereinstieg. Lichtkern und Halo separat animieren. Danach Vorperiodenvergleich testen und auf echtem iPhone abnehmen.

## UI-016 Dashboard im UX-Labor
- **Status:** UMGESETZT · MAIN-002 · UI-015 · SCI-005 · Labor
- **Beschreibung:** Wochenziel öffnet zwölf Wochen mit Zielen, Extras und Sätzen. Atlas mit eigener Legende für Beteiligung, Vorperiodenvergleich bei ausreichenden Daten und aufklappbarer Verteilung. Einblendung nach 15 Minuten Abwesenheit, reduzierte Bewegung und 2D-Ausweichansicht. Licht, Kiesel und Aus unter Erscheinungsbild.
- **Begründung:** Bei 402 × 874 px beginnt die 3D-Fläche bei y=421 statt 642 und endet bei 753 vor der Navigation bei 808. Auch bei 320 × 720 passt das Modell darüber. Übersicht und Detail vergleichen dieselben getrennten Siebentagesmittel.
- **Vorteile:** Stabile IDs für mehrere Einheiten am Tag, CSV, Korrektur und bestätigtes Löschen. Erster Satz mit Gerät nachtragbar. Alte Wochen nutzen das gespeicherte Soll der letzten regulären Einheit. Unbekannte Ziele bleiben offen. Identische Sätze sind als Wiederholungen gekennzeichnet. Keine pauschale Lastvorgabe.
- **Nachteile und Risiken:** Labor mit Beispieldaten und Simulation. Zusatzbeteiligung von Nacken, Unterarmen, unterem Rücken und seitlichem Bauch vorläufig. Verteilung nach Zielmuskel. Die Kontur der Oberschenkel bleibt leicht sichtbar. Vite meldet 539 kB für den dynamisch geladenen Renderer.
- **Betroffene Bereiche:** Nur ux-lab und Expertenregister. 95 Tests und beide Builds bestanden. Chromium bei 320, 402 und 430 px, neues und bestehendes Profil, Drehung, Antippen, Liste, 2D, reduzierte Bewegung, Speichern und Neuladen geprüft.
- **Benötigte Reviews:** SCI und TRAIN prüfen die vier Zusatzrollen und die Zuordnung für Druck/Zug. ARCH prüft die Abbildung echter Log-IDs und historischer Wochenziele bei Planwechsel. Main prüft den Erhalt von Kraftverlauf, Bearbeiten, Löschen und Recomp-Radar.
- **Empfehlung:** Auf dem iPhone Drehung, vertikales Scrollen und Treffer an Schulter und Hüfte prüfen. Vor Übernahme den Startbefund UI-012 klären und echte Daten vergleichen. Keine Produktmigration erfolgt.

## UI-017 Visuelle Abnahme und Transferplan
- **Status:** IN REVIEW · MAIN-002 · UI-016 · UI-012
- **Beschreibung:** Gestaltung für die Integration empfohlen. Chromium mit Beispielprofil, 28 Tage, je eine Größe pro Farbwelt. Abstand 3D-Fläche zur Labornavigation in px bei Beige 320 × 720, Rosé 390 × 844, Graphit 402 × 874 und Blau 430 × 932 jeweils 5, 36, 55 und 91. Kein horizontaler Überlauf. Bei Blau zeigen Übersicht und Gewichtsdialog übereinstimmend 79,9 kg und −0,4 kg.
- **Begründung:** Wochenziel, Rekord und Körper sind auf Anhieb sichtbar. Die schwebende Leiste verdeckt anfangs bei 320 px die Ansichtssteuerung, sonst Teile der Legende. Alles durch Scrollen erreichbar. Beim Transfer die bestehende App-Navigation mit eigenem Inhaltsbereich und Safe Area nutzen. Drehhinweis beim Modell platzieren. Die Heatmap bleibt themenunabhängig.
- **Vorteile:** Schrittweise Übernahme in ProgressView mit bisherigem Verlauf als Rückfall. Kraft, Historie mit Bearbeiten und Löschen, Atlas-Kraftansicht, Volumenzonen, Seit-Tag-1-Bilanz und Recomp-Radar bleiben erreichbar.
- **Nachteile und Risiken:** UI-012 mit frischer Datenbank reproduziert. Nur in der Browserantwort profiles, plans und bodyMetrics in die Transaktion von ensureSeeded aufgenommen. Damit öffneten sich Training und Verlauf. Keine Bestandsdaten getestet. workoutActions.ts nutzt bei unbekannter Übung ersatzweise chest. Historische Zuordnung, Aufwärmsätze, Gerät und Wochenziel sind aus Altlogs nicht durchgehend rekonstruierbar.
- **Betroffene Bereiche:** src/db/database.ts, App.tsx, ProgressView, workoutActions und Atlas. Nur Prüfung und Planung, kein Produktcode geändert.
- **Benötigte Reviews:** ARCH prüft leere DB, v1-Upgrade und v2-Neustart ohne Verlust. SCI und TRAIN prüfen vier Zusatzrollen, fehlende Übungsreferenzen und getrennte Bedeutung von Satzmenge und Kraftlevel. Main klärt Serienregel bei Planwechsel und unbekanntem Soll.
- **Empfehlung:** In dieser Reihenfolge integrieren und je Stufe prüfen.
  1. Startfehler beheben und Starttests ergänzen. Unveränderten Verlauf als Vergleich sichern.
  2. Nur lesend je Profil abbilden. WorkoutLog.id, lokaler Tag aus finishedAt, planId und planRevision erhalten. Zwei Einheiten am Tag ergeben zwei Logs und einen Trainingstag. Fehlende Ziele offen lassen. BodyMetric nach lokalen Kalendertagen auswerten, Messlücken und einzelne Bauchmessungen prüfen.
  3. Zuerst Übersicht und Atlas im bestehenden Verlauf zuschaltbar machen. 3D dynamisch laden. Liste und 2D bei WebGL-Ausfall prüfen. Keine Labordaten oder Simulationsaktionen übernehmen. Bestehende Engine für Lasttypen, Rekorde und e1RM beibehalten.
  4. Vor Umschalten identische Daten vor und nach Korrektur, Löschen, Reload und Profilwechsel vergleichen. Prüfen, dass 7/28/90 Tage und Alle die richtigen Einheiten zeigen. Auf iPhone mit großer Schrift, reduzierter Bewegung, Drehen und Scrollen abnehmen. Bis dahin bisherigen Verlauf als Standard behalten.

## UI-018 Haupt-App mit zuschaltbarem Dashboard
- **Status:** UMGESETZT · UI-017 · UI-012 · MAIN-002
- **Beschreibung:** Starttransaktion umfasst jetzt Profile, Pläne und Körperwerte. Keine Schemaänderung. Unter Verlauf → Überblick → Neues Dashboard steht die neue Ansicht zur Verfügung. Auswahl, Zeitraum, Atlasansicht und ausgeblendete Körperwerte bleiben pro Profil lokal gespeichert.
- **Begründung:** Bestehende Kraftanalyse und Historie bleiben gemeinsam. Klassische Ansicht mit Recomp-Radar, Wochenvolumen, Kraftatlas und Seit-Tag-1-Bilanz ist bis zur Geräteabnahme Standard. Dashboard liest echte Protokolle und Messungen. Neue Abschlüsse übernehmen vorhandene Profil- und Planreferenzen. Löschen erfordert Bestätigung.
- **Vorteile:** Gemeinsames Atlasmodul ohne Labordaten. 3D nachgeladen, beide Modelle im Offline-Cache, 2D und Liste als Alternativen. 105 Tests und beide Builds bestanden. Chromium mit isolierten Daten bei 320 und 402 px, großer Schrift, reduzierter Bewegung, WebGL-Ausfall, Körperformen, allen Zeiträumen, Korrektur, Löschen und Reload. Alle Tabellen vor und nach Ansichtswechsel identisch. Wechsel A → B → A ergab 240 → 0 → 240 Sätze.
- **Nachteile und Risiken:** Kein physisches iPhone und keine persönlichen Bestandsdaten geprüft. Renderer 539 kB vor Transportkompression. Fehlende Übungen bleiben ohne Zuordnung. Ohne eindeutiges Profil werden alte ungebundene Einträge bei mehreren Profilen nicht eingerechnet. Keine Rekonstruktion historischer Sollwerte oder ungeprüfter Zusatzmuskeln.
- **Betroffene Bereiche:** src/db/database.ts, App, ProgressView, Dashboard, workoutActions, HomeView, shared/atlas, UX-Labor und PWA-Cache.
- **Benötigte Reviews:** Nutzer prüft Scrollen, Drehen und Muskelwahl auf iPhone. SCI und TRAIN prüfen Zusatzrollen. Main entscheidet über den Standardwechsel.
- **Empfehlung:** Für die lokale Abnahme denselben Browser und Ursprung wie für die bisherigen Trainingsdaten nutzen. Bestehende Serienregel ab drei Einheiten pro Woche und aktuelles Planziel getrennt belassen.

## UI-019 Apple Motion und Interaktionsqualität
- **Status:** VORSCHLAG · MAIN-002 · 24.12.2026
- **Beschreibung:** Review von Apple-Design-Skill, Designsystem, aktueller UI und nativer Bridge. Chromium 390 × 844 mit isoliertem Profil zeigt Erscheinungsbild und Plan-Einstieg. Hauptansichten anhand des Codes geprüft. Fünf Auswahlpillen nutzen feste Tipp-Transitionen. Globales overscroll-behavior-y: none beschränkt Randreaktion. Sheets schließen bei Tap ohne interaktive Dismiss-Geste. Plan-Reorder nutzt feste Zeilenhöhe und React-Zustand pro Move. Aktives Training hat bereits Check/Ripple/Sweep und native Haptik.
- **Begründung:** P0: wiederverwendbare kontrollierte SlidingSegmentedControl plus rAF-Spring (L) mit Finger-Offset, progressiver Randdämpfung, Velocity-Übergabe, Haptik je Grenzübertritt und einmaligem Commit. Vorhandene Tap-/Tastaturpfade erhalten. P0: gemeinsames Drag-Sheet-Verhalten (L), Griffzone, Scrollgrenze, Abbruch/Velocity, Scrim-Opacity und konstante Blur-Stärke. P0: Scroll-Guardrails (M), native Dokumentrolle, Overscroll auf WebKit prüfen, nur Header-Inhalt/Fade transformieren, Endwerte bereinigen. P0: Trainingsfeedback (M), Haptik pro Aktion, Timer-Ende einmalig, schnelle Stepper und ruhige Wechsel.
- **Vorteile:** P1: Accordion mit gemessener Höhe und sauberem Abschluss (M), Reorder per gemessenen Zeilenpositionen und FLIP plus Edge-Autoscroll (L), räumlich konsistente Tab-Eintritte (M), lokaler Motion-/Haptik-Review (M). Auswahlsteuerung für Navigation, Trainingsmodus, Verlauf, Sprache und Körperform.
- **Nachteile und Risiken:** Native 120 Hz, Haptik und Rubber-Banding auf echtem Gerät verifizieren. Bei Sprachwechsel und Workout-Minimierung Commit darf nur einmal erfolgen. Drag ohne versehentliche Auswahl bei vertikalem Scrollen. Kein künstlicher Scrollmotor, keine großflächige Blur-Modulation, keine dauernden Pulse oder zusätzlichen Kaskaden im Gym. Reduced Motion ohne elastische Übergänge.
- **Betroffene Bereiche:** BottomTabBar, HomeView, ProgressView, PlanAndDataView, OnboardingFlow, ModalSheet, NumberPadSheet, ActiveWorkoutView, FloatingRestTimer, App, index.css, nativeBridge. B3-Änderungen bleiben Arbeitsgrundlage.
- **Benötigte Reviews:** ARCH prüft Gestenabbruch, WebKit/Capacitor-Scroll und Haptik-Lebenszyklus. Nutzer prüft gefühlte Direktheit und Einhandbedienung auf iPhone. Main gibt Implementierung frei.
- **Empfehlung:** P0 zuerst; nach Freigabe mit Testfällen für Tap, Drag, Reverse, Cancel, vertikales Scrollen und Reduced Motion beginnen. Builds und Tests nach Implementierung. Abnahme im Web und physisch auf iPhone.
