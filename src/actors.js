// 旅人とキツネ。骨組みは地面の上の座標(東・南・上)で動かし、2D の図形を奥から順に重ねて描く。
import { KY, KZ, clamp, mix, smooth } from './world.js'

const S = 230, SIZE = 512, BASE = 372, TAU = Math.PI * 2          // S = 1m あたりの画素数
const rgb = (c, k = 1, a = 1) => `rgba(${c.map(v => clamp(Math.round(v * k), 0, 255)).join(',')},${a})`
const turn = (a, b, t) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + d * t }

/** 足の運び。接地中の足は地面に固定し、体のほうが進む。だから足跡と足が必ず一致する */
class Foot {
  constructor(phase, side, along) { Object.assign(this, { phase, side, along, x: 0, y: 0, z: 0, fx: 0, fy: 0, air: false, dir: 0 }) }
}
class Walker {
  constructor(feet, gait) {
    this.feet = feet; this.gait = gait; this.x = 0; this.y = 0; this.heading = 0; this.speed = 0; this.phase = 0; this.travel = 0; this.bob = 0
    this.canvas = document.createElement('canvas'); this.canvas.width = this.canvas.height = SIZE; this.g = this.canvas.getContext('2d'); this.chain = []; this.t = 0
  }
  place(x, y, heading) {
    this.x = x; this.y = y; this.heading = heading; this.speed = 0; this.chain = []
    for (const f of this.feet) { [f.x, f.y] = this.rest(f); f.air = false; f.z = 0; f.dir = heading }
  }
  rest(f, ahead = 0) {
    const c = Math.cos(this.heading), s = Math.sin(this.heading), a = f.along + ahead
    return [this.x + c * a - s * f.side, this.y + s * a + c * f.side]
  }
  move(vx, vy, dt, plant) {
    this.t += dt
    const v = Math.hypot(vx, vy), { swing, stride } = this.gait, L = stride(this.speed)
    this.speed = mix(this.speed, v, 1 - Math.exp(-dt * 12))
    if (v > 0.05) this.heading = turn(this.heading, Math.atan2(vy, vx), 1 - Math.exp(-dt * 11))
    this.x += vx * dt; this.y += vy * dt; this.travel += v * dt
    this.phase = (this.phase + v * dt / L) % 1
    for (const f of this.feet) {
      if (v > 0.12) {
        const p = (this.phase + f.phase) % 1
        if (p < swing) {
          if (!f.air) { f.air = true; f.fx = f.x; f.fy = f.y; f.idle = false }
          const t = p / swing, [tx, ty] = this.rest(f, L * (swing * (1 - t) + (1 - swing) / 2)), e = t * t * (3 - 2 * t)
          f.x = mix(f.fx, tx, e); f.y = mix(f.fy, ty, e); f.z = Math.sin(t * Math.PI) * this.gait.lift(this.speed); f.dir = this.heading
        } else if (f.air) { f.air = false; f.z = 0; plant(f, this) }
      } else { // 止まったら、離れた足だけ踏み直す
        const [tx, ty] = this.rest(f), d = Math.hypot(tx - f.x, ty - f.y)
        if (f.air && !f.idle) { f.idle = true; f.it = 0; f.fx = f.x; f.fy = f.y }
        else if (!f.air && d > this.gait.slack && !this.feet.some(o => o.idle)) { f.air = f.idle = true; f.it = 0; f.fx = f.x; f.fy = f.y }
        if (f.idle) { f.it += dt / 0.2; const t = Math.min(1, f.it); f.x = mix(f.fx, tx, t); f.y = mix(f.fy, ty, t); f.z = Math.sin(t * Math.PI) * 0.05; f.dir = this.heading; if (t >= 1) { f.idle = f.air = false; f.z = 0; plant(f, this) } }
      }
    }
    this.bob = Math.sin(this.phase * TAU * 2) * 0.016 * smooth(0.2, 1.5, this.speed)
  }
  // 尾やマフラー: 一定の長さでつながった点を引っぱる
  tail(ax, ay, az, n, len, dt, lift, sway) {
    const c = this.chain; if (c.length !== n) { c.length = 0; for (let i = 0; i < n; i++) c.push([ax - Math.cos(this.heading) * len * i, ay - Math.sin(this.heading) * len * i, az]) }
    c[0] = [ax, ay, az]
    for (let i = 1; i < n; i++) {
      const p = c[i], q = c[i - 1], wind = sway * Math.sin(this.t * 5 - i * 0.7) * dt
      p[0] -= Math.cos(this.heading) * 0.5 * dt; p[1] += wind - Math.sin(this.heading) * 0.5 * dt; p[2] += (lift(i / (n - 1), az) - p[2]) * Math.min(1, dt * 7)
      const dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2], l = Math.hypot(dx, dy, dz) || 1e-3, k = len / l
      p[0] = q[0] + dx * k; p[1] = q[1] + dy * k; p[2] = q[2] + dz * k
    }
    return c
  }
  pt(x, y, z) { return [SIZE / 2 + (x - this.x) * S, BASE + ((y - this.y) * KY - z * KZ) * S] }
  rel(f, s, z) { const c = Math.cos(this.heading), n = Math.sin(this.heading); return [this.x + c * f - n * s, this.y + n * f + c * s, z] }
  sprite(tex) { const w = SIZE / S; return { x: this.x, y: this.y, z: this.sink || 0, foot: 1 - BASE / SIZE, w, h: w, uv: [0, 0, 1, 1], tex } }
}
function blob(g, [x, y], rx, ry, a, c, hi = 1.22, lo = 0.66) {
  const q = g.createRadialGradient(x - rx * 0.3, y - ry * 0.45, 0, x, y, Math.max(rx, ry) * 1.15)
  q.addColorStop(0, rgb(c, hi)); q.addColorStop(0.55, rgb(c)); q.addColorStop(1, rgb(c, lo)); g.fillStyle = q; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill()
}
// 太さの変わる毛並みの筒。暗い縁 → 地の色 → 明るい背の順に、同じ円の列を少しずつずらして重ねる
function plume(g, spine, tint) {
  for (const [k, q, up] of [[1, 0.70, 0], [0.88, 0.94, 0.09], [0.56, 1.12, 0.30], [0.26, 1.26, 0.46]]) spine.forEach(([x, y, r], i) => { g.fillStyle = rgb(tint(i / (spine.length - 1)), q); g.beginPath(); g.ellipse(x - r * up * 0.35, y - r * up, r * k, r * k, 0, 0, TAU); g.fill() })
}
function limb(g, pts, w, c) { g.lineCap = g.lineJoin = 'round'; for (const [k, q, o] of [[1, 0.62, 0], [0.66, 1, -0.08], [0.24, 1.28, -0.2]]) { g.strokeStyle = rgb(c, q); g.lineWidth = w * k; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0] + w * o, p[1] + w * o) : g.moveTo(p[0] + w * o, p[1] + w * o)); g.stroke() } }

