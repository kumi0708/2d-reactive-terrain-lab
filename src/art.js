// 木・岩・灯籠を描く。どの絵も「色」と「面の向き(法線)」を 2 枚のキャンバスへ同時に描くので、あとから光を動かせる。
import { rng, fbm, noise, hash2, clamp, mix, smooth } from './world.js'

export const PX = 190                        // 1m あたりの画素数
const TAU = Math.PI * 2
const rgb = (c, k = 1) => `rgb(${c.map(v => clamp(Math.round(v * k), 0, 255)).join(',')})`
const nrm = (x, y, z = Math.sqrt(Math.max(0.04, 1 - x * x - y * y))) => {
  const l = Math.hypot(x, y, z); return `rgb(${[x, y, z].map(v => Math.round(127.5 + v / l * 127)).join(',')})`
}
const GLOW = 'rgb(127,127,0)'                // 奥行き成分 0 は「自分で光る」の合図
const lerp3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t))

class Pen {
  constructor(a, n, x, y, w, h, seed) { Object.assign(this, { a, n, w, h, r: rng(seed) }); for (const c of [a, n]) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); c.lineCap = c.lineJoin = 'round' } this.ox = x; this.oy = y }
  end() { this.a.restore(); this.n.restore() }
  both(draw, col, nor) { draw(this.a, col); draw(this.n, nor) }
  dab(x, y, rx, ry, ang, col, nor) { this.both((c, s) => { c.fillStyle = s; c.beginPath(); c.ellipse(x, y, rx, ry, ang, 0, TAU); c.fill() }, col, nor) }
  poly(pts, col, nor) { this.both((c, s) => { c.fillStyle = s; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.fill() }, col, nor) }
  line(pts, w, col, nor) { this.both((c, s) => { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke() }, col, nor) }
  // 円柱: 左から右へ向きが回る
  tube(x0, x1, y0, y1, col, bulge = 0) {
    const ga = this.a.createLinearGradient(x0, 0, x1, 0), gn = this.n.createLinearGradient(x0, 0, x1, 0)
    for (let i = 0; i <= 8; i++) { const t = i / 8 * 2 - 1, s = t * 0.93; ga.addColorStop(i / 8, rgb(col, 0.78 + 0.22 * Math.sqrt(1 - s * s))); gn.addColorStop(i / 8, nrm(s, 0.12)) }
    const path = c => { c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2, y0 - bulge, x1, y0); c.lineTo(x1, y1); c.quadraticCurveTo((x0 + x1) / 2, y1 + bulge, x0, y1); c.closePath(); c.fill() }
    this.a.fillStyle = ga; path(this.a); this.n.fillStyle = gn; path(this.n)
  }
  // 描いた所だけに、ざらつきや汚れを重ねる
  speckle(count, x0, y0, x1, y1, cols, size, alpha = 0.35) {
    const c = this.a; c.save(); c.globalCompositeOperation = 'source-atop'; c.globalAlpha = alpha
    for (let i = 0; i < count; i++) { c.fillStyle = rgb(cols[Math.floor(this.r() * cols.length)]); c.beginPath(); c.ellipse(mix(x0, x1, this.r()), mix(y0, y1, this.r()), size * (0.4 + this.r()), size * (0.4 + this.r()) * 0.7, this.r() * 3, 0, TAU); c.fill() }
    c.restore()
  }
}

// 幹と枝。先へ行くほど細く、2〜3 本に分かれる
function branch(p, x, y, ang, len, w, depth, col, tips, curl = 0.5) {
  const n = 5, pts = [[x, y]]
  for (let i = 0; i < n; i++) { ang += (p.r() - 0.5) * curl * 0.5; x += Math.cos(ang) * len / n; y += Math.sin(ang) * len / n; pts.push([x, y]) }
  for (let i = 1; i < pts.length; i++) {
    const k = w * (1 - 0.35 * i / n), [a, b] = [pts[i - 1], pts[i]], ny = Math.cos(ang), nx = -Math.sin(ang)
    p.line([a, b], k, rgb(col, 0.72), nrm(0, 0.1))
    p.line([[a[0] - k * 0.22 * Math.abs(nx) , a[1] - k * 0.22 * Math.abs(ny)], [b[0] - k * 0.22 * Math.abs(nx), b[1] - k * 0.22 * Math.abs(ny)]], k * 0.45, rgb(col, 1.12), nrm(-0.55 * Math.abs(nx), 0.6 * Math.abs(ny) + 0.1))
    p.line([[a[0] + k * 0.33 * Math.abs(nx), a[1] + k * 0.33 * Math.abs(ny)], [b[0] + k * 0.33 * Math.abs(nx), b[1] + k * 0.33 * Math.abs(ny)]], k * 0.28, rgb(col, 0.5), nrm(0.75 * Math.abs(nx), -0.5 * Math.abs(ny)))
  }
  tips.push([x, y, depth])
  if (depth <= 0) return
  const kids = depth > 2 ? 3 : 2
  for (let i = 0; i < kids; i++) branch(p, x, y, ang + (i - (kids - 1) / 2) * 0.72 + (p.r() - 0.5) * 0.35, len * (0.68 + p.r() * 0.16), w * 0.62, depth - 1, col, tips, curl)
}
function trunk(p, x, top, bottom, w0, w1, col, lean = 0, flare = 0.9) {
  const n = 46
  for (let i = 0; i < n; i++) {
    const t = i / n, y = mix(bottom, top, t), w = mix(w0, w1, Math.pow(t, 0.6)) * (1 + flare * Math.exp(-t * 16)), cx = x + lean * t * t
    for (let k = 0; k < 13; k++) { const s = (k + p.r()) / 13 * 2 - 1; p.line([[cx + s * w, y + 3 - (i ? 0 : s * s * 9)], [cx + s * w * 0.99 + (p.r() - 0.5) * 3, y - (bottom - top) / n * (1.4 + p.r() * 2)]], w * 0.17 * (0.6 + p.r()), rgb(col, (0.55 + 0.6 * p.r()) * (0.75 + 0.25 * Math.sqrt(1 - s * s * 0.9))), nrm(s * 0.9 + (p.r() - 0.5) * 0.4, 0.05)) }
  }
}

