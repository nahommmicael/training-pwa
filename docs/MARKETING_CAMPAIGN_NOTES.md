# OMUS – Marketing-Gedächtnis

## Ziel und Arbeitsweise
Unter 300 € Marketingbudget möglichst viele wirtschaftlich wertvolle Downloads erzielen. Eigenständig aus Sicht von Brand, Growth, UX, Motion, Konsumentenpsychologie und ASO arbeiten. Annahmen kritisch prüfen, aktuelle Forschung und Wettbewerb bei Bedarf recherchieren, auch weniger gängige psychologische Ansätze als Hypothesen testen. Entscheidungen nach Wirkung und Aufwand priorisieren. Budget vor Ausgaben abstimmen. Produktclaims anhand echter Screens/Daten prüfen. Code-Analyse erst nach ausdrücklichem Go.

## Marke und Positionierung
- OMUS, iOS-Trainingspartner, DACH zuerst, später international (DE/EN). Preise/Geschäftsmodell offen.
- Kernversprechen: Weniger Rechnen und Tippen im Gym, mehr Klarheit über Gewicht, Wiederholungen, Pausen und Fortschritt.
- Säulen: Effortless (Bedienung), Intelligent (Trainingslogik), Personal (Individualisierung). Favorisierter Claim: „Less noise. More progress.“
- Zielgruppe: Anfänger bis Fortgeschrittene, Frauen und Männer gleichwertig, ästhetik- und datenschutzbewusste Gym-Nutzer. Einzelne Kampagnen gezielt zuschneiden.
- Quiet Luxury: erwachsen, ruhig, präzise, hochwertig. Graphit/Obsidian, Steintexturen, warmes Kantenlicht, Champagner, Thermal-Akzente. Vier Farbwelten (Graphit, Beige, Rosé, Blau), skulpturale Icons und männliche/weibliche 3D-Modelle. Keine Gym-Bro-Ästhetik oder aggressiver KI-Hype.

## Produkt und Werbepotenzial
Master-Briefing (Eigentümerangaben) und ScreenRecording vom 28.12.2026 als Ausgangspunkt; Features bei Produktionsbeginn verifizieren.
- Trainingsintelligenz: automatische Double Progression, Live-Anpassungen, Ghost-Pacer, Pausentimer, Tagesform-/Express-Modi; Wochenplanung, Übungen und Geräteauswahl.
- 3D-Muskelatlas: interaktiv ab Tag 1, Trainingsvolumen, direkte/indirekte Beteiligung, Erholungsschätzung und Muskelbalance. Erholung ist modellbasiert; Heatmap bezieht sich auf Trainingsdaten, keine Diagnose oder garantierte Fortschritte. Keine automatische vollständige HealthKit-Integration behaupten.
- Offline-first, keine Pflichtanmeldung, kein Social Feed, Import aus Hevy/Strong; Datenschutz- und Backup-Claims konkret verifizieren.
- Aufnahme: 10 s Farbwelten/Körpermodell, 20 s „Dein Training. Dein Rhythmus.“, 40 s Gerätewahl, 50 s OMUS Pro, 60 s Workout/Startgewicht/Satzabschluss, 70 s Atlas, 80 s Share-Card mit Thermal-Heatmap, 90 s Plan. Thermal-Share-Card und skulpturales Icon besonders markentypisch. Beispieldaten als solche behandeln.

## Monetarisierung (später)
OMUS-Pro-/Abo-Modell kritisch überarbeiten. Freemium vs. Testabo, Funktionsgrenzen, Preisstruktur und langfristigen Umsatz anhand von Konkurrenz, Nutzerbindung und Conversion bewerten. Skills marketing-psychology und copywriting nutzen; keine Preis- oder Paywall-Entscheidung vor gemeinsamer Abstimmung.

## Kreative Richtung
20–30 s, 1080×1920, Reels/TikTok/Shorts. Echte UI, Originalatlas, präzise 2D-Motion, punktuell 3D, gedämpfter Sound, muted-first, Safe Zones, ein CTA. Zwei Kampagnentypen: Brand (Atmosphäre/Wiedererkennung) und Product (konkreter Nutzen/Downloads, je ein Hauptfeature).
- Brand-Idee aus Briefing: „Silence the Noise“ – monumentale Skulpturen mit warmem Licht, Störgedanken verstummen, Thermal-Aktivierung, Match Cut zum echten Atlas, Workout und Markenabschluss. 15-s-Entwurf; zusätzlich Product-first-Variante als Testidee. Keine fiktiven Rezensionen als echte darstellen.

