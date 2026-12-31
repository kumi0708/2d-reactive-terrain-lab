import { createGL, texture } from './gl.js'
import { Renderer, airAt, growBlades } from './render.js'
import { Traveler, Fox } from './actors.js'
import { Leaves, Dust } from './life.js'
import * as audio from './audio.js'
import * as world from './world.js'
import { t, lang, setLang } from './i18n.js'
const { W, H, KY, KZ, GROUNDS, N, SEA, Memory, buildMap, buildProps, buildRoute, clamp, mix, smooth, remains } = world

const $ = s => document.querySelector(s), canvas = $('#view'), body = document.body
const Q = new URLSearchParams(location.search), mobile = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820
const COLORS = ['#dfe8f5', '#e07a2c', '#8fae3a', '#8a6446', '#5fb4b8', '#a9aab0', '#e6bd84']

let R, map, route, props, memory, leaves, dust, blades, you, fox, youTex, foxTex, titleTex, decoys
let state = 'title', time = 0, played = 0, cam = { x: 7.6, y: 9.4, vw: 11, vh: 6.4, zoom: 1 }, scale = 1
let foxI = 0, youI = 0, foxRun = false, lastYelp = 0, lastGround = -1, wade = 0, foxDone = false, mapCanvas = null
const keys = new Set(), pointer = { x: 0, y: 0, down: false, ground: [0, 0] }
const lab = { tool: 0, weight: 1, speed: 1, last: null, travel: 0, side: 1, cursor: null }

// ---------- 足が着いたとき
function plantYou(f, w) {
  const g = map.ground(f.x, f.y), deep = depthAt(f.x, f.y), wet = deep > 0.004, dx = Math.cos(f.dir), dy = Math.sin(f.dir), run = smooth(1.5, 3, w.speed)
  R.field.stamp({ shape: 0, x: f.x, y: f.y, dir: [dx, dy], half: [0.080, 0.172], weight: 0.86 + 0.14 * run, kick: run, wet: w.wet, dirt: g === 3 || g === 4 ? 0 : w.dirt, side: Math.sign(f.side) })
  memory.press(f.x, f.y, 0.15, 0.95, time); memory.step('you', f.x, f.y, time, w.wet)
  leaves.kick(f.x, f.y, 0.30, 0.7 + run * 1.3, dx, dy); dust.burst(g, f.x, f.y, dx * w.speed * 0.4, dy * w.speed * 0.4, 0.55 + run * 0.6, wet)
  if (wet) splash(f.x, f.y, 0.11, 0.045); audio.step(g, 0.6 + run * 0.4, wet); soak(w, g, wet)
}
function plantFox(f, w) {
  const g = map.ground(f.x, f.y), wet = depthAt(f.x, f.y) > 0.004, dx = Math.cos(f.dir), dy = Math.sin(f.dir)
  R.field.stamp({ shape: 1, x: f.x, y: f.y, dir: [dx, dy], half: [0.062, 0.074], weight: 0.74, kick: 0.6, wet: Math.min(1, w.wet * 1.2), dirt: g === 3 || g === 4 ? 0 : w.dirt })
  memory.step('fox', f.x, f.y, time, w.wet); leaves.kick(f.x, f.y, 0.22, 0.5 + w.speed * 0.25, dx, dy); dust.burst(g, f.x, f.y, dx * 0.8, dy * 0.8, 0.45, wet)
  if (wet) splash(f.x, f.y, 0.07, 0.03); soak(w, g, wet)
}
// 靴は通ってきた地面を覚えている
function soak(w, g, wet) {
  if (wet) { w.wet = 1; w.dirt *= g === 4 ? 0.35 : 0.8 } else w.wet *= g === 5 ? 0.945 : 0.86
  if (g === 3) { w.dirt = 1; w.wet = Math.max(w.wet, 0.7) } else w.dirt *= 0.87
}
const depthAt = (x, y) => { const s = map.coord(x, y), a = map.water(x, y) + (s > 5.2 ? world.swash(y, R.time) : 0); return a > 0 ? a : 0 }
const splash = (x, y, r, k) => { if (R.drops.length < 24) R.drops.push([x, y, r, k]) }

