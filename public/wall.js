// Wall of Cards: Darstellung und Bedienung.
// Der Server schickt nur Bahn + Startzeit je Karte. Jeder Client berechnet die Position selbst aus der (synchronisierten) Serverzeit,
// dadurch sehen alle dieselbe Wand und es gibt keinen Netzwerkverkehr pro Frame.

const wallEls = new Map();      // uid -> DOM-Element
const wallData = new Map();     // uid -> Kartendaten (per wall_cards)
let wallActive = false, wallRaf = 0, wallScale = 1, wallOff = { x: 0, y: 0 }, wallHoverUid = null;
let wallRects = [], wallOverUi = false, wallFrameN = 0, wallHudText = "";
// Nachladen (Fluss): Ziel, Verweilzeit im Ziel, letzter Frame
let wallRl = null, wallDwell = 0, wallRlSentAt = 0, wallLastT = 0, wallRlDone = null;
const WALL_UI_SEL = ".draftHoverPanel,.side,.topbar,#players,#powerupBar,.modal,#soundPanel,.connBanner,#sideToggle,button,input,select,a,label";

function wallStoreCards(list) {
  for (const c of list || []) { wallData.set(c.uid, c); if (c.image) preloadImages([c.image]); }
}

// Buehne (16:9) unter der Kopfzeile einpassen
function wallLayout() {
  const pl = document.getElementById("players");
  const top = Math.round(pl ? pl.getBoundingClientRect().bottom : 100);
  const availH = Math.max(200, innerHeight - top);
  wallScale = Math.min(innerWidth / 1600, availH / 900);
  wallOff = { x: (innerWidth - 1600 * wallScale) / 2, y: top + (availH - 900 * wallScale) / 2 };
  document.getElementById("wallWorld").style.transform = `translate(${wallOff.x}px,${wallOff.y}px) scale(${wallScale})`;
  document.documentElement.style.setProperty("--wall-top", `${top + 8}px`);
}

function wallSetMode(on) {
  if (on === wallActive) { if (on) wallLayout(); return; }
  wallActive = on;
  document.body.classList.toggle("wallMode", on);
  document.getElementById("wallView").classList.toggle("hidden", !on);
  if (on) { wallLayout(); wallRaf = requestAnimationFrame(wallFrame); }
  else {
    cancelAnimationFrame(wallRaf); wallRaf = 0;
    for (const el of wallEls.values()) el.remove();
    wallEls.clear(); wallData.clear(); wallHoverUid = null; wallRl = null; wallDwell = 0;
    document.getElementById("wallTarget")?.classList.remove("on");
    document.body.classList.remove("wallReloading");
  }
}
window.addEventListener("resize", () => { if (wallActive) wallLayout(); });

function makeWallCard(uid, data, cfg) {
  const el = document.createElement("div");
  el.className = "wCard"; el.dataset.uid = uid;
  el.style.width = `${cfg.w}px`; el.style.height = `${cfg.h}px`;
  el.innerHTML = `<img class="wImg" alt="${escapeAttr(data.name || "")}" draggable="false" src="${escapeAttr(data.image || "")}"><div class="wOverlay"></div>`;
  return el;
}

// Besitzer-Markierung und Pick-Effekte (nur fuer Aenderungen waehrend man zuschaut)
function wallUpdateCardState(el, slim) {
  const pb = slim.pb || null;
  if (el._pb === pb && el._d === (slim.d || null)) return;
  const owner = pb ? latest.players.find(p => p.id === pb) : null;
  el.classList.toggle("picked", !!pb);
  if (owner) el.style.setProperty("--owner-color", owner.color); else el.style.removeProperty("--owner-color");
  el.querySelector(".wOverlay").innerHTML = owner ? `<div class="pickedBadge" style="background:${owner.color}">✓ ${escapeHtml(owner.name)}</div>` : "";
  if (el._seen && !el._pb && pb && latest.room.phase === "draft") onPickedCard(el, pb);
  el._pb = pb; el._d = slim.d || null; el._seen = true;
}

// ---------- Nachladen: Mauszeiger muss in ein Ziel an anderer Stelle ----------
function wallTargetEl(rl) {
  let el = document.getElementById("wallTarget");
  if (!el) {
    el = document.createElement("div"); el.id = "wallTarget"; el.className = "wallTarget";
    el.innerHTML = '<div class="tgtRing"></div><div class="tgtCore"></div><div class="tgtIcon">🃏</div><div class="tgtLabel">Nachladen</div>';
    document.getElementById("wallWorld").appendChild(el);
  }
  const d = `${rl.r * 2}px`;
  if (el.style.width !== d) { el.style.width = d; el.style.height = d; }
  el.style.left = `${rl.x - rl.r}px`; el.style.top = `${rl.y - rl.r}px`;
  return el;
}
function wallRlActive(t) { return wallRl && t < wallRl.until; }