const NEEDLE = [[20, 52, 44], [28, 68, 52], [38, 84, 58], [16, 42, 40]]
function conifer(p, o) {
  const { w, h } = p, cx = w / 2, base = h - 14, top = h * 0.03, r = p.r
  p.line([[cx, base - h * 0.4], [cx, top + 12]], 7, rgb(o.greens[0], 0.7), nrm(0, 0.2))
  trunk(p, cx, base - h * (o.bare + 0.18), base, w * o.trunk, w * o.trunk * 0.6, o.bark)
  if (o.roots) for (let i = 0; i < 9; i++) { const s = i / 8 * 2 - 1; p.line([[cx + s * w * o.trunk * 0.8, base - 34], [cx + s * w * o.trunk * 1.5, base - 8], [cx + s * w * o.trunk * 2.3, base + 5 - Math.abs(s) * 7]], 13 * (1 - Math.abs(s) * 0.4), rgb(o.bark, 0.7 + r() * 0.3), nrm(s * 0.6, 0.45)) }
  const tiers = o.tiers, y0 = base - h * o.bare
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1), y = mix(y0, top + 26, 1 - Math.pow(1 - k, 1.22)), half = w * 0.47 * Math.pow(1 - k, 0.82) + 12, drop = half * 0.42 + 9
    const order = Array.from({ length: Math.round(9 + half / 7) }, () => r() * 2 - 1).sort((a, b) => Math.abs(b) - Math.abs(a))
    for (const s of order) {
      const ex = cx + s * half * (0.86 + r() * 0.2), ey = y + drop * (0.62 + 0.5 * (1 - Math.abs(s))) * (0.75 + r() * 0.4), sx = cx + s * half * 0.12, sy = y - drop * 0.35
      const bright = 0.62 + 0.55 * k + 0.25 * (1 - Math.abs(s))
      for (let q = 0; q < o.needles; q++) {
        const u = Math.pow((q + r()) / o.needles, 0.8), px = mix(sx, ex, u), py = mix(sy, ey, Math.pow(u, 1.35)), l = (7 + 9 * r()) * o.len
        const dir = Math.atan2(ey - sy, ex - sx) + (r() - 0.5) * 2.0, c = o.greens[Math.floor(r() * o.greens.length)]
        p.line([[px, py], [px + Math.cos(dir) * l, py + Math.sin(dir) * l * 0.8 + 3]], 1.5 + r() * 1.5, rgb(c, bright * (0.6 + 0.6 * u) * (0.8 + 0.4 * r())), nrm(s * 0.75 + (r() - 0.5) * 0.5, 0.42 + (r() - 0.5) * 0.5))
      }
      if (o.snow && r() < 0.93) { // 枝に積もった雪。下に青い影を先に置く
        for (let q = 0; q < 6; q++) {
          const u = 0.22 + q * 0.145 + r() * 0.06, px = mix(sx, ex, u), py = mix(sy, ey, Math.pow(u, 1.35)) - 3, rr = (5 + half * 0.052) * (1.15 - 0.5 * Math.abs(u - 0.55)) * (0.7 + 0.5 * r())
          p.dab(px + 1, py + rr * 0.36, rr * 1.15, rr * 0.62, s * 0.5, rgb([146, 172, 208]), nrm(s * 0.5, -0.15))
          p.dab(px, py - rr * 0.06, rr * 1.06, rr * 0.56, s * 0.5, rgb([232, 239, 249]), nrm(s * 0.45, 0.72))
          p.dab(px - rr * 0.2, py - rr * 0.2, rr * 0.6, rr * 0.28, s * 0.5, rgb([252, 253, 255]), nrm(s * 0.2 - 0.2, 0.9))
        }
      }
    }
  }
  if (o.snow) p.dab(cx, top + 14, 8, 11, 0, rgb([244, 248, 255]), nrm(0, 0.7))
  if (o.moss) for (let i = 0; i < 620; i++) { const u = r(), y = base + 4 - Math.pow(u, 2.4) * h * 0.4, s = r() * 2 - 1, ww = w * o.trunk * (1.05 + 1.1 * Math.exp(-(base - y) / 26)); p.dab(cx + s * ww, y, 2.4 + r() * 3, 1.8 + r() * 2, 0, rgb(lerp3([44, 74, 18], [138, 158, 44], r() * (0.5 + 0.5 * (1 - u)))), nrm(s * 0.8, 0.35 + r() * 0.3)) }
}

