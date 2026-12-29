# Design System

Dokumentiert das **bestehende visuelle System** der Haupt-App (`tailwind.config.js`, `src/index.css`, `src/components/ui/*`). Dieses Design ist bereits weit entwickelt und dient als feste Basis — keine grundsätzliche Neugestaltung ohne ausdrücklichen Wunsch.

## 1. Visuelle Identität & Dark Mode
- **Stil:** Schlichtes, ruhiges **Apple iOS 18 OLED-Dark-Mode-Design** (hoher Kontrast, großzügige Abstände, keine überladenen Farbboxen, Farbe nur dort, wo sie Status oder Bedeutung trägt).
- **Dark Mode:** Ausschließlich Dark Mode (`<html lang="de" class="dark">`, Background `#000000`).

## 2. Farbpalette (`tailwind.config.js`)
| Token | Hex | Verwendung |
| :--- | :--- | :--- |
| `base` | `#000000` | OLED-Hintergrund |
| `apple-surface` (CSS) | `#151517` | Standard-Kartenhintergrund mit `inset 0 1px 0 0 rgba(255,255,255,0.065)` |
| `surface-1` | `#1C1C1E` | Sekundäre dunkle Flächen, Pills |
| `surface-2` | `#2C2C2E` | Inputs, sekundäre Buttons |
| `surface-3` | `#3A3A3C` | Aktive neutrale Segmented-States |
| `accent-blue` | `#0A84FF` | Aktiver Tab, Torso-Akzent, Infos, geplante Tage |
| `accent-green` | `#30D158` | Erledigt, PRs, Aufstieg, Limbs-Akzent, aktiver Workout-Dot |
| `accent-amber` | `#FF9F0A` | Hinweise, Serie, `Wenig Schlaf`, `0 RIR · Limit`, Besetzt |
| `accent-red` | `#FF453A` | Destruktive Aktionen (z. B. Verwerfen) |
| `ink-primary` | `#FFFFFF` | Haupttext, primärer CTA-Button-Hintergrund |
| `ink-secondary` | `#8E8E93` | Sekundärtext, Labels, inaktive Icons |
| `ink-tertiary` | `#636366` | Dezente Indizes, Platzhalter |

## 3. Typografie
- **Schriftfamilie:** `-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', system-ui, sans-serif`.
- **Zahlen:** Durchgängig `.tabular-nums` (`font-variant-numeric: tabular-nums`) für Gewichte, Wdh., Timer, Daten und Ringe.
- **Hierarchie:**
  - Seitentitel (`h1`): `34px`, Bold, `tracking-tight`.
  - Karten-/Hero-Titel: `21–24px`, Bold.
  - Sektionstitel / Sheet-Header: `16–19px`, Semibold.
  - Body / Listen: `13–15px`, Normal/Medium.
  - Micro-Labels / Badges: `10–12px`, Medium/Semibold.
  - Native `<input>`: mindestens `16px` (verhindert iOS-Safari-Auto-Zoom).

## 4. Layout, Safe Areas & Abstände
- Zentrierte mobile Spalte: `max-w-md mx-auto px-4`.
- **iPhone 16 Pro Safe Areas (`src/index.css`):**
  - `.pt-safe`: `padding-top: max(18px, calc(env(safe-area-inset-top, 0px) + 16px))`. Im Fortschritt-Tab blendet eine Alpha-Maske am Scroll-Container den Inhalt unter der Statusleiste aus; die Steintextur reicht durchgehend bis an den Displayrand.
  - `.pb-safe`: `padding-bottom: max(12px, env(safe-area-inset-bottom, 0px))`.
- Untere Tab-Bar: `56px` + Safe Area; Views nutzen `pb-28` (bzw. `pb-44` im aktiven Training wegen schwebendem Timer).
- Scroll-Verhalten: `overscroll-behavior-y: none`, versteckte Scrollbars (`.no-scrollbar`), Scroll-Reset auf `(0, 0)` bei Tab-, Workout- und Übungswechsel.