function solid(a, r = 0.15) {
  for (const p of props) {
    if (p.posts) { for (const s of [-1, 1]) push(a, p.x + s * 0.99, p.y, 0.16 + r) } else if (p.r) push(a, p.x, p.y, p.r + r)
  }
  a.x = clamp(a.x, 0.5, SEA + 2.4); a.y = clamp(a.y, 1.3, H - 0.6)
}
function push(a, x, y, r) { const dx = a.x - x, dy = (a.y - y) * 1.25, d = Math.hypot(dx, dy); if (d < r && d > 1e-4) { a.x += dx / d * (r - d); a.y += dy / d * (r - d) / 1.25 } }

// ---------- 始める
function reset(seed) {
  route = buildRoute(seed); props = buildProps(map, route, seed); memory = new Memory(map); R.field.clear(); time = played = 0
  for (const p of props) { const f = R.art.frames[p.kind]; p.frame = f[Math.floor(p.v * f.length) % f.length]; p.fade = 1 }
  leaves = leaves || new Leaves(R.gl, map, mobile); dust = dust || new Dust(R.gl, map, mobile); blades = growBlades(R.gl, map, route, mobile)
  innerWidth < innerHeight ? you.place(5.1, 10.7, 0.3) : you.place(3.9, 10.15, -0.1); you.wet = you.dirt = fox.wet = fox.dirt = 0; foxI = youI = 0; fox.place(route[0][0], route[0][1], 0.9); fox.sit = 1; foxDone = false; foxRun = false; lastGround = -1; lastYelp = 0
}
function toTitle() {
  state = 'title'; body.className = 'title'; reset(+Q.get('seed') || 7); R.mode = 0; R.field.speed = 0.12
  R.field.stamp({ shape: 6, x: 7.7, y: 7.75, half: [2.95, 0.88], weight: 0.98, text: titleTex })
  // キツネがここまで歩いてきた跡
  for (let i = 0; i < 26; i++) { const k = i / 26, x = mix(0.4, 7.0, k), y = 11.3 - Math.sin(k * 3.0) * 1.2 - k * 1.7, a = Math.atan2(-1.7 / 6.6 - Math.cos(k * 3.0) * 3.6 / 6.6, 1); for (const s of [-1, 1]) R.field.stamp({ shape: 1, x: x + (s > 0 ? 0.13 : 0), y: y + s * 0.065, dir: [Math.cos(a), Math.sin(a)], half: [0.062, 0.074], weight: 0.74 }) }
  cam.x = 7.7; cam.y = 9.6; focus(0)
}
function begin() {
  audio.start(); state = 'play'; body.className = 'play'; R.field.speed = 1; R.mode = 0; time = played = 0; lastYelp = time; foxRun = true; audio.yelp(); canvas.focus(); hareTracks()
}
// うさぎの足跡。似ているけれど、たどっても何もいない
function hareTracks() {
  for (const [x0, y0, a0, n] of decoys) { let x = x0, y = y0, a = a0; for (let i = 0; i < n; i++) { const c = Math.cos(a), s = Math.sin(a); for (const [u, v, l] of [[0, -0.022, 0.032], [0.12, 0.018, 0.032], [0.27, -0.066, 0.075], [0.29, 0.066, 0.075]]) R.field.stamp({ shape: 2, x: x + c * u - s * v, y: y + s * u + c * v, dir: [c, s], half: [l * 0.42, l], weight: 0.62 }); x += c * 0.62; y += s * 0.62; a += Math.sin(i * 0.8 + x0) * 0.22 } }
}
function toLab(ground = null) {
  if (!Q.has('still')) audio.start(); state = 'lab'; body.className = 'lab' + (Q.has('clean') ? ' clean' : ''); if (ground != null) warp(ground); R.field.speed = lab.speed; paintUI(); if (!$('#grounds canvas')) swatches()
}
const SPOTS = [[6.6, 9.6], [19, 9.6], [29.4, 9.6], [39.2, 9.6], [48.8, 9.6], [58, 9.6], [68, 9.6]]
function warp(g) { const [x, y] = SPOTS[g]; you.place(x, y, 0.5); solid(you); fox.place(x + 1.6, y - 0.5, 2.4); solid(fox); fox.sit = 1; cam.x = x; cam.y = y; focus(0) }