// 葉のかたまりを球とみなし、球の表面の向きを 1 枚 1 枚の葉に持たせる
function canopy(p, blobs, leaves, colors, size, type) {
  const r = p.r
  blobs.sort((a, b) => (a.y + a.r * 0.5) - (b.y + b.r * 0.5))
  for (const b of blobs) {
    const count = Math.round(leaves * b.r * b.r / 1400)
    for (let i = 0; i < count; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * (0.86 + 0.3 * noise(a * 2.4 + b.x, b.y, 3)), nx = Math.cos(a) * d, ny = Math.sin(a) * d, x = b.x + nx * b.r, y = b.y + ny * b.r * 0.82
      const k = i / count, c = colors[Math.floor(clamp(b.tone + (r() - 0.5) * 0.42) * (colors.length - 0.01))], light = (0.46 + 0.5 * k) * (1.08 - 0.36 * ny) * (0.8 + 0.36 * r())
      const N = nrm(nx * 0.85 + (r() - 0.5) * 0.5, -ny * 0.85 + 0.12 + (r() - 0.5) * 0.5), s = size * (0.65 + 0.7 * r()), ang = r() * TAU
      if (type === 'maple') { const pts = []; for (let q = 0; q < 10; q++) { const A = ang + q / 10 * TAU, R = q % 2 ? s * 0.42 : s * (q === 5 ? 0.7 : 1.18); pts.push([x + Math.cos(A) * R, y + Math.sin(A) * R * 0.86]) } p.poly(pts, rgb(c, light), N) }
      else if (type === 'fan') { p.poly([[x, y], ...[-0.9, -0.45, 0, 0.45, 0.9].map(q => [x + Math.cos(ang + q) * s * 1.3, y + Math.sin(ang + q) * s * 1.15])], rgb(c, light), N) }
      else p.dab(x, y, s, s * 0.55, ang, rgb(c, light), N)
    }
  }
}
function broadleaf(p, colors, type, bark) {
  const { w, h } = p, r = p.r, cx = w / 2, tips = []
  for (let i = 0; i < 7; i++) { const s = i / 6 * 2 - 1; p.line([[cx + s * 7, h - 36], [cx + s * 24, h - 14], [cx + s * 42, h - 8 - Math.abs(s) * 5]], 9 - Math.abs(s) * 4, rgb(bark, 0.7), nrm(s * 0.5, 0.5)) }
  branch(p, cx, h - 14, -Math.PI / 2 + (r() - 0.5) * 0.12, h * 0.25, 30, 4, bark, tips, 0.5)
  const blobs = []
  for (let i = 0; i < 46; i++) { const a = r() * TAU, d = Math.pow(r(), 0.55); blobs.push({ x: cx + Math.cos(a) * d * w * 0.36, y: h * 0.35 + Math.sin(a) * d * h * 0.25, r: mix(32, 66, r()) * w / 620, tone: clamp(0.5 + (r() - 0.5) * 0.9 - Math.sin(a) * d * 0.15) }) }
  canopy(p, blobs, 112, colors, 6.9, type)
}