## 5. Zentrale UI-Komponenten (`src/components/ui/*` & `layout/*`)
- **Karten:** Randlose abgerundete Flächen (`rounded-[24px]` bis `rounded-[28px]`, `.apple-surface`), innen bevorzugt flache `divide-y divide-white/[0.06]`-Listen statt „Boxen in Boxen“.
- **Frosted Glass Bars (`.frosted-bar`):** `rgba(18, 18, 20, 0.78)` + `blur(26px) saturate(180%)` für `BottomTabBar` und `FloatingRestTimer`.
- **Buttons:** Primärer CTA als kontrastreiche weiße Pill (`h-[54px] rounded-full bg-white text-black font-semibold`). Sekundäre Aktionen als dezente dunkle Pills (`bg-white/[0.08]`). Touch-Targets im Training ≥ `44–52px` (`touch-action: manipulation`).
- **Overlays:** `ModalSheet` und `NumberPadSheet` rendern via `createPortal(..., document.body)` (`z-50`), damit sie nie hinter `FloatingRestTimer` (`z-40`) verdeckt werden. `ModalSheet` nutzt tiefes `#141416`, Drag-Handle und ruhige Header ohne harte Trennlinie.
- **Visualisierungen:** `ActivityRing`, `StrengthTierBar`, `VolumeZoneBar`, `MuscleHeatmap`, `RollingNumber`, `TactileNumber`, `SparkleBadge`.

## 6. Animationen & Motion (`src/index.css`)
- **Easing-Tokens:** `--apple-spring: cubic-bezier(0.22, 1, 0.36, 1)` und `--apple-bounce: cubic-bezier(0.34, 1.56, 0.64, 1)`.
- **Bestehende Animationen:** Bottom-Sheet-Slide (`animate-sheet`), Backdrop-Fade (`animate-backdrop`), Rest-Timer-Eingang & Completion-Glow (`animate-timer-in`, `animate-timer-done`), Satz-Abhak-Pop/Ripple/Stroke-Draw/Light-Sweep (`animate-check-pop`, `animate-check-ripple`, `animate-stroke-draw`, `animate-set-sweep`), mechanischer Zahlen-Bump (`animate-bump-up`/`down`), PR-Sparkle & Shimmer (`animate-sparkle-dot`, `shimmer-badge`), sanfte Karten-Kaskade (`cascade-1..4`).
- **Barrierefreiheit:** Vollständiger `@media (prefers-reduced-motion: reduce)`-Block vorhanden.

- **Muskelatlas (Paket 5):** Im regulären Atlas bleiben beide Modelle beim Tab-Wechsel statisch. Prestige-Aufstiege nutzen einen Goldpuls entlang der vorhandenen Steinadern; die große Inszenierung übernimmt die Kameraführung und Atmosphäre des Onboardings. Brust bleibt eine zusammenhängende Mesh-Region, die Übungsschwerpunkte sieht man im Detail-Sheet anhand der direkten Sätze.

## 7. Aktuelle Oberflächen
- Das integrierte Design-Labor ist entfernt; das separate UX-Labor bleibt verfügbar.

- **Cardio-Sheet:** Alle 12 Geräte stehen in einer horizontalen Bilderleiste mit ausgewähltem Gerätenamen. Dauer bzw. Intervallparameter und optionale Belastung sind gruppiert. Die Zusammenfassung mit geschätzter Belastung und die Aktionen stehen außerhalb des scrollbaren Inhalts im sicheren unteren Bereich des ModalSheet.

- **Signature-Haptik:** `TextureHapticsPlugin.swift` bündelt Sand-Textur, Stein-Klick, Gold-Puls, Workout-/PR-Doppelimpuls und Pausen-Ende. Nur bestätigte Schlüsselmomente verwenden diese Presets. Der zentrale Haptikschalter, Vordergrundprüfung und bestehende Capacitor-Fallbacks gelten weiterhin. Gold-Puls startet am sichtbaren Anstieg der Level-up-Animation und lässt sich beim Überspringen abbrechen.

- **Haptik-Audit:** Die Signatur-Presets nutzen abgestufte Intensitätskurven und differenzierte Transients. Ein kurzer `detent` markiert Muskel- und Geräteauswahl, Atlas-Einrasten sowie gezielte Satzpausenänderungen. Gold-Puls und laufende Signaturmuster haben Vorrang vor Mikroimpulsen. Gespeicherte Planänderungen erhalten einen Stein-Klick. Die Symmetrie-Karte zeigt den Zeitraum im Header und öffnet die Berechnungserklärung über ein Info-Sheet.

- **Supplement-Routine:** Einmalige ausblendbare Discovery-Karte im Training, anschließend ruhige tägliche Checkliste und dauerhaft erreichbare Verwaltung unter Plan/Einstellungen. Mikrofeedback nutzt `detent`, Einnahme und bestätigte Speicherung nutzen `stoneClick`. Der 3D-Muskel-Tap wird beim validierten Pointer-Up ausgelöst; der Sand-Effekt ist um etwa 18 % leiser.