// ---------- 1 コマ進める
function control() {
  let x = 0, y = 0
  if (keys.has('ArrowLeft') || keys.has('KeyA')) x--; if (keys.has('ArrowRight') || keys.has('KeyD')) x++; if (keys.has('ArrowUp') || keys.has('KeyW')) y--; if (keys.has('ArrowDown') || keys.has('KeyS')) y++
  let k = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 0.5 : 1
  if (!x && !y && pointer.down && state === 'play') { const [gx, gy] = toGround(pointer.x, pointer.y); x = gx - you.x; y = gy - you.y; const d = Math.hypot(x, y); if (d < 0.18) return [0, 0]; k = clamp(d / 1.1, 0.45, 1) }
  const l = Math.hypot(x, y); return l ? [x / l * k, y / l * k] : [0, 0]
}
function toGround(px, py) { return [cam.x + (px / innerWidth - 0.5) * cam.vw, cam.y + (py / innerHeight - 0.5) * cam.vh / KY] }
function toScreen(x, y, z = 0) { return [((x - cam.x) / cam.vw + 0.5) * innerWidth, (((y - cam.y) * KY - z * KZ) / cam.vh + 0.5) * innerHeight] }

function update(dt) {
  if (state === 'play') { time += dt; played += dt } else if (state === 'lab') time += dt * lab.speed
  const [mx, my] = state === 'play' || state === 'lab' ? (auto ? auto() : control()) : [0, 0], v = 2.75 * memory.speedAt(you.x, you.y, time)
  you.move(mx * v, my * v, dt, plantYou); solid(you); you.sink = sinkAt(you)
  moveFox(dt); fox.sink = sinkAt(fox)
  wade -= dt; if (wade < 0) { wade = 0.07; for (const a of [you, fox]) if (a.speed > 0.3 && depthAt(a.x, a.y) > 0.01) splash(a.x + Math.cos(a.heading) * 0.1, a.y + Math.sin(a.heading) * 0.1, 0.13, 0.010 * a.speed) }
  if (state === 'play') {
    const g = map.ground(you.x, you.y); if (g !== lastGround) { lastGround = g; toast(g) }
    if (foxDone && Math.hypot(fox.x - you.x, fox.y - you.y) < 1.9) finish()
  }
  const s = map.coord(cam.x, clamp(you.y, 3, H - 3))
  if (Math.random() < dt * 5 * Math.max(0, 1 - Math.abs(s - 1)) + dt * 0.7 * Math.max(0, 1 - Math.abs(s - 5))) leaves.fall(cam.x + (Math.random() * 1.3 - 0.75) * cam.vw, cam.y + (Math.random() - 0.4) * cam.vh)
  leaves.update(dt, time); dust.update(dt, cam, R.time, null, true, leaves); audio.ambience(s, R.time); focus(dt)
}
// 水の中では足もとを隠し、やわらかい地面では体ごと少し下げる
const sinkAt = a => { const w = depthAt(a.x, a.y); a.low = world.blend(map.coord(a.x, a.y), 'depth') * 0.5; return -Math.min(0.24, w * 0.95) }