function wallUpdateReload(t, dt) {
  const active = wallRlActive(t);
  document.body.classList.toggle("wallReloading", !!active);
  const el = document.getElementById("wallTarget");
  if (!active) { el?.classList.remove("on", "in"); wallDwell = 0; return false; }
  const tg = wallTargetEl(wallRl);
  tg.classList.add("on");
  const sx = (ptr.x - wallOff.x) / wallScale, sy = (ptr.y - wallOff.y) / wallScale;
  const inside = ptrKnown && !wallOverUi && Math.hypot(sx - wallRl.x, sy - wallRl.y) <= wallRl.r;
  wallDwell = inside ? wallDwell + dt : Math.max(0, wallDwell - dt * 2);
  tg.classList.toggle("in", inside);
  tg.style.setProperty("--p", Math.min(1, wallDwell / wallRl.dwell).toFixed(3));
  if (wallDwell >= wallRl.dwell && performance.now() - wallRlSentAt > 400) {
    wallRlSentAt = performance.now();
    ws?.send(JSON.stringify({ type: "wallReload", x: Math.round(sx), y: Math.round(sy) }));
    sfx.reloadDone();
    const done = wallRl; wallRlDone = { x: done.x, y: done.y }; wallRl = null; wallDwell = 0;           // sofort freigeben, der Server bestaetigt per State
    const b = document.createElement("div"); b.className = "tgtBurst"; b.style.left = `${done.x}px`; b.style.top = `${done.y}px`;
    document.getElementById("wallWorld").appendChild(b); setTimeout(() => b.remove(), 600);
    wallFlash("Bereit!");
  }
  return true;
}

function wallFrame(now) {
  wallRaf = requestAnimationFrame(wallFrame);
  const st = latest?.wall;
  if (!wallActive || !st) return;
  const dt = Math.min(100, now - (wallLastT || now)); wallLastT = now;
  if (++wallFrameN % 20 === 0) wallLayout();
  const cfg = st.cfg, t = srvNow(), w = wgClock(cfg, t), world = document.getElementById("wallWorld");
  const seen = new Set(); wallRects = [];
  for (const c of st.cards) {
    const L = cfg.lanes[c.lane]; if (!L) continue;
    const p = w - c.ws;
    if (p < -0.4 || p > wgTravel(L) + 0.4) continue;
    const data = wallData.get(c.uid); if (!data) continue;
    seen.add(c.uid);
    let el = wallEls.get(c.uid);
    if (!el) { el = makeWallCard(c.uid, data, cfg); world.appendChild(el); wallEls.set(c.uid, el); }
    const q = wgPos(cfg, c, w);
    el.style.transform = `translate3d(${(q.x - cfg.w / 2).toFixed(1)}px,${(q.y - cfg.h / 2).toFixed(1)}px,0)`;
    wallUpdateCardState(el, c);
    if (p >= 0 && p <= q.travel) wallRects.push({ uid: c.uid, x: q.x, y: q.y });
  }
  for (const [uid, el] of wallEls) if (!seen.has(uid)) { el.remove(); wallEls.delete(uid); }

  const reloading = wallUpdateReload(t, dt);

  // Hover: Karte unter dem Mauszeiger. Waehrend des Nachladens gibt es bewusst keine Hover-Hervorhebung,
  // sonst wuerde man schon ueber der naechsten Karte "vorzielen".
  let best = null, bd = 1e12;
  if (ptrKnown && !wallOverUi && !reloading) {
    const sx = (ptr.x - wallOff.x) / wallScale, sy = (ptr.y - wallOff.y) / wallScale;
    for (const r of wallRects) {
      const dx = Math.abs(sx - r.x), dy = Math.abs(sy - r.y);
      if (dx <= cfg.w / 2 * 1.08 && dy <= cfg.h / 2 * 1.08 && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = r; }
    }
  }
  const uid = best?.uid || null;
  if (uid !== wallHoverUid) {
    wallEls.get(wallHoverUid)?.classList.remove("hot");
    wallHoverUid = uid;
    if (uid) { wallEls.get(uid)?.classList.add("hot"); showDraftHover(wallData.get(uid)); } else showDraftHover(null);
  }
  wallUpdateHud(st, cfg, w, reloading);
}

// Kopfzeile der Wand (Welle/Picks bzw. Fluss)
function wallUpdateHud(st, cfg, w, reloading) {
  const hud = document.getElementById("wallHud"), meP = latest.players.find(p => p.id === me);
  let html = "", pct = 0;
  if (cfg.style === "waves") {
    html = `🌊 Welle ${st.wave} · Deine Picks <b>${meP?.roundPicks || 0}/${latest.room.picksPerRound}</b>`;
    if (st.sw !== null && st.ew > st.sw) pct = Math.max(0, Math.min(100, (w - st.sw) / (st.ew - st.sw) * 100));
  } else {
    html = reloading ? `🌊 Fluss · Dein Deck <b>${meP?.total || 0}/${meP?.target || 0}</b> · <b>Ziel suchen!</b>` : `🌊 Fluss · Dein Deck <b>${meP?.total || 0}/${meP?.target || 0}</b>`;
  }
  if (html !== wallHudText) { wallHudText = html; hud.querySelector(".wallHudTitle").innerHTML = html; }
  hud.querySelector(".waveBar").style.display = cfg.style === "waves" ? "block" : "none";
  hud.querySelector(".waveBar i").style.width = `${pct.toFixed(1)}%`;
}

