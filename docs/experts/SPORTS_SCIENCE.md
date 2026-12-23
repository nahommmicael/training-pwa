  # Sports Science

## Zweck

Arbeitsbereich für unabhängige fachliche Prüfung von Trainingsmethodik, Physiologie, Regeneration und wissenschaftlichen Aussagen. Unsicherheit und Grenzen der Evidenz kenntlich machen.

## Vorschläge

Neue Vorschläge mit der gemeinsamen Vorlage dokumentieren. Bei fachübergreifendem Review den Eintrag in `REVIEW_QUEUE.md` verlinken. Beschlossene Anforderungen gehören nach Nutzerfreigabe in die offiziellen Produktdokumente.


## SCI-001 Wissenschaftliche Einordnung der Workout-Heuristiken
- **Status:** VORSCHLAG
- **Beschreibung:** Volumenziele je Muskelgruppe, 18/42-Stunden-Erholungshinweise und Comeback-Reduktion von 10 % als pragmatische Heuristiken kennzeichnen, nicht als universelle physiologische Grenzwerte. RIR als subjektive Schätzung darstellen. Trainingsvolumen sollte direkte und indirekte Muskelbeteiligung sowie Satzqualität berücksichtigen.
- **Begründung:** Die dokumentierten Engine-Regeln vereinfachen individuelle Unterschiede. Feste Zahlen können Orientierung geben, bilden aber keine präzise individuelle Erholung oder ein allgemeingültiges Optimum ab.
- **Vorteile:** Weniger Scheingenauigkeit; Empfehlungen bleiben nachvollziehbar und flexibel.
- **Nachteile und Risiken:** Zu viele Einschränkungen könnten einfache App-Rückmeldungen schwerer verständlich machen.
- **Betroffene Bereiche:** Workout Engine, Progress-Ansichten, UX-Texte.
- **Benötigte Reviews:** Training Engine: Prüfen, ob Satz-/Volumenberechnung direkte und indirekte Muskelarbeit unterscheidet und welche Konsequenzen 18/42h sowie Comeback-Regel tatsächlich haben. UI/UX: Prüfen, wie Unsicherheit knapp und verständlich vermittelt werden kann.
- **Empfehlung:** Diese Werte vorerst als Orientierung behandeln; konkrete wissenschaftliche Bewertung der Implementierung erfordert Codeprüfung.

### Fachliches Review zu SCI-001 (Rückmeldung Main)
- Die 18/42-Stunden-Hinweise beruhen auf Zeit seit dem letzten Workout und grober Torso-/Limbs-Kategorie; sie sind keine individuelle Erholungsmessung.
- „Wenig Schlaf“ und die Zehn-Tage-Comeback-Regel sind pauschale Modi. Die Formulierung, Comeback schütze vor starkem Muskelkater, geht über das hinaus, was diese Regel belegt.
- Die Volumenanzeige zählt derzeit Sätze der primären Muskelgruppe gegen feste Zielwerte; indirekte Muskelarbeit wird nicht angerechnet. Das sollte die UI klar benennen.
- Kein gewichtetes indirektes Volumenmodell empfehlen: ohne abgestimmte Regeln zu Übungen, Muskelbeteiligung und Satzqualität droht Scheingenauigkeit.
- Keine automatische Steuerung aus einzelnen RIR-Angaben, einem Drei-Session-Plateau oder 18/42 Stunden empfehlen; aktuelle Datenbasis reicht dafür nicht.
- Priorität: knappe Textpräzisierung; größere Logikänderungen nur bei konkret benanntem wissenschaftlichem Regelwerk und Produktnutzen. TRAIN-001 bleibt getrennt.

## SCI-002 Planwahl und Einstieg für unterschiedliche Nutzer

