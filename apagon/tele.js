/* Apagón · pantalla de la tele. La tele manda: calcula el juego y los celulares solo envían hacia dónde apuntan. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const W = 1920, H = 1080, BGS = 1080 / 512, WORLD = 1536 * BGS, GROUND = 905;
const P = new URLSearchParams(location.search), DEMO = P.get('demo') === '1';
const cv = $('cv'), ctx = cv.getContext('2d');
const LM = document.createElement('canvas'); LM.width = 480; LM.height = 270; const lm = LM.getContext('2d');
const UV = [175, 95, 255];

// ---------- imágenes ----------
const IMG = {};
const NAMES = ['calle', 'luci_camina', 'luci_miedo', 'luci_festeja', 'sombra_chica', 'sombra_brazos', 'sombra_voladora', 'puerta', 'reja', 'central', 'llave', 'chispa'];
const loaded = Promise.all(NAMES.map(n => new Promise(r => { const i = new Image(); i.onload = i.onerror = () => r(); i.src = 'img/' + n + '.webp'; IMG[n] = i; })));
function spr(img, cx, by, h, alpha = 1, flip = false, rot = 0) {
  if (!img || !img.width) return;
  const w = img.width * h / img.height;
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(cx, by); if (rot) ctx.rotate(rot); if (flip) ctx.scale(-1, 1);
  ctx.drawImage(img, -w / 2, -h, w, h); ctx.restore();
}

// ---------- escala a la pantalla ----------
function fit() { const k = Math.min(innerWidth / W, innerHeight / H); $('stage').style.transform = `translate(-50%,-50%) scale(${k})`; }
addEventListener('resize', fit); fit();

// ---------- sonido ----------
let ac = null;
function tone(f, d = .12, type = 'sine', v = .06, slide = 0) {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f + slide), ac.currentTime + d);
    g.gain.value = v; o.connect(g); g.connect(ac.destination); o.start();
    g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + d); o.stop(ac.currentTime + d + .02);
  } catch (e) {}
}
const sfx = {
  kill() { tone(520, .18, 'triangle', .07, 500); },
  chispa() { tone(1200, .09, 'sine', .05); setTimeout(() => tone(1600, .09, 'sine', .05), 70); },
  hit() { tone(140, .45, 'sawtooth', .08, -80); },
  open() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, .2, 'triangle', .07), i * 110)); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => setTimeout(() => tone(f, .35, 'triangle', .08), i * 160)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, .35, 'triangle', .07), i * 200)); }
};

// ---------- red ----------
let mq = null, CODE = '', broker = -1;
const players = []; // {pid,n,s,x,y,tx,ty,on,uv,b,seen}
function send(o) { if (mq && mq.connected) mq.publish(AP.topico(CODE, 'down'), JSON.stringify(o)); }
function salaMsg() { send({ t: 'sala', fase: G.fase, jug: players.map(p => ({ pid: p.pid, n: p.n, s: p.s })) }); }
async function red() {
  for (let i = 0; i < AP.BROKERS.length; i++) {
    try {
      $('status').textContent = 'Conectando… (' + (i + 1) + '/' + AP.BROKERS.length + ')';
      mq = await AP.conectar(i); broker = i; break;
    } catch (e) { mq = null; }
  }
  if (!mq) { $('status').textContent = 'Sin conexión a internet. Revisá la red y recargá.'; return; }
  CODE = String(broker) + Array.from({ length: 5 }, () => AP.LETRAS[Math.floor(Math.random() * AP.LETRAS.length)]).join('');
  $('code').textContent = CODE;
  const url = new URL('control.html?c=' + CODE, location.href).href;
  $('url').textContent = new URL('control.html', location.href).href;
  try { const q = qrcode(0, 'M'); q.addData(url); q.make(); $('qr').innerHTML = q.createImgTag(8, 0); } catch (e) {}
  $('status').textContent = 'Esperando jugadores (1 a 4)…';
  mq.subscribe(AP.topico(CODE, 'up/+'));
  mq.on('message', (topic, buf) => {
    const pid = topic.split('/').pop(); if (!/^p[a-z0-9]{4,20}$/.test(pid)) return;
    const d = AP.json(buf); if (!d || typeof d !== 'object') return;
    recibir(pid, d);
  });
  mq.on('connect', () => { mq.subscribe(AP.topico(CODE, 'up/+')); salaMsg(); });
  setInterval(salaMsg, 2000);
}
function recibir(pid, d) {
  let p = players.find(q => q.pid === pid);
  if (d.t === 'hola') {
    if (!p) {
      if (players.length >= 4) { send({ t: 'rech', pid, m: 'La sala está completa (4 linternas).' }); return; }
      const used = players.map(q => q.s); const s = [0, 1, 2, 3].find(k => !used.includes(k));
      p = { pid, n: AP.limpiar(d.n, 12) || 'Jugador', s, x: .5, y: .5, tx: .5, ty: .5, on: true, uv: false, b: 100, seen: Date.now() };
      players.push(p); tone(880, .12, 'triangle');
      if (G.fase === 'juego') toast(p.n + ' se sumó con la linterna ' + AP.COLORES[s].n.toLowerCase());
    }
    p.seen = Date.now(); renderSlots(); renderPlayers(); salaMsg(); return;
  }
  if (!p) return;
  p.seen = Date.now();
  if (d.t === 'in') {
    const n = v => Math.max(-.1, Math.min(1.1, Number(v) || 0));
    p.tx = n(d.x); p.ty = n(d.y); p.on = !!d.on; p.uv = !!d.uv; p.b = Math.max(0, Math.min(100, Number(d.b) || 0));
  } else if (d.t === 'boton') {
    if (d.k === 'empezar' && G.fase === 'lobby') empezar();
    else if (d.k === 'otra' && G.fase === 'fin') reiniciar();
  } else if (d.t === 'chau') {
    players.splice(players.indexOf(p), 1); renderSlots(); renderPlayers(); salaMsg();
  }
}
// quitar jugadores que no dan señales hace 40 s
setInterval(() => {
  const now = Date.now();
  for (let i = players.length - 1; i >= 0; i--) if (!players[i].demo && now - players[i].seen > 40000) players.splice(i, 1);
  renderSlots(); renderPlayers();
}, 5000);

// ---------- lobby / HUD ----------
function renderSlots() {
  $('slots').innerHTML = [0, 1, 2, 3].map(s => {
    const p = players.find(q => q.s === s), c = AP.COLORES[s];
    return p ? `<div class="slot on" style="color:${c.hex}">● ${esc(p.n)}<div style="font-size:16px;color:#fff;font-weight:700">Linterna ${c.n.toLowerCase()}</div></div>`
      : `<div class="slot">Linterna ${c.n.toLowerCase()}<div style="font-size:16px;font-weight:500">libre</div></div>`;
  }).join('');
  $('start').disabled = !players.length;
  if (G.fase === 'lobby' && players.length && document.activeElement !== $('start')) $('start').focus();
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function renderPlayers() {
  $('players').innerHTML = players.map(p => {
    const c = AP.COLORES[p.s], low = p.b < 20;
    const st = p.b <= 0 ? '<span class=warn>¡SACUDÍ EL CELU!</span>' : low ? '<span class=warn>Batería baja</span>' : p.uv ? 'Luz UV' : p.on ? 'Linterna' : 'Apagada';
    return `<div class="p glass"><div class="av" style="background:${c.hex};box-shadow:0 0 18px ${c.hex}">${esc(p.n[0] || '?').toUpperCase()}</div><div><div class="nm">${esc(p.n)}</div><div class="bat"><i style="width:${p.b}%;background:${low ? '#ff4a4a' : c.hex}"></i></div><div class="pc">${Math.round(p.b)}% · ${st}</div></div></div>`;
  }).join('');
}
setInterval(() => { if (G.fase !== 'lobby') renderPlayers(); }, 400);
let toastT = 0;
function toast(t, ms = 3800) { const el = $('toast'); el.textContent = t; el.classList.remove('off'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.add('off'), ms); }

// ---------- estado del juego ----------
const CHISPAS = [[560, 520], [860, 360], [1420, 610], [1660, 430], [1880, 300], [2560, 520], [2760, 380], [2930, 610]];
const G = { fase: 'lobby' };
function nuevoNivel() {
  Object.assign(G, {
    fase: 'juego', t: 0, cam: 0, pts: 0, hearts: 3, check: 140,
    luci: { x: 140, st: 'idle', scared: 0, walkT: 0, hurt: 0 },
    shadows: [], parts: [], spawnT: 4, dangerT: 0,
    door: { x: 1190, stop: 1070, prog: 0, open: false, openT: 0, hinted: false },
    gate: { x: 2300, stop: 2185, open: false, openT: 0, hinted: false },
    wall: { x: 1950, y: 560, found: {} },
    key: { x: 2036, y: 200, hold: 0, taken: false, fly: 0 },
    chis: CHISPAS.map(([x, y]) => ({ x, y, got: false, t: Math.random() * 6 })),
    winT: 0, lights: 0
  });
}
function empezar() {
  if (!players.length) return;
  nuevoNivel(); $('lobby').hidden = true; $('fin').hidden = true; $('hud').hidden = false;
  renderPlayers(); salaMsg();
  toast('Iluminen el camino: Luci solo avanza donde hay luz');
  send({ t: 'msg', txt: '¡Empezó! Apuntá a la tele.' });
}
function reiniciar() { empezar(); }
function reintentar() {
  const keep = { pts: G.pts, chis: G.chis, door: G.door, gate: G.gate, key: G.key, wall: G.wall, check: G.check };
  nuevoNivel(); Object.assign(G, keep);
  G.luci.x = G.check; G.hearts = 3; $('fin').hidden = true; $('hud').hidden = false;
  toast('¡Otra vez! Cuiden a Luci de las sombras'); salaMsg();
}
function terminar(win) {
  G.fase = 'fin'; salaMsg();
  const pts = G.pts, ch = G.chis.filter(c => c.got).length;
  $('fin').style.backgroundImage = `url(img/${win ? 'victoria' : 'derrota'}.webp)`;
  $('finT').textContent = win ? '¡Volvió la luz!' : 'Las sombras atraparon a Luci';
  $('finP').textContent = win ? `${pts} puntos · ${ch} de 8 chispas` : 'Pueden volver a intentarlo desde el último punto';
  $('again').textContent = win ? 'JUGAR DE NUEVO' : 'VOLVER A INTENTAR';
  $('again').onclick = win ? reiniciar : reintentar;
  G.retry = !win;
  $('fin').hidden = false; $('again').focus();
  send({ t: 'fin', win, pts });
}

// ---------- control remoto y teclado ----------
window.gyaTVRemote = dir => {
  if (dir !== 'select') return;
  if (G.fase === 'lobby') empezar();
  else if (G.fase === 'fin') (G.retry ? reintentar : reiniciar)();
};
addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.gyaTVRemote('select'); } });
$('start').onclick = empezar;

// ---------- modo prueba con mouse (?demo=1) ----------
if (DEMO) {
  const p = { pid: 'pmouse', n: 'Mouse', s: 0, x: .5, y: .5, tx: .5, ty: .5, on: true, uv: false, b: 100, seen: Date.now(), demo: true };
  players.push(p);
  addEventListener('mousemove', e => { const r = $('stage').getBoundingClientRect(); p.tx = (e.clientX - r.left) / r.width; p.ty = (e.clientY - r.top) / r.height; });
  addEventListener('mousedown', () => p.uv = true); addEventListener('mouseup', () => p.uv = false);
}
window.__ap = { G, players, empezar, step: dt => update(dt) };

// ---------- lógica ----------
const rnd = (a, b) => a + Math.random() * (b - a);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
function luces() {
  // luces en coordenadas del mundo
  return players.filter(p => p.on && p.b > 0).map(p => ({
    p, x: G.cam + p.x * W, y: p.y * H, r: p.uv ? 170 : 200, c: p.uv ? UV : AP.COLORES[p.s].rgb, uv: p.uv
  }));
}
function partes(x, y, n, col, sp = 160) {
  for (let i = 0; i < n; i++) { const a = rnd(0, 7), v = rnd(30, sp); G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: rnd(.5, 1.2), col, s: rnd(2, 6) }); }
}
function spawn() {
  const prog = G.luci.x / WORLD, types = ['chica'];
  if (G.door.open) types.push('brazos');
  if (G.door.open && prog > .5) types.push('voladora', 'chica');
  const type = types[Math.floor(Math.random() * types.length)];
  const left = Math.random() < .45 && G.cam > 50;
  const x = left ? G.cam - 120 : G.cam + W + 120;
  const cfg = { chica: { h: 140, sp: 115, hp: 1.1 }, brazos: { h: 250, sp: 70, hp: 2.2 }, voladora: { h: 120, sp: 105, hp: .9 } }[type];
  G.shadows.push({ type, x, y: type === 'voladora' ? rnd(300, 520) : GROUND, ...cfg, maxhp: cfg.hp, lit: 0, ph: rnd(0, 7) });
}
function update(dt) {
  players.forEach(p => { const k = 1 - Math.pow(.0005, dt); p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; });
  if (G.fase !== 'juego' && G.fase !== 'victoria') return;
  G.t += dt;
  const L = luces(), lu = G.luci;
  G.cam += ((Math.max(0, Math.min(WORLD - W, lu.x - W * .38))) - G.cam) * Math.min(1, dt * 3);
  if (G.fase === 'victoria') { G.winT += dt; G.lights = Math.min(1, G.winT / 2.5); if (G.winT > 4) terminar(true); updParts(dt); return; }

  // Luci
  lu.scared = Math.max(0, lu.scared - dt); lu.hurt = Math.max(0, lu.hurt - dt);
  const ax = lu.x + 80, ay = GROUND - 150;
  const lit = L.some(l => dist(l.x, l.y, ax, ay) < l.r + 30);
  const blocked = (!G.door.open && lu.x >= G.door.stop) || (!G.gate.open && lu.x >= G.gate.stop);
  if (!G.door.open && lu.x >= G.door.stop - 2 && !G.door.hinted) {
    G.door.hinted = true;
    const req = reqSlots(); toast(req.length > 1 ? `Puerta violeta: alúmbrenla juntos con la luz ${AP.COLORES[req[0]].n.toLowerCase()} y la ${AP.COLORES[req[1]].n.toLowerCase()}` : 'Puerta violeta: mantenela iluminada para abrirla', 6000);
  }
  if (!G.gate.open && lu.x >= G.gate.stop - 2 && !G.gate.hinted) {
    G.gate.hinted = true; toast('La reja tiene candado. Busquen pistas con la luz UV (botón UV del celu)', 6500);
    send({ t: 'msg', txt: 'Mantené apretado UV y buscá en las paredes' });
  }
  if (lit && !blocked && lu.scared <= 0) { lu.x += 95 * dt; lu.st = 'walk'; lu.walkT += dt; } else lu.st = 'idle';
  if (lu.x > 2990) { G.fase = 'victoria'; G.winT = 0; G.pts += 500 + G.hearts * 100; sfx.win(); toast('¡Luci llegó a la central! ¡Vuelve la luz!'); send({ t: 'msg', txt: '¡Lo lograron!' }); return; }

  // Puerta
  const d = G.door;
  if (!d.open) {
    const req = reqSlots(), dy = GROUND - 190;
    const ok = req.length && req.every(s => L.some(l => l.p.s === s && !l.uv && dist(l.x, l.y, d.x, dy) < 190));
    d.prog = ok ? Math.min(1, d.prog + dt / 2) : Math.max(0, d.prog - dt * .6);
    if (d.prog >= 1) { d.open = true; d.openT = 0; G.pts += 100; G.check = d.x + 60; sfx.open(); partes(d.x, dy, 60, [200, 140, 255], 260); toast('¡Puerta violeta abierta! +100'); send({ t: 'msg', txt: '¡Abrieron la puerta!' }); }
  } else d.openT += dt;

  // Pared con pista UV
  const w = G.wall;
  L.forEach(l => {
    if (l.uv && dist(l.x, l.y, w.x, w.y) < 130) {
      const last = w.found[l.p.pid] || 0;
      if (Date.now() - last > 12000) {
        w.found[l.p.pid] = Date.now();
        send({ t: 'pista', pid: l.p.pid, txt: 'LA LLAVE ESTÁ ARRIBA, EN EL TANQUE DE AGUA' });
        toast(`¡${l.p.n} encontró un mensaje secreto! Que lo cuente en voz alta`, 5500); tone(990, .25, 'triangle');
      }
    }
  });
  // Llave (solo se ve con UV)
  const k = G.key;
  if (!k.taken) {
    const near = L.some(l => l.uv && dist(l.x, l.y, k.x, k.y) < 90);
    k.hold = near ? k.hold + dt : Math.max(0, k.hold - dt);
    if (k.hold > .8) { k.taken = true; k.fly = 0; k.sx = k.x; k.sy = k.y; G.pts += 50; tone(1300, .2, 'triangle'); toast('¡Encontraron la llave!'); }
  } else if (!G.gate.open) {
    k.fly += dt / 1.3; const t = Math.min(1, k.fly);
    k.x = k.sx + (G.gate.x - k.sx) * t; k.y = k.sy + (GROUND - 160 - k.sy) * t - Math.sin(t * Math.PI) * 220;
    if (t >= 1) { G.gate.open = true; G.gate.openT = 0; G.pts += 150; G.check = G.gate.x + 60; sfx.open(); partes(G.gate.x, GROUND - 160, 50, [255, 215, 120], 240); toast('¡Reja abierta! +150'); send({ t: 'msg', txt: '¡Abrieron la reja!' }); }
  }
  if (G.gate.open) G.gate.openT += dt;

  // Chispas
  G.chis.forEach(c => { if (c.got) { c.t += dt; return; } c.t += dt;
    if (L.some(l => dist(l.x, l.y, c.x, c.y) < 70)) { c.got = true; c.t = 0; G.pts += 10; sfx.chispa(); partes(c.x, c.y, 18, [255, 220, 110], 140); } });

  // Sombras
  const max = 3 + Math.max(0, players.length - 2);
  G.spawnT -= dt * (blocked ? .7 : 1);
  if (G.spawnT <= 0 && G.shadows.length < max) { spawn(); G.spawnT = Math.max(2.6, 6.2 - G.luci.x / WORLD * 3) + rnd(0, 1.5); }
  let nearest = 9999;
  for (let i = G.shadows.length - 1; i >= 0; i--) {
    const s = G.shadows[i], cy = s.type === 'voladora' ? s.y : s.y - s.h * .5;
    let dmg = 0; L.forEach(l => { if (dist(l.x, l.y, s.x, cy) < l.r * .9) dmg += l.uv ? .6 : 1; });
    s.lit = dmg; s.ph += dt;
    const tx = lu.x, dir = Math.sign(tx - s.x) || 1;
    if (dmg) { s.hp -= dmg * dt; s.x -= dir * 45 * dt; if (Math.random() < .5) partes(s.x + rnd(-30, 30), cy + rnd(-30, 30), 1, [20, 20, 30], 90); }
    else { s.x += dir * s.sp * dt; if (s.type === 'voladora') s.y += ((GROUND - 230) - s.y) * dt * .6 + Math.sin(s.ph * 3) * 40 * dt; }
    if (s.hp <= 0) { G.shadows.splice(i, 1); G.pts += 50; sfx.kill(); partes(s.x, cy, 40, [255, 230, 150], 220); continue; }
    const dd = Math.abs(s.x - lu.x) + (s.type === 'voladora' ? Math.max(0, (GROUND - 200) - s.y) * .5 : 0);
    nearest = Math.min(nearest, dd);
    if (dd < 60 && lu.hurt <= 0) {
      G.shadows.splice(i, 1); G.hearts--; lu.hurt = 1.4; lu.scared = 1.2; sfx.hit(); partes(lu.x, GROUND - 140, 30, [255, 80, 100], 200);
      send({ t: 'peligro', lvl: 3 });
      if (G.hearts <= 0) { sfx.lose(); terminar(false); return; }
      toast('¡Una sombra asustó a Luci! Le quedan ' + G.hearts + (G.hearts === 1 ? ' corazón' : ' corazones'));
    }
  }
  G.dangerT -= dt;
  if (G.dangerT <= 0 && nearest < 460) { G.dangerT = .9; send({ t: 'peligro', lvl: nearest < 200 ? 3 : nearest < 320 ? 2 : 1 }); }
  updParts(dt);
}
function updParts(dt) { for (let i = G.parts.length - 1; i >= 0; i--) { const q = G.parts[i]; q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 60 * dt; if (q.life <= 0) G.parts.splice(i, 1); } }
function reqSlots() { return players.map(p => p.s).sort((a, b) => a - b).slice(0, Math.min(2, players.length)); }

// ---------- dibujo ----------
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
function mixColor(slots) { if (!slots.length) return [176, 90, 255]; const c = [0, 0, 0]; slots.forEach(s => AP.COLORES[s].rgb.forEach((v, i) => c[i] += v)); return c.map(v => Math.min(255, Math.round(v / Math.max(1, slots.length - .6)))); }
function draw() {
  const K = cv.width / W; ctx.setTransform(K, 0, 0, K, 0, 0);
  if (G.fase === 'lobby') { ctx.fillStyle = '#070814'; ctx.fillRect(0, 0, W, H); return; }
  const cam = G.cam, L = luces();
  // mundo
  ctx.filter = 'brightness(1.7) saturate(1.15)';
  ctx.drawImage(IMG.calle, cam / BGS, 0, W / BGS, 512, 0, 0, W, H);
  ctx.save(); ctx.translate(-cam, 0);
  const d = G.door, req = reqSlots(), mc = mixColor(req);
  if (!d.open) spr(IMG.puerta, d.x, GROUND + 8, 390);
  else spr(IMG.puerta, d.x, GROUND + 8 - Math.min(1, d.openT) * 420, 390, Math.max(0, 1 - d.openT));
  if (!G.gate.open) spr(IMG.reja, G.gate.x, GROUND + 6, 300);
  else spr(IMG.reja, G.gate.x, GROUND + 6 - Math.min(1, G.gate.openT) * 360, 300, Math.max(0, 1 - G.gate.openT));
  spr(IMG.central, 3080, GROUND + 6, 430);
  ctx.restore(); ctx.filter = 'none';
  // luz
  const amb = G.fase === 'victoria' ? G.lights : 0;
  lm.globalCompositeOperation = 'source-over';
  lm.fillStyle = `rgb(${16 + 239 * amb},${18 + 227 * amb},${38 + 192 * amb})`; lm.fillRect(0, 0, 480, 270);
  lm.globalCompositeOperation = 'lighter';
  const ls = 480 / W;
  L.forEach(l => {
    const x = (l.x - cam) * ls, y = l.y * ls, r = l.r * ls;
    const core = l.c.map(v => Math.round(v + (255 - v) * .6));
    let g = lm.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(core, 1)); g.addColorStop(.45, rgba(l.c, .95)); g.addColorStop(1, rgba(l.c, 0));
    lm.fillStyle = g; lm.beginPath(); lm.arc(x, y, r, 0, 7); lm.fill();
    g = lm.createRadialGradient(x, y, 0, x, y, r * 2.2); g.addColorStop(0, rgba(l.c, .14)); g.addColorStop(1, rgba(l.c, 0));
    lm.fillStyle = g; lm.beginPath(); lm.arc(x, y, r * 2.2, 0, 7); lm.fill();
  });
  // la puerta abierta y la central encendida dan luz propia
  if (d.open) { const x = (d.x - cam) * ls, y = (GROUND - 180) * ls; const g = lm.createRadialGradient(x, y, 0, x, y, 70); g.addColorStop(0, 'rgba(170,110,255,.7)'); g.addColorStop(1, 'rgba(170,110,255,0)'); lm.fillStyle = g; lm.fillRect(x - 70, y - 70, 140, 140); }
  ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(LM, 0, 0, W, H); ctx.globalCompositeOperation = 'lighter';
  // haces y halos
  L.forEach(l => {
    const sx = l.x - cam, ox = sx + (sx - W / 2) * .4, oy = H + 300, dx = sx - ox, dy = l.y - oy, len = Math.hypot(dx, dy), px = -dy / len, py = dx / len;
    const g = ctx.createLinearGradient(ox, oy, sx, l.y); g.addColorStop(0, rgba(l.c, 0)); g.addColorStop(.75, rgba(l.c, .06)); g.addColorStop(1, rgba(l.c, .13));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(ox + px * 18, oy + py * 18); ctx.lineTo(sx + px * l.r * .85, l.y + py * l.r * .85); ctx.lineTo(sx - px * l.r * .85, l.y - py * l.r * .85); ctx.lineTo(ox - px * 18, oy - py * 18); ctx.fill();
  });
  // brillo de la puerta mientras se abre
  if (!d.open && d.prog > 0) { const x = d.x - cam, y = GROUND - 200, g = ctx.createRadialGradient(x, y, 0, x, y, 300); g.addColorStop(0, rgba(mc, .5 * d.prog)); g.addColorStop(1, rgba(mc, 0)); ctx.fillStyle = g; ctx.fillRect(x - 300, y - 300, 600, 600); }
  if (d.open && d.openT < 2) { const x = d.x - cam, y = GROUND - 200, a = 1 - d.openT / 2, g = ctx.createRadialGradient(x, y, 0, x, y, 420); g.addColorStop(0, `rgba(190,120,255,${.7 * a})`); g.addColorStop(1, 'rgba(190,120,255,0)'); ctx.fillStyle = g; ctx.fillRect(x - 420, y - 420, 840, 840); }
  // victoria: ventanas que se prenden
  if (amb > 0) { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `rgba(255,190,90,${.18 * amb})`); g.addColorStop(1, `rgba(255,150,60,${.1 * amb})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  ctx.globalCompositeOperation = 'source-over';

  ctx.save(); ctx.translate(-cam, 0);
  // pared sospechosa (marca tenue) y llave UV
  const w = G.wall, wp = .35 + .25 * Math.sin(G.t * 2.4);
  ctx.save(); ctx.font = '900 64px Rubik, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(190,130,255,.9)'; ctx.shadowBlur = 24; ctx.fillStyle = `rgba(200,160,255,${wp})`; ctx.fillText('?', w.x, w.y); ctx.restore();
  const k = G.key;
  if (!k.taken) {
    let vis = 0; L.forEach(l => { if (l.uv) vis = Math.max(vis, 1 - dist(l.x, l.y, k.x, k.y) / (l.r * .95)); });
    if (vis > 0) { ctx.save(); ctx.shadowColor = '#c99bff'; ctx.shadowBlur = 30; spr(IMG.llave, k.x, k.y + 45, 90, Math.min(1, vis * 1.6), false, -.3); ctx.restore(); }
  } else if (!G.gate.open) spr(IMG.llave, k.x, k.y + 45, 90, 1, false, k.fly * 8);
  // chispas
  G.chis.forEach(c => {
    if (c.got) { if (c.t < .5) spr(IMG.chispa, c.x, c.y + 35 - c.t * 160, 70 * (1 - c.t), 1 - c.t * 2); return; }
    const y = c.y + Math.sin(c.t * 2) * 10; ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(c.x, y, 0, c.x, y, 70); g.addColorStop(0, 'rgba(255,220,100,.45)'); g.addColorStop(1, 'rgba(255,220,100,0)'); ctx.fillStyle = g; ctx.fillRect(c.x - 70, y - 70, 140, 140); ctx.restore();
    spr(IMG.chispa, c.x, y + 32, 64, .9);
  });
  // Luci
  const lu = G.luci, litL = L.some(l => dist(l.x, l.y, lu.x, GROUND - 140) < l.r + 40) || amb > 0;
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(lu.x, GROUND + 6, 70, 13, 0, 0, 7); ctx.fill();
  const scaredNow = lu.scared > 0 || (lu.st === 'idle' && G.shadows.some(s => Math.abs(s.x - lu.x) < 300));
  const im = G.fase === 'victoria' ? IMG.luci_festeja : scaredNow ? IMG.luci_miedo : IMG.luci_camina;
  const bob = lu.st === 'walk' ? Math.abs(Math.sin(lu.walkT * 7)) * 8 : G.fase === 'victoria' ? Math.abs(Math.sin(G.winT * 6)) * 30 : 0;
  ctx.save(); ctx.filter = litL ? 'none' : 'brightness(.55) saturate(.7)';
  if (lu.hurt > 0 && Math.floor(lu.hurt * 10) % 2) ctx.globalAlpha = .4;
  spr(im, lu.x, GROUND + 4 - bob, 270, ctx.globalAlpha, false, lu.st === 'walk' ? Math.sin(lu.walkT * 7) * .03 : 0); ctx.restore();
  // sombras
  G.shadows.forEach(s => {
    const img = IMG['sombra_' + s.type], h = s.h * (.55 + .45 * Math.max(0, s.hp / s.maxhp));
    const flip = s.x > lu.x;
    const by = s.type === 'voladora' ? s.y + h / 2 + Math.sin(s.ph * 6) * 6 : GROUND + 6;
    ctx.save(); ctx.filter = s.lit ? 'brightness(1.1)' : 'brightness(.55)';
    if (s.lit) { ctx.translate(Math.sin(s.ph * 60) * 3, 0); }
    spr(img, s.x, by, h, .5 + .5 * Math.max(0, s.hp / s.maxhp), flip); ctx.restore();
  });
  // partículas
  G.parts.forEach(q => { ctx.fillStyle = rgba(q.col, Math.min(1, q.life)); ctx.fillRect(q.x, q.y, q.s, q.s); });
  // indicadores de la puerta
  if (!d.open) {
    const x = d.x, y = GROUND - 430;
    ctx.save(); ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(255,255,255,.15)'; ctx.beginPath(); ctx.arc(x, y, 34, 0, 7); ctx.stroke();
    ctx.strokeStyle = rgba(mc, 1); ctx.shadowColor = rgba(mc, 1); ctx.shadowBlur = 16; ctx.beginPath(); ctx.arc(x, y, 34, -Math.PI / 2, -Math.PI / 2 + d.prog * Math.PI * 2); ctx.stroke(); ctx.restore();
    req.forEach((s, i) => { ctx.fillStyle = AP.COLORES[s].hex; ctx.beginPath(); ctx.arc(x - (req.length - 1) * 16 + i * 32, y + 62, 11, 0, 7); ctx.fill(); });
  }
  ctx.restore();
  // cursores de cada jugador
  players.forEach(p => {
    const c = p.uv ? UV : AP.COLORES[p.s].rgb, x = p.x * W, y = p.y * H, off = !p.on || p.b <= 0;
    ctx.save(); ctx.globalAlpha = off ? .35 : 1; ctx.strokeStyle = rgba(c, .95); ctx.lineWidth = 3; ctx.shadowColor = rgba(c, 1); ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(x, y, 22, 0, 7); ctx.stroke(); ctx.setLineDash([6, 8]); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 36, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    ctx.shadowBlur = 0; ctx.font = '900 18px Rubik, sans-serif'; const label = p.n + (p.uv ? ' · UV' : ''), tw = ctx.measureText(label).width + 22;
    ctx.fillStyle = rgba(c, 1); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - tw / 2, y - 78, tw, 28, 14) : ctx.rect(x - tw / 2, y - 78, tw, 28); ctx.fill();
    ctx.fillStyle = '#0b0b14'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x, y - 63); ctx.restore();
  });
  // viñeta y daño
  const v = ctx.createRadialGradient(W / 2, H * .55, H * .35, W / 2, H * .55, H * 1.05); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${.7 * (1 - amb)})`); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  if (lu.hurt > .9) { ctx.fillStyle = `rgba(255,40,70,${(lu.hurt - .9) * .5})`; ctx.fillRect(0, 0, W, H); }
  // HUD
  $('pts').textContent = '★ ' + G.pts.toLocaleString('es');
  $('hearts').textContent = '♥'.repeat(Math.max(0, G.hearts)) + '♡'.repeat(Math.max(0, 3 - G.hearts));
  $('chis').textContent = G.chis.filter(c => c.got).length + '/8';
}

// ---------- bucle ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  update(dt); draw(); requestAnimationFrame(loop);
}
loaded.then(() => { renderSlots(); requestAnimationFrame(loop); });
red();
})();