// 岩: 1 画素ずつ高さを計算し、傾きから向きを出す。上を向いた面にだけ雪やコケが乗る
function rock(p, style, ctx) {
  const { w, h } = p, seed = Math.floor(p.r() * 1e6), z = new Float32Array(w * h), A = ctx.a.createImageData(w, h), Nn = ctx.n.createImageData(w, h)
  const pts = Array.from({ length: 11 }, (_, i) => { const a = (i + p.r() * 0.8) / 11 * TAU, k = 0.55 + p.r() * 0.75; return [Math.cos(a) * k, Math.sin(a) * k, 0.10 + p.r() * 0.42] })
  const corners = Array.from({ length: 8 }, (_, i) => [(i + 0.15 + p.r() * 0.7) / 8 * TAU, 0.80 + p.r() * 0.17])
  const cy = h * 0.56, rx = w * 0.44, ry = h * 0.41
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let x = (i - w / 2) / rx, y = (j - cy) / ry; const a = Math.atan2(y, x)
    let edge = 9; for (const c of corners) edge = Math.min(edge, c[1] / Math.max(0.05, Math.cos(a - c[0]))); edge = Math.min(edge, 1.02, y > 0 ? 0.58 / Math.max(0.05, Math.sin(a)) : 9) - 0.09 * (fbm(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + 5, seed, 4) - 0.3); const d = Math.hypot(x, y) / edge
    let v = d < 1 ? Math.pow(1 - d * d, 0.36) : -1
    if (v > 0) { for (const q of pts) v = Math.min(v, q[2] + 0.70 - (x * q[0] + y * q[1]) * 1.0); v += (fbm(x * 3 + 9, y * 3 + 9, seed + 5, 5) - 0.5) * 0.20; v = Math.max(v, 0.002) }
    z[j * w + i] = v
  }
  const base = { rock: [[88, 86, 88], [142, 136, 130]], snowrock: [[74, 80, 92], [128, 134, 144]], mossrock: [[70, 72, 68], [128, 126, 116]] }[style]
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const k = j * w + i, v = z[k]; if (v < 0) continue
    const g = (a, b) => (Math.max(a, 0) - Math.max(b, 0)) * rx * 0.5
    let nx = g(z[k - 1], z[k + 1]), ny = -g(z[k - w], z[k + w]), nz = 1; let l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l
    const f1 = fbm(i * 0.055, j * 0.055, seed + 9, 5), f2 = hash2(i, j, seed), f3 = fbm(i * 0.02, j * 0.03, seed + 19, 4)
    let c = lerp3(base[0], base[1], clamp(f1 * 1.5 - 0.25)); c = c.map(q => q * (0.88 + 0.2 * f2))
    const crack = Math.abs(fbm(i * 0.018, j * 0.026, seed + 29, 3) - 0.5); if (crack < 0.012) c = c.map(q => q * 0.55)
    const down = clamp((j / h - 0.62) * 2.2); c = lerp3(c, [44, 38, 32], down * 0.55)
    const cover = ny + (f3 - 0.5) * 0.9 + (f1 - 0.5) * 0.5
    if (style === 'snowrock' && cover > 0.10) { const e = smooth(0.10, 0.2, cover); c = lerp3(c, lerp3([176, 198, 228], [246, 249, 254], smooth(0.16, 0.5, cover)), e); ny = mix(ny, 0.75, 0.6 * e); nx *= 0.6 }
    if (style !== 'snowrock') { const t = style === 'mossrock' ? 0.04 : 0.72, e = smooth(t, t + 0.12, cover); if (e > 0) { const m = lerp3([32, 52, 14], [112, 132, 42], clamp(f2 * 0.55 + smooth(t, 0.9, cover) * 0.6)); c = lerp3(c, m, e); nx += (f2 - 0.5) * 0.5 * e; ny += (hash2(j, i, seed) - 0.5) * 0.5 * e } }
    const lichen = fbm(i * 0.045 + 40, j * 0.045, seed + 39, 3); if (lichen > 0.66 && cover < 0.3) c = lerp3(c, [168, 172, 140], 0.6)
    l = Math.hypot(nx, ny, nz)
    const edge = Math.min(1, v * 9), q = k * 4
    for (let m = 0; m < 3; m++) { A.data[q + m] = c[m]; Nn.data[q + m] = 127.5 + [nx, ny, nz][m] / l * 127 }
    A.data[q + 3] = Nn.data[q + 3] = 255 * edge
  }
  ctx.a.putImageData(A, p.ox, p.oy); ctx.n.putImageData(Nn, p.ox, p.oy)
}

