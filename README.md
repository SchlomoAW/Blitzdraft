# BlitzDraft v0.11.0

Browserbasierter Yu-Gi-Oh!-Draft mit Cloudflare Workers, Durable Objects und WebSockets.

## Deployment

1. ZIP entpacken.
2. Den Inhalt in das Root-Verzeichnis des GitHub-Repositories kopieren.
3. Commit und Push ausführen.
4. Auf einen erfolgreichen Cloudflare-Deploy warten.
5. Browser mit `Strg + Shift + R` hart neu laden.

Die Struktur im Repository-Root muss `package.json`, `wrangler.toml`, `src/index.js` und `public/` enthalten.

## v0.11.0 — Room cleanup und geringere Nutzung

- Host-only **Raum beenden**-Button mit Sicherheitsabfrage.
- Ein beendeter Raum zeigt den bis dahin gesammelten Deckstand und wird nach 10 Minuten gelöscht.
- Räume ohne sinnvolle Aktivität werden nach 24 Stunden entfernt, sobald ihr Alarm ausgelöst wird.
- Power-up-Alarme pollen nicht mehr jede Sekunde. Der Server wacht zum nächsten Spawn, Item-Ablauf oder Effekt-Ende auf.
- Cursor-Updates werden im Browser und serverseitig auf ungefähr 12 Übertragungen pro Sekunde und Spieler begrenzt.
- Der Server benötigt keinen Neustart; ein erfolgreicher Worker-Deploy reicht.

**Hinweis zu bereits existierenden Räumen:** Ich kann nicht direkt auf dein Cloudflare-Konto zugreifen und vorhandene Durable Objects manuell löschen. Räume, deren Alarm noch läuft, werden nach dem neuen Code bereinigt. Alte Räume ohne zukünftigen Alarm lassen sich nicht automatisch finden, weil ein Worker die Namen aller vorhandenen Objekte nicht einfach auflisten kann. Diese musst du über Cloudflare-Dashboard/API löschen oder – wenn du noch als Host verbunden bist – über **Raum beenden** schließen.

## Power-ups

Der optionale Power-up-Modus enthält Mauer, Blitz und Explosion. Items fallen während der Pickphase; maximal ein Item pro Spieler kann gespeichert werden. Aktivierung per Leertaste oder Button.

## API und Cube-Editor

Kartendaten stammen von YGOPRODeck API v7. Die Anwendung sollte Kartendaten lokal wiederverwenden und unnötige API-Aufrufe vermeiden.

## Fehlerdiagnose

Wenn Cloudflare weiterhin ein Limit meldet, öffne im Dashboard **Workers & Pages → BlitzDraft → Metrics/Logs** und prüfe, ob es um Requests, CPU, Durable Objects oder Bandwidth geht. Das ist entscheidend, denn alte Räume allein erhöhen nicht automatisch die Bandbreite; aktive WebSockets und häufige Cursor-/State-Nachrichten tun es eher.


## v0.11.1 — Geschützte Alt-Raum-Bereinigung

Diese Version ergänzt einen geheimnisgeschützten Wartungs-Endpunkt. Er löscht **nur** die Durable Objects, deren IDs explizit übergeben werden; der Namespace und die Binding-Konfiguration bleiben bestehen.

1. Vor dem Deploy unter Workers & Pages → BlitzDraft → Settings → Variables and Secrets ein Secret `BLITZDRAFT_ADMIN_TOKEN` setzen (langer, zufälliger Wert). Nicht in GitHub oder im Frontend speichern.
2. Über die Cloudflare Durable Objects API die Objekt-IDs des Namespace auflisten und die gewünschten IDs sichern. Liste vor dem Löschen prüfen.
3. An `POST /__admin/cleanup-rooms` JSON wie `{"ids":["<durable-object-id>"]}` mit Header `x-blitzdraft-admin-token: <secret>` senden. Maximal 100 IDs pro Aufruf.
4. Ergebnis prüfen und danach das Secret entfernen, wenn die Bereinigung abgeschlossen ist.

