// Wall of Cards: Geometrie und Zeitmodell.
// WICHTIG: public/wallgeo.js spiegelt diese Formeln 1:1 (der Client rechnet damit die Positionen aus der Serverzeit).
// Die Wand wird nie Bild fuer Bild uebertragen: Jede Karte hat nur eine Bahn (lane) und einen Startzeitpunkt (ws, in "Wandzeit").

export const WALL_W = 1600, WALL_H = 900;                       // feste Buehne (16:9), der Client skaliert sie
export const WALL_SIZES = { s: { w: 104, h: 152 }, m: { w: 130, h: 190 }, l: { w: 160, h: 233 } };
export const WALL_SPEEDS = { slow: 1.0, normal: 1.8, fast: 2.8, extreme: 4.0 };
export const WALL_ALPHA = 25;                                   // Grad: Bewegung nach links unten (flach = dichte Wand)
export const WALL_BASE_V = 120;                                 // Einheiten pro Sekunde entlang der Bahn (Tempo "slow")
const LANE_FACTORS = [0.7, 1.15, 0.85, 1.35, 1.0, 0.75, 1.25, 0.9, 1.1, 0.8];   // unterschiedliche Geschwindigkeiten je Bahn
const r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000;

// Nachladen (Fluss): Nach jedem Pick muss der Mauszeiger in ein Ziel an einer zufaelligen, weiter entfernten Stelle.
export const RELOAD_LEVELS = { near: { dist: 0.16, dwell: 200 }, mid: { dist: 0.30, dwell: 300 }, far: { dist: 0.46, dwell: 400 } };
export const RELOAD_R = 76;                                     // Radius des Ziels (Buehnen-Einheiten)

// Bahnen laufen parallel (ueberkreuzen sich nie) und haben jeweils eine eigene Geschwindigkeit.
// Position auf Bahn: P(u,s) = u*n + s*d   mit d = (-cos a, sin a) (links/unten) und n = (sin a, cos a)
export function buildWall({ style = "waves", speed = "normal", size = "m", reload = "mid", tBase = 0 } = {}, rand = Math.random) {
  const { w, h } = WALL_SIZES[size] || WALL_SIZES.m, mul = WALL_SPEEDS[speed] || 1.8;
  const a = WALL_ALPHA * Math.PI / 180, sin = Math.sin(a), cos = Math.cos(a);
  const gap = Math.round(w * 0.06);
  const du = w * sin + h * cos + gap;                            // senkrechter Bahnabstand: Karten in Nachbarbahnen ueberlappen nie
  const x0 = -w / 2, x1 = WALL_W + w / 2, y0 = -h / 2, y1 = WALL_H + h / 2;
  const uMin = x0 * sin + y0 * cos, uMax = x1 * sin + y1 * cos;
  // Abstand entlang der Bahn: Karten ueberlappen nicht, solange der horizontale Versatz >= Kartenbreite ist (D*cos >= w)
  const spacing = Math.ceil(w / cos * 1.05);
  const lanes = [];
  for (let u = uMin + du / 2; u < uMax; u += du) {
    const sIn = Math.max((u * sin - x1) / cos, (y0 - u * cos) / sin);      // Karte betritt die Buehne (oben/rechts)
    const sOut = Math.min((u * sin - x0) / cos, (y1 - u * cos) / sin);     // Karte verlaesst die Buehne (unten/links)
    if (sOut - sIn < w * 0.6) continue;                                    // Bahn streift nur eine Ecke
    const v = WALL_BASE_V * mul * LANE_FACTORS[lanes.length % LANE_FACTORS.length];
    lanes.push({ u: r2(u), v: r2(v), sIn: r2(sIn), sOut: r2(sOut), o: r3(rand() * spacing / v) });
  }
  const lv = RELOAD_LEVELS[reload] || RELOAD_LEVELS.mid;
  return { style, speed, size, reload, rdist: lv.dist, rdwell: lv.dwell, rr: RELOAD_R, W: WALL_W, H: WALL_H, w, h, alpha: WALL_ALPHA, dx: -cos, dy: sin, nx: sin, ny: cos, spacing, lanes, tBase, timeline: [] };
}