function moveFox(dt) {
  if (state !== 'play') { fox.sit = mix(fox.sit, 1, 1 - Math.exp(-dt * 5)); fox.move(0, 0, dt, plantFox); fox.look = state === 'title' ? 1.15 + Math.sin(R.time * 0.6) * 0.7 : Math.atan2(you.y - fox.y, you.x - fox.x); return }
  for (let i = Math.max(0, youI - 25), best = 9, e = Math.min(route.length, youI + 70); i < e; i++) { const d = Math.hypot(route[i][0] - you.x, route[i][1] - you.y); if (d < best) { best = d; youI = i } }
  const lead = (foxI - youI) * 0.1, far = 15 + 7 * smooth(12, 50, fox.x), gap = Math.hypot(fox.x - you.x, fox.y - you.y)
  if (foxRun && lead > far && map.water(fox.x, fox.y) < 0 && map.ground(fox.x, fox.y) !== 4) foxRun = false
  if (!foxRun && (lead < 7 || gap < 4.4)) { foxRun = true; if (!foxDone) { audio.yelp(); lastYelp = time } }
  if (foxI >= route.length - 2) { foxDone = true; foxRun = false }
  if (foxRun) {
    fox.sit = mix(fox.sit, 0, 1 - Math.exp(-dt * 9)); fox.look = null
    const sp = 3.5 + (lead < 5 ? 1.4 : 0); while (foxI < route.length - 1 && Math.hypot(route[foxI][0] - fox.x, route[foxI][1] - fox.y) < 0.32) foxI++
    const p = route[foxI], dx = p[0] - fox.x, dy = p[1] - fox.y, l = Math.hypot(dx, dy) || 1; fox.move(dx / l * sp, dy / l * sp, dt, plantFox)
  } else {
    fox.sit = mix(fox.sit, 1, 1 - Math.exp(-dt * 4)); if (foxDone) fox.heading = mix(fox.heading, 0, dt * 3)
    fox.look = foxDone && gap > 4 ? 0 : Math.atan2(you.y - fox.y, you.x - fox.x); fox.move(0, 0, dt, plantFox)
    // 見失ったころに鳴いて、方角を教える
    if (time - lastYelp > 8 && gap > 5) { lastYelp = time; audio.yelp() }
  }
  const el = $('#yelp'), show = time - lastYelp < 1.7 && gap > 3
  if (show) { let [x, y] = toScreen(fox.x, fox.y, 1.0); const m = 62, cx = clamp(x, m, innerWidth - m), cy = clamp(y, innerWidth < 760 ? 150 : 90, innerHeight - 110), off = cx !== x || cy !== y, a = Math.atan2(y - cy, x - cx); el.style.transform = `translate(${cx}px,${cy}px)`; el.children[0].style.transform = `rotate(${a}rad) translateX(34px)`; el.children[0].style.display = off ? '' : 'none' }
  el.classList.toggle('show', show)
}
function focus(dt) {
  const k = dt ? 1 - Math.exp(-dt * 2.6) : 1, title = state === 'title', side = state === 'lab' && innerWidth > 760 && !Q.has('clean') ? 0.12 * cam.vw : 0
  const portrait = innerWidth < innerHeight, base = title && portrait ? 6.9 : portrait ? 6.0 : 6.3, asp = innerWidth / innerHeight
  cam.vw = (portrait ? base : base * asp) / cam.zoom; cam.vh = (portrait ? base / asp : base) / cam.zoom
  let tx = title ? 7.7 : you.x + Math.cos(you.heading) * you.speed * 0.42 + side, ty = title ? 9.0 + (portrait ? 1.4 : 0.55) : you.y - 0.35 + Math.sin(you.heading) * you.speed * 0.3
  tx = clamp(tx, Math.min(cam.vw / 2, W / 2), Math.max(W - cam.vw / 2, W / 2)); const hh = cam.vh / KY / 2; ty = clamp(ty, Math.min(hh, H / 2), Math.max(H - hh, H / 2))
  cam.x = mix(cam.x, tx, k); cam.y = mix(cam.y, ty, k)
  if (window.fumiato?.pin) [cam.x, cam.y] = window.fumiato.pin   // 撮影用: カメラを固定する
}
function finish() { state = 'end'; audio.chime(); mapCanvas = R.worldMap(2304, leaves); mark(mapCanvas); body.className = 'end'; paintUI() }

// 地図の上に、まだ読める足跡を印で重ねる
function mark(c) {
  const g = c.getContext('2d'), k = c.width / W
  for (const s of memory.steps) {
    const m = remains(s.ground, time - s.t); if (m <= world.READABLE) continue
    const r = s.who === 'fox' ? 4 : 5.5; g.globalAlpha = 0.35 + 0.65 * m; g.fillStyle = s.who === 'fox' ? '#ff8a2e' : '#fff'; g.strokeStyle = '#16203a'; g.lineWidth = 2.5; g.beginPath(); g.arc(s.x * k, s.y * k, r, 0, 7); g.stroke(); g.fill()
  }
  g.globalAlpha = 1
}