const COAT = [44, 78, 142], SCARF = [206, 40, 34], LEATHER = [150, 92, 48], BOOT = [92, 58, 36], SKIN = [250, 214, 182], HAIR = [66, 42, 32]
export class Traveler extends Walker {
  constructor() {
    super([new Foot(0, -0.095, 0), new Foot(0.5, 0.095, 0)], { swing: 0.42, stride: v => 0.52 + 0.19 * Math.min(v, 4), lift: v => 0.09 + 0.035 * v, slack: 0.09, wind: 1 })
    this.wet = 0; this.dirt = 0
  }
  draw(dt) {
    const g = this.g, h = this.heading, fx = Math.cos(h), fy = Math.sin(h), run = smooth(1.8, 3.2, this.speed), sw = Math.sin(this.phase * TAU) * smooth(0.1, 1.2, this.speed)
    g.clearRect(0, 0, SIZE, SIZE)
    const up = this.bob, lean = 0.05 + run * 0.10, parts = [], push = (d, f) => parts.push([d, f])
    for (const f of this.feet) push(f.y - this.y - 0.03, () => {
      const hip = this.rel(0, f.side * 0.8, 0.44 + up), foot = [f.x, f.y, f.z + 0.09], knee = [(hip[0] + foot[0]) / 2 + fx * 0.07, (hip[1] + foot[1]) / 2 + fy * 0.07, (hip[2] + foot[2]) / 2 + 0.03]
      limb(g, [this.pt(...hip), this.pt(...knee), this.pt(...foot)], 0.105 * S, [58, 52, 58])
      const c = Math.cos(f.dir), s = Math.sin(f.dir), heel = this.pt(f.x - c * 0.06, f.y - s * 0.06, f.z + 0.055), toe = this.pt(f.x + c * 0.085, f.y + s * 0.085, f.z + 0.045)
      limb(g, [this.pt(f.x - c * 0.02, f.y - s * 0.02, f.z + 0.17), heel], 0.125 * S, BOOT); limb(g, [heel, toe], 0.125 * S, BOOT)
      const [ax, ay] = this.pt(f.x - c * 0.02, f.y - s * 0.02, f.z + 0.21); blob(g, [ax, ay], 0.075 * S, 0.034 * S, 0, [206, 186, 156])
    })
    const chest = this.rel(lean, 0, 0.80 + up), hem = this.rel(-lean * 0.4, 0, 0.36 + up * 0.6)
    push(0, () => { // 外套: 肩から裾へ広がる釣り鐘形
      const [tx, ty] = this.pt(...chest), [bx, by] = this.pt(...hem), w0 = 0.155 * S, w1 = (0.245 + 0.02 * Math.abs(sw)) * S, flare = sw * 0.03 * S
      const q = g.createLinearGradient(bx - w1, 0, bx + w1, 0); q.addColorStop(0, rgb(COAT, 0.86)); q.addColorStop(0.3, rgb(COAT, 1.2)); q.addColorStop(0.7, rgb(COAT, 0.9)); q.addColorStop(1, rgb(COAT, 0.56))
      g.fillStyle = q; g.beginPath(); g.moveTo(tx - w0, ty - 0.03 * S); g.bezierCurveTo(tx - w0 * 1.5, (ty + by) / 2, bx - w1, by - 0.09 * S, bx - w1 - flare, by); g.quadraticCurveTo(bx, by + 0.125 * S, bx + w1 - flare, by); g.bezierCurveTo(bx + w1, by - 0.09 * S, tx + w0 * 1.5, (ty + by) / 2, tx + w0, ty - 0.03 * S); g.closePath(); g.fill()
      g.save(); g.clip(); g.strokeStyle = rgb([232, 190, 96]); g.lineWidth = 0.022 * S; g.beginPath(); g.moveTo(bx - w1 - flare, by - 0.045 * S); g.quadraticCurveTo(bx, by + 0.08 * S, bx + w1 - flare, by - 0.045 * S); g.stroke()
      g.strokeStyle = rgb(COAT, 0.62, 0.7); g.lineWidth = 3; for (const s of [-0.62, -0.2, 0.3, 0.7]) { g.beginPath(); g.moveTo(tx + s * w0, ty + 0.1 * S); g.quadraticCurveTo(tx + s * w0 * 1.4, (ty + by) / 2, bx + s * w1 - flare, by + 0.1 * S); g.stroke() }
      if (fy > -0.25) { const bxx = tx + fx * w0 * 0.9; g.strokeStyle = rgb(COAT, 0.5); g.lineWidth = 3; g.beginPath(); g.moveTo(bxx, ty); g.lineTo(bx + fx * w1 * 0.8, by + 0.1 * S); g.stroke(); for (let i = 0; i < 3; i++) blob(g, [mix(bxx, bx + fx * w1 * 0.8, 0.2 + i * 0.24) + 6, mix(ty, by, 0.2 + i * 0.26)], 4.4, 4.4, 0, [236, 200, 110]) }
      g.restore()
    })
    for (const s of [-1, 1]) push(fx * s * 0.14 + 0.012, () => {
      const a = sw * s * (0.13 + 0.09 * run), sh = this.rel(lean, s * 0.165, 0.76 + up), el = this.rel(lean - a * 0.35 - 0.02, s * 0.225, 0.62 + up), ha = this.rel(lean + a + 0.05 * run, s * 0.21, 0.50 + up + Math.abs(a) * 0.4 + run * 0.09)
      limb(g, [this.pt(...sh), this.pt(...el), this.pt(...ha)], 0.10 * S, COAT); blob(g, this.pt(...ha), 0.052 * S, 0.05 * S, 0, SCARF)
    })
    const pack = this.rel(-0.175, 0, 0.66 + up)
    push(-fy * 0.175 + (fy < 0 ? 0.03 : -0.03), () => { // 背負い袋と毛布
      const [x, y] = this.pt(...pack), w = mix(0.155, 0.105, Math.abs(fx)) * S; g.save(); g.translate(x, y); const q = g.createLinearGradient(-w, 0, w, 0); q.addColorStop(0, rgb(LEATHER, 1.2)); q.addColorStop(1, rgb(LEATHER, 0.6)); g.fillStyle = q; g.beginPath(); g.roundRect(-w, -0.15 * S, w * 2, 0.27 * S, 13); g.fill()
      g.fillStyle = rgb(LEATHER, 0.82); g.beginPath(); g.roundRect(-w * 0.95, -0.155 * S, w * 1.9, 0.13 * S, 10); g.fill(); g.fillStyle = rgb([232, 196, 110]); g.fillRect(-4, -0.035 * S, 8, 10); g.restore()
      limb(g, [[x - w * 1.12, y - 0.185 * S], [x + w * 1.12, y - 0.185 * S]], 0.092 * S, [196, 176, 132]); for (const s of [-0.55, 0.55]) { g.strokeStyle = rgb(LEATHER, 0.6); g.lineWidth = 5; g.beginPath(); g.moveTo(x + s * w, y - 0.23 * S); g.lineTo(x + s * w, y - 0.14 * S); g.stroke() }
    })
    const neck = this.rel(lean - 0.05, 0.05, 0.90 + up), c = this.tail(...neck, 6, 0.085, dt, (t, z) => z - t * mix(0.34, 0.06, smooth(0.6, 2.8, this.speed)), 0.5)
    push((c[4][1] - this.y) * 0.5 + (fy < 0 ? 0.05 : -0.05), () => { const pts = c.map(p => this.pt(...p)); limb(g, pts, 0.082 * S, SCARF); const e = pts[5], d = pts[4], a = Math.atan2(e[1] - d[1], e[0] - d[0]); g.strokeStyle = rgb([244, 170, 130]); g.lineWidth = 2.6; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(e[0] - Math.sin(a) * i * 3.6, e[1] + Math.cos(a) * i * 3.6); g.lineTo(e[0] - Math.sin(a) * i * 4 + Math.cos(a) * 14, e[1] + Math.cos(a) * i * 4 + Math.sin(a) * 14); g.stroke() } })
    parts.sort((a, b) => a[0] - b[0]).forEach(p => p[1]())
    // 襟巻きと頭
    const [nx, ny] = this.pt(...this.rel(lean, 0, 0.885 + up)); blob(g, [nx, ny], 0.165 * S, 0.075 * S, 0, SCARF)
    const [hx, hy] = this.pt(...this.rel(lean + 0.03 + run * 0.03, 0, 1.135 + up)), R = 0.212 * S
    const [px, py] = [hx - fx * R * 0.95, hy - fy * R * 0.35 - R * 0.52]; g.fillStyle = rgb(COAT, 0.8); g.beginPath(); g.moveTo(hx - R * 0.6, hy - R * 0.72); g.quadraticCurveTo(px, py - R * 0.45, px - fx * R * 0.3, py + R * 0.12); g.quadraticCurveTo(px, py + R * 0.4, hx, hy + R * 0.2); g.fill()
    blob(g, [hx, hy], R, R * 0.98, 0, COAT)
    const front = clamp(fy * 0.9 + 0.55), cxx = hx + fx * R * 0.46, cy = hy + Math.max(-0.1, fy) * R * 0.20 + R * 0.10
    if (front > 0.02) {
      g.save(); g.beginPath(); g.ellipse(hx, hy, R * 0.985, R * 0.965, 0, 0, TAU); g.clip()
      const fw = R * mix(0.30, 0.76, front) , fh = R * 0.70
      g.fillStyle = rgb([232, 190, 96]); g.beginPath(); g.ellipse(cxx, cy, fw + 6, fh + 6, 0, 0, TAU); g.fill(); g.fillStyle = rgb(COAT, 0.42); g.beginPath(); g.ellipse(cxx, cy, fw + 1, fh + 1, 0, 0, TAU); g.fill()
      g.beginPath(); g.ellipse(cxx, cy, fw, fh, 0, 0, TAU); g.clip(); blob(g, [cxx + fx * 4, cy + R * 0.10], fw * 1.02, fh * 0.96, 0, SKIN, 1.06, 0.82)
      for (const s of [-1, 1]) { // 目は球の上に置く。横を向くと片方が隠れる
        const a = h + s * 0.44, ex = Math.cos(a), ey = Math.sin(a); if (ey < -0.30) continue
        const x = hx + ex * R * 0.80, y = hy + ey * R * 0.12 + R * 0.20, wx = 5.6 * clamp(ey + 0.62, 0.35, 1), shut = this.t % 3.7 < 0.11
        g.fillStyle = 'rgba(238,120,96,.42)'; g.beginPath(); g.ellipse(x + s * 0 + ex * 3, y + 12.5, wx * 1.25, 4.4, 0, 0, TAU); g.fill()
        g.fillStyle = '#2a1a1c'; g.beginPath(); g.ellipse(x, y, wx, shut ? 1.4 : 8, 0, 0, TAU); g.fill(); if (!shut) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x - 1.6, y - 3, 2.1, 0, TAU); g.fill() }
      }
      if (fy > -0.1) { g.strokeStyle = '#9c4a3c'; g.lineWidth = 2.2; g.lineCap = 'round'; g.beginPath(); g.arc(hx + fx * R * 0.82, hy + fy * R * 0.12 + R * 0.40, 4, 0.25, Math.PI - 0.25); g.stroke() }
      g.fillStyle = rgb(HAIR); g.beginPath(); g.ellipse(cxx - fx * 5, cy - fh * 0.78, fw * 1.1, fh * 0.44, 0, 0, TAU); g.fill(); for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(cxx + i * fw * 0.36 - 8, cy - fh * 0.55); g.lineTo(cxx + i * fw * 0.36 + fx * 5, cy - fh * (0.16 - Math.abs(i) * 0.06)); g.lineTo(cxx + i * fw * 0.36 + 9, cy - fh * 0.55); g.fill() }
      g.restore()
    } else { g.strokeStyle = rgb(COAT, 0.6); g.lineWidth = 3; g.beginPath(); g.moveTo(hx, hy - R * 0.9); g.quadraticCurveTo(hx + 4, hy, hx, hy + R * 0.86); g.stroke() }
  }
}

