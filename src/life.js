// 落ち葉と粒。どちらも CPU で動かし、まとめて GPU へ送る
import { Instances } from './gl.js'
import { GROUNDS, H, SEA, KY, rng, mix, clamp } from './world.js'

/** 落ち葉。寝ている葉は地面の一部として描かれ、蹴られた葉だけが宙を舞う */
export class Leaves {
  constructor(gl, map, mobile) {
    const r = rng(404), n = mobile ? 4200 : 11000, d = this.d = []; this.r = Math.random; this.map = map
    const x0 = GROUNDS[1].x, x1 = GROUNDS[2].x
    for (let i = 0; i < n; i++) {
      const u = i / n; let x, y
      if (u < 0.86) { x = mix(x0 - 0.6, x1 + 0.4, r()) + (r() + r() + r() - 1.5) * 2.4; y = r() * H } else if (u < 0.93) { x = mix(GROUNDS[5].x, GROUNDS[6].x + 1, r()); y = r() * H } else { x = mix(x1, GROUNDS[4].x, r()); y = r() * H }
      const s = map.coord(x, y); if (s < 0.25 || (s > 3.6 && s < 4.6)) { i--; continue }
      const t = r(), type = t < 0.46 ? 0 : t < 0.66 ? 1 : 2
      d.push({ x, y, z: 0, rot: r() * 6.28, size: mix(0.036, 0.066, r()), tone: r(), type, age: r() * r(), vx: 0, vy: 0, vz: 0, spin: 0, tilt: 0 })
    }
    this.inst = new Instances(gl, [4, 4], n); this.count = n; this.air = new Set(); this.dirty = true
    // 近くの葉をすぐ引けるよう、50cm のマスで分けておく
    this.grid = new Map(); d.forEach((_, i) => this.link(i))
  }
  key(x, y) { return Math.floor(x * 2) * 64 + Math.floor(y * 2) }
  link(i) { const k = this.key(this.d[i].x, this.d[i].y); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(i) }
  unlink(i) { const a = this.grid.get(this.key(this.d[i].x, this.d[i].y)), k = a ? a.indexOf(i) : -1; if (k >= 0) a.splice(k, 1) }
  kick(x, y, rad, power, dx, dy) {
    const near = []
    for (let a = Math.floor((x - rad) * 2); a <= Math.floor((x + rad) * 2); a++) for (let b = Math.floor((y - rad) * 2); b <= Math.floor((y + rad) * 2); b++) near.push(...(this.grid.get(a * 64 + b) || []))
    for (const i of near) {
      const l = this.d[i], ex = l.x - x, ey = l.y - y, q = Math.hypot(ex, ey); if (q > rad || this.r() > 0.75) continue
      this.unlink(i); this.air.add(i); const k = power * (1 - q / rad * 0.6) * (0.5 + this.r()), m = q || 1
      l.vx = ex / m * k * 0.7 + dx * k * 0.5 + (this.r() - 0.5) * 0.4; l.vy = ey / m * k * 0.7 + dy * k * 0.5 + (this.r() - 0.5) * 0.4; l.vz = k * (0.7 + this.r() * 0.9); l.z = 0.02; l.spin = (this.r() - 0.5) * 14; l.tilt = this.r() * 6; this.dirty = true
    }
    return near.length
  }
  // 枝から散る葉: 画面の外で寝ている葉を 1 枚借りてくる
  fall(x, y) { const i = Math.floor(this.r() * this.count), l = this.d[i]; if (Math.abs(l.x - x) < 7 || this.air.has(i)) return; this.unlink(i); Object.assign(l, { x, y, z: 3.4 + this.r() * 1.4, vx: 0, vy: 0, vz: 0, spin: (this.r() - 0.5) * 5, age: 0, tilt: this.r() * 6 }); this.air.add(i); this.dirty = true }
  update(dt, t) {
    for (const i of this.air) {
      const l = this.d[i]; l.vz -= 5.2 * dt; const drag = Math.exp(-dt * 3.4); l.vz = Math.max(l.vz * Math.exp(-dt * 1.6), -0.95); l.vx = l.vx * drag + Math.sin(t * 2.1 + i) * 1.1 * dt + 0.25 * dt; l.vy = l.vy * drag + Math.cos(t * 1.7 + i * 2) * 0.8 * dt
      l.x += l.vx * dt; l.y = clamp(l.y + l.vy * dt, 0.05, H - 0.05); l.z += l.vz * dt; l.rot += l.spin * dt; l.tilt += dt * 5
      if (l.z <= 0) { l.z = 0; this.air.delete(i); this.link(i); this.dirty = true }
    }
    if (!this.dirty) return
    const a = this.inst.data; let o = 0
    for (const l of this.d) { a[o] = l.x; a[o + 1] = l.y; a[o + 2] = l.z; a[o + 3] = l.rot; a[o + 4] = l.size; a[o + 5] = l.tone; a[o + 6] = l.type; a[o + 7] = l.age; o += 8 }
    this.inst.upload(this.count); this.dirty = this.air.size > 0
  }
}