// ---------- 描く
function scene() {
  const list = [], x0 = cam.x - cam.vw / 2 - 2.4, x1 = cam.x + cam.vw / 2 + 2.4, y0 = cam.y - cam.vh / KY / 2 - 1, y1 = cam.y + cam.vh / KY / 2 + 5.2
  const lamps = []
  for (const p of props) {
    if (p.kind === 'lantern') lamps.push([Math.hypot(p.x - cam.x, p.y - cam.y), p])
    if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue
    const f = p.frame, w = f.w * p.scale, h = f.h * p.scale; let a = 1
    // 旅人やキツネが木の陰に入ったら、木を薄くする
    if (h > 1.6 && !p.posts) for (const b of [you, fox]) { const dy = (p.y - b.y) * KY; if (dy > 0.05 && dy < h * 0.92 && Math.abs(b.x - p.x) < w * 0.42) a = 0.30 }
    p.fade += (a - p.fade) * 0.14
    list.push({ x: p.x, y: p.y, w, h, foot: f.foot, uv: f.uv, flip: p.flip, alpha: p.fade, sway: h > 2 && !p.posts })
  }
  for (const [a, x] of [[you, youTex], [fox, foxTex]]) { const s = a.sprite(x); s.y += (a.low || 0) * KZ / KY; list.push(s) } list.sort((a, b) => a.y - b.y)
  lamps.sort((a, b) => a[0] - b[0]); const L = new Float32Array(16)
  lamps.slice(0, 4).forEach(([, p], i) => L.set([p.x, p.y + 0.12, 0, 1.15 * (0.92 + 0.08 * Math.sin(R.time * 9 + i * 2) * Math.sin(R.time * 5.3 + i))], i * 4))
  R.bodies.set([you.x, you.y, 0.42, 0.9, fox.x, fox.y, 0.34, 0.7])
  return { sprites: list, blades: blades.view(y0, y1), leaves, dust, lamps: L, air: airAt(clamp(map.coord(cam.x, cam.y), 0, 6)) }
}
let airNow = null
function draw(dt, out) {
  you.draw(dt); fox.draw(dt); R.upload(youTex, you.canvas); R.upload(foxTex, fox.canvas)
  const w = scene(); // 空気は地面の境目で急に変わらないよう、ゆっくり追いかける
  if (!airNow || !dt || state === 'title') airNow = w.air; else { const k = 1 - Math.exp(-dt * 0.9); for (const q in airNow) airNow[q] = Array.isArray(airNow[q]) ? airNow[q].map((v, i) => mix(v, w.air[q][i], k)) : mix(airNow[q], w.air[q], k) }
  w.air = window.fumiato?.sun ? { ...airNow, ...window.fumiato.sun } : airNow; R.frame(cam, w, dt, out)
}
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2), cap = Math.sqrt(1.9e6 / (innerWidth * innerHeight * dpr * dpr)), k = dpr * Math.min(1, cap) * scale
  const w = Math.max(64, Math.round(innerWidth * k)), h = Math.max(64, Math.round(innerHeight * k)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h } R.resize(w, h); focus(0)
}

