# Ideas Inbox

> **Zweck:** Sammelstelle für spontane, **ungeprüfte** Produktideen. Nichts hier ist beschlossen oder zugesagt.
> **Ablauf:** Neue Ideen zuerst hier eintragen → bei Gelegenheit gemeinsam bewerten (Nutzen, Aufwand, Passung zur Produktvision) → nur bewertete und freigegebene Ideen wandern in `FEATURE_BACKLOG.md`. Verworfene Ideen mit kurzem Grund kennzeichnen, nicht löschen.
> **Abgrenzung:** Bereits geplante Punkte stehen im `FEATURE_BACKLOG.md` (z. B. Reverse Butterfly für den Hauptnutzer ersetzen/ausblenden, dynamische Dauer, Ernährung Phase 2, Capacitor-Wrap) und werden hier nicht doppelt geführt. Beschlossene Entscheidungen stehen im `DECISION_LOG.md`.

**Status-Legende:** `ungeprüft` (Standard) · `in Bewertung` · `übernommen` (→ Backlog) · `verworfen`

---

## Training & Workout
| Idee | Status | Beschreibung | Offene Fragen |
| :--- | :--- | :--- | :--- |
| Lernende Trainingsdauer | ungeprüft | Geschätzte Dauer später aus den echten Zeiten abgeschlossener Einheiten ableiten (Ergänzung zur geplanten dynamischen Berechnung). | Ab wie vielen Einheiten aussagekräftig? Pro Modus getrennt lernen? |
| Persönlicher Ersatz für Reverse Butterfly | ungeprüft | Reverse Butterfly bleibt allgemein im Katalog, ist aber für den Hauptnutzer im Studio nicht ausführbar. Für ihn persönlich ein Ersatz (z. B. Face Pulls oder Kabel-Reverse-Flys) oder bewusstes Weglassen. | Welche Übung ist an den Geräten im Studio umsetzbar? Reicht die indirekte Abdeckung (Rudern)? Wie wird das persönlich statt global abgebildet? |
| Dauerhafte Übungs-Favoriten aus Tauschverhalten | ungeprüft | Wenn eine Alternative bei „Gerät besetzt“ häufig gewählt wird, könnte die App vorschlagen, sie dauerhaft zu übernehmen. | Ab welcher Häufigkeit vorschlagen? Wie stört es den bestehenden „Dauerhaft im Plan“-Button nicht? |
| „Gehirn“ & Empfehlungen über Geräte hinaus erweitern | ungeprüft | Empfehlungs-, Ersatz- und Trainingslogik ist aktuell stark auf Studio-Geräte zugeschnitten. Für Multi-User-Tauglichkeit künftig breiter auf freie Gewichte (Langhantel/Kurzhantel), Kabelzug, Eigengewicht und Home-Gym ausweiten — auch bei automatischen Alternativen und Onboarding-Empfehlungen. | Welche Bewegungsmuster und Mindest-Ausstattungs-Profile braucht es für geprüfte freie/Home-Alternativen? |

## UI/UX & Design
| Idee | Status | Beschreibung | Offene Fragen |
| :--- | :--- | :--- | :--- |
| Glas-/Marmor-Material in der Haupt-App | ungeprüft | Marmor-Hintergrund plus Glas-Karten (Riffelglas, Liquid Lens, Antikglas, Matt-Kristall) aus dem Design-Labor `?lab=v3`. Lesbarkeit im Gym hat Vorrang. | Welche Glas-Art und welche Reglerwerte? Aktueller Stand siehe `DECISION_LOG.md` (offene Fragen). |
| Champagner-/Beige-Marmor („Luxus-Villa“-Look) | ungeprüft | Wärmere Farbwelt mit Beige-/Champagner-Adern statt kühlem Platin; im Chat als Gedanke diskutiert, die Vergleichsbilder konnten wegen Kontingent nicht erzeugt werden. | Wirkt es im Gym zu „edel“ oder passt es? Kontrast der Zahlen auf warmem Hintergrund? |
| Kinetic-Motion-Übergänge | ungeprüft | Gerichtete Streck-/Smear-Übergänge bei Tab- und Übungswechsel (Motion Smear + Directional Stretch), bewusst edel statt Glitch. Prototyp im Design-Labor. | Wie stark darf es sein, ohne zu plump zu wirken? Auswirkung auf Performance auf dem iPhone? |
| Schwebende Tab-Kapsel | ungeprüft | Untere Navigation als frei schwebende Glas-Kapsel statt durchgehender Leiste. | Verträgt sich das mit dem aktiven Rest-Timer und der Einhand-Bedienung? |
| Platin-/Perlmutt-CTA und Index-Ziffern | ungeprüft | „Training starten“-Button in Satin-Platin statt reinem Weiß; zweistellige Index-Nummern vor Übungen. | Verliert der Button an Signalwirkung? Widerspricht es dem schlichten Apple-Stil? |
| Zusätzliche Fortschritts-Motivation | ungeprüft | Weitere Motivationselemente jenseits von Kraftstufen, Serie und „Seit Tag 1“-Bilanz, ohne das Design zu überladen. | Welche konkreten Elemente? Wo in der App (Verlauf, Start, Zusammenfassung)? |