- **Status** — VORSCHLAG zu [MAIN-001](MAIN_STRATEGY.md#main-001-persönlicher-trainingsplan-und-einstieg), aufbauend auf SCI-001.
- **Beschreibung** — Standard direkt wählen, geführte Empfehlung erhalten oder frei erstellen. Für die Empfehlung fachlich geprüfte Vorlagen mit begrenzten, erklärbaren Anpassungen kombinieren. Geltungsbereich zunächst gesunde Erwachsene im allgemeinen Krafttraining.
- **Begründung** — Bei gleichem Volumen zeigt der [Splitvergleich 2024](https://pubmed.ncbi.nlm.nih.gov/38595233/) keinen klaren Vorteil gegenüber Ganzkörpertraining. Schwere Lasten begünstigen Maximalkraft, höhere Satzumfänge im Mittel Muskelwachstum ([ACSM 2026](https://pubmed.ncbi.nlm.nih.gov/41843416/)). Der Zusatznutzen weiterer Sätze sinkt ([Pelland et al. 2026](https://pubmed.ncbi.nlm.nih.gov/41343037/)). Individuelle Optima lassen sich daraus nicht berechnen.
- **Vorteile** — Wenige Eingaben, offline nachvollziehbare Vorschläge, freie Anpassung und stabile Vergleichsübungen.
- **Nachteile und Risiken** — Begrenzte Geräteabdeckung, unsichere Dauer und Startlast. Die 80 Arbeitssätze des Standards (16/22/20/22) passen vor allem zu vier ausreichend langen Studiotagen mit entsprechendem Trainingsumfang. Limbs enthält auch direkte Armarbeit. Die bisherige Torso/Limbs-Zuordnung per ID, feste Volumenziele und Drei-Tage-Serie können andere Pläne falsch bewerten.
- **Betroffene Bereiche** — Einstieg, Planeditor, Wochenplanung, Progression, Verlauf.
- **Empfehlung** — Für V1 die folgenden Regeln als prüfbare Produktvorschläge behandeln. Automatische Pläne zunächst für 1–4 Tage, freie Planung auch darüber hinaus. Allgemeine Sprachmodelle vorerst nicht selbstständig dosieren lassen ([systematischer Review, Dezember 2026](https://pubmed.ncbi.nlm.nih.gov/43129713/)).

### Entscheidungen im geführten Einstieg

1. Verlässliche Tage, Zeit je Einheit und Ausstattung erfragen. Ziel mit „allgemeine Kraft und Fitness“ vorbelegen, letzte Trainingspraxis mit „neu oder unsicher“. Beides sichtbar änderbar machen. Ausschlüsse vor der Auswahl berücksichtigen. Keine Startlast aus Demografie oder fremden Gerätewerten ableiten.
2. Einen Tag als Ganzkörpertraining, zwei als Ganzkörper A/B, drei als Ganzkörper im Wechsel oder Oberkörper/Unterkörper/Ganzkörper, vier als Oberkörper/Unterkörper oder passenden Torso/Limbs-Plan anbieten. Bei fünf bis sechs Tagen später Hybrid oder Push/Pull/Legs prüfen. Bei mehr Tagen zuerst vorhandene Sätze verteilen.
3. Als vorsichtigen Einstieg 1–2 Arbeitssätze pro Übung, etwa 2–3 saubere Wiederholungen in Reserve, bei längerer Pause zunächst weniger Sätze als zuletzt. Prioritätsübung früh, Aufwärmen und Wechsel in die Zeit einrechnen. Bei Zeitmangel Zubehör kürzen. Last nach vergleichbaren vollständigen Arbeitssätzen am oberen Bereichsende um den kleinsten sinnvollen Schritt erhöhen. Keine Rückschlüsse aus voreingestelltem RIR oder einem einzelnen verkürzten Training.
4. Im freien Plan Abdeckung, auffällige Umfangsänderungen und Überschneidungen über den ganzen Zyklus beschreiben. Reihenfolge und Redundanz optional kommentieren. Nur ungültige Daten oder unauflösbare Ausschlüsse begrenzen die entsprechende Automatik. Bei Lücken transparent bleiben. Primärsätze und Planerfüllung getrennt ausweisen, keine physiologischen Grenzwerte aus SCI-001 ableiten.

### Benötigte Reviews

- **Training Engine** — Bleibt eine umbenannte Ganzkörpereinheit nach Verschiebung korrekt eingeordnet? Zählt eine gekürzte Einheit nur für vollständig vergleichbare Übungen als Steigerungsgrundlage?
- **Architecture** — Wie bleiben Planversion, stabile Übungsidentität, Ausschlüsse und tatsächlich erfragtes RIR bei Planwechseln von der Historie und Standardwerten unterscheidbar?
- **UI/UX** — Können Nutzer ohne Fragebogen direkt starten und bei geführter Auswahl einen Ausschluss korrigieren, ohne den Plan neu einrichten zu müssen?
- **Main** — Welche Ausstattungen können zum Start alle Kernbewegungen abdecken? Soll bei zwei geplanten Tagen bereits 2/2 die Wochenserie sichern?

## SCI-003 Zwei und drei Studiotage und Eignung des Standards

- **Status** — VORSCHLAG zu [MAIN-001](MAIN_STRATEGY.md#main-001-persönlicher-trainingsplan-und-einstieg) und [SCI-002](#sci-002-planwahl-und-einstieg-für-unterschiedliche-nutzer). Gegenprüfung durch [TRAIN-003](TRAINING_ENGINE.md#train-003-flexible-pläne-und-wiederholbare-einheiten) und [UI-004](UI_UX.md#ui-004-einstieg-und-persönliche-trainingspläne) steht aus.
- **Beschreibung** — Zwei geführte Studiozyklen für gesunde Erwachsene mit allgemeinem Kraft- oder Muskelaufbauziel. Aesthetic bleibt direkt wählbar. Kein automatischer Vier-Tage-Treffer im Pilot.
- **Begründung** — Bei gleichem Volumen kein klarer Splitvorteil ([14 Studien, 2024](https://pubmed.ncbi.nlm.nih.gov/38595233/)). Mehr Volumen kann mit abnehmendem Zusatznutzen helfen ([Pelland 2026](https://pubmed.ncbi.nlm.nih.gov/41343037/)). Das belegt keine Überlegenheit von drei Tagen. Übungspriorität früh begünstigt vor allem Kraft ([Metaanalyse 2021](https://pubmed.ncbi.nlm.nih.gov/32077380/)). Die folgenden Zahlen sind Programmierungsentscheidungen.
- **Vorteile** — Wenige stabile Übungen, nachvollziehbare Änderungen, keine neue Übung erforderlich.
- **Nachteile und Risiken** — Maschinenabhängig, keine eigene Hüftbeuge unter Last oder Überkopfpresse im Grundprogramm, geringe direkte Arm- und Schulterarbeit. Kein Spezialplan für Maximalkraft, Rehabilitation oder fortgeschrittene Spezialisierung. Zeitmodell bisher ungemessen.
- **Betroffene Bereiche** — Geführte Auswahl, Gerätefilter, Vorschau, Moduswechsel, Progression, Kalender.
- **Empfehlung** — Tage bestimmen Zyklus, Ausstattung und Ausschlüsse die zulässigen Plätze, Zeit die passende Variante. Letzte Trainingspraxis aktiv erfragen, „unsicher“ zulassen. Ziel sichtbar mit „allgemeine Kraft und Fitness“ vorbelegen. Nur regelmäßig Trainierende mit ausreichend Zeit erhalten bei Muskelaufbau zusätzliche Sätze. Spezifische Maximalkraftziele als nicht abgedeckt ausweisen.

### Prüffertige Entwürfe im Normalmodus

Zwei Tage A–B (z. B. Mo/Do), drei Tage A–B–C (Mo/Mi/Fr). Möglichst ein freier Tag dazwischen. Über den Wochenwechsel offene Position fortsetzen. Zahlen in der Kopfzeile sind Wiederholungen und Pause in Sekunden. Je Platz zwei Arbeitssätze im Basisplan.

| Einheit | 1 · 8–12 / 120 | 2 · 8–12 / 120 | 3 · 8–12 / 120 | 4 · 10–15 / 90 | 5 · 12–15 / 90 |
|---|---|---|---|---|---|
| A | leg_press_mid | horizontal_chest_press | chest_supported_machine_row | seated_leg_curl | machine_lateral_raise |
| B | incline_chest_press | leg_press_high | lat_machine | seated_leg_curl | ab_crunch_machine |
| C | lat_machine | leg_press_mid | horizontal_chest_press | seated_leg_curl | standing_calf_raise |

- **Umfang** — Einstieg 2/2/2/1/1, Basis 2/2/2/2/2. Aufbau bei zwei Tagen 3/3/3/2/2, bei drei Tagen 3/2/2/2/2. Damit je Durchlauf 16/20/26 bzw. 24/30/33 Sätze. Drei Tage verteilen den Zusatz auf Beine, Drücken und Ziehen. Keine automatische Umfangserhöhung bei Frequenzwechsel.
- **Ausführung** — Neu oder nach längerer Pause mit 3–4 technisch sauberen Wiederholungen in Reserve (RIR) beginnen. Neu zunächst Einstellungen und Last erlernen, nach Pause bekannte Lasten vorsichtig neu prüfen. Nach einem vollständigen, gut vertragenen Zyklus Basis anbieten, sonst wiederholen. Basis 2–3 RIR, Aufbau 1–3. Vor Platz 1 ein bis zwei leichte Steigerungssätze, vor neuer Druck-, Zug- oder Beinbewegung bei Bedarf ein leichter Satz, z. B. 8 leicht, dann 4 etwas schwerer. Kein Versagen erforderlich ([ACSM 2026](https://pubmed.ncbi.nlm.nih.gov/41843416/), [RIR 2024](https://pubmed.ncbi.nlm.nih.gov/38970765/)).
- **Ersatz bei Geräteausfall** — Jeweils nur bei bestätigter Verfügbarkeit und Verträglichkeit. A1/C2 → hack_squat, B2 → leg_press_mid (Schwerpunkt verschiebt sich), A2/C3 → incline_chest_press, B1 → horizontal_chest_press, A3 → seated_cable_row_close, B3/C1 → lat_pulldown_wide, Platz 4 → lying_leg_curl. A5 → incline_db_lateral_raise, B5 → kneeling_cable_crunch, C5 → leg_press_calf_raise nur bei geeigneter Presse. Gleiche Satzvorgabe, Last neu prüfen. Bewegungsausschluss sperrt auch entsprechende Varianten. Platz 5 bei Lücke nur nach sichtbarer Bestätigung entfallen lassen. Fehlt 1–4 ohne Ersatz, kein Treffer für diese Vorlage. Geräte, Griffe, Bank, Lasttyp und Ausschlüsse je Platz prüfen. „Studio“ allein reicht nicht.
- **Zeitmodell** — 8–12 min für Vorbereitung einschließlich Aufwärmen, 40–60 s je Arbeitssatz und Seite, geplante Pausen nur zwischen Sätzen derselben Übung, 1,5–3 min pro Wechsel einschließlich Einstellung und Erholung statt zusätzlicher Endpause. Beim Einstieg 5 min zusätzlich für Kalibrierung. Keine langen Wartezeiten. Auf 5 min nach außen gerundet ergeben sich Einstieg 30–45, Basis 25–45, Aufbau A/B bei zwei Tagen 35–55 und Aufbau A/B/C bei drei Tagen 30–50 min. Für eine Zusage obere Schätzung mit Budget vergleichen, Änderungen neu rechnen. Bei zu wenig Zeit für Aufbau Basis transparent anbieten, unter Basisbudget keine automatische Empfehlung. Pausen nicht zum Einhalten des Budgets verkürzen ([Review 2024](https://pubmed.ncbi.nlm.nih.gov/39205815/)).

Bei B3/C1 ist auch `close_grip_pulldown` mit passendem Griff möglich. Assistierte Klimmzüge bleiben wegen anderer Lastlogik und Anforderungen außerhalb dieser automatischen Auswahl. Der Fall ohne Treffer bezieht sich ausschließlich auf die geprüften Vorlagen. Ohne Platz 5 entfällt vor der erneuten Zeitprüfung auch ein Wechsel. Bei der Dreitagevorlage sind alle drei Tage vorab zu prüfen.

### Standardprüfung

Bestehender [Katalog und Reihenfolge](../../src/db/seedPlanV2.ts#L811) bleiben maßgeblich. Vier Studiotage, ästhetischer Fokus und bereits verträglicher Umfang. 16/22/20/22 Sätze, 8–16 Wdh. je nach Platz, 60–150 s. Meist 1–3 RIR als Empfehlung. Aufwärmplätze TA 1/2, LA 1/3, TB 1/2, LB 1/3. Mit obigem Modell ohne Zeitbonus für Arm-Paare und mit beiden Seiten 45–65 / 50–80 / 55–80 / 55–85 min. Maschinen, Kabel mit Griffen, Kurzhanteln, verstellbare Bank, Scott-Curl und Beinhebestation prüfen. TB6 bei fehlender Maschine → face_pulls nach Bestätigung. LA3 → seated_leg_curl würde LA4 verdoppeln und Hüftstreckung verlieren. LB5 → leg_extension ersetzt keine Adduktion. Beides nicht automatisch tauschen. Neue Nutzer bevorzugt in eine kürzere Vorlage führen. Bei Rückkehr und bewusster Standardwahl persönliche Kopie mit höchstens zwei Sätzen je Platz (10/16/14/16), 3–4 RIR und erneuter Lastprüfung anbieten. Kein automatischer Sprung auf 80 Sätze.

### Beispielprofile und erwartete Ergebnisse

„Voll“ bedeutet alle Geräte der jeweiligen Vorlage bestätigt, keine weiteren Ausschlüsse. Die Reihenfolge gilt für beide Vorschauwochen bei vollständigen Einheiten.

| Profil und Tage | Minuten, Ausstattung | Ziel und Praxis | Ergebnis je Einheit und Woche |
|---|---|---|---|
| Lea Mo/Do | 45, voll | Fitness, neu | A/B Einstieg 8+8, 3–4 RIR, 30–45 min. Nach Rückmeldung Basis 10+10 möglich. |
| Sam Di/Sa | 60, voll außer Schrägpresse | Aufbau, regelmäßig | A/B Aufbau, B1 horizontal, 13+13, 1–3 RIR, 35–55 min. A2 und B1 getrennt vergleichen. |
| Jo Mo/Mi/Fr | 45, voll außer sitzendem Beinbeuger, liegend vorhanden | Aufbau, nach längerer Pause | A/B/C Einstieg, dreimal liegend, 8+8+8, 3–4 RIR, 30–45 min. Danach Basis, kein automatisches Plus. |
| Kim Di/Do/So | 45, voll | Fitness, regelmäßig | A/B/C Basis 10+10+10, 2–3 RIR, 25–45 min. Nach So C folgt Di A. |
| Alex Mo/Mi/Fr | 60, voll | Aufbau, regelmäßig | A/B/C Aufbau 11+11+11, 1–3 RIR, 30–50 min. Zusatzsatz jeweils nur an Platz 1. |
| Robin Mo/Di/Do/Fr | 90, Standard außer Reverse Butterfly, Seil vorhanden | Ästhetik, an ähnlichen Umfang gewöhnt | Direkte Standardwahl TA/LA/TB/LB, TB6 Face Pulls 3×12–16, 75 s, 80 Sätze, 1–3 RIR, Zeiten siehe oben. |
| Toni Mo/Do | 60, weder Latzugmaschine noch Latzug am Kabel, sonst voll | Fitness, regelmäßig | Kein Treffer, B3 fehlt. Ausstattung korrigieren oder frei planen. Kein stiller Ersatz durch Rudern. |

### Benötigte Reviews

- **TRAIN-003** — Stimmen Vorschau, Start und Zeit je Modus überein? Plätze 1–4 und ihre Pausen schützen, zuerst Platz 5 kürzen. Kein Modus darf Sätze hinzufügen. War nur ein späterer Platz gekürzt, darf eine zuvor vollständig absolvierte, gleich belastete Übung bei gleicher Rolle, Lastart, Satz- und Wiederholungsvorgabe zur Progression zählen. Keine Freigabe aus 2/2 für 3/3, keinem vorgegebenen RIR Messwertstatus geben. A/B/C ohne Torso-Warnung, verpasste Termine, Umbenennen, 2/2 bzw. 3/3 und getrennte Standardserie prüfen.
- **UI-004 und Main** — Werden fehlende Geräte, geänderter Schwerpunkt und Rückfall auf Basis vor Übernahme sichtbar? Zeitspannen insbesondere für Neulinge und den Standard im Studio gegenmessen.

## SCI-004 Flexible Trainingsplanung, Übungskatalog, Markt und faire Fortschrittsbewertung

- **Status** — VORSCHLAG (Recherche 22.12.2026) zu [MAIN-002](MAIN_STRATEGY.md#main-002-trainingsbereich-premium-ux-und-marktpositionierung), aufbauend auf SCI-001 bis SCI-003.
- **Beschreibung** — Flexible Empfehlungen für Trainingstage, modularer Katalog und Ersatz, persönliches Leistungsdashboard sowie optionale kosmetische Entwicklungsstufen.
- **Begründung** — Erholung und Kraftleistung hängen von der realen Belastung und Ausführung ab. Die bisherige persönliche Kalibrierung kann nicht repräsentativ auf andere Nutzer übertragen werden. Marktbeobachtungen stützen den Wert schneller, zuverlässiger Abläufe und verständlicher Empfehlungen.
- **Vorteile** — Weniger ungültige Planungssituationen, bessere Eignung für unterschiedliche Nutzer, faire Erfolgserlebnisse und nachvollziehbare Empfehlungen.
- **Nachteile und Risiken** — Größerer Katalog erfordert Qualitätskontrolle. Einzelne Studien begründen keine individuellen Erholungsprognosen. Level und Maskottchen können unnötigen Trainingsdruck erzeugen. Marktbeobachtungen sind qualitative Momentaufnahmen.
- **Betroffene Bereiche** — Geführte Auswahl, Kalender, Geräte und Übungen, Workout, Verlauf, Levelmaterialien und Maskottchen.
- **Empfehlung** — Zuerst Kalenderfreiheit, Ersatz und Erfassung absichern, parallel die Vergleichbarkeit der Historie verbessern. Danach ein persönliches Dashboard und freiwillige kosmetische Motivation prüfen.

### 1. Trainingsregeln und aufeinanderfolgende Tage

**Evidenz:** Zwei kleine Studien zu drei aufeinanderfolgenden gegenüber verteilten Ganzkörpertagen (7 bzw. 12 Wochen) fanden ähnliche Kraft- und Körperzusammensetzungsveränderungen. Die 12-Wochen-Studie umfasste 30 junge Männer. Die Ergebnisse begründen Flexibilität, keine nachgewiesene Gleichwertigkeit für jedes Volumen oder jede Zielgruppe. [Yang et al. 2018](https://pubmed.ncbi.nlm.nih.gov/29967584/), [2016/2018](https://pubmed.ncbi.nlm.nih.gov/27682004/). Ein Review über 24 Untersuchungen identifiziert u. a. höheren Umfang, Versagen und anspruchsvolle exzentrische bzw. mehrgelenkige Belastung als mögliche Gründe für längere Erholung. [Recovery in Resistance Training Microcycle Construction, 2024](https://pubmed.ncbi.nlm.nih.gov/38689583/). Die [ACSM-Stellungnahme 2026](https://pubmed.ncbi.nlm.nih.gov/41843416/) begründet zielorientierte Belastung. [Refalo et al. 2025](https://pubmed.ncbi.nlm.nih.gov/40028215/) berichten ähnliche relative Hypertrophie bei Männern und Frauen im untersuchten Erwachsenenbereich.

**Ist-Stand:** `ux-lab/state/planning.ts::weekProblem` sperrt benachbarte Tage modulo sieben. MAIN-001 begrenzt die automatische Pilotempfehlung bisher auf verteilte Termine. Die Haupt-App nutzt grobe Torso-/Limbs-Kategorien und 18/42 Stunden (SCI-001). Die Abdeckung bei SCI-003 überschneidet sich auch bei wechselnder Reihenfolge: A, B und C enthalten jeweils Drücken, Beinpresse, Ziehen und Beinbeuger. Der Standard enthält direkte Arme an Limbs- und indirekte Arme an Torso-Tagen.

**Vorgeschlagene Kalenderregeln:** Alle gültigen Tage inklusive Sa/So und So/Mo sind auswählbar. Bei hoher Überschneidung verteilte Termine bevorzugen und konkrete betroffene Übungen bzw. Muskelgruppen zeigen. In freien Plänen und bei bewusster Übernahme keinen zeitbasierten Sperrmechanismus einsetzen. Für geführte unmittelbar aufeinanderfolgende Ganzkörpertage zunächst nur explizit geprüfte Varianten anbieten, andernfalls die Standardvorlage mit Hinweis zur eigenverantwortlichen Übernahme zeigen. Das erweitert die bisherige Pilotgrenze und benötigt Main-Freigabe.

| Terminfolge | Fachliche Empfehlung (SCI-003) |
|---|---|
| Mo/Do oder Mo/Mi/Fr | Einstieg, Basis, Aufbau nach Zeit/Ziel/Praxis. |
| Mo/Di oder Mo/Di/Do | A/B(/C) möglich. Bei Neueinstieg oder fehlender Erfahrung mit aufeinanderfolgenden Tagen Einstieg 8 Sätze/Einheit und 3–4 RIR, am Folgetag bei Bedarf reduzierte Variante anbieten. |
| Fr/Sa oder So/Mo | Dieselben Regeln. Kalendergrenze hat keine physiologische Bedeutung. Vergleich mit realen Logs des Vorzeitraums. |
| Mo/Di/Mi | Für Gewöhnte mit angemessenem Umfang individuell möglich. Für Neue/Wiedereinsteiger konservativ verteilen oder freiwillig eine leichtere mittlere Einheit wählen. Beispiel A8/B4/C8 = 20 Sätze: in B je ein Satz der Plätze 1–4, Platz 5 entfällt, 3–4 RIR und normale Pausen. Zu prüfender Entwurf. Keine automatische Normalprogression aus dieser gekürzten Einheit. Bei regelmäßigem Bedarf später ergänzenden Ober-/Unterkörper-/Ganzkörper-Zyklus fachlich prüfen. |
| Mo/Di/Do/Fr (Aesthetic) | Originalfolge möglich, falls Umfang bereits vertragen. Armüberschneidung bei Hinweisen berücksichtigen. Keine Gleichsetzung Limbs = ausschließlich Beine. |
| Ausfall, Teilabschluss, Zusatztraining | Zyklus/Termin nach TRAIN-001/003 fortführen. Für Erholung zählt die tatsächlich absolvierte Arbeit, einschließlich zusätzlicher Einheiten. Kein erzwungenes Nachholen oder Zusammenlegen aller Sätze. |

Vor Start bei Überschneidung optionale Frage „Wie fühlt sich dein Training heute an?“ mit „Wie gewohnt“, „Noch ermüdet“, „Beschwerden“. Bei Ermüdung gleiche oder geringere Last, weniger Zubehör oder bestätigte leichtere Variante anbieten. Bei neuen belastungsabhängigen Schmerzen entsprechende Übung auslassen bzw. Belastung abbrechen und bei anhaltenden/ungewöhnlichen Symptomen abklären. Keine Diagnose, kein Erholungsprozentwert. RIR-Vorgabe von gemeldeter Anstrengung trennen. Warnung auf Zeit, tatsächliche Sätze und Überschneidung stützen, nicht auf ID-Präfix oder geschätzte ZNS-Erholung. Erfahrung, zuletzt vertragenen Umfang und Ziel stärker gewichten als Alter, Geschlecht oder Gewicht. Für Maximalkraft sind spezifische Hauptübungen, höhere Lasten und längere Pausen entscheidend. SCI-003 bleibt vorerst allgemeine Kraft und Muskelaufbau, kein Spezialprogramm.

### 2. Erweiterter Übungs- und Ausstattungskatalog

Der Seed-Katalog enthält 51 Übungen. Der Typ `Exercise` speichert bislang Muskeln, vier Lasttypen, Einseitigkeit, Schritt, Hinweise und Einstellungen. Das Labor erfasst überwiegend die benötigten konkreten Studiostationen. Gerätepräsenz, Übung, ausführbare Variante und lokale Lastreferenz sollen getrennt sein. Freie Gewichte und Geräte zeigen im Durchschnitt vergleichbare Hypertrophie, Kraftzuwächse sind bewegungs-/modalitätsspezifisch ([Metaanalyse 2023](https://pubmed.ncbi.nlm.nih.gov/37582807/)).

**Katalogziel** (Beispiele für Bewegung und Ausstattung; vorhandene Übungen vorrangig nutzen, neue Varianten fachlich prüfen):

| Bewegung | Maschinen | Freihantel | Kabel | Eigengewicht/Heim |
|---|---|---|---|---|
| Knie dominant | Beinpresse, Hack Squat, Smith | Goblet/Split Squat, neu Langhantel-Kniebeuge | neu Kabel-Kniebeuge | neu Kniebeuge, Ausfallschritt, Step-up |
| Hüftstreckung | Hyperextension, neu Hip-Thrust-Maschine | KH-RDL, neu LH-RDL, Hip Thrust/Kreuzheben | neu Pull-through | neu Glute Bridge, einbeinig |
| Kniebeugung | Sitzend/liegend | — | neu Beinbeuger mit Fußmanschette | neu Slider Leg Curl, Bandcurl |
| Kniestreckung | Beinstrecker | — | neu Kniestreckung mit Manschette | Kniebeuge als anderer Schwerpunkt, keine exakte Kopie |
| Brustdrücken | Brustpresse flach/schräg | KH-Bankdrücken, neu LH-Bankdrücken | neu Kabel-Brustdrücken | neu Liegestütz normal/erhöht |
| Schulterdrücken | Schulterpresse | KH sitzend, neu LH-Überkopfdrücken | neu Kabel-Schulterdrücken | neu Pike Push-up (erfahren) |
| Vertikales Ziehen | Latzug, assistierter Klimmzug | — | Latzug mit Stange/Parallelgriff | neu Klimmzug, Band-Latzug |
| Horizontales Ziehen | Rudermaschine | KH-Rudern, neu LH-Rudern | Sitzendes Rudern | neu Inverted Row, Bandrudern |
| Schulter/Brust Isolation | Seitheben, Butterfly, Reverse Fly | KH-Seitheben, neu KH-Reverse Fly | Fly, Seitheben, Face Pull | neu Band-Seitheben, Band Pull-apart |
| Arme | Scott-Curl, neu Bizeps-/Trizepsmaschine | KH-Curls/French Press, neu SZ-Curl | Curls, Pushdown, Overhead | neu Bandcurls, unterstützte enge Liegestütze |
| Waden | Stehend/Beinpresse, neu sitzend | neu KH-Wadenheben | — | neu ein-/beidbeinig mit sicherem Halt |
| Rumpf | Bauchmaschine, Beinheben | neu belasteter Crunch | Kabel-Crunch, neu Pallof Press | Reverse Crunch, neu Dead Bug, Plank/Side Plank |
| Hüftad-/abduktion | Adduktoren, neu Abduktoren | — | neu mit Manschette | neu Bandvarianten |

P0 Ausstattung nach Bewegungsmöglichkeiten filtern: Maschinen (auch eigene Stationen), Kabel hoch/tief/verstellbar, verfügbare Griffe/Seil/Manschette, Lang-/SZ-Hantel mit Scheiben und Rack/Sicherungen, Kurzhanteln (fest/verstellbar), Flach-/Schrägbank, Klimmzugstange, Bänder samt sicherem Anker, Matte und stabile erhöhte Fläche. Mehrere lokale Trainingsorte/Settings später ergänzen. Unbekannte Ausstattung erfordert Bestätigung. Katalog zuerst um die häufig benötigten Grundübungen und Heimvarianten erweitern. Keine neue automatische Heimvorlage allein aus einzelnen neuen IDs ableiten.

**Ersatzqualität** (Trainingszweck → vergleichbarer Bewegungsbereich, Muskelbeteiligung, Anstrengung, Gerät, Lastart, Zeit, Präferenz/Ausschluss):

- Gute situative Kandidaten: Brustpresse ↔ KH-Bankdrücken; Rudermaschine ↔ brustgestütztes KH-Rudern; sitzender ↔ liegender Beinbeuger; Latzug ↔ geeigneter Klimmzug bei passender Schwierigkeit. Last kalibrieren, Zeit und ggf. Wiederholungen/Pause prüfen, eigene Historie behalten.
- Schwerpunkt-/Anforderungswechsel bestätigen: Beinpresse ↔ Goblet Squat (Stabilität und erreichbare Last), RDL ↔ Glute Bridge/Hyperextension (andere Muskelgewichtung), Face Pull ↔ Reverse Fly, Latziehen ↔ Rudern, Kniebeuge ↔ Beinstrecker. Letztere zwei Fälle sind nur Neukonfiguration des Plans, kein automatischer 1:1-Ersatz. RDL → Beinbeuger und Adduktion → Beinstrecker aus SCI-003 bleiben ungeeignet als automatischer Ersatz.
- Bei keinem Treffer gezielte Konfliktlösung mit Gerät bestätigen/Alternative auswählen/optionalen Platz entfernen. Übungsausfall im Pflichtbereich sichtbar prüfen. Einmaliger Tausch und dauerhafte Änderung klar unterscheiden. Bereits absolvierte Sätze erhalten. Bei Änderung der Geräteübersetzung oder Ausführung neue Vergleichsreferenz starten. Eine ausgefallene Übung durch späteres Rückkehren ermöglichen.

**Eigene Übung:** Minimale Eingabe Name, Messart (Wiederholungen, Last + Wdh., Unterstützung + Wdh., Zeit oder Bandstufe), Lastkonvention (gesamt, je Hand, Zusatzgewicht, Hilfe; einschließlich kg/lb und ggf. Stangengewicht), beidseitig/einseitig (je Seite oder getrennte L/R-Werte). Muskel-/Bewegungszuordnung und nötige Geräte erfragen, „unbekannt“ erlauben. Geräteschritt/konkrete verfügbare Stufen nur für lastbasierte Empfehlungen nötig. Optionale Hinweise, Griff, Sitz, ROM, sekundäre Muskeln, Alternativen, Foto und persönliche Ausschlüsse. Übungs-ID, Variante und konkrete Geräteinstanz unterscheidbar. Bestätigte Eingaben dürfen später ergänzt werden. Ohne ausreichende Metadaten bleibt Logging möglich, Muskelstatistik/Autovorschlag/Kraftreferenz ggf. aussetzen. Gerätewechsel, Bandfarbe, Körpergewichtsvariation und Zeitübungen separat behandeln. Keine Epley-Schätzung aus Haltezeit oder Bandstufe.

### 3. Wettbewerbs- und Nutzerforschung (22.12.2026)

Gezielte qualitative Stichprobe über öffentliche US-Store-Listings, Google Play (teils länderspezifisch), Reddit und YouTube. Bewertungen und Releaseangaben sind Momentaufnahmen. Die vorliegenden Rezensionen wurden nicht repräsentativ oder zufällig gezogen. Einträge zu Problemen können ältere Versionen betreffen. Produktdokumentation bestätigt veröffentlichte Funktionen, nicht deren sportwissenschaftliche Überlegenheit. Keine aktiven Nutzungszahlen, Kündigungsquoten oder Zahlungsbereitschaft ableitbar.

| App / Signal | Beobachtung und Produktbezug |
|---|---|
| Hevy | Schnelles Vorbefüllen, Resttimer, Vorlagen und Watch/Social. US Google Play 4,9/304 Tsd. Reviews. iOS 3.5.0 (11.12.2026) bewirbt flüssigere ProMotion-Darstellung, neue Watch-Anwendung und Jahres-PRs. Trainer seit März 2026 in Pro. Reddit 06.12.2026 lobt schnellen Start, Eingabe und spontane Änderung. 30.09.2026 Wunsch nach Muskelkarte und Dauer auch in eigenen Vorlagen, plattformabhängiger Ansicht. [Play](https://play.google.com/store/apps/details?gl=US&hl=en_US&id=com.hevy), [iOS](https://apps.apple.com/us/app/hevy-workout-tracker-gym-log/id1458862350), [Reddit Logging](https://www.reddit.com/r/workout/comments/1ydwuiw/do_you_log_your_workouts_what_app_do_you_use/), [Planvorschau](https://www.reddit.com/r/Hevy/comments/1wu0mod/why_is_the_muscle_map_only_for_trainer_workouts/), [offizielles YouTube](https://www.youtube.com/watch?v=DcGawOfDqk4). |
| Strong | Klassischer, schneller Logger, unterschiedliche Satztypen, Pausen, CSV, Apple Watch. US Play 4,3/42,8 Tsd., iOS 4,9/109 Tsd. Rezensionen loben Historie, berichten Sync-Probleme und Grenzen bei Export/Import oder Preis. Release Notes nennen zahlreiche Sync-/Datenkorrekturen. Reddit Juni–Oktober 2026 berichtet Watch-Sync und Timer, teils Betaversionen. [Play](https://play.google.com/store/apps/details?hl=en_US&id=io.strongapp.strong), [iOS-Reviews](https://apps.apple.com/us/app/strong-workout-tracker-gym-log/id464254577?platform=iphone&see-all=reviews), [Reddit](https://www.reddit.com/r/strongapp/comments/1uahz20/ios_27_and_watchos_syncing_issues_want_to_share/). |
| Fitbod | Automatisch generierte Einheiten, Geräteprofile, Anpassung nach Historie und modellierter Muskelerholung (100% nach 7 Tagen). US Play 4,5/32,5 Tsd. Nutzer loben Unterstützung beim Einstieg. Reddit August 2026 berichtet unpassende Dauer (auch kürzer als geplant) und wiederkehrende unerwünschte Übungen. Anbieter erklärt die Dauer als Schätzung und bietet manuelle Anpassung. [Play](https://play.google.com/store/apps/details?gl=US&hl=en&id=com.fitbod.fitbod), [Algorithmus](https://help.fitbod.me/hc/en-us/articles/16254175592215-Fitbod-s-Algorithm-Q-A), [Erholungsmodell](https://fitbod.me/blog/muscle-recovery/), [Reddit](https://www.reddit.com/r/fitbod/comments/1vfwf2u/workouts_way_too_short/). |
| Alpha Progression | Plan, Satzempfehlungen, verfügbare Gewichtsstufen, optionale RIR, Deload, Geräteprofile. Play 4,8/21,7 Tsd., US iOS 4,9/2,4 Tsd. Reviews schätzen Lernhilfe und nachvollziehbare Progression. Einzelne berichten über Preis, unauffälligen Timer und versteckte RIR-Einstellung (Reddit 31.08.–02.09.2026). [Play](https://play.google.com/store/apps/details?hl=en&id=com.alphaprogression.alphaprogression), [iOS-Reviews](https://apps.apple.com/us/app/alpha-progression-gym-tracker/id1462277793?platform=iphone&see-all=reviews), [Algorithmus, aktualisiert 02.10.2026](https://alphaprogression.com/en/glossary/progression-recommendations), [Reddit](https://www.reddit.com/r/alphaprogression/comments/1w3kdbh/app_beginner_question/). |
| MacroFactor Workouts | Wichtiger neuer Premium-Wettbewerber, Smart Progression, RIR, Laststufen, links/rechts, Ersatz und Warm-up. US iOS 4,8/5,3 Tsd. Reviews loben Anpassung nach dem ersten Log. Reddit Mai 2026 berichtet unerwartet hohe Wiederholungsziele und kg/lb-Gerätestufenprobleme. [iOS](https://apps.apple.com/us/app/macrofactor-workouts-tracker/id6737156524), [Smart Progression](https://help.macrofactorapp.com/en/articles/305-understanding-and-using-smart-progressions), [Reddit](https://www.reddit.com/r/MacroFactor/comments/1tkudre/workouts_app/), [YouTube Erfahrungsbericht](https://www.youtube.com/watch?v=1Lk1z_a4c4c) (Beschreibung zugänglich, Video/Kommentare nicht vollständig ausgewertet). |
| Caliber / GymRats / Finch | Caliber bewirbt Kraft-/Balance-Scores und menschliches Coaching. GymRats setzt auf flexible Gruppen-Challenges. Finch zeigt die Attraktivität freiwilliger Begleiter bei Alltagsgewohnheiten (benachbarter Markt). Kein Nachweis für Krafttraining oder virale Effekte. [Caliber](https://apps.apple.com/us/app/caliber-strength-training/id1482405410), [GymRats](https://play.google.com/store/apps/details?hl=en&id=com.hasz.gymrats.app), [Finch](https://apps.apple.com/us/app/finch-self-care-pet/id1528595748?platform=iphone&see-all=reviews). |

Wiederkehrende Signale über mehrere Quellen: Schnelle Logs mit letzten Werten/Timer, freie Änderungen, verlässliche Historie und verständliche Progression sind wertvoll. Unerwartete Empfehlungen, versteckte Einstellungen, Sync-/Timer-Fehler, fehlende Ausstattung und unpassende Dauer erzeugen Korrekturarbeit. Preis und künstliche Beschränkungen werden in einzelnen Reviews erwähnt. Instagram/TikTok-Kommentare wurden nicht systematisch erhoben, auch Nutzungsfrequenz je Funktion bleibt unbekannt. Markt ist bei Automatisierung fortgeschritten, daher liegen Differenzierungschancen in wenigen Interaktionen, Korrekturfreiheit, Gerätepräzision, nachvollziehbaren Ursachen und verlässlicher lokaler Leistung. Watch/Sync langfristig prüfen. Möglicher bezahlter Nutzen: alltagstaugliche adaptive Planvarianten und vertiefte Analysen. Kernlogging, Datenexport und grundlegende Planfreiheit als vollständige Basis. Keine Preis- oder Umsatzprognose aus Ratings.

### 4. Fortschrittsdashboard und faire Bewertung

**Ist-Stand:** `engine/standards.ts` setzt männliche 80-kg-Referenzen an, skaliert mit 0,4 + 0,6 × (kg/80), fällt bei Custom Exercises auf Startgewichtfaktoren zurück und mittelt die aktuell bewerteten Übungen und Muskelgruppen. Ein geänderter Übungsmix ändert dadurch den Score ohne Leistungsänderung. Im Gruppenvergleich wird aktuelles Körpergewicht auch für jüngste historische Sätze verwendet. `progression.ts` schätzt e1RM aus Last × (1 + Wdh./30) bei >1 Wdh., bei Eigengewicht/Assistenz mit modellierter effektiver Last. `workoutActions.ts` meldet PR, wenn das geschätzte Maximum die bisherige Historie überschreitet. Lastsprünge, neue Geräte und hohe Wiederholungszahlen können das Ergebnis verzerren. SCI-001: Wochenzielbuckets und 3-Workout-Serie sind planbezogene Altwerte.

**Evidenz:** Relative Kraft hängt u. a. von Übung, Alter, Geschlecht und Körpergewicht ab. Die Normstudie mit 809.986 Wettkampfeinträgen betrifft Wettkampf-Powerlifting in drei Übungen, keine Norm für Maschinen und allgemeine Gym-Nutzer ([2024](https://pubmed.ncbi.nlm.nih.gov/39060209/)). Eine Metaregression aus 269 Studien zeigt interindividuelle und bewegungsspezifische Variation der Beziehung zwischen Wdh. und %1RM ([2024](https://pubmed.ncbi.nlm.nih.gov/37792272/)). Leistungszuwachs ist auch durch Technik/neuronale Anpassungen erklärbar. Protokollierte Sätze bzw. Kraftwerte messen keinen tatsächlichen Muskelzuwachs.

**Dashboard:** Home priorisiert nächsten Schritt, Wochenziel, letzte persönliche Leistung und optional den Begleiter. Dashboard zeigt:

1. **Planerfüllung:** z. B. 2/2 bestätigte Termine als Erfolg, 3/3 gleichwertig. Ruhewoche aus Erfolgsnenner ausnehmen. Teilabschlüsse nach expliziter Statusregel, tatsächliche Arbeit immer erfassen. Änderungen im laufenden Zeitraum bestätigen und historisches Soll festhalten.
2. **Kraftentwicklung:** Last bei gleicher Wiederholungszahl, Wdh. bei gleicher Last, Satzverlauf, optional geschätzte Maximalkraft (als e1RM bezeichnet). Je Übung/Variante/Instanz, Lastart, Technik/Setup und vergleichbarer Ausführung. Trend mit Rohwerten, bei geringer Stichprobe „noch wenige Daten“. e1RM eher für geeignete, niedrigere bis moderate Wiederholungszahlen und ähnliche Anstrengung verwenden, vorerst kein allgemeiner Dezimal-Score. Vorschlag: als technischer Filter 2–10 Wdh. für e1RM-Trend; echte 1RM-Tests separat. Dieser Bereich ist konservative Produktregel, keine universelle Validitätsgrenze.
3. **Muskelgruppen-Ansicht:** tatsächlich direkt zugeordnete Arbeitssätze und Häufigkeit im rollierenden 7/28-Tage-Fenster, geplante Sätze optional als eigener Bezug. Indirekte Beanspruchung qualitativ sichtbar (SCI-001). Farbe nach Trainingsverteilung; Stärke nur über vergleichbare Einzelübungen. „Noch nicht bewertet“ bei fehlenden Daten. Kein Prozentwert für Muskelwachstum/Erholung und keine Durchschnittsnote über wechselnde Übungen.
4. **PRs:** erster Log als Ausgangspunkt. Rekorde für mehr Wdh. bei gleicher Last, mehr Last bei gleicher Wdh., ggf. geeignete e1RM-Rekorde und weniger Hilfe bei gleicher Wdh. Identische Bedingungen, Aufwärmsätze ausschließen, kleinste Laststufe beachten, Korrektur geloggter Daten muss PR neu berechnen. Rekord darf auch aus Teiltraining stammen. PR-Feier nach Abschluss, kein Anreiz, Versagen/Extra-Sätze zu produzieren. Jahres-PR optional neben Allzeit-PR.
5. **Kontext:** Planrevision, Gerätemodell/Instanz, Lastkonvention, historisches Körpergewicht (falls relevant und bekannt), tatsächliche Satzart und gemeldete RIR. Bei fehlender Referenz Rohdaten anbieten. Relative Kraft nach Körpergewicht optional bei geeigneter Übung und bekanntem Gewicht. Keine automatische Anpassung des alten 80-kg-Modells allein durch Geschlecht. Externe Normen nur mit dokumentierter Vergleichspopulation, Methodik, Ausführung und Stichprobe. Keine Pflicht für sensible Demografie im allgemeinen Logging.

### 5. Fitnesslevel und Maskottchen

Ein Review mit 36 randomisierten Studien (10.079 Personen, überwiegend allgemeine Aktivität bzw. Gewichtsziele) findet kleine/triviale Vorteile gamifizierter Apps, u. a. rund 489 Schritte/Tag zusätzlich. Keine direkte Evidenz für langfristiges Krafttraining, einen bestimmten Avatar oder ein Levelmodell. [Systematischer Review 2024/2025](https://pubmed.ncbi.nlm.nih.gov/39764571/). Eine Übersicht über 66 Studien unterstützt die Bedeutung autonomer Motivation und Kompetenz für Bewegungsverhalten. [Teixeira et al. 2012](https://pubmed.ncbi.nlm.nih.gov/22726453/).

**Empfehlung:** Marmorlevel und Maskottchen als freiwilliges Belohnungs-/Entwicklungssystem, unabhängig von maximaler Last, Körperbild und unvalidierten Kraftnormen. Design-Lab-Farbwahl Base/Bronze/Silver/Gold/Platinum ist bisher ein visueller Zustand. Drei Ansätze geprüft: Absolutkraft-Level (unfair ohne passende Normen), relativer Kraftzuwachs (Einsteigerbonus, Plateaustruktur und Übungswechsel), persönliche Meilensteine/Planerfüllung (bevorzugt). Beispiel zur UX-Prüfung: Bronze nach 4, Silber nach 12, Gold nach 24, Platin nach 52 erfüllten Trainingswochen kumulativ. Reines Belohnungsmodell ohne physiologische Bedeutung, Schwellen Hypothese. Max. ein Fortschrittsschritt je Woche, geplante Pause neutral, Steigerung erst ab bestätigtem persönlichen Soll (mindestens ein Termin), keine Mehrpunkte für Übererfüllung, kein Downgrade. Vor Trainierenden mit bereits hoher Erfahrung, pausierten/editierten Logs und Wochenzielwechsel prüfen. Bestehende Historie nachvollziehbar übernehmen, unbekannte alte Wochenziele nicht erfinden. Alternativ beibehaltene visuelle Level ganz frei wählbar plus getrennte Meilensteine.

Begleiter offen für alle Geschlechter, Figur frei wählen, Entwicklung über bestätigte Wochen und persönliche Meilensteine, optionale kleine Animation. Keine Traurigkeit, Gewichtsänderung, Krankheit oder Verlust bei Ruhe und Trainingspause. Abschaltbar ohne funktionalen Nachteil. Keine tägliche Pflegepflicht, Zufallsbelohnungen, Kalorien-/Körperästhetik- oder Lastwettbewerbe. Premium-Farben bzw. kosmetische Varianten allenfalls freiwillig, Leistungstransparenz stets erhalten. Prototyp an Nutzern mit und ohne Interesse prüfen; wahrgenommene Autonomie, Trainingsfreude, Zielerfüllung über 8–12 Wochen, Abschaltrate und unerwünschten Trainingsdruck erfassen. Keine Behauptung, dass ein Begleiter Muskelaufbau oder langfristige Bindung verursacht.

### Priorisierung und fachübergreifende Gegenprüfung

| Rang | Vorschlag | Nutzerwert / Aufwand |
|---|---|---|
| 1 | Tagessperre durch differenzierte Hinweise/Varianten ersetzen und real ausgeführtes Training beachten | sehr hoch / mittel |
| 2 | Auswahl/Bestätigung von Ausstattung und klare Ersatzregeln, eigene Geräte | sehr hoch / mittel |
| 3 | Richtige Satz-/Lastkonventionen, stabile Historie, verlässliche Timer und schnelles Logging | sehr hoch / mittel–hoch |
| 4 | 2/2 und 3/3 als persönliche Wochenziele, Teilabschluss, transparente Primärsätze | hoch / mittel |
| 5 | Eigene Übungen mit wenigen Pflichtfeldern, Kataloglücken schrittweise schließen | hoch / mittel–hoch |
| 6 | Vergleichbare Trends/PRs und keine universelle Kraftklassifizierung bei fehlender Norm | hoch / mittel–hoch |
| 7 | Geprüfte 30-Minuten- und Heimvarianten, optionale Zielprioritäten | hoch / mittel–hoch |
| 8 | Kurze erklärbare adaptive Planvarianten, später individuelle Dauerabschätzung | hoch / hoch |
| 9 | Optionale kosmetische Level und Begleiter zunächst prototypisch | unklar–mittel / gering–mittel |
| 10 | Watch/Sync, externe Referenzdaten, weitreichende Automatik erst mit belegtem Bedarf | potenziell hoch / hoch |

- **Training Engine** — Mo/Di/Do, Mo/Di/Mi, Sa/So, So/Mo und Aesthetic mit direkter Armarbeit prüfen. Geänderte Wochentage dürfen Soll/Queue und Progression nicht verfälschen. Leichte Variante B4 mit normalem Pausenmodell und Warm-up prüfen. Keine automatische Erhöhung aus Teil-/Express- oder leichter Einheit. Geräte- und Bewegungsausschlüsse unabhängig von zusammengefassten Alternativen prüfen.
- **Architecture** — Varianten/Instanzen, Lastarten, links/rechts, kg/lb-Stufen, RIR und historisches Gewicht/muscle mapping versionieren; Korrekturen und Migration auf PR, Verlauf und Levels prüfen.
- **UI/UX** — Ein Gerät bestätigen, Ersatz wählen, bei Zeitknappheit Modus wechseln und direkt starten jeweils mit geringer Klickzahl. Dashboard bei fehlenden Daten, älteren Logs und Planwechsel testen. Level/Figur optional, keinerlei Trainings- oder Erholungsdruck. Nutzertests mit unterschiedlichen Geschlechtern, Körpergewichten, Erfahrung und Zeitbudget.
- **Main** — Erweiterung der Pilotgrenze für zusammenliegende Tage, Priorität Katalog/30-Minuten-Plan, Entscheidung persönliche Meilensteine versus Kraftnormen und wirtschaftlichen Mehrwert prüfen. Queue-Zuständigkeit verbleibt bei Main.

## SCI-005 Muskelatlas und belastbare Leistungsvergleiche
- **Status:** VORSCHLAG · 23.12.2026 · Fachreview zu [UI-011](UI_UX.md#ui-011-dashboard-und-muskelatlas) im [laufenden Review](REVIEW_QUEUE.md) · MAIN-002, SCI-004, TRAIN-005
- **Beschreibung:** Die Übersicht zeigt eine nachvollziehbare Leistungsveränderung und die Trainingshäufigkeit. Als erste Detailkarte eignet sich der Atlas mit gleichwertiger Liste, sofern die Zuordnung stimmt.
- **Begründung:** Sätze beschreiben protokolliertes Training. Vergleichbare Übungsleistungen zeigen, was jemand bewältigt hat. Beide erlauben allein keine Aussage über Muskelwachstum oder Erholung.
- **Vorteile:** Ohne zusätzliche Pflichtangaben verständlich, auch bei wenig Historie und Plänen ohne Armübungen.
- **Nachteile und Risiken:** Ein Hauptmuskel vereinfacht Mehrgelenkübungen. Strenge Vergleiche lassen Lücken. Alte Logs erlauben teils keine Rekonstruktion.
- **Betroffene Bereiche:** Übungskatalog, Abschluss, Historie, Atlas, Rekorde und Kraftlevel.
- **Benötigte Reviews:** Training Engine, UI/UX und Main, Prüffälle unten.
- **Empfehlung:** Zuerst Zuordnung und Rohwerte absichern, danach Trends und erst nach Nutzertest kostenpflichtige Interpretation.

### Befund und Evidenz

- **Bestand.** Im Standardzyklus aus `src/db/seedPlanV2.ts` ergeben die vier Vorlagen mit Erstwahl und allen Zielsätzen 80 geplante Arbeitssätze. Die sechs Summen aus `src/engine/recomp.ts` verdecken die Verteilung. Das ist ein Testfall für einen vollständigen Zyklus, kein allgemeines Wochensoll.
- **Hohe Evidenz auf Gruppenebene.** [Pelland et al., 2026](https://pubmed.ncbi.nlm.nih.gov/41343037/) fanden für indirekte Sätze mit Gewicht 0,5 die stärkste relative Unterstützung gegenüber 0 oder 1. Das validiert weder jeden Katalogeintrag noch einen individuellen Umrechnungsfaktor. Bei Männern und Frauen sind relative Muskelzuwächse im Mittel ähnlich [Refalo et al., 2025](https://pubmed.ncbi.nlm.nih.gov/40028215/). Daraus folgt keine allgemeine Kraftnorm.
- **Hohe Evidenz für Grenzen der Vergleichbarkeit.** Kraftzuwächse hängen vom getesteten Gerät bzw. der Bewegung ab [Haugen et al., 2023](https://pubmed.ncbi.nlm.nih.gov/37582807/). Bei gleichem Prozentsatz des Einwiederholungsmaximums variiert die mögliche Wiederholungszahl zwischen Personen und Übungen [Nuzzo et al., 2024](https://pubmed.ncbi.nlm.nih.gov/37792272/). Die folgenden Anzeige- und Trendregeln sind Produktvorschläge.

### Atlas und Zählregeln

| Getrennt auswertbare Bereiche | Primäre Sätze im Testzyklus |
|---|---|
| Brust gesamt, optional nach Übungsschwerpunkt | 11, davon 5 mit Fokus obere Brust und 6 allgemein |
| Latissimus / oberer Rücken | 9 / 3 |
| Vordere / seitliche / hintere Schulter | 2 / 8 / 3 |
| Bizeps / Trizeps | 6 / 6 |
| Quadrizeps / Beinbeuger / Gesäß / Adduktoren | 5 / 8 / 5 / 2 |
| Waden / Bauch | 6 / 6 |

- **14 Bereiche aus 15 Katalogwerten.** Nur die Brust zusammenführen, da „Brust“ die obere Brust einschließt. Die übrigen Bereiche haben getrennte Übungsschwerpunkte. Übersicht darf sie bündeln. Keine erfundenen Unterteilungen wie untere Brust oder einzelne Trizepsköpfe. Nicht erfasste Regionen wie Rückenstrecker auslassen.
- **„Sätze als Hauptziel“ und „zusätzlich beteiligt“** genügen mit Erklärung und Übungsliste. Pro abgeschlossenem Arbeitssatz einmal das Hauptziel zählen. Aufwärmen ausschließen, ein protokolliertes Seitenpaar einmal zählen. Nebenrollen nur bei geprüfter Zuordnung separat zeigen, ohne Addition zur Gesamtzahl oder Einfärbung als Hauptziel. Drei Sätze Schräg-Brustpresse und zwei Trizepsdrücken ergeben fünf Sätze insgesamt, Brust 3, Trizeps 2 plus 3 Beteiligungen, vordere Schulter 0 plus 3. Keine automatische Volumenerhöhung bei null Hauptzielsätzen.
- **Datenqualität zuerst.** `workoutActions.ts` setzt bei fehlender Übung Brust ein. `recomp.ts` bevorzugt die heutige Zuordnung vor der gespeicherten. Historische Zuordnung bewahren, fehlende Zuordnung separat zählen, verdächtige Altwerte kennzeichnen. `LoggedExerciseEntry` speichert keine Nebenrollen. Ohne gesicherte Version diese als unbekannt behandeln. Kein Log = keine Daten, vollständige Logs ohne Treffer = 0, Lücken = unvollständig.
- **Zeitraum.** Gleiche Skala in Sätzen für alle Regionen, über Übung und Trainingstag auflösbar. Identische lokale Datumsgrenzen für Liste, Karte und Vergleich. Tatsächlich absolvierte Sätze inklusive Zusatztraining zeigen, Planerfüllung getrennt nur bei rekonstruierbarem Soll. Bei laufender Woche gleiche verstrichene Tage vergleichen. Keine pauschale Umrechnung von 90 Tagen in zwölf Wochen.

### Leistung, Zielgruppe und Priorität

1. **Hoher Nutzen, geringerer Aufwand.** Einsteiger sehen Trainingstage, letzten vergleichbaren Arbeitssatz und die nächste erreichbare Wiederholung im Planbereich. Erste Einheit als Ausgangswert. Wiederholungsrekord bei gleicher Last oder Lastrekord bei gleicher Wiederholungszahl gegenüber allen früheren vergleichbaren Sätzen. Beispiel 50 kg × 8 → 50 × 9. Bei 52,5 × 7 beide Werte zeigen, Richtung offen. Der aktuelle PR in `workoutActions.ts` vergleicht geschätzte Maxima und braucht eine entsprechende Bezeichnung.
2. **Hoher Nutzen, mittlerer bis hoher Aufwand.** Für Kraft den ersten regulären Arbeitssatz derselben Variante, Maschine, Lastart und möglichst ähnlichen Ausführung, Reihenfolge, Pause und Anstrengung vergleichen. Für Muskelaufbau zusätzlich Wiederholungen über gleich viele Sätze bei gleicher Last und Satzverteilung je Region zeigen. Mehr Tonnage durch Zusatzsätze allein belegt keinen Kraftgewinn. Bei Klimmzügen Wiederholungen, damaliges Körpergewicht und Zusatzlast bzw. Hilfe getrennt ausweisen. Fehlendes historisches Gewicht begrenzt den Vergleich. Keine Rekordübernahme bei Gerätewechsel.
3. **Fortgeschrittene, mittlerer Aufwand nach Datenprüfung.** Als testbare Heuristik bei gleicher Last den Median der ersten Arbeitssätze aus drei vergleichbaren Einheiten festhalten. Übertreffen mindestens zwei der nächsten drei diesen Wert, „wiederholt mehr Wiederholungen“ anzeigen. Beispiel 8/8/8 → 9/8/9 erfüllt, 10/8/8 ergibt nur einen Einzelrekord bei vorher maximal 8. Bei Lastwechsel eigene Reihe. Leichte oder verkürzte Einheiten separat betrachten. Vorbelegtes RIR „optimal“ liefert keine Bestätigung. Auch ein wiederholtes Plus kann Techniklernen oder höhere Anstrengung widerspiegeln. Geschätztes 1RM nur ergänzend bei ähnlichen Wiederholungsbereichen. Eigene Leistung vor Gesamtlevel, dessen Mittelwert sich bei Übungswechsel verschieben kann. Keine geschlechts- oder gewichtsübergreifende Rangfolge aus der 80-kg-Skala.
4. **Premium-Hypothese, hoher Aufwand.** [Hevy](https://www.hevyapp.com/features/muscle-group-workout-chart/) zeigt Muskelverteilungen, [Alpha Progression Pro](https://alphaprogression.com/en/glossary/progression-recommendations) empfiehlt Satzwerte. Ein bezahlbarer Zusatznutzen könnte ein Trainingsblockvergleich mit nachvollziehbarer Erklärung sein. Etwa „Mehr Brustsätze, gleiche Leistung an der Brustpresse. Zwei neue Geräte sind vom Vergleich ausgenommen.“ Rohdaten, Korrekturen und Rekorde frei zugänglich lassen. Gegen einfache Verlaufskurve testen, ob Nutzer schneller eine passende Folgemaßnahme wählen und für wiederkehrende Auswertungen bezahlen würden. Keine belastbare Zahlungsbereitschaft aus Konkurrenzfunktionen ableiten.

### Offene Gegenprüfungen im bestehenden UI-011-Review

- **Training Engine:** Bleiben fünf Wadensätze bei null Bauchsätzen? Werden nach Korrektur von neun auf acht Wiederholungen Rekord und Trend neu berechnet? Bleiben bei Katalogwechsel und gelöschter Übung alte Summen stabil? Stimmen 7/28/90 Tage inklusive Zusatztraining und Planwechsel überein?
- **UI/UX:** Erkennen Nutzer bei null primären Trizepssätzen und drei Drucksätzen die Beteiligung und unterscheiden sie fehlende Daten von null? Zeigen gleiche Satzanzahlen überall dieselbe Farbstufe?
- **Main:** Atlas als erste Detailkarte nach Datenprüfung priorisieren? Erklärten Blockvergleich vor Entwicklung mit Einsteigern und Fortgeschrittenen gegen die kostenlose Übersicht testen?