// ---------- 画面の部品
let toastTimer
function toast(g) { const el = $('#toast'); el.children[0].textContent = t.grounds[g]; el.children[1].textContent = t.rules[g]; el.style.setProperty('--c', COLORS[g]); el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3800) }
function strip() { // 記憶の帯: 残っている足跡だけが点として見える
  const c = $('#strip canvas'), g = c.getContext('2d'), k = c.width / W; g.clearRect(0, 0, c.width, c.height)
  for (let i = 0; i < N; i++) { const a = GROUNDS[i].x * k, b = (i < N - 1 ? GROUNDS[i + 1].x : W) * k; g.globalAlpha = 0.30; g.fillStyle = COLORS[i]; g.fillRect(a + 1, 6, b - a - 2, 60) }
  for (const s of memory.steps) { const m = remains(s.ground, time - s.t); if (m <= 0.02) continue; g.globalAlpha = 0.25 + 0.75 * m; g.fillStyle = s.who === 'fox' ? '#ff9a48' : '#fff'; g.beginPath(); g.arc(s.x * k, 9 + s.y / H * 54, s.who === 'fox' ? 2.7 : 2.2, 0, 7); g.fill() }
  g.globalAlpha = 1; g.fillStyle = '#d4362c'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(you.x * k, 9 + you.y / H * 54, 7, 0, 7); g.fill(); g.stroke()
}
const rowBuf = new Float32Array(400 * 4)
function section() { // 断面: カーソルの横一列を GPU から読み出して描く
  const c = $('#section canvas'), g = c.getContext('2d'), cell = R.field.cell, n = Math.round(2.4 / cell), p = lab.cursor || [you.x + 0.4, you.y + 0.1], x0 = p[0] - 1.2, w = c.width, h = c.height, mid = 92, up = w / 2.4 * 4 / 2.2
  R.field.row(x0, p[1], n, rowBuf); g.clearRect(0, 0, w, h)
  const gr = map.ground(p[0], p[1]), X = i => i / (n - 1) * w, Y = v => mid - v * up
  const water = i => { const x = x0 + i * cell, s = map.coord(x, p[1]); return map.water(x, p[1]) + (s > 5.2 ? world.swash(p[1], R.time) : 0) }
  g.fillStyle = COLORS[gr]; g.globalAlpha = 0.9; g.beginPath(); g.moveTo(0, h); for (let i = 0; i < n; i++) g.lineTo(X(i), Y(rowBuf[i * 4])); g.lineTo(w, h); g.fill(); g.globalAlpha = 1
  if (gr === 3 || gr === 4 || gr === 6) { // 水位と、しみ出した水
    g.fillStyle = 'rgba(70,160,220,.75)'; for (let i = 0; i < n; i++) { const T = water(i), d = rowBuf[i * 4], fill = T > 0 ? 1 : gr === 3 ? rowBuf[i * 4 + 2] : 0; if (T > d && fill > 0.02) { const top = T > 0 ? T : d + (T - d) * fill; g.fillRect(X(i), Y(top), w / n + 1, Y(d) - Y(top)) } }
    const T = water(n >> 1); if (T > -0.12 && T < 0.09) { g.strokeStyle = '#7fd0ff'; g.setLineDash([12, 9]); g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, Y(T)); g.lineTo(w, Y(T)); g.stroke(); g.setLineDash([]); g.fillStyle = '#7fd0ff'; g.font = '700 20px sans-serif'; g.textAlign = 'right'; g.fillText(t.table, w - 10, Y(T) - 8) }
  }
  g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke()
  g.textAlign = 'left'; g.fillStyle = '#f3f6fb'; g.font = '700 24px "Hiragino Kaku Gothic ProN",sans-serif'; g.fillText(`${t.section}  ${t.grounds[gr]}`, 14, 32); let low = 0; for (let i = 0; i < n; i++) low = Math.min(low, rowBuf[i * 4]); g.font = '20px "Hiragino Kaku Gothic ProN",sans-serif'; g.textAlign = 'right'; g.fillText(`${(low * 100).toFixed(1)} cm   ${t.sectionNote}`, w - 12, 32)
}
function swatches() { const m = R.worldMap(1536, leaves), k = m.width / W; [...$('#grounds').children].forEach((b, i) => { const c = document.createElement('canvas'); c.width = 120; c.height = 96; c.getContext('2d').drawImage(m, (SPOTS[i][0] - 2) * k, (SPOTS[i][1] - 4.4) * k, 3.4 * k, 2.72 * k, 0, 0, 120, 96); b.prepend(c) }) }
function buttons(el, names, get, set) { if (el.children.length !== names.length) el.replaceChildren(...names.map((_, i) => { const b = document.createElement('button'), s = document.createElement('span'); b.append(s); b.onclick = () => { set(i); paintUI() }; return b })); [...el.children].forEach((b, i) => { b.querySelector('span').textContent = names[i]; b.setAttribute('aria-pressed', get() === i) }) }
function paintUI() {
  document.documentElement.lang = lang; document.title = lang === 'ja' ? 'フミアト — 地面が忘れる前に' : 'Fumiato — before the ground forgets'
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t[e.dataset.t]
  $('#tagline').textContent = t.tagline; $('#lead').textContent = t.lead; $('#start').textContent = t.start; $('#how').textContent = t.how; $('#lang').textContent = t.other; $('#mode').textContent = state === 'lab' ? t.play : t.lab
  $('#sound').textContent = `${t.sound} ${soundOn ? t.on : t.off}`; $('#yelp b').textContent = t.yelp
  $('#strip figcaption').innerHTML = `<span>${t.strip}</span><span><i style="background:#ff9a48"></i>${t.fox}</span><span><i style="background:#fff"></i>${t.you}</span>`
  buttons($('#grounds'), t.grounds, () => map.ground(you.x, you.y), i => warp(i)); buttons($('#tools'), t.tools, () => lab.tool, i => { lab.tool = i }); buttons($('#views'), t.views, () => R.mode, i => { R.mode = i }); $('#note').textContent = t.viewNotes[R.mode]
  for (const [id, f] of [['weight', v => v.toFixed(2)], ['speed', v => v + '×']]) { const i = $('#' + id); i.value = lab[id]; i.nextElementSibling.textContent = f(lab[id]) }
  if (state === 'end') {
    const { all, left } = memory.count('you', time), sum = a => a.reduce((p, q) => p + q, 0), e = $('#end'); $('#map').replaceChildren(mapCanvas)
    e.querySelector('h2').textContent = t.endTitle; e.querySelector('p').textContent = `${t.endLead(sum(left), sum(all))}  ${t.time} ${Math.floor(played / 60)}:${String(Math.floor(played % 60)).padStart(2, '0')}`
    e.querySelector('ul').innerHTML = t.grounds.map((n, i) => `<li style="--c:${COLORS[i]};--p:${all[i] ? left[i] / all[i] * 100 : 0}%">${n}<b>${left[i]} / ${all[i]}</b><i></i></li>`).join(''); $('#again').textContent = t.again; $('#save').textContent = t.save
  }
}

