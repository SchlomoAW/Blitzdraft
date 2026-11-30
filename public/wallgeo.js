// Spiegel von src/wall.js (Geometrie und Zeitmodell der Wand). Aenderungen immer an BEIDEN Stellen machen.
const wgClock = (cfg, t) => {
  let w = (t - cfg.tBase) / 1000;
  for (const seg of cfg.timeline || []) w += (seg.f - 1) * Math.max(0, Math.min(t - seg.t, seg.dur)) / 1000;
  return w;
};
const wgTravel = L => (L.sOut - L.sIn) / L.v;
function wgPos(cfg, card, w) {
  const L = cfg.lanes[card.lane], p = w - card.ws, s = L.sIn + L.v * p;
  return { x: L.u * cfg.nx + s * cfg.dx, y: L.u * cfg.ny + s * cfg.dy, p, travel: wgTravel(L) };
}
function wgHit(cfg, card, w, x, y, tol = 0.18) {
  const q = wgPos(cfg, card, w);
  if (q.p < 0 || q.p > q.travel) return false;
  return Math.abs(x - q.x) <= cfg.w / 2 * (1 + tol) && Math.abs(y - q.y) <= cfg.h / 2 * (1 + tol);
}