## Ernährung
Hinweis: Ernährung als Ganzes ist bereits als Phase 2 im Backlog geplant. Hier nur noch nicht ausgearbeitete Detailideen.

| Idee | Status | Beschreibung | Offene Fragen |
| :--- | :--- | :--- | :--- |
| Tracking-Tiefe festlegen | ungeprüft | Von minimalem Check-in (Protein/Kalorien grob) bis Mahlzeiten-Vorlagen aus der realen Alltagsroutine. | Wie viel Aufwand ist im Alltag tragbar? Kalorien zählen überhaupt gewünscht? |
| Kreatin im Gewichtskontext anzeigen | ungeprüft | Beim Körpergewicht darauf hinweisen, dass anfänglich Wassereinlagerung durch Kreatin möglich ist. | Reicht ein Hinweis, oder soll es die Trendberechnung beeinflussen? Dosierung noch festzulegen (`creatineStartDate` existiert bereits im Datenmodell). |

## KI & intelligente Funktionen
| Idee | Status | Beschreibung | Offene Fragen |
| :--- | :--- | :--- | :--- |
| Lernende Planung aus Nutzerverhalten | ungeprüft | Aus wiederkehrenden Mustern (z. B. oft verschobene Tage, häufig kurze Wochen) Vorschläge für den Wochenplan ableiten. | Datenmenge nötig? Wann hilfreich statt aufdringlich? |
| Kontextabhängige Vorschläge (Schlaf/Uhrzeit) | ungeprüft | Bestehende Modi (`Wenig Schlaf`, `Express`) und Uhrzeit-Hinweise ggf. automatisch vorschlagen. Hintergrund: Schlafrhythmus soll sich laut Nutzer verschieben. | Welche Signale liegen lokal zuverlässig vor, ohne Schlaf-Tracking einzuführen? |

## iOS & technische Erweiterungen
Hinweis: Der Capacitor-Wrap mit lokalen Benachrichtigungen ist bereits als Phase 3 im Backlog. Hier nur Zusatzideen darauf aufbauend.

| Idee | Status | Beschreibung | Offene Fragen |
| :--- | :--- | :--- | :--- |
| Haptisches Feedback | ungeprüft | Taptic-Feedback bei Satz abhaken, +/-, PR (im Chat als möglich genannt, ausdrücklich noch nicht umzusetzen). | In der PWA kaum möglich, vermutlich nur nativ; Intensität? |
| Dynamic Island / Live Activity für den Pausen-Timer | ungeprüft | Pausen-Timer auf Sperrbildschirm und Dynamic Island. | Voraussetzungen (Signatur, Bezahlkonto) und Aufwand ungeklärt. |
| Apple-Health-Anbindung | ungeprüft | Gewicht/Training mit Apple Health abgleichen (im Chat nur als Option beim TestFlight-Weg erwähnt). | Nutzen für die Zielsetzung? Datenschutz/Aufwand? |
| Verteilweg & Auto-Refresh | ungeprüft | SideStore/Xcode (0 €, 7-Tage-Signatur, ggf. Auto-Refresh per Kurzbefehl) versus TestFlight (99 €/Jahr). | Entscheidung offen, siehe `DECISION_LOG.md`. |
| Werte-Kopieren im Design-Labor | ungeprüft | Button, der die aktuellen Feintuning-Werte kopiert, damit sie im Chat übernommen werden können. | Nur temporär nötig, solange das Labor existiert? |

## Sonstige Zukunftsideen
| Idee | Status | Beschreibung | Offene Fragen |
| :--- | :--- | :--- | :--- |
| Multi-User-App | ungeprüft | Langfristiges Ziel des Nutzers: aus der Ein-Personen-App eine Multi-User-App machen. Details (Konten, Sync, persönliche Pläne) noch nicht ausgearbeitet. | Welche Funktionen sind dafür Pflicht? Backend nötig oder bleibt es lokal? Eigene Kraftskalen pro Nutzer? |
| Langfristige native App-Vision | ungeprüft | Nach Abschluss des Trainingsbereichs die App dauerhaft als eigene iOS-App betreiben, PWA nur noch als Notfall-Zugang. | Wann ist „Trainings-App steht“ erreicht? Wie lange parallel pflegen? |

---

## Neue Idee eintragen (Vorlage)
`| Titel | ungeprüft | Kurzbeschreibung | Offene Fragen |` in der passenden Kategorie ergänzen.