- **Training:** Der primäre Start-CTA steht nach der Modus-/Tagesauswahl und optionalen Erholungshinweisen, vor der Übungsvorschau. Nur solange sein natürlicher Platz unterhalb der sichtbaren App-Fläche liegt, erscheint er direkt oberhalb der Tab-Leiste. Der Tab-Scrollbereich nutzt die volle Viewport-Höhe, eine transparente Alpha-Maske vor der Navigation und zusätzlichen Inhaltspadding für Tab-Leiste und Dock. Check-In, Supplement-Routine und Cardio folgen unter der Trainingskarte. Die Routineverwaltung ist auch direkt unter dem Trainingsplan erreichbar. Die Fortschritts-Ansicht blendet scrollende Inhalte in die Statusleisten-Safe-Area aus. Das Muskelatlas-Kraftlevel erscheint als Material-Subline mit Schimmerpunkt und Info-Affordance.

- **Progression im Training:** Im Coach öffnet die Herkunftszeile mit mindestens 44 pt Höhe das bestehende `ModalSheet` mit Vergleichstag, Arbeitssätzen, Strategie, optionalem Ziel-RIR bzw. %1RM-Referenz und Begründung. Manuelle und Live-Anpassungen zeigen den nächsten Satz. Gerätevarianten sind vor dem ersten Arbeitssatz im vorhandenen Setup wählbar. Die zuletzt gespeicherte Variante wird beim nächsten Training vorbelegt.
- **Progressionsstrategien im Plan (Progressive Disclosure):** Im Plan-Tab liegt unter den Einheiten genau eine ruhige Einstiegszeile („Progression“) für den optionalen Planstandard (`Double`, `Lineare Last`, `Wdh.-Ausbau`, optionales Ziel-RIR). Im Slot-Editor bleibt die gezielte Überschreibung (inkl. `% 1RM` für geeignete Gewichtsübungen) standardmäßig eingeklappt und öffnet per `MotionDisclosure` mit 44-pt-Chips und 16px+-Inputs; die normale Workout-UI bleibt im Standard unverändert ruhig.
- **Übungstausch & persönliche Alternativen:** Im Slot-Editor des Plan-Tabs liegt unter „Progression“ ein eingeklappter `MotionDisclosure`-Abschnitt „Persönliche Alternativen“ (Priorisieren, Entfernen, 16px+-Suche zum Hinzufügen, 44-pt-Targets). Im aktiven Training bietet das „Besetzt“-`ModalSheet` ganz oben den 1-Tap-Ausweg „Später zurückkommen · Weiter zu [nächste Übung]“ (mit automatischem Smart-Return-Jump), darunter wenige priorisierte Vorschläge mit 1-Tap für „Nur heute“ sowie einer inline bestätigten „Dauerhaft“-Option und eingeklappter manueller Suche. Geschätzte Lasten sind als `Geschätzt (konservativ)` und biomechanische Unterschiede knapp je Zeile gekennzeichnet.
- **Persönliche Dauerschätzung & Zeitbudget:** Trainings-Home (Hero-Metrikzeile & Vorlagenauswahl) und Plan-Tab zeigen konsistent den persönlichen Zeitbereich (`XX–YY Min.`). Ein Tap auf die Dauer oder der Hinweis unter `Express` öffnet das Portal-`ModalSheet` „Trainingszeit & Budget“ mit 44-pt-Presets (`Kein Limit`, `20–60 Min.`), 16px+-Feineingabe, transparenter Datenbasis, Konflikt-Optionen und eingeklapptem `MotionDisclosure` für Prioritäten, Supersätze und Cardio. Im aktiven Training steht neben der verstrichenen Zeit eine ruhige, nicht sekundentickende Restdauer (`· noch XX–YY Min.`), die optional das `Restdauer`-Sheet mit Vorschau für ausschließlich offene Übungen öffnet.
- **Trainingsblock (Progressive Disclosure):** Im Plan-Tab liegt direkt unter „Progression“ genau eine ruhige Einstiegszeile („Trainingsblock“) für optionale Mehrwochen-Blöcke. Ohne aktiven Block bleiben Trainings-Home und Fortschritt komplett unverändert (0 Zusatzkarten). Bei aktivem Block zeigt Trainings-Home lediglich eine einzeilige 44-pt-Statuszeile im Fuß von „Diese Woche“ (mit ruhigem `Vorschau`-Hinweis nur bei bestätigungspflichtigen Empfehlungen oder Blockende) und Fortschritt eine kompakte Verknüpfungszeile unterhalb des Atlas. Alle Anpassungen (`Vorher → Neu` mit konkretem Warum, einzeln abwählbar), Deload-Alternativen, Block-Steuerung und rekonstruierbare Revisionsstände liegen gebündelt im Portal-`ModalSheet` (`TrainingBlockSheet`) mit `MotionDisclosure`, 44-pt-Targets, 16px+-Inputs und allen vier Stein-Farbwelten.