// ---------- 操作
let soundOn = true, auto = null
function paint(x, y) {
  const p = toGround(x, y), prev = lab.last || p, dx = p[0] - prev[0], dy = p[1] - prev[1], d = Math.hypot(dx, dy); lab.cursor = p
  const dir = d > 0.01 ? [dx / d, dy / d] : lab.dir || [1, 0], w = lab.weight, g = map.ground(...p), wet = depthAt(...p) > 0.004, base = { weight: w, wet: 0.9, dirt: 0 }
  if (lab.tool < 2) {
    const gap = lab.tool ? 0.17 : 0.40; if (lab.last && d < gap) return
    lab.side *= -1; const s = lab.side * (lab.tool ? 0.06 : 0.10), q = [p[0] - dir[1] * s, p[1] + dir[0] * s]
    R.field.stamp({ ...base, shape: lab.tool, x: q[0], y: q[1], dir, half: lab.tool ? [0.062, 0.074] : [0.080, 0.172], weight: w * (lab.tool ? 0.74 : 1), side: lab.side, kick: 0.3 }); leaves.kick(q[0], q[1], 0.3, 0.9 * w, ...dir); dust.burst(g, q[0], q[1], ...dir, 0.6, wet); audio.step(g, 0.8, wet)
  } else {
    if (lab.last && d < 0.02) return
    lab.travel += d; const r = [0, 0, 0.12, 0.17, 0.028][lab.tool]; R.field.stamp({ ...base, shape: lab.tool === 2 ? 3 : lab.tool === 3 ? 4 : 5, x: p[0], y: p[1], from: prev, dir, half: [r, r], weight: w * (lab.tool === 4 ? 0.55 : 1.05), travel: lab.travel }); leaves.kick(p[0], p[1], r + 0.12, 0.7 * w, ...dir); if (Math.random() < 0.3) { dust.burst(g, p[0], p[1], ...dir, 0.35, wet); if (d > 0.03) audio.step(g, 0.3, wet) }
  }
  memory.press(p[0], p[1], 0.14, clamp(w), time); if (wet) splash(p[0], p[1], 0.12, 0.03 * w); lab.last = p; lab.dir = dir
}
function listen() {
  addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey) return; if (/^(Arrow|Key[WASD]$)/.test(e.code)) { keys.add(e.code); if (state === 'title') begin(); if (e.code.startsWith('Arrow')) e.preventDefault() } else if (e.code.startsWith('Shift')) keys.add(e.code); else if (state === 'lab' && /^Digit[1-7]$/.test(e.code)) { R.mode = +e.code[5] - 1; paintUI() } })
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); pointer.down = false })
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); audio.start(); Object.assign(pointer, { x: e.clientX, y: e.clientY, down: true }); if (state === 'lab') { lab.last = null; paint(e.clientX, e.clientY) } })
  canvas.addEventListener('pointermove', e => { pointer.x = e.clientX; pointer.y = e.clientY; if (state === 'lab') { if (pointer.down) for (const q of e.getCoalescedEvents?.() || [e]) paint(q.clientX, q.clientY); else lab.cursor = toGround(e.clientX, e.clientY) } })
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { pointer.down = false; lab.last = null })
  canvas.addEventListener('wheel', e => { if (state !== 'lab') return; e.preventDefault(); cam.zoom = clamp(cam.zoom * Math.exp(-e.deltaY * 0.0012), 0.75, 3); focus(0) }, { passive: false })
  $('#start').onclick = begin; $('#mode').onclick = () => { if (state === 'lab') { cam.zoom = 1; toTitle(); paintUI() } else { const g = state === 'title' || state === 'end' ? 0 : map.ground(you.x, you.y); if (state !== 'play') reset(7); toLab(g) } }
  $('#lang').onclick = () => { setLang(lang === 'ja' ? 'en' : 'ja'); paintUI() }; $('#sound').onclick = () => { audio.start(); soundOn = audio.toggle(); paintUI() }
  $('#again').onclick = () => { toTitle(); paintUI() }; $('#save').onclick = () => { const a = document.createElement('a'); a.download = 'fumiato.png'; a.href = mapCanvas.toDataURL(); a.click() }
  for (const id of ['weight', 'speed']) $('#' + id).oninput = e => { lab[id] = +e.target.value; if (id === 'speed') R.field.speed = lab.speed; paintUI() }
  $('#clear').onclick = () => { R.field.clear(); memory = new Memory(map) }; addEventListener('resize', resize)
}
function titleMask() { const c = document.createElement('canvas'); c.width = 1024; c.height = 304; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 304); g.filter = 'blur(4px)'; g.fillStyle = '#fff'; g.font = '900 250px "Hiragino Kaku Gothic StdN","Hiragino Kaku Gothic ProN","Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('フミアト', 512, 160, 1000); const tex = texture(R.gl, 1024, 304, 'rgba8'); R.gl.bindTexture(R.gl.TEXTURE_2D, tex.tex); R.gl.texSubImage2D(R.gl.TEXTURE_2D, 0, 0, 0, R.gl.RGBA, R.gl.UNSIGNED_BYTE, c); return tex }