## Open Loops und Hook-Test
- Triple Hook (0–3 s): Context (Training/App sofort erkennbar) → Lean (konkrete Frage, Pain Point, Zahl oder Beweis) → Contrarian Snapback (unerwartete, ehrliche Thermal-/Atlas-Enthüllung). Danach Open Loops; Wirkung als Hypothese testen.
In 1–3 s eine konkrete Wissenslücke öffnen. Jede Szene beantwortet sie zügig und erzeugt die nächste Frage. Bild/Text/Sound unterstützen dieselbe Frage; am Ende alle schließen. Ehrliche Neugier statt Clickbait, keine fingierten Trainingsdefizite.
- Atlas-Entwurf (25 s): „Welche Muskeln trainierst du eigentlich am meisten?“ → echte Heatmap → tatsächliche Trainingsaufzeichnung → Erkenntnis/Plan (Zusammenhang verifizieren) → App-Icon, Nutzen und CTA.
- Zwei Hooks (Atlas vs. Wochenplan), gleicher restlicher Spot. Organisch testen, danach kleines bezahltes Budget bei geklärtem Tracking. Hook-Haltequote, Klickrate, Kosten/Installation, Aktivierung und Umsatz verfolgen. Kleine Stichproben als vorläufig behandeln.

## Code-Wegweiser (gezielte Sichtung, für Videoplanung)
- `shared/atlas/atlasRenderer.ts` + `male-atlas.bin`/`female-atlas.bin`: Originalmesh, Basalt/Thermal-Shader, `renderOnboardingReveal` als Animationsreferenz (vordefinierte Heatmap, keine Trainingsdaten).
- `shared/atlas/MuscleAtlas.tsx` + `data.ts`: interaktiver Atlas, direkte Arbeitssätze, Detail-Sheet, passende Übungen und Übernahme in Plan; `src/components/progress/Dashboard.tsx` verbindet Trainingsdaten/Plan, Erholung ist Pro.
- `src/components/workout/ActiveWorkoutView.tsx` + `src/engine/progression.ts`: echte Satz-UI, Ghost-Pacer, Gewichtslogik; `src/components/plan/PlanAndDataView.tsx`: Plan.
- `src/components/ui/ShareCardSheet.tsx`: Thermal-Share-Card; `src/index.css`: aktuelle Farbwelten (Beige-Akzent #e8caa2); `public/icon-graphit.png` u. weitere `icon-*.png`, `src/assets/stone.jpg`.

## Erster Spot – Vorschlag
Product-first, ca. 22–25 s (Vorschlag): „Wie sieht dein Training in 3D aus?“ → Thermal-Verteilung echter Beispieldaten (28 Tage) → Muskel antippen, Satzdetails → passende Übung entdecken und in Plan übernehmen → OMUS/CTA. Testhook mit konkreter Satzanzahl („244 Sätze. Wie verteilen sie sich?“ nur bei passenden Daten). Ziel: regelmäßig trainierende iPhone-Nutzer. Für Wechsler ggf. CSV-Import aus Hevy/Strong als Reibungsabbau; Code: `src/components/onboarding/OnboardingCsvImport.tsx`. Heatmap ist kein Alleinstellungsmerkmal (Hevy; STRENF hat 3D-Auswahl). Kombination aus skulpturaler Markenästhetik, echter Analyse und Planung zeigen. Kein Defizit behaupten. Vergleichskonzept: „Wann solltest du das Gewicht erhöhen?“ (Progression). Bei Preview-Daten ist Planübernahme deaktiviert; reale Testhistorie/Pläne nutzen. Konzept gemeinsam festlegen.

## Produktion und Qualität
- Optional Voiceover mit ElevenLabs testen (laut Nutzer drei kostenlose Studentenmonate); vor Nutzung aktuelle Angebots- und kommerzielle Lizenzbedingungen prüfen. Muted-first bleibt verbindlich.
Planung mit Sol 6.2 Medium; Astra für anspruchsvolle Umsetzung/3D/QA reservieren. Relevante Skills bedarfsgerecht lesen. Storyboard abstimmen, echte Assets prüfen, Still-QA, dann rendern. Dezente echte UI-Sounds/weiche Übergänge, lizenzierte Musik mit Quelle, laut Training-Promo-Skill ca. −14 LUFS; True Peak und Mono am Export prüfen.

## Rechercheansätze
- Neugier und Erinnern: https://pubmed.ncbi.nlm.nih.gov/19619181/
- Erwartete Auflösung: https://pubmed.ncbi.nlm.nih.gov/26701218/
- Werbeneugier: https://doi.org/10.1080/00913367.2002.10673672 (Informationslücke + Hinweis + Auflösung; Lernen statt bloßer Klicks).
- Processing Fluency: https://pubmed.ncbi.nlm.nih.gov/15582859/ (visuelle Verständlichkeit und ästhetisches Gefallen).
- Reels/Safe Zones: https://secure.facebook.com/business/ads/facebook-instagram-reels-ads