export class Dust {
  constructor(gl, map, mobile) {
    this.max = 1800; this.inst = new Instances(gl, [4, 4, 4], this.max); this.p = []; this.map = map; this.count = 0; this.r = Math.random
    this.amb = Array.from({ length: mobile ? 260 : 620 }, () => ({ x: -99, y: 0, z: 0, s: Math.random(), k: 0 }))
  }
  add(o) { if (this.p.length < 900) this.p.push({ z: 0, vx: 0, vy: 0, vz: 0, g: 9, drag: 0.6, life: 0.7, t: 0, size: 0.02, c: [1, 1, 1], a: 1, stretch: 0.01, ...o }) }
  // 踏んだときに飛び散るもの
  burst(ground, x, y, dx, dy, k, water) {
    const r = this.r, n = Math.round((water ? 16 : [14, 3, 5, 9, 14, 2, 12][ground]) * k), c = water ? [0.85, 0.95, 1] : [[1, 1, 1.05], [0.10, 0.06, 0.035], [0.16, 0.26, 0.04], [0.09, 0.055, 0.033], [0.85, 0.95, 1], [0.35, 0.33, 0.3], [0.85, 0.66, 0.42]][ground]
    for (let i = 0; i < n; i++) { const a = r() * 6.283, v = (0.25 + r() * 0.85) * (water ? 1.1 : 0.8) * k; this.add({ x: x + Math.cos(a) * 0.07, y: y + Math.sin(a) * 0.07, vx: Math.cos(a) * v + dx * 0.5 * k, vy: Math.sin(a) * v + dy * 0.5 * k, vz: (0.6 + r() * 1.5) * (water ? 1.15 : 0.85) * k, size: (water ? 0.009 : 0.012) + r() * 0.013, c, a: water ? 0.75 : ground === 0 ? 0.9 : 1, life: 0.45 + r() * 0.4, stretch: water ? 0.018 : 0.004 }) }
    if (!water && (ground === 0 || ground === 6)) for (let i = 0; i < 4 * k; i++) this.add({ x, y, z: 0.03, vx: (r() - 0.5) * 0.7, vy: (r() - 0.5) * 0.5, vz: 0.25, g: 0.2, drag: 2.5, size: 0.07 + r() * 0.08, c, a: 0.13, life: 0.9 + r() * 0.6, stretch: 0, grow: 0.12 })
  }
  update(dt, cam, t, air, flying, leaves) {
    const d = this.inst.data; let o = 0, r = this.r
    const put = (x, y, z, s, c, a, vx, vy, kind) => { if (o >= this.max * 12) return; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = s; d[o + 4] = c[0]; d[o + 5] = c[1]; d[o + 6] = c[2]; d[o + 7] = a; d[o + 8] = vx; d[o + 9] = vy; d[o + 10] = kind; o += 12 }
    if (flying) for (const i of leaves.air) { const l = leaves.d[i]; if (Math.abs(l.x - cam.x) < cam.vw) put(l.x, l.y, l.z, l.size, [l.type === 1 ? 0.64 + l.tone * 0.22 : l.tone, 0, 0], 1, l.rot, l.tilt, 1 + l.type) }
    for (let i = this.p.length - 1; i >= 0; i--) {
      const p = this.p[i]; p.t += dt; if (p.t > p.life || (p.z < 0 && p.t > 0.05)) { this.p[i] = this.p[this.p.length - 1]; this.p.pop(); continue }
      p.vz -= p.g * dt; const k = Math.exp(-dt * p.drag); p.vx *= k; p.vy *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const f = 1 - p.t / p.life
      put(p.x, p.y, Math.max(0, p.z), p.size + (p.grow || 0) * (1 - f), p.c, p.a * Math.min(1, f * 2.2), p.vx * p.stretch, (p.vy * 0.74 - p.vz * 0.67) * p.stretch, 0)
    }
    // 空気: 場所の地面に合わせて雪・雨・光の粒・砂けむりになる
    const hw = cam.vw * 0.62, hh = cam.vh / KY * 0.62
    for (const q of this.amb) {
      if (Math.abs(q.x - cam.x) > hw || Math.abs(q.y - cam.y) > hh + 2 || q.z < 0 || q.z > 4.4) { const fresh = q.x === -99 || Math.abs(q.x - cam.x) > hw * 1.5; q.x = cam.x + (r() * 2 - 1) * hw; q.y = cam.y + (r() * 2 - 1) * (hh + 1); const s = this.map.coord(q.x, q.y); q.k = Math.round(s); q.z = q.k === 6 ? r() * 0.4 : fresh ? r() * 4 : q.k === 2 ? r() * 2.4 : 4.2; q.v = r() }
      const w = Math.sin(t * 0.9 + q.s * 40)
      if (q.k === 0) { const vz = -0.55 - q.v * 0.5, vx = 0.28 + w * 0.25; q.x += vx * dt; q.z += vz * dt; put(q.x, q.y, q.z, 0.011 + q.s * q.s * 0.022, [1.05, 1.08, 1.15], 0.85, 0, 0, 0) }
      else if (q.k === 1) { q.z -= dt * 0.1; q.x += w * 0.1 * dt; if (q.s < 0.3) put(q.x, q.y, q.z, 0.008 + q.v * 0.007, [1.3, 1, 0.5], -0.35 * (0.5 + 0.5 * w), 0, 0, 0) }
      else if (q.k === 2) { q.z += w * 0.08 * dt; q.x += Math.cos(t * 0.5 + q.s * 30) * 0.12 * dt; q.y += w * 0.05 * dt; if (q.s < 0.45) put(q.x, q.y, q.z, 0.009 + q.v * 0.012, [1.1, 1.5, 0.35], -Math.max(0, Math.sin(t * 1.4 + q.s * 90)) * 0.9, 0, 0, 0) }
      else if (q.k === 3) { q.z -= dt * 7.5; if (q.z <= 0.05 && q.z > -0.2 && q.s < 0.3) this.add({ x: q.x, y: q.y, vz: 0.7, vx: (r() - 0.5) * 0.5, size: 0.007, c: [0.9, 1, 1.1], a: 0.4, life: 0.25 }); put(q.x, q.y, Math.max(0, q.z), 0.0042, [0.85, 0.95, 1.1], 0.30, 0.004, 0.13 + q.s * 0.07, 0) }
      else if (q.k === 6 && q.x < SEA - 1) { const v = 1.5 + q.v * 1.6; q.x += v * dt; q.z = 0.03 + q.s * 0.2 + w * 0.03; if (q.x > cam.x + hw) q.x -= hw * 2; put(q.x, q.y, q.z, 0.006 + q.s * 0.010, [1.0, 0.76, 0.5], 0.30 * (0.5 + 0.5 * w), 0.05 + q.s * 0.08, 0.004, 0) }
    }
    this.count = o / 12; this.inst.upload(this.count)
  }
}