async function boot() {
  $('#wait p').textContent = t.loading; await new Promise(r => setTimeout(r, 30))
  const gl = createGL(canvas); if (!gl) { $('#wait p').textContent = t.nogl; return }
  map = buildMap(); R = new Renderer(gl, map, { mobile }); you = new Traveler(); fox = new Fox(); youTex = R.upload(null, you.canvas); foxTex = R.upload(null, fox.canvas); titleTex = titleMask(); decoys = [[9.5, 5.2, 0.7, 11], [4.2, 14.2, -0.3, 13], [64.4, 5, 0.6, 9]]
  resize(); toTitle(); listen(); paintUI()
  const g = GROUNDS.findIndex(q => q.id === Q.get('ground')); if (Q.has('lab') || g >= 0) { toLab(Math.max(0, g)); R.mode = clamp(+Q.get('view') || 0, 0, 6); paintUI() }
  if (Q.has('clean')) body.classList.add('clean')
  window.fumiato = { R, cam, lab, world, memory: () => memory, you, fox, props: () => props, route: () => route, state: () => state, begin, toLab, warp, toTitle, focus, paintUI, section, strip, setAuto: f => { auto = f }, resize, time: () => time, airReset: () => { airNow = null }, stamp: s => R.field.stamp(s), leaves, dust, step(dt) { update(dt); draw(dt) }, draw }
  if (Q.has('still')) { audio.toggle(false); update(1 / 60); draw(1 / 60); body.classList.remove('loading'); window.ready = true; return }
  let last = performance.now(), slow = 0, count = 0
  const loop = now => {
    const real = (now - last) / 1000, dt = Math.min(1 / 24, Math.max(0.001, real)); last = now; requestAnimationFrame(loop); if (document.hidden) return
    if (state !== 'end') { update(dt); draw(dt); count++; if (state === 'play' && count % 6 === 0) strip(); if (state === 'lab' && count % 4 === 0 && innerWidth > 760) section() }
    // 重い端末では解像度を下げる
    if (real < 0.2) slow = mix(slow, real, 0.03); if (count > 150 && slow > 0.024 && scale > 0.5) { scale *= 0.85; count = 60; slow = 0.016; resize() }
    if (count === 2) { body.classList.remove('loading'); window.ready = true }
  }
  requestAnimationFrame(loop)
}
boot().catch(e => { console.error(e); $('#wait p').textContent = String(e.message || e).slice(0, 400) })