**Achtung:** Das Löschen ist endgültig. Jeder übergebene Raum verliert Zustand und gespeicherte Daten. Den Token niemals im Browser-Code oder in öffentlichen Logs hinterlegen. Den Namespace selbst nicht löschen.


## v0.11.2 — Alle alten Rooms löschen + automatische Bereinigung

- **Einmaliger Komplett-Reset:** Die Migration `v2` in `wrangler.toml` löschen die alte Durable-Object-Klasse `DraftRoom` inklusive aller alten Rooms und legen die leere Klasse `DraftRoomV2` an. Ein normaler Deploy genügt, kein Secret und keine API nötig.
- **Dauerhaft:** Räume im Draft ohne Aktivität (Pick, Join, Start) werden nach 2 Stunden automatisch gelöscht. Lobbys nach 24 Stunden, beendete Räume nach 10 Minuten.
- Die Migrationen `v1` und `v2` dürfen **nicht** aus `wrangler.toml` entfernt werden.

## v0.12.0 — Items überarbeitet, CSV-Cube-Import

**Items**
- Items fallen **nur zu Rundenbeginn** vom oberen Rand: Spieleranzahl − 1 (mindestens 1), zeitversetzt, jede Runde mit verschiedenen Typen.
- Ein gesammeltes Item **kreist wie in Mario Kart um den Mauszeiger**. Der Ring hat die Spielerfarbe; auch fremde Cursor und die Spielerleiste zeigen, wer welches Item hält.
- Alle Effekte sind in der Farbe des Nutzers (Blitz, Bombe, Mauer-Rahmen, Tausch, Labyrinth) und erscheinen als Banner mit Namen.
- 🧱 **Mauer:** 1 zufällige Reihe/Spalte, jetzt **10 Sekunden**. Der Nutzer sieht die gesperrten Karten markiert.
- ⚡ **Blitz:** 2–4 zufällige Karten werden verkohlt und zerstört, Picks darauf verfallen.
- 💥 **Bombe:** Maus über Karte + Space, Karte ist weg, Pick verfällt.
- ♻️ **Tausch (neu):** Zwei zufällige Spieler tauschen je eine bereits gewählte Karte (animiert).
- 🧩 **Labyrinth (neu):** Maus über Karte + Space. Reihe und Spalte dieser Karte rutschen um 1 Feld in zufällige Richtung, Randkarten laufen zur anderen Seite (animiert).
- ⭐ Stern entfernt.

**Fixes**
- Im Countdown/Pause bekommen Clients **keine Karteninfos** mehr (kein Vorab-Hover, auch nicht per Entwicklertools).
- Das Hover-Panel zeigt jetzt die **große Kartenabbildung**; direkt nach Rundenstart zeigt es die Karte unter der Maus auch ohne Mausbewegung.

**Cube**
- Der Cube-Builder wurde entfernt. „Cube importieren“ liest nur noch eine **CSV** (Spalten Name/ID/Anzahl werden automatisch erkannt; auch „3x Name“ und reine Namenslisten).
- Der Server löst Karten gebündelt auf (wenige API-Aufrufe), speichert den Pool pro Draft einmal und nutzt ihn in allen Runden. Nicht gefundene Einträge meldet er dem Host.
- Die Endpunkte für Kartensuche, Sets und Archetypen wurden entfernt.

**Deploy-Hinweis:** Das Durable-Object-Binding heißt weiterhin `DRAFT_ROOMS_V2`, die Migrationen `v1` und `v2` bleiben unverändert.

## v0.12.1 — Geist, Labyrinth mit festen Picks, Sound

- 🧩 **Labyrinth:** (ab v0.12.3 korrigiert, siehe unten)
- 👻 **Geist (neu):** Nach dem Aktivieren geht dein nächster Klick auf eine Karte an einen zufälligen Gegner und kostet dich **keinen** Pick (danach hast du weiterhin alle regulären Picks). Die Karte ist im Raster durchsichtig mit Geist markiert. Der Empfänger sieht einen großen, durchsichtigen Geist, der ihm die Karte fallen lässt; sie zählt für ihn als einer seiner Picks.
  - Bevorzugt werden Gegner, die in der Runde noch Picks offen haben. Haben alle ihre Picks schon gemacht, wird die Karte zu Beginn der **nächsten Runde** zugestellt (Empfänger hat dann einen Pick weniger, mindestens 1 Pick bleibt immer übrig).
  - Geister-Karten können nicht per Undo zurückgenommen werden. Bombe/Blitz können sie zerstören.