const STONE = [146, 144, 140]
const stoneDots = [[70, 70, 72], [190, 188, 180], [104, 100, 96], [120, 134, 74]]
const DRAW = {
  pine: [430, 640, p => conifer(p, { bare: 0.20, trunk: 0.035, tiers: 10, needles: 15, len: 1, bark: [72, 54, 44], greens: NEEDLE, snow: true })],
  cedar: [520, 800, p => conifer(p, { bare: 0.40, trunk: 0.085, tiers: 7, needles: 26, len: 1.15, bark: [104, 74, 54], greens: [[26, 62, 26], [44, 88, 34], [64, 108, 42], [20, 48, 28]], moss: true, roots: true })],
  maple: [620, 640, p => broadleaf(p, [[132, 18, 14], [178, 30, 16], [206, 56, 20], [224, 92, 26], [234, 138, 38]], 'maple', [82, 62, 54])],
  ginkgo: [560, 660, p => broadleaf(p, [[196, 142, 22], [224, 172, 34], [240, 198, 54], [248, 218, 92]], 'fan', [104, 88, 74])],
  deadtree: [480, 560, p => { const t = []; branch(p, p.w / 2, p.h - 12, -1.5, p.h * 0.27, 27, 4, [104, 94, 88], t, 0.9); for (let i = 0; i < 180; i++) p.dab(p.w / 2 + (p.r() - 0.5) * 34, p.h - 10 - p.r() * 90, 3, 2, 0, rgb([92, 108, 48], 0.6 + p.r() * 0.6), nrm(0, 0.4)) }],
  blackpine: [600, 560, p => {
    const { w, h } = p, r = p.r, tips = []; let x = w * 0.42, y = h - 12, a = -1.2, pads = []
    for (let i = 0; i < 7; i++) { const nx = x + Math.cos(a) * 58, ny = y + Math.sin(a) * 58; const k = 34 - i * 3.6; for (let q = 0; q < 34; q++) { const s = r() * 2 - 1, u = r(); p.line([[mix(x, nx, u) + s * k * 0.42, mix(y, ny, u)], [mix(x, nx, u + 0.25) + s * k * 0.4, mix(y, ny, u + 0.25)]], 5 + r() * 5, rgb([96, 72, 60], 0.5 + 0.7 * r()), nrm(s * 0.85, 0.1)) } if (i > 1) { const s = i % 2 ? 1 : -1, bx = nx + s * (108 - i * 7), by = ny - 14; p.line([[nx, ny], [(nx + bx) / 2, ny - 2], [bx, by]], 9 - i * 0.6, rgb([80, 60, 50]), nrm(0, 0.4)); pads.push([bx, by, 78 - i * 5], [bx - s * 44, by - 20, 58], [nx + s * 22, ny - 26, 56], [bx + s * 38, by + 9, 46]) } x = nx; y = ny; a += (i % 2 ? -0.78 : 0.62) * (0.7 + r() * 0.5); a = clamp(a, -2.3, -0.75) }
    pads.push([x, y - 8, 70], [x - 46, y + 8, 48], [x + 44, y + 6, 52], [x + 6, y - 34, 44]); pads.sort((m, n) => m[1] - n[1]); void tips
    for (const [px, py, pr] of pads) for (let i = 0, T = pr * 3.4; i < T; i++) { const A = r() * TAU, d = Math.sqrt(r()), qx = px + Math.cos(A) * d * pr, qy = py + 9 - i / T * pr * 0.5 + Math.sin(A) * d * pr * 0.2, up = i / T * 1.5 - 0.1; for (let n = 0; n < 7; n++) { const D = -Math.PI / 2 + (n - 3) * 0.40 + Math.cos(A) * d * 0.5 + (r() - 0.5) * 0.3, l = 11 + r() * 9; p.line([[qx, qy], [qx + Math.cos(D) * l, qy + Math.sin(D) * l]], 1.6, rgb(lerp3([12, 34, 24], [104, 138, 60], clamp(up * 0.55 + r() * 0.35 - 0.08))), nrm(Math.cos(A) * d * 0.7, 0.3 + 0.5 * clamp(up))) } }
  }],
  nanten: [250, 240, p => { const { w, h } = p, r = p.r; for (let s = 0; s < 9; s++) { const a = -Math.PI / 2 + (s - 4) * 0.13, l = h * (0.40 + r() * 0.32), ex = w / 2 + Math.cos(a) * l, ey = h - 8 + Math.sin(a) * l; p.line([[w / 2 + (s - 4) * 3, h - 6], [ex, ey]], 3, rgb([84, 50, 38]), nrm(0, 0.2)); for (let i = 0; i < 46; i++) { const x = ex + (r() - 0.5) * 84, y = ey + (r() - 0.25) * 92; p.dab(x, y, 10, 4, (r() - 0.5) * 1.8, rgb(lerp3([34, 74, 34], [150, 40, 30], r() < 0.3 ? 0.8 : r() * 0.2), 0.7 + r() * 0.5), nrm((x - w / 2) / w * 1.4, 0.4 + r() * 0.3)) } for (let i = 0; i < 20; i++) { const x = ex + (r() - 0.5) * 30, y = ey + 8 + r() * 34; p.dab(x, y, 4.6, 4.6, 0, rgb([188, 20, 18]), nrm(0.1, 0.2)); p.dab(x - 1.3, y - 1.4, 1.5, 1.5, 0, rgb([255, 170, 150]), nrm(-0.3, 0.6)) } } for (let i = 0; i < 26; i++) { const x = w / 2 + (r() - 0.5) * w * 0.72, y = h * 0.2 + Math.abs(x - w / 2) * 0.4 + r() * 24; p.dab(x, y + 3, 13, 6, 0, rgb([160, 184, 216]), nrm(0, 0.1)); p.dab(x, y, 12, 5.5, 0, rgb([244, 248, 254]), nrm(0, 0.8)) } }],
  fern: [230, 170, p => { const { w, h } = p, r = p.r; for (let f = 0; f < 15; f++) { const s = (f % 2 ? 1 : -1) * (1 - f / 15) + (r() - 0.5) * 0.2, L = w * (0.38 + 0.12 * r()); const g = lerp3([40, 86, 24], [116, 160, 44], f / 15); for (let q = 1; q < 24; q++) { const u = q / 24, x = w / 2 + s * L * u, y = h - 16 - Math.sin(u * 2.35) * h * 0.60 * (1 - 0.28 * Math.abs(s)) + u * u * 24, l = 25 * (1 - u) * Math.min(1, u * 5) + 3; for (const d of [-1, 1]) p.line([[x, y], [x + d * l * 0.62 + s * 7, y + l * 0.44 * d * Math.sign(s || 1) + 3]], 3.6, rgb(g, 0.65 + 0.5 * u + r() * 0.15), nrm(s * 0.5 * u + d * 0.2, 0.55)) } } }],
  mushroom: [120, 100, p => { const { w, h } = p, r = p.r; for (const [x, y, k] of [[w * 0.34, h - 10, 0.75], [w * 0.7, h - 8, 0.6], [w * 0.52, h - 5, 1]]) { const R = 25 * k; p.tube(x - 5 * k, x + 5 * k, y - R * 1.35, y, [236, 224, 200]); for (let i = 10; i > 0; i--) { const q = i / 10; p.dab(x - (1 - q) * R * 0.25, y - R * 1.45 - (1 - q) * R * 0.28, R * q, R * 0.66 * q, 0, rgb([204, 34, 22], 0.72 + (1 - q) * 0.5), nrm(-0.1, 0.35 + (1 - q) * 0.4)) } p.dab(x, y - R * 1.14, R * 0.92, R * 0.2, 0, rgb([226, 204, 172], 0.72), nrm(0, -0.5)); for (let i = 0; i < 8; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.76; p.dab(x + Math.cos(a) * d * R, y - R * 1.56 + Math.sin(a) * d * R * 0.46, 3 * k, 2.2 * k, 0, rgb([252, 246, 230]), nrm(0, 0.6)) } } }],
  stump: [210, 170, p => { const { w, h } = p, cx = w / 2, y = h * 0.42, r = p.r; trunk(p, cx, y, h - 16, 60, 58, [98, 74, 56], 0, 0.12); for (let i = 16; i > 0; i--) { const q = i / 16; p.dab(cx, y, 62 * q, 25 * q, 0, rgb(lerp3([196, 156, 106], [150, 108, 68], i % 2), 0.9 + r() * 0.12), nrm(0, 0.86)) } p.line([[cx, y], [cx + 40, y + 9]], 2, rgb([96, 66, 42]), nrm(0, 0.8)); for (let i = 0; i < 260; i++) { const a = r() * TAU, d = 0.75 + r() * 0.45; if (Math.sin(a) < 0.2 && r() < 0.5) continue; p.dab(cx + Math.cos(a) * 62 * d, y + Math.sin(a) * 26 * d + r() * r() * 50, 4, 3, 0, rgb(lerp3([50, 80, 20], [140, 162, 50], r())), nrm(Math.cos(a) * 0.6, 0.45)) } }],
  driftwood: [420, 150, p => { const { w, h } = p, r = p.r; const f = u => [w * (0.06 + u * 0.88), h * 0.66 - Math.sin(u * 2.8) * 26 + Math.sin(u * 9) * 5]; for (const [bx, dir, l] of [[0.35, -1.1, 76], [0.66, -0.7, 88]]) { const [x, y] = f(bx); p.line([[x, y], [x + Math.cos(dir) * l * 0.6, y + Math.sin(dir) * l * 0.7], [x + Math.cos(dir) * l, y + Math.sin(dir) * l * 0.8]], 13, rgb([168, 152, 134]), nrm(-0.3, 0.4)) } for (let i = 0; i < 900; i++) { const u = r() * 0.94, k = 27 * Math.sin((u * 0.86 + 0.1) * 3.14) + 6, s = r() * 2 - 1, [x, y] = f(u), [x2, y2] = f(u + 0.05); p.line([[x, y + s * k], [x2, y2 + s * k]], 2 + r() * 2, rgb(lerp3([124, 106, 90], [214, 200, 180], r()), 1 - 0.25 * Math.max(0, s)), nrm(0.05, -s * 0.9)) } }],
  lantern: [250, 400, p => {
    const { w, h } = p, x = w / 2, b = h - 14
    p.poly([[x - 74, b], [x + 74, b], [x + 62, b - 26], [x - 62, b - 26]], rgb(STONE, 0.72), nrm(0, 0.05)); p.dab(x, b - 26, 62, 15, 0, rgb(STONE, 1.05), nrm(0, 0.88))
    p.tube(x - 25, x + 25, b - 158, b - 28, STONE, 5); p.tube(x - 31, x + 31, b - 104, b - 90, STONE, 5)
    p.poly([[x - 52, b - 176], [x + 52, b - 176], [x + 28, b - 150], [x - 28, b - 150]], rgb(STONE, 0.62), nrm(0, -0.5)); p.tube(x - 56, x + 56, b - 192, b - 174, STONE, 4); p.dab(x, b - 192, 56, 12, 0, rgb(STONE, 1.08), nrm(0, 0.88))
    p.tube(x - 41, x + 41, b - 252, b - 192, STONE, 3)
    p.poly([[x - 23, b - 244], [x + 23, b - 244], [x + 23, b - 202], [x - 23, b - 202]], 'rgb(255,170,72)', GLOW); p.dab(x, b - 216, 14, 17, 0, 'rgb(255,226,160)', GLOW)
    p.line([[x, b - 244], [x, b - 202]], 4, rgb([80, 58, 40]), nrm(0, 0)); p.line([[x - 23, b - 223], [x + 23, b - 223]], 4, rgb([80, 58, 40]), nrm(0, 0))
    p.poly([[x - 86, b - 262], [x - 70, b - 252], [x + 70, b - 252], [x + 86, b - 262], [x + 50, b - 276], [x - 50, b - 276]], rgb(STONE, 0.58), nrm(0, -0.35))
    for (let i = 0; i < 22; i++) { const t = i / 21, hw = 86 * Math.pow(1 - t, 1.5) + 14, y = b - 264 - t * 58; p.both((c, s) => { c.strokeStyle = s; c.lineWidth = 4; c.beginPath(); c.moveTo(x - hw, y - (1 - t) * 5); c.quadraticCurveTo(x, y + 9 * (1 - t), x + hw, y - (1 - t) * 5); c.stroke() }, rgb(STONE, 0.86 + 0.24 * t), nrm(0, 0.72 - 0.2 * t)) }
    p.dab(x, b - 336, 15, 17, 0, rgb(STONE, 0.95), nrm(0.1, 0.25)); p.dab(x - 4, b - 342, 7, 8, 0, rgb(STONE, 1.15), nrm(-0.3, 0.6)); p.line([[x, b - 350], [x, b - 360]], 6, rgb(STONE), nrm(0, 0.4))
    p.speckle(2600, 0, 0, w, h, stoneDots, 1.7); const r = p.r; for (let i = 0; i < 460; i++) { const s = r() * 2 - 1, roof = r() < 0.55, yy = roof ? b - 268 - r() * r() * 34 : b - 4 - r() * r() * 30; p.dab(x + s * (roof ? 72 - (b - 268 - yy) * 1.2 : 70), yy, 4, 2.8, 0, rgb(lerp3([44, 70, 18], [134, 156, 46], r())), nrm(s * 0.3, 0.7)) }
  }],
  jizo: [170, 260, p => {
    const { w, h } = p, x = w / 2, b = h - 12, r = p.r
    p.dab(x, b - 8, 62, 17, 0, rgb(STONE, 0.7), nrm(0, 0.7)); for (let i = 0; i < 13; i++) { const s = i / 6 - 1; p.dab(x + s * 52, b - 12, 13, 12, 0, rgb(STONE, 0.92 - Math.abs(s) * 0.12), nrm(s * 0.6, 0.3)) }
    for (let i = 0; i < 44; i++) { const t = i / 43, hw = 37 + 13 * Math.sin(t * 2.2 + 0.5) - t * t * 22, y = b - 22 - t * 112; const g = this_grad(p, x - hw, x + hw, STONE); p.both((c, s) => { c.strokeStyle = s; c.lineWidth = 4; c.beginPath(); c.moveTo(x - hw, y); c.lineTo(x + hw, y); c.stroke() }, g[0], g[1]) }
    for (let i = 14; i > 0; i--) { const q = i / 14; p.dab(x - (1 - q) * 6, b - 164 - (1 - q) * 9, 36 * q, 39 * q, 0, rgb(STONE, 0.84 + (1 - q) * 0.34), nrm(-(1 - q) * 0.2, 0.05 + (1 - q) * 0.4)) }
    p.poly([[x - 34, b - 134], [x + 34, b - 134], [x + 42, b - 84], [x + 20, b - 70], [x, b - 66], [x - 20, b - 70], [x - 42, b - 84]], rgb([190, 34, 28]), nrm(0, 0.15)); p.line([[x - 40, b - 84], [x - 20, b - 71], [x, b - 67], [x + 20, b - 71], [x + 40, b - 84]], 4, rgb([228, 96, 70]), nrm(0, 0.4)); p.line([[x - 33, b - 133], [x + 33, b - 133]], 7, rgb([158, 24, 24]), nrm(0, 0.5))
    for (const s of [-1, 1]) p.both((c, q) => { c.strokeStyle = q; c.lineWidth = 2.4; c.beginPath(); c.arc(x + s * 13, b - 169, 7, 0.2, Math.PI - 0.2); c.stroke() }, rgb([64, 60, 58]), nrm(0, 0)); p.both((c, q) => { c.strokeStyle = q; c.lineWidth = 2.2; c.beginPath(); c.arc(x, b - 156, 7, 0.5, Math.PI - 0.5); c.stroke() }, rgb([84, 70, 66]), nrm(0, 0))
    p.speckle(900, 0, 0, w, h, stoneDots, 1.4, 0.25); for (let i = 0; i < 150; i++) p.dab(x + (r() - 0.5) * 110, b - 2 - r() * r() * 26, 4, 3, 0, rgb(lerp3([44, 70, 18], [134, 156, 46], r())), nrm(0, 0.6))
  }],
  torii: [680, 640, p => {
    const { w, h } = p, x = w / 2, b = h - 16, red = [204, 58, 34], half = 0.66 * PX * 1.32 + 22
    for (const s of [-1, 1]) { p.tube(x + s * half - 34, x + s * half + 34, b - 40, b + 4, [92, 90, 90], 8); p.dab(x + s * half, b - 40, 34, 10, 0, rgb([128, 126, 124]), nrm(0, 0.85)); p.tube(x + s * half - 23, x + s * half + 23, h * 0.13, b - 38, red, 6); p.tube(x + s * half - 25, x + s * half + 25, b - 96, b - 40, [34, 30, 34], 6) }
    p.poly([[x - half - 66, h * 0.31], [x + half + 66, h * 0.31], [x + half + 66, h * 0.31 + 34], [x - half - 66, h * 0.31 + 34]], rgb(red, 0.86), nrm(0, 0)); p.poly([[x - half - 66, h * 0.31 - 9], [x + half + 66, h * 0.31 - 9], [x + half + 66, h * 0.31], [x - half - 66, h * 0.31]], rgb(red, 1.12), nrm(0, 0.88))
    const beam = (y, t, col, n, ext) => p.both((c, s) => { c.fillStyle = s; c.beginPath(); c.moveTo(x - half - ext, y - 26); c.quadraticCurveTo(x, y + 14, x + half + ext, y - 26); c.lineTo(x + half + ext - 5, y - 26 + t); c.quadraticCurveTo(x, y + 14 + t, x - half - ext + 5, y - 26 + t); c.closePath(); c.fill() }, col, n)
    beam(h * 0.13 + 26, 34, rgb(red, 0.92), nrm(0, 0), 82); beam(h * 0.13 - 2, 30, rgb([44, 38, 44]), nrm(0, 0.1), 98); beam(h * 0.13 - 14, 14, rgb([84, 76, 84]), nrm(0, 0.9), 100)
    p.poly([[x - 30, h * 0.31 - 48], [x + 30, h * 0.31 - 48], [x + 26, h * 0.31 + 26], [x - 26, h * 0.31 + 26]], rgb([46, 40, 40]), nrm(0, 0.1)); p.poly([[x - 22, h * 0.31 - 40], [x + 22, h * 0.31 - 40], [x + 19, h * 0.31 + 18], [x - 19, h * 0.31 + 18]], rgb([216, 178, 92]), nrm(0, 0.2))
    p.a.fillStyle = rgb([52, 34, 26]); p.a.font = '700 30px "Hiragino Mincho ProN","Yu Mincho",serif'; p.a.textAlign = 'center'; p.a.fillText('踏', x, h * 0.31 - 13); p.a.fillText('跡', x, h * 0.31 + 15)
    // しめ縄と紙垂
    for (let i = 0; i < 70; i++) { const u = i / 69, xx = mix(x - half, x + half, u), yy = h * 0.42 + Math.sin(u * Math.PI) * 30; p.line([[xx - 5, yy + 7], [xx + 6, yy - 7]], 6, rgb([206, 178, 118], 0.72 + (i % 3) * 0.17), nrm(-0.3, 0.4)) }
    for (const u of [0.2, 0.4, 0.6, 0.8]) { let xx = mix(x - half, x + half, u), yy = h * 0.42 + Math.sin(u * Math.PI) * 30 + 8; for (let i = 0; i < 4; i++) { p.poly([[xx, yy], [xx + 15, yy + 4], [xx + 15, yy + 19], [xx, yy + 15]], rgb([246, 244, 238], 1 - i * 0.04), nrm(i % 2 ? 0.3 : -0.2, 0.1)); xx += i % 2 ? -8 : 8; yy += 14 } }
    p.speckle(1600, 0, 0, w, h, [[120, 30, 20], [236, 100, 60], [90, 24, 18]], 1.6, 0.18)
  }]
}
function this_grad(p, x0, x1, col) {
  const a = p.a.createLinearGradient(x0, 0, x1, 0), n = p.n.createLinearGradient(x0, 0, x1, 0)
  for (let i = 0; i <= 6; i++) { const s = (i / 6 * 2 - 1) * 0.92; a.addColorStop(i / 6, rgb(col, 0.8 + 0.22 * Math.sqrt(1 - s * s))); n.addColorStop(i / 6, nrm(s, 0.12)) }
  return [a, n]
}
for (const k of ['rock', 'snowrock', 'mossrock']) DRAW[k] = [290, 220, (p, ctx) => rock(p, k, ctx), true]
const VARIANTS = { pine: 3, cedar: 3, maple: 3, ginkgo: 2, rock: 3, snowrock: 2, mossrock: 3, blackpine: 2, fern: 2 }