const FUR = [226, 112, 34], WHITE = [250, 240, 224], SOCK = [58, 36, 32]
export class Fox extends Walker {
  constructor() {
    super([new Foot(0, -0.066, 0.18), new Foot(0.5, 0.066, 0.18), new Foot(0.56, -0.062, -0.18), new Foot(0.06, 0.062, -0.18)], { swing: 0.5, stride: v => 0.55 + 0.20 * Math.min(v, 5), lift: v => 0.05 + 0.02 * v, slack: 0.10, wind: 0.3 })
    this.sit = 0; this.look = null
  }
  draw(dt) {
    const g = this.g, h = this.heading, fx = Math.cos(h), fy = Math.sin(h), s = this.sit, up = this.bob * 1.3; g.clearRect(0, 0, SIZE, SIZE)
    const chest = this.rel(mix(0.17, 0.10, s), 0, mix(0.41, 0.43, s) + up), hip = this.rel(mix(-0.19, -0.13, s), 0, mix(0.39, 0.17, s) - up), neck = this.rel(mix(0.27, 0.14, s), 0, mix(0.52, 0.58, s) + up)
    const L = this.look == null ? h : this.look, lx = Math.cos(L), ly = Math.sin(L), head = [neck[0] + fx * mix(0.09, 0.02, s), neck[1] + fy * mix(0.09, 0.02, s), neck[2] + 0.10]
    const parts = [], push = (d, f) => parts.push([d, f])
    this.feet.forEach((f, i) => push(f.y - this.y - 0.02, () => {
      const front = i < 2, a = front ? chest : hip, r = this.rel(0, f.side, 0), top = [a[0] + (r[0] - this.x), a[1] + (r[1] - this.y), a[2] - 0.06]; if (!front && s > 0.6) { blob(g, this.pt(top[0] + fx * 0.09, top[1] + fy * 0.09, 0.10), 0.10 * S, 0.095 * S, 0, FUR, 1.1); limb(g, [this.pt(top[0] + fx * 0.1, top[1] + fy * 0.1, 0.03), this.pt(top[0] + fx * 0.2, top[1] + fy * 0.2, 0.03)], 0.05 * S, SOCK); return }
      const foot = [f.x, f.y, f.z + 0.03], k = front ? 0.03 : -0.06, knee = [mix(top[0], foot[0], 0.5) - fx * k, mix(top[1], foot[1], 0.5) - fy * k, mix(top[2], foot[2], 0.5)]
      limb(g, [this.pt(...top), this.pt(...knee)], 0.092 * S, FUR); limb(g, [this.pt(...knee), this.pt(...foot)], 0.058 * S, SOCK); blob(g, this.pt(f.x + Math.cos(f.dir) * 0.02, f.y + Math.sin(f.dir) * 0.02, f.z + 0.025), 0.036 * S, 0.026 * S, 0, SOCK)
    }))
    push(0, () => { const sp = []; for (let i = 0; i <= 44; i++) { const t = i / 44, r = mix(0.128, 0.142, t) * (1 - 0.24 * Math.sin(clamp(t * 1.15) * Math.PI) * (1 - s)), q = [0, 1, 2].map(k => mix(hip[k], chest[k], t)); q[2] += Math.sin(t * Math.PI) * 0.02; sp.push([...this.pt(...q), r * S]) } plume(g, sp, () => FUR) })
    const cy = (chest[1] + neck[1]) / 2 - this.y
    push(cy, () => { const sp = []; for (let i = 0; i <= 20; i++) { const t = i / 20; sp.push([...this.pt(...[0, 1, 2].map(k => mix(chest[k], neck[k], t))), mix(0.128, 0.092, t) * S]) } plume(g, sp, () => FUR); if (fy > -0.35) for (let i = 0; i < 6; i++) { const t = i / 5; blob(g, this.pt(mix(chest[0], neck[0], t) + fx * 0.075, mix(chest[1], neck[1], t) + fy * 0.075, mix(chest[2] - 0.03, neck[2], t)), 0.064 * S * clamp(fy + 0.75, 0.3, 1), 0.07 * S, 0, WHITE, 1.02, 0.86) } })
    const root = [hip[0] - fx * 0.10, hip[1] - fy * 0.10, hip[2] + 0.03]
    const c = this.tail(...root, 9, 0.068, dt, (t, z) => s > 0.5 ? 0.09 : z + 0.02 + Math.sin(t * 3) * 0.05 * smooth(0, 2, this.speed) - t * 0.10 * (1 - smooth(0, 2, this.speed)), s > 0.5 ? 0.1 : 0.55)
    push(c[4][1] - this.y, () => { const sp = []; for (let i = 0; i <= 64; i++) { const v = i / 64, t = v * 8, k = Math.min(7, Math.floor(t)), u = t - k, r = 0.034 + 0.084 * Math.sin(Math.pow(v, 0.82) * 2.72); sp.push([...this.pt(...[0, 1, 2].map(m => mix(c[k][m], c[k + 1][m], u))), r * S]) } plume(g, sp, v => v > 0.70 ? WHITE : FUR) })
    push(head[1] - this.y + 0.04 + s * 0.05, () => {
      const [x, y] = this.pt(...head), R = 0.112 * S, ear = e => { const a = L + e * 1.12, ox = Math.cos(a), oy = Math.sin(a), bx = x + ox * R * 0.66, by = y + oy * R * 0.3 - R * 0.56; for (const [k, col] of [[1, FUR], [0.62, [66, 40, 36]]]) { g.fillStyle = rgb(col, k === 1 ? 0.92 : 1); g.beginPath(); g.moveTo(bx - R * 0.36 * k, by + R * 0.22); g.quadraticCurveTo(bx - R * 0.16 * k + ox * 3, by - R * 0.62 * k, bx + ox * R * 0.22, by - R * 0.96 * k); g.quadraticCurveTo(bx + R * 0.24 * k + ox * 3, by - R * 0.4 * k, bx + R * 0.36 * k, by + R * 0.22); g.fill(); if (ly < -0.2) break } }
      const muz = () => { const mx = x + lx * R * 1.02, my = y + ly * R * 0.52 + R * 0.30; blob(g, [mix(x, mx, 0.55), mix(y + R * 0.2, my, 0.55)], R * 0.62, R * 0.46, 0, WHITE, 1.02, 0.88); limb(g, [[mix(x, mx, 0.4), mix(y, my, 0.55)], [mx, my]], R * 0.52, FUR); blob(g, [mix(x, mx, 0.86), my + R * 0.13], R * 0.27, R * 0.18, 0, WHITE); g.fillStyle = '#241818'; g.beginPath(); g.ellipse(mx + lx * R * 0.2, my - R * 0.03, R * 0.155, R * 0.125, 0, 0, TAU); g.fill() }
      if (ly < -0.25) muz(); ear(lx > 0 ? -1 : 1); ear(lx > 0 ? 1 : -1)
      blob(g, [x, y], R * 1.02, R * 0.94, 0, FUR, 1.2, 0.82)
      if (ly > -0.45) for (const e of [-1, 1]) { const a = L + e * 0.95, oy = Math.sin(a); if (oy < -0.25) continue; blob(g, [x + Math.cos(a) * R * 0.72, y + oy * R * 0.2 + R * 0.36], R * 0.36 * clamp(oy + 0.7, 0.4, 1), R * 0.34, 0, WHITE, 1.02, 0.9) }
      if (ly >= -0.25) muz()
      for (const e of [-1, 1]) { const a = L + e * 0.58, oy = Math.sin(a); if (oy < -0.2) continue; const X = x + Math.cos(a) * R * 0.74, Y = y + oy * R * 0.16 - R * 0.02; g.fillStyle = '#2a1712'; g.beginPath(); g.ellipse(X, Y, 3.1 * clamp(oy + 0.7, 0.5, 1), this.t % 4.3 < 0.12 ? 1 : 4.3, 0, 0, TAU); g.fill(); g.fillStyle = '#ffe9b0'; g.beginPath(); g.arc(X - 0.9, Y - 1.5, 1.2, 0, TAU); g.fill() }
    })
    parts.sort((a, b) => a[0] - b[0]).forEach(p => p[1]())
  }
}