- 🔊 **Sound:** Alle Sounds werden im Browser erzeugt (keine Audiodateien): Karten-Klick, Fehler, Item einsammeln, Countdown-Ticks, Rundenstart, Rundenende, Draft-Ende und je ein Sound pro Item. Unten rechts: Stumm-Schalter und Lautstärke (wird gespeichert).

## v0.12.2 — Items einsammeln bei abweichender PC-Uhr

- **Fix:** Items ließen sich nicht einsammeln, wenn die Uhr des PCs von der Serveruhr abwich (bereits wenige Sekunden reichten). Der Client übernimmt jetzt die Serverzeit aus jedem State (`serverNow`) und berechnet Item-Fall, Effekt-Restzeiten und Countdown danach.
- Die Trefferprüfung beim Einsammeln ist toleranter: Die x-Position (Items fallen senkrecht) wird genau geprüft, die y-Position großzügiger.

## v0.12.3 — Labyrinth korrigiert

- 🧩 **Labyrinth:** Alle Karten in Reihe und Spalte rutschen um 1 Feld (Ränder laufen um). Die **Farbmarkierung (Pick) bleibt am Platz**; wer dort gepickt hat, besitzt danach die Karte, die jetzt auf diesem Platz liegt. Die Picks wechseln also, die Anzahl pro Spieler bleibt gleich. Die vorherigen Karten sind wieder frei.
  - Beispiel: Reihe A B C D, Rot hat B, Blau hat D, Reihe rutscht nach rechts → D A B C. Rot besitzt jetzt A, Blau besitzt C.
  - Zerstörte Karten (verkohlt/weg) bleiben stehen, die übrigen rutschen daran vorbei.
  - Geister-Karten verhalten sich wie normale Picks (inkl. vorgemerkter Karten für die nächste Runde).
  - Animation: Die Markierungen bleiben stehen, die Karten gleiten darunter durch; neue Picks leuchten kurz auf.

## v0.13.0 — Technik-Polish, Feed, Legende, Bonus-Sterne

**Technik**
- **Stabiles Karten-Raster** (`public/grid.js`): Karten-Elemente bleiben bestehen und werden nur aktualisiert (kein komplettes Neuzeichnen). Dadurch: Flip-Animation (mit Kaskade) beim Rundenstart, Pick-Stempel, "Karte fliegt ins Deck", Deck-Karte poppt, kein Bild-Flackern, Hover-Panel baut sich nicht ständig neu auf. Fallende Items, Deck und Spielerliste werden ebenfalls nur bei Änderungen aktualisiert.
- **Bilder vorladen:** In Pause/Countdown schickt der Server eine gemischte Liste der Bild-URLs (ohne Namen/Positionen); die großen Hover-Bilder laden kurz nach dem Reveal im Hintergrund.
- **Automatisches Wiederverbinden:** Jeder Spieler hat ein Token (wird nur an ihn gesendet, steht nicht im öffentlichen State). Bei Verbindungsabbruch verbindet der Client automatisch neu (Banner, Backoff, Ping alle 25 s). Nach Seiten-Reload erscheint in der Lobby "Wieder beitreten" (12 h gültig). Neue Nachricht `rejoin`; Fehlercodes `no_session`/`room_gone`.

**Spielgefühl**
- **Event-Feed** unten links (Item-Aufnahmen, Item-Einsätze, Geister-Karten, Rundenstart/-ende).
- **Item-Legende:** Button ❓ unten rechts (oder Taste `?`), Esc schließt.
- **Mehr Feedback:** Pop-Effekt beim Einsammeln, leises Ticken bei Picks anderer Spieler, **Stereo-Panning** nach Kartenposition (Klick, fremde Picks, Blitze, Explosion).