/** すべての絵を 1 組の大きなキャンバスへ並べて描く。scale<1 はスマホ用 */
export function paintAtlas(scale = 1) {
  const size = [4096 * scale, 4096 * scale], make = () => { const c = document.createElement('canvas'); c.width = size[0]; c.height = size[1]; return c.getContext('2d', { willReadFrequently: false }) }
  const a = make(), n = make(), frames = {}, items = []
  for (const kind in DRAW) for (let v = 0; v < (VARIANTS[kind] || 1); v++) items.push([kind, v, ...DRAW[kind]])
  items.sort((p, q) => q[3] - p[3])
  let x = 4, y = 4, row = 0
  for (const [kind, v, w, h, draw, pixels] of items) {
    if (x + w + 8 > 4096) { x = 4; y += row + 8; row = 0 }
    const seed = 1000 + v * 77 + kind.length * 131 + kind.charCodeAt(0) * 7 + kind.charCodeAt(1)
    if (pixels) { // 画素単位の絵は等倍で作ってから縮める
      const t = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d') })
      const p = { w, h, r: rng(seed), ox: 0, oy: 0 }; draw(p, { a: t[0], n: t[1] })
      a.drawImage(t[0].canvas, x * scale, y * scale, w * scale, h * scale); n.drawImage(t[1].canvas, x * scale, y * scale, w * scale, h * scale)
    } else {
      for (const c of [a, n]) { c.save(); c.scale(scale, scale) }
      const p = new Pen(a, n, x, y, w, h, seed); draw(p); p.end()
      for (const c of [a, n]) c.restore()
    }
    ;(frames[kind] ||= []).push({ uv: [x / 4096, y / 4096, w / 4096, h / 4096], w: w / PX, h: h / PX, foot: (pixels ? 0.262 * h : 14) / h, px: [x, y, w, h] })
    x += w + 8; row = Math.max(row, h)
  }
  return { a: a.canvas, n: n.canvas, frames, bottom: y + row }
}
