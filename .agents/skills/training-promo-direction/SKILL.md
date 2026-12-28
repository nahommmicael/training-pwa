---
name: training-promo-direction
description: >
  Project-specific creative direction, Reels/TikTok spec, sound-design rules, and QA checklist
  for promotional videos of this Training app. Use alongside apple-design, product-launch-video,
  remotion-best-practices, sound-effects, and ffmpeg-skill whenever planning, building, or
  reviewing promo videos (20–30s, 1080×1920).
---

# Training App — Promo Video Direction

Schlanker Direction-Skill für Werbevideos der **Training-App** (20–30 s, 9:16, TikTok / Instagram Reels). Er ergänzt `apple-design`, `product-launch-video`, `remotion-best-practices`, `sound-effects` und `ffmpeg-skill` — ohne eigene Abhängigkeiten.

## 1. Visuelle Identität (verbindlich, aus `docs/DESIGN_SYSTEM.md`)

- **Stil:** Ruhiges, präzises **Apple iOS 18 OLED-Dark-Mode-Design** — hoher Kontrast, großzügige Abstände, keine überladenen Effekte, kein generischer SaaS-/Gamer-Look.
- **Farben:**
  - Base: `#000000`
  - Karten (`.apple-surface`): `#151517` + `inset 0 1px 0 0 rgba(255,255,255,0.065)`
  - Sekundäre Flächen: `#1C1C1E` / `#2C2C2E` / `#3A3A3C`
  - Akzente (sparsam, bedeutungstragend): `#0A84FF` (Blau/Torso/Plan), `#30D158` (Grün/Erledigt/PR), `#FF9F0A` (Amber/Hinweis), `#FF453A` (Rot/Destruktiv)
  - Text & primärer CTA: `#FFFFFF` (weiße Pill, schwarzer Text), Sekundärtext `#8E8E93`, Tertiärtext `#636366`
- **Typografie:** `-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', system-ui, sans-serif`, `.tabular-nums` für alle Zahlen, Timer, Gewichte und Sätze.
- **Motion:** `--apple-spring: cubic-bezier(0.22, 1, 0.36, 1)`. Ruhige, physische Übergänge, kein hektisches Zucken.

## 2. Echte Assets & UI-Wahrheit (keine Fakes)

- **Originale 3D-Modelle nutzen — niemals generische KI-Körperfiguren:**
  - `shared/atlas/male-atlas.bin` & `shared/atlas/female-atlas.bin`
  - `shared/atlas/atlasRenderer.ts` & `shared/atlas/gallery.ts` (Honed-Basalt-Shader + Thermal-Heatmap)
- **Echtes App-Icon & Texturen:**
  - `public/pwa-512x512.png` (Bernstein-Glassteg + weiße Hantel auf dunklem Stein)
  - `src/assets/stone.webp`, `src/assets/machines/*`
- **Echte App-UI & Copy:** Nur tatsächlich existierende Screens und Begriffe (Wochenplaner `Mo–So` / Auto-Balance, Session-Modi `Normal` / `Wenig Schlaf` / `Express`, Double Progression, Ghost-Pacer, schwebender Pausen-Timer, 3D-Muskelatlas mit 0,5× Fractional Sets, Health-Fusion, Share-Cards). **Keine erfundenen Features, Screens oder Claims.**

## 3. Format, Safe Zones & Retention (1080×1920, 30 fps)

- **Dauer:** 20–30 Sekunden.
- **Muted-First:** Muss komplett **ohne Ton** funktionieren (alle Kernbotschaften eingebrannt, lesbar bei 720p).
- **Hook (0–3 s):** Direkt das konkrete Problem bzw. der stärkste visuelle Moment (echter 3D-Muskelatlas / Wochenplan), **nicht** zuerst ein langes Logo-Intro.
- **CTA:** Genau **ein** klarer Abschluss-CTA am Ende (mit App-Icon und ruhiger Standzeit ≥ 2 s).
- **TikTok/Reels-Safe-Zones (1080×1920):**
  - Oben frei halten: mindestens `180 px` (Status-/Plattform-UI)
  - Unten frei halten: mindestens `320 px` (Caption/Handle/Audio-Leiste)
  - Rechts frei halten: mindestens `140 px` (Like-/Comment-/Share-Icons)
  - Links mindestens `72 px` Abstand

## 4. Sounddesign-Regeln (strikt)

- **Klangcharakter:** Clean, modern, **Apple-like**, zurückhaltend, **eine** konsistente Klangfamilie.
- **Quelle:** Echte, lizenzsichere **CC0-Sounds** (via `sound-effects`, gebündelt) + optional der App-eigene [rest_chime.wav](../../../public/rest_chime.wav) als dezente Brand-Signature. **Keine Mixkit-Laufzeit-Downloads ohne explizite Lizenzprüfung.**
- **Erlaubt:** Dezente UI-Klicks/Ticks/Pops, weiche/luftige Whooshes bei echten Szenenübergängen, ruhiger Musikteppich mit Ducking.
- **Strikt verboten** (außer bei ausdrücklicher Freigabe):
  - Glitch-, Horror-, Trailer-Boom-, Game-/Arcade- und Meme-Sounds
  - Billige synthetische Beeps oder überladene SFX-Salven
- **Sync & Mastering:**
  - Alle Cues präzise auf Bewegungen/Schnitte der Timeline legen (nicht dekorativ streuen).
  - Finales Mastering für TikTok/Reels per `ffmpeg-skill`: **`-14 LUFS` integrated, max. `-1 dBTP` True Peak** (override gegenüber dem `-16 LUFS`-Default von `sound-effects`).

## 5. Pflicht-QA vor dem Vollrender

1. Storyboard-Tabelle (Beat, Zeit, echtes Asset/Screen, eingebrannter Text, Sound-Cue) zuerst abstimmen.
2. **Standbild-QA (`npx remotion still`)** für **jede** Szene prüfen: Safe Zones, Text-Clipping, Kontrast, keine erfundenen UI-Labels, 3D-Atlas sauber gerendert.
3. Erst nach bestandener Standbild-QA den Vollrender starten.
4. Finale MP4 per `ffmpeg-skill` auf Dauer, Auflösung (`1080×1920`), Codec (`h264`, `yuv420p`, `aac`) und Lautheit (`-14 LUFS` / `-1 dBTP`) prüfen.