**Bonus-Sterne** (Ergebnis-Screen, Mario-Party-Stil)
- Der Server zählt mit: Items benutzt/gesammelt, Karten zerstört, Störungen verursacht/erlitten, Geister-Karten verschenkt, Pick-Zeiten. Deck-Statistiken werden am Ende aus den Decks berechnet.
- Auszeichnungen: 🎁 Item-König, 🐉 Monster-Meister, 🍦 Vanilla-Fan, ✨ Zauberer, 🪤 Fallensteller, 🔮 Extra-Deck-Experte, 💪 Kraftpaket (Gesamt-ATK), ⚡ Schnellfinger (Ø-Pick, min. 3 Picks), 😈 Störenfried, 💥 Zerstörer, 👻 Geisterbahn, 🤕 Pechvogel (am meisten von Items gestört).
- Gleichstand teilt den Stern; sind alle Spieler gleich oder ist der Bestwert 0, wird nicht ausgezeichnet. Die Spieler mit den meisten Sternen bekommen 👑.
- Die Auszeichnungen erscheinen nacheinander mit Sound; nach Reload/Reconnect ohne Animation.

## v0.14.0 — Item-Tipps für neue Spieler

- **Item-Karte am Mauszeiger:** Beim Einsammeln erscheint eine Karte mit Icon, Name und Wirkung. Beim ersten Mal pro Item (pro Browser) bleibt sie ~6,5 s mit Erklärung, danach nur ~1,7 s mit Name und Icon.
- **SPACE-Hinweis** unter dem kreisenden Item, solange man das Item noch nie benutzt hat ("Maus auf Karte + SPACE" bei Bombe/Labyrinth).
- **Name unter fallenden Items.**
- **Vorschau vor dem Klick:** Bombe markiert die Zielkarte (💥, rot); Labyrinth markiert Reihe und Spalte mit Pfeilen (↔ ↕ ✛). Die Richtung ist zufällig und wird deshalb nicht angezeigt.
- **Treffer-Hinweis für Betroffene** (großes Banner + Rand-Blitz in der Farbe des Verursachers + Sound): Blitz, Bombe, Tausch, Labyrinth (dein Pick hat jetzt eine andere Karte), Geist-Geschenk, Mauer eines Gegners. Der Hinweis erklärt, was passiert ist und was zu tun ist.
- **Item-Erklärung im Warteraum:** Der Host kann mit "Items erklären" die Legende für alle einblenden. Spieler bestätigen mit "Verstanden ✅" (Haken in der Spielerliste, Zähler beim Host). Die Bestätigung blockiert den Start nicht.
- **Tipps-Schalter** in der Legende (❓). Wieder einschalten setzt die "schon gesehen"-Liste zurück.
- Server: neue Nachrichten `showLegend`, `hideLegend` (nur Host), `legendAck`; öffentlicher State enthält `room.creator`, `room.legendOpen`, `players[].ok`.

## v0.15.0 — Neuer Spielmodus: Wall of Cards

Im Raum-Formular gibt es jetzt das Dropdown **Spielmodus** (Raster-Draft / Wall of Cards). Cubes, Bonus-Sterne, Feed, Wiederverbinden und Sounds gelten für beide Modi.

**Die Wand**
- Karten fahren in parallelen Bahnen **von oben/rechts nach unten/links** über den ganzen Bildschirm. Jede Bahn hat ein **eigenes Tempo** (Faktor 0,7 bis 1,35), die Bahnen kreuzen sich nie, Karten überlappen nicht.
- Feste 16:9-Bühne, die auf jede Fenstergröße skaliert wird (alle sehen gleich viel). Hover-Panel links und Deck rechts liegen halbtransparent darüber (Deck per Button ein-/ausklappbar).
- Der Server schickt pro Karte nur Bahn + Startzeit; jeder Client berechnet die Position aus der synchronisierten Serverzeit (`src/wall.js` auf dem Server, `public/wallgeo.js` im Client, per Test identisch). Kein Netzwerkverkehr pro Frame.
- Klick-Prüfung mit **Lag-Ausgleich**: Der Server prüft die Position, die der Spieler zum Klickzeitpunkt gesehen hat (höchstens 600 ms zurück) mit Toleranz. Wer zuerst ankommt, bekommt die Karte.
- Gepickte Karten bleiben farbig markiert auf der Wand, bis sie rausfahren.