- **Fortschritt:** Kompakter Zeitraum, Wochenziel und Konsistenzleiste führen unmittelbar zum Muskelatlas. Direkt unter dem Atlas liegt die ruhige lokale „Trainingsauswertung“ (`TrainingReviewCard`) mit 44-pt-Scope-Switch (`Woche` / `Monat` / optional `Block`), einer klaren Kernaussage (unterscheidet Beobachtung, modellbasierte Schätzung und Vorschlag), drei kompakten Kennzeilen und optionalem nächstem Schritt. Alle vertiefenden Übungspaare, Planumsetzung, Abweichungen, gewichtetes Muskelvolumen, Plateaus und die aufklappbare „Datengrundlage & Methodik“ (`MotionDisclosure`) liegen gebündelt im Portal-`ModalSheet` mit direktem Sprung zur Übung im Kraft-Tab oder zum Plan/Block. Die Meilensteine seit Tag 1 und die Kraftsprünge stehen weiter unten.
- **Muskelverteilung (Phase 2):** Eine kompakte 44-pt-Einstiegszeile oberhalb „Deine Einheiten“ und ein dezenter Zugang in der Fortschritt-Volumenkarte öffnen dieselbe vollflächige Planvorschau mit Rücknavigation und „Plan anpassen“. Ein kurzer Zeitraum-Picker unterscheidet reguläre Woche bzw. rechnerischen Wochendurchschnitt und noch offene Kalendereinheiten. Der Originalatlas zeigt direkte Sätze; die Liste und das einzelne Muskel-`ModalSheet` zeigen zusätzlich gewichtetes Modellvolumen, Übungsbeiträge und gegebenenfalls Hinweise zu fehlenden Zuordnungen. Die historischen Modi „Volumen | Erholung“ bleiben erhalten. Bei Rückkehr bleiben Scrollposition und Atlasansicht erhalten.
- **Share-Cards:** Story (9:16) und Post (4:5) nutzen eine Vorschau im ModalSheet, den aktiven Steinton, den tatsächlichen 3D-Muskelatlas und eine reduzierte Typografie mit einer hervorgehobenen Trainingsleistung.

- **Share-Cards (Production):** Die Material- und Kraftstufe steht im Kopf rechts. Optional erscheint die Einordnung des Kraftstandards ab Fortgeschritten und mindestens drei bewerteten Muskelgruppen. Der Schalter beginnt ausgeschaltet. Workout-Cards verwenden die Übungs-IDs der abgeschlossenen Einheit; Fortschrittskarten zeigen die Volumen-Heatmap des gewählten Zeitraums.

- **Health-Fusion:** Direkt unter dem Muskelatlas steht „Versorgung & Erholung“ mit bis zu drei zurückhaltenden Sieben-Tage-Kennzahlen und genau einer Coaching-Einordnung. Der Info-Trigger hat ein 44-pt-Touch-Target. Bei ausgeblendeten Körperwerten werden Gewicht, körpergewichtsbezogene Proteinquote und daraus abgeleitete gewichtsspezifische Hinweise ausgeblendet. In der Sandbox ist der simulierte Zustand gekennzeichnet.
- **App-Icon:** Dunkler skulpturaler Kopf mit warmem Bernsteinlicht. Das opake 1024-px-PNG versorgt iOS im Single-Size-Asset-Catalog, Favicon, PWA und Apple-Touch-Icon. Der iOS-Startscreen verwendet das gleiche Motiv auf dunklem Grund. App und Widget werden als OMUS angezeigt.
- **Galerielicht:** Atlas, Reveal und Share-Export verwenden dieselbe Basaltoberfläche aus `shared/atlas/gallery.ts`. Die vorgefilterte Studio-Reflexion und das Steinvolumen sind unabhängig vom Theme. Nur die Lichtfarbe wechselt. Lokale Vertiefungen werden aus den Kantennormalen des Meshs abgeleitet.
- **Fortschritt und Share-Studio:** Die wechselnden Zeitraumfakten stehen unter der Wochenserie. Story und Post starten mit Vorderansicht, Thermal und Highlights. Die optionale Zeile über den Kennzahlen kombiniert den Fokus der gewählten Ansicht mit Rekord oder Schnitt und gegebenenfalls der Serie. Vorschau und Teilen verwenden dieselbe PNG-Datei.
