# Review Queue

Zentrale Übersicht für Reviews, Rückfragen, Konflikte und anstehende Entscheidungen. Die Queue ist ein Register, kein Diskussionsprotokoll. Fachliche Begründungen stehen in der verlinkten Experten-Datei.

## Statuswerte

`VORSCHLAG` · `IN REVIEW` · `ÜBERARBEITUNG` · `FREIGABE AUSSTEHEND` · `FREIGEGEBEN` · `ABGELEHNT` · `UMGESETZT`

## Offene Reviews und Entscheidungen

| ID | Thema / Vorschlagslink | Status | Zuständig | Review durch | Nächster Schritt |
|---|---|---|---|---|---|
| MAIN-001 | [Persönlicher Trainingsplan und Einstieg](MAIN_STRATEGY.md#main-001-persönlicher-trainingsplan-und-einstieg) | FREIGEGEBEN | Main | SCI-002/003, TRAIN-003/004, ARCH-003, UI-004 | Strategie freigegeben. Designleitung bereitet UX-Vorschau vor. Zeitmessung und Modusregeln offen. Keine Implementierungsfreigabe. |
| MAIN-002 | [Trainingsbereich, Premium-UX und Marktpositionierung](MAIN_STRATEGY.md#main-002-trainingsbereich-premium-ux-und-marktpositionierung) | FREIGABE AUSSTEHEND | Main | SCI-004, TRAIN-005, ARCH-005, UI-006 | V1.0.1 durch Designleitung vorgeschlagen. Nutzer entscheidet über Umsetzung, danach praktische UX-Abnahme. |
| TRAIN-001 | [Unvollständige und modifizierte Sessions in Progression und Queue abbilden](TRAINING_ENGINE.md#train-001-unvollständige-und-modifizierte-sessions-in-progression-und-queue-abbilden) | VORSCHLAG | Training Engine | Sports Science, Architecture, UI/UX | Sports Science: Kriterien für repräsentative Session; Architecture: minimale rückwärtskompatible Plan-Ist-/Statusdaten; UI/UX: verständliche Abschlusszustände prüfen. Nutzerentscheidung zu Queue-Fortschritt bei Teil-Workouts. |
| TRAIN-002 | [Review SCI-001: Heuristiken knapp einordnen, Volumenmodell nicht vorschnell verkomplizieren](TRAINING_ENGINE.md#train-002-review-sci-001-heuristiken-knapp-einordnen-volumenmodell-nicht-vorschnell-verkomplizieren) · [UI-002 Review](UI_UX.md#ui-002-review-train-002-heuristiken-knapp-und-nicht-absolut-formulieren) | UMGESETZT | Training Engine | Nutzer | [AntiGravity] Präzisierte 18h-/42h-Richtwerte, „Startlast anpassen“ bei Comeback, Hauptmuskel-Hinweis und „Zielbereich“ in `src/` umgesetzt. |
| SCI-001 | [Wissenschaftliche Einordnung der Workout-Heuristiken](SPORTS_SCIENCE.md#sci-001-wissenschaftliche-einordnung-der-workout-heuristiken) | UMGESETZT | Sports Science | UI/UX, Nutzer | [AntiGravity] Über TRAIN-002 / UI-002 als knappe Textpräzisierung ohne künstliche Volumen-Gewichtung umgesetzt. |
| UI-001 | [Levelabhängige Marmoradern im V3-Lab](UI_UX.md#ui-001-levelabh%C3%A4ngige-marmoradern-im-v3-lab) | UMGESETZT | UI/UX | Nutzer | Im V3-Lab prüfen: Rauchstein/Karten-Kontrast sowie Unterscheidbarkeit der fünf Metalltöne. |
| UI-007 | [UX-Labor V1.0.1](UI_UX.md#ui-007-ux-labor-v101) · [MAIN-002](MAIN_STRATEGY.md#main-002-trainingsbereich-premium-ux-und-marktpositionierung) | UMGESETZT | UI/UX | Nutzer | Am iPhone prüfen. Ist der Start bei jeder Steinfarbe sofort erkennbar? Sind Folgetermine vor dem Verschieben klar? |
| UI-008 | [Farbwelten im Onboarding und in den Einstellungen](UI_UX.md#ui-008-farbwelten-im-onboarding-und-in-den-einstellungen) | VORSCHLAG | UI/UX | Architecture | Im Labor durch UI-010 abgelöst. Vor Produktübernahme profilgebundene Speicherung prüfen. |
| UI-009 | [Abschlussreview der Trainingsstartseite](UI_UX.md#ui-009-abschlussreview-der-trainingsstartseite) · MAIN-002 | UMGESETZT | UI/UX | Nutzer | Korrekturen und optionale Farbwahl vor Planübernahme im Labor unter UI-010 umgesetzt. |
| UI-010 | [Trainingsstart und Farbwahl im Labor](UI_UX.md#ui-010-trainingsstart-und-farbwahl-im-labor) · MAIN-002 | UMGESETZT | UI/UX | Training Engine, Main | Vor Produktübernahme prüfen. Ersetzt Fr → Mo den ersten regulären Platz der neuen Woche? Bleibt beim Einstieg Di mit Mo/Do das Ziel 2 bei einem verbleibenden Termin? |
| UI-011 | [Dashboard und Muskelatlas](UI_UX.md#ui-011-dashboard-und-muskelatlas) · MAIN-002 | IN REVIEW | UI/UX | Sports Science, Training Engine, Main | Welche Regionen dürfen getrennt zählen? Wie stimmen Zeitraum, Soll und Logkorrekturen überein? Atlas als erste Detailkarte freigeben? |
| UI-012 | [Start der Haupt-App](UI_UX.md#ui-012-haupt-app-bleibt-beim-start-im-ladezustand) | UMGESETZT | UI/UX | Architecture | Unter UI-018 behoben. Starttests mit leerer DB, v1-Upgrade und v2-Neustart bestanden. |
| UI-013 | [Fortschritt im UX-Labor](UI_UX.md#ui-013-fortschritt-im-ux-labor) · UI-011 · SCI-005 | UMGESETZT | UI/UX | Training Engine, Nutzer | Bleiben beide Einheiten eines Tages und frühere Zuordnungen bei Planwechsel erhalten? Sind Satzmenge, Hauptziel und zusätzliche Beteiligung am iPhone klar? |
| UI-014 | [Drehbarer Muskelatlas](UI_UX.md#ui-014-drehbarer-muskelatlas) | UMGESETZT | UI/UX | Sports Science, Nutzer | Sind die seitlichen Muskelgrenzen plausibel? Bleiben Drehen und Scrollen am iPhone klar getrennt? |
| UI-015 | [Dashboard vor Übernahme](UI_UX.md#ui-015-dashboard-vor-übernahme) · MAIN-002 | IN REVIEW | UI/UX | Training Engine, Sports Science, Architecture, Main | Sind 18 Regionen, Balance und Hinweise fachlich gedeckt? Bleiben mehrere Einheiten pro Tag, alte Ziele und bisherige Verlaufsfunktionen erhalten? |
| UI-016 | [Dashboard im UX-Labor](UI_UX.md#ui-016-dashboard-im-ux-labor) · UI-015 | UMGESETZT | UI/UX | SCI, TRAIN, ARCH, Main, Nutzer | Stimmen vier Zusatzrollen und Druck/Zug? Bleiben Log-IDs, Soll und Recomp-Radar beim Transfer erhalten? Atlas am iPhone prüfen und UI-012 klären. |
| UI-017 | [Visuelle Abnahme und Transferplan](UI_UX.md#ui-017-visuelle-abnahme-und-transferplan) · UI-012/016 | IN REVIEW | UI/UX | ARCH, SCI, TRAIN, Main | Starten leere, migrierte und bestehende Datenbanken? Wie zählen unbekannte Übungen und Wochen ohne historisches Soll? Bleiben alle Verlaufsfunktionen erreichbar? |
| UI-018 | [Haupt-App mit Dashboard](UI_UX.md#ui-018-haupt-app-mit-zuschaltbarem-dashboard) · UI-017 | UMGESETZT | UI/UX | Nutzer, SCI, TRAIN, Main | Sind Drehen und Scrollen auf dem iPhone zuverlässig? Welche zusätzlichen Muskelrollen sind belegt? Soll das Dashboard Standard werden? |
| UI-019 | [Apple Motion und Interaktionsqualität](UI_UX.md#ui-019-apple-motion-und-interaktionsqualität) | VORSCHLAG | UI/UX | ARCH, Nutzer, Main | Gestenabbruch, WebKit-Scroll, Haptik und Einhandbedienung prüfen. Implementierung freigeben. |
| ARCH-001 | [Architekturgrundlage für Ernährung und spätere Profile](ARCHITECTURE_NUTRITION_IOS.md#arch-001-architekturgrundlage-für-ernährung-und-spätere-profile) | VORSCHLAG | Architecture/Nutrition/iOS | Nutrition, Main | Lokales Profil & Pläne erhalten Dexie `version(2)` (`ARCH-003`), Ernährung folgt als `version(3)`. MVP-Modell vor Phase 3 prüfen. |
| ARCH-002 | [Native iOS als abgegrenzter SwiftUI-Pilot](ARCHITECTURE_NUTRITION_IOS.md#arch-002-native-ios-als-abgegrenzter-swiftui-pilot) | ABGELEHNT | Architecture/Nutrition/iOS | Main | [AntiGravity] Verworfen/geparkt zugunsten von Capacitor (`D-03` / `ARCH-005`), siehe `docs/DECISION_LOG.md`. |

## Ablauf

1. Der verantwortliche Experte dokumentiert den Vorschlag in seiner eigenen Datei.
2. Benötigte Fachreviews werden hier mit konkreten Fragen eingetragen.
3. Der Nutzer leitet den Auftrag bei Bedarf manuell an den jeweiligen Chat weiter; Dateiänderungen lösen keine automatische Benachrichtigung aus.
4. Reviewer dokumentieren ihre Rückmeldung in ihrer eigenen Datei und verweisen auf die Vorschlags-ID.
5. Main fasst Argumente und offene Punkte zusammen. Nur der Nutzer entscheidet über Freigabe.
6. Nach Freigabe wird die gültige Entscheidung in das passende offizielle Produktdokument übernommen. Die Queue wird knapp abgeschlossen; keine parallelen Vollkopien der Diskussion.

## Vorlage für Vorschläge

In der jeweils zuständigen Experten-Datei verwenden:

```md
## [ID] Titel
- **Status:** VORSCHLAG
- **Beschreibung:**
- **Begründung:**
- **Vorteile:**
- **Nachteile und Risiken:**
- **Betroffene Bereiche:**
- **Benötigte Reviews:**
- **Empfehlung:**
```

IDs nach Bereich vergeben: `MAIN-001`, `TRAIN-001`, `UI-001`, `ARCH-001`, `SCI-001`. IDs nach Vergabe nicht wiederverwenden.