// Wandzeit in Sekunden. Segmente {t,dur,f} (Freeze f=0, Reverse f=-1) veraendern den Lauf; leer = normal.
export function wallClock(cfg, t) {
  let w = (t - cfg.tBase) / 1000;
  for (const seg of cfg.timeline || []) w += (seg.f - 1) * Math.max(0, Math.min(t - seg.t, seg.dur)) / 1000;
  return w;
}
export const laneTravel = L => (L.sOut - L.sIn) / L.v;           // Sekunden, die eine Karte auf der Buehne ist

export function cardPos(cfg, card, w) {
  const L = cfg.lanes[card.lane], p = w - card.ws, s = L.sIn + L.v * p;
  return { x: L.u * cfg.nx + s * cfg.dx, y: L.u * cfg.ny + s * cfg.dy, p, travel: laneTravel(L) };
}
export function cardVisible(cfg, card, w) {
  const p = w - card.ws;
  return p >= 0 && p <= laneTravel(cfg.lanes[card.lane]);
}
// Treffer-Test mit Toleranz (Karten bewegen sich, Klicks brauchen Zeit)
export function wallHit(cfg, card, w, x, y, tol = 0.18) {
  const q = cardPos(cfg, card, w);
  if (q.p < 0 || q.p > q.travel) return false;
  return Math.abs(x - q.x) <= cfg.w / 2 * (1 + tol) && Math.abs(y - q.y) <= cfg.h / 2 * (1 + tol);
}

// Slots (Bahn + Startzeit) fuer Wellen UND Fluss. next[k] = naechster Slot der Bahn k.
// Beim Start ist jede Bahn schon bis zum Ende gefuellt: die Wand steht vom ersten Moment an voll
export function initFilledNext(cfg, wNow) {
  return cfg.lanes.map(L => { const step = cfg.spacing / L.v; return Math.ceil((wNow - laneTravel(L) * 0.97 - L.o) / step); });
}
export function initStreamNext(cfg, wNow) {
  return cfg.lanes.map(L => { const step = cfg.spacing / L.v; return Math.ceil((wNow + 0.5 - L.o) / step); });   // darf negativ sein (Vorlauf)
}
export function planStream(cfg, next, wLimit) {
  const out = [];
  cfg.lanes.forEach((L, k) => {
    const step = cfg.spacing / L.v;
    for (;;) { const ws = r3(L.o + next[k] * step); if (ws > wLimit) break; out.push({ lane: k, ws }); next[k]++; }
  });
  return out;
}
// Zufaellige, noch nicht verwendete Karten (zuletzt gezeigte nach Moeglichkeit meiden)
export function drawCards(pool, exclude, recent, n, shuffleFn) {
  const cand = pool.filter(c => !exclude.has(c.uid));
  const fresh = cand.filter(c => !recent.has(c.uid));
  return shuffleFn(fresh.length >= n ? fresh : cand).slice(0, n);
}

// Nachlade-Ziel: zufaellige Stelle auf der Buehne. Von mehreren Kandidaten wird der gewaehlt, der am naechsten an der
// Wunschdistanz (rdist * Buehnenbreite) liegt, aber nicht darunter: so ist der Weg fuer alle ungefaehr gleich lang.
// Ist die Wunschdistanz nicht erreichbar (Pick in der Mitte), wird der weiteste Kandidat genommen.
export function reloadTarget(cfg, px, py, rand = Math.random) {
  const dmin = cfg.rdist * cfg.W, m = 190;
  let eligible = null, eD = 1e9, far = null, fD = -1;
  for (let i = 0; i < 80; i++) {
    const x = m + rand() * (cfg.W - 2 * m), y = 210 + rand() * (cfg.H - 210 - 150);   // Rand und Kopfzeile (HUD) meiden
    const d = Math.hypot(x - px, y - py);
    if (d >= dmin && d < eD) { eD = d; eligible = { x: Math.round(x), y: Math.round(y) }; }
    if (d > fD) { fD = d; far = { x: Math.round(x), y: Math.round(y) }; }
  }
  return eligible || far;
}