function wallFlash(text) {
  const hud = document.getElementById("wallHud"); hud.classList.remove("flash"); void hud.offsetWidth; hud.classList.add("flash");
  const f = hud.querySelector(".wallHudNote"); f.textContent = text; clearTimeout(wallFlash.t); wallFlash.t = setTimeout(() => { f.textContent = ""; }, 1500);
}

// ---------- Klicks ----------
window.addEventListener("pointermove", e => { wallOverUi = !!e.target.closest?.(WALL_UI_SEL); }, { passive: true });
window.addEventListener("pointerdown", e => {
  if (!wallActive || e.button !== 0 || e.target.closest?.(WALL_UI_SEL)) return;
  const st = latest?.wall;
  if (!st || latest.room.phase !== "draft") return;
  const cfg = st.cfg, t = srvNow(), w = wgClock(cfg, t);
  // Erst nachladen: Klicks auf Karten zaehlen nicht, das Ziel pulsiert
  if (wallRlActive(t)) {
    wallFlash("Erst nachladen: Mauszeiger ins Ziel!"); sfx.error();
    const core = document.querySelector("#wallTarget .tgtCore"); if (core) { core.classList.remove("pulse"); void core.offsetWidth; core.classList.add("pulse"); }
    return;
  }
  const sx = (e.clientX - wallOff.x) / wallScale, sy = (e.clientY - wallOff.y) / wallScale;
  let best = null, bd = 1e12;
  for (const c of st.cards) {
    if (c.d || !wgHit(cfg, c, w, sx, sy, 0.12)) continue;
    const q = wgPos(cfg, c, w), d = (q.x - sx) ** 2 + (q.y - sy) ** 2;
    if (d < bd) { bd = d; best = c; }
  }
  if (!best) return;
  const meP = latest.players.find(p => p.id === me);
  if (best.pb) { wallFlash("Schon vergeben"); sfx.error(); return; }
  if (meP && meP.total >= meP.target) { wallFlash("Dein Deck ist voll"); sfx.error(); return; }
  if (cfg.style === "waves" && (meP?.roundPicks || 0) >= latest.room.picksPerRound) { wallFlash("Picks für diese Welle verbraucht"); sfx.error(); return; }
  ws?.send(JSON.stringify({ type: "wallPick", cardId: best.uid, x: Math.round(sx * 10) / 10, y: Math.round(sy * 10) / 10, t }));
  sfx.pick(panFromX(e.clientX));
});

// Server lehnt einen Pick/Nachladen ab
function wallPickError(msg) {
  if (!wallActive) return false;
  const text = { reload: "Erst nachladen: Mauszeiger ins Ziel!", reload_fail: "Ziel nicht getroffen – bleib kurz im Ring", limit: "Picks für diese Welle verbraucht", taken: "Schon vergeben", full: "Dein Deck ist voll", miss: "Daneben!", gone: "Karte nicht mehr da" }[msg.reason];
  if (text) wallFlash(text);
  if (msg.reason === "reload_fail") wallRlDone = null;          // Server verlangt weiter das Ziel: der folgende State darf es wieder anzeigen
  return true;
}

// vom render() aufgerufen
function wallOnState(s) {
  if (!s.wall) return;
  const rl = s.wall.rl;
  if (rl) {
    const same = wallRl && wallRl.x === rl.x && wallRl.y === rl.y;
    // gerade erledigtes Ziel: ein noch unterwegs befindlicher alter State darf es nicht wiederbeleben (ein NEUES Ziel dagegen schon)
    const stale = wallRlDone && wallRlDone.x === rl.x && wallRlDone.y === rl.y && performance.now() - wallRlSentAt < 1500;
    if (!same && !stale) { wallRl = rl; wallDwell = 0; sfx.reloadStart(); wallFlash("Nachladen: Ziel suchen!"); }
    else if (same) wallRl = rl;
  } else wallRl = null;
  const meP = s.players.find(p => p.id === me), tg = document.getElementById("sideToggle");
  if (tg && meP) { const txt = `📚 Deck ${meP.total}/${meP.target}`; if (tg.textContent !== txt) tg.textContent = txt; }
}
document.getElementById("sideToggle")?.addEventListener("click", () => document.body.classList.toggle("sideOpen"));