**Stile**
- **Wellen:** Eine Wand fährt durch (schon beim Start gefüllt), pro Spieler gilt "Picks pro Welle". Die Welle endet, wenn alle ihre Picks verbraucht haben oder alle Karten durch sind. Danach Pause, Countdown, nächste Welle. Nicht gepickte Karten verschwinden und können später wiederkommen.
- **Fluss:** Endloser Strom, kein Pick-Limit, stattdessen muss man nach jedem Pick **nachladen** (ab v0.15.1, siehe unten; vorher Cooldown).
- Einstellbar: **Tempo** (Langsam/Normal/Schnell) und **Kartengröße** (Klein/Mittel/Groß).
- Ende: sobald alle Decks voll sind. Statistiken und Bonus-Sterne wie im Raster-Modus (Pick-Zeit zählt ab dem Moment, in dem die Karte ins Bild fährt).

**Noch nicht enthalten (nächster Schritt):** Items in der Wand (mitfahrende Item-Slots, Blitz, Bombe, Tausch, Geist, Freeze, Reverse). In Wall-Räumen sind Items deshalb vorerst abgeschaltet. Die Zeit-Logik für Freeze/Reverse ist bereits eingebaut und getestet.

## v0.15.1 — Dichtere, schnellere Wand und "Nachladen" statt Cooldown

**Dichter**
- Flacherer Winkel (25° statt 35°), deutlich engere Abstände zwischen und in den Bahnen, etwas größere Karten. Die Bühne ist jetzt zu ~70 % von Karten bedeckt (vorher ~45 %). Karten überlappen weiterhin nie (getestet für alle Tempo-Stufen).
- Die Wand ist beim Start bereits **komplett gefüllt** (jede Bahn bis zum Ende) und wird laufend nachgefüllt.

**Schneller**
- Tempo-Stufen: Langsam, Normal (≈1,8×), Schnell (≈2,8×), **Extrem** (≈4×). Die Bahnen haben weiterhin unterschiedliche Geschwindigkeiten (Faktor 0,7 bis 1,35). Beispiel Normal: 150 bis 290 Einheiten/s, Extrem: 340 bis 650.
- Wellen laufen jetzt wie der Fluss über einen Nachschub-Spawner (14 s lang neue Karten): Je schneller, desto mehr Karten pro Welle. Kartendaten werden fortlaufend in kleinen Paketen nachgeliefert.
- Der Zeitabgleich nutzt die niedrigste Latenz der letzten 8 States (stabil bei hohem Tempo).

**Nachladen (Fluss)**
- Nach jedem Pick erscheint ein **Ziel** (🃏) an einer zufälligen Stelle, mindestens Kurz 256 / Mittel 480 / Weit 736 Einheiten vom Pick entfernt. Der Mauszeiger muss dort kurz verweilen (200/300/400 ms), erst dann ist der nächste Pick frei. Verlässt man den Ring, läuft der Fortschritt zurück.
- Solange das Ziel offen ist: Karten gedimmt, **keine Hover-Hervorhebung und kein Hover-Panel**, Klicks auf Karten zählen nicht (das Ziel pulsiert). So kann man nicht schon über der nächsten Karte "vorzielen".
- Der Server wählt das Ziel und prüft Verweilzeit und Position; nach 12 s wird man freigegeben (kein Hänger). Nur der betroffene Spieler bekommt sein Ziel.
- Wellen bleiben wie bisher (Pick-Limit pro Welle).
- Einstellung im Formular: Nachladen Kurz / Mittel / Weit (ersetzt den Cooldown).

**Sonstiges:** Karten erscheinen nie doppelt auf der Wand. Hinweis beim Start, wenn der Cube unter 120 Karten hat (die Wand braucht viele verschiedene Karten gleichzeitig, ab ~150 wirkt sie am vollsten).
