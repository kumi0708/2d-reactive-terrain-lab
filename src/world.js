// 地面の決めごと。CPU と GPU はどちらもこのファイルの数字を読む。
export const W = 76.8, H = 19.2          // 世界の大きさ(m)
export const KY = 0.74, KZ = 0.67        // 斜め見下ろし: 画面の縦 = 奥行き×KY − 高さ×KZ
export const CELL = 0.1                  // CPU 側の地図の 1 マス(m)
export const GW = Math.round(W / CELL), GH = Math.round(H / CELL)

export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v
export const mix = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }

// 種つきの乱数。同じ種なら必ず同じ世界になる
export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export function hash2(x, y, s = 0) {
  let h = Math.imul(x | 0, 1597334677) ^ Math.imul(y | 0, 3812015801 | 0) ^ Math.imul(s | 0, 2654435769 | 0)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}
export function noise(x, y, s = 0) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j
  const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g)
  return mix(mix(hash2(i, j, s), hash2(i + 1, j, s), u), mix(hash2(i, j + 1, s), hash2(i + 1, j + 1, s), u), v)
}
export const fbm = (x, y, s = 0, n = 4) => {
  let v = 0, a = 0.5, t = 0
  for (let i = 0; i < n; i++) { v += a * noise(x, y, s + i); t += a; a *= 0.5; x = x * 2.03 + 7.1; y = y * 2.03 + 3.7 }
  return v / t
}

/**
 * 7 つの地面。長さは m、時間は秒。
 * depth  人の重さで沈む深さ      rim    押しのけた分がふちに盛り上がる割合
 * repose 崩れずに立っていられる傾き(tan)   slump 崩れる速さ
 * fill   上から積もって埋まる速さ(m/s)     tau   もとに戻る時定数(0 = 戻らない)
 * dry    ぬれが引く時定数        drag   新しい地面を歩く速さ     packed 踏み固めた後の速さ
 */
export const GROUNDS = [
  { id: 'snow',    x: 0,    depth: 0.115, rim: 0.30, repose: 2.4, slump: 0.10, fill: 0.0018, tau: 0,   dry: 8,  drag: 0.66, packed: 1.0,  life: 64 },
  { id: 'leaves',  x: 13.4, depth: 0.046, rim: 0.34, repose: 1.4, slump: 0.02, fill: 0,      tau: 0,   dry: 12, drag: 0.92, packed: 1.0,  life: Infinity },
  { id: 'moss',    x: 24.4, depth: 0.050, rim: 0.05, repose: 6.0, slump: 0.00, fill: 0,      tau: 13,  dry: 20, drag: 0.95, packed: 0.95, life: 32 },
  { id: 'mud',     x: 34.2, depth: 0.082, rim: 0.46, repose: 1.2, slump: 0.05, fill: 0,      tau: 0,   dry: 90, drag: 0.60, packed: 0.68, life: Infinity },
  { id: 'shallow', x: 44.2, depth: 0.040, rim: 0.30, repose: 0.8, slump: 0.20, fill: 0,      tau: 1.6, dry: 99, drag: 0.72, packed: 0.72, life: 4 },
  { id: 'stone',   x: 53.2, depth: 0.000, rim: 0.00, repose: 9.0, slump: 0.00, fill: 0,      tau: 1,   dry: 11, drag: 1.0,  packed: 1.0,  life: 26 },
  { id: 'sand',    x: 63.0, depth: 0.066, rim: 0.55, repose: 0.62, slump: 0.24, fill: 0,     tau: 26,  dry: 9,  drag: 0.80, packed: 0.88, life: 48 }
]
export const N = GROUNDS.length
export const SEA = 71.2                  // 波打ち際の中心

// 地面の並びを 0〜6 の連続した数で表す。境目だけ小数になり、隣どうしが混ざる
export function groundCoord(x, y) {
  const wx = x + (fbm(x * 0.22, y * 0.22, 11) - 0.5) * 5 + (noise(x * 1.3, y * 1.3, 17) - 0.5) * 0.9
  let s = 0
  for (let i = 1; i < N; i++) s += smooth(-0.55, 0.55, wx - GROUNDS[i].x)
  return s
}

// 1 マスごとに [地面の番号, 水位, 大きな起伏, 色むら] を持つ地図
export function buildMap() {
  const data = new Float32Array(GW * GH * 4)
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL, k = (j * GW + i) * 4
    const s = groundCoord(x, y)
    const mud = clamp(1 - Math.abs(s - 3)), shallow = clamp(1 - Math.abs(s - 4)), sand = clamp(s - 5)
    // 水位: 正なら最初から水の中、負なら「あと何 m 沈めば水が出るか」
    let table = -0.6
    const pool = fbm(x * 0.55, y * 0.75, 31, 3)
    if (mud > 0) table = mix(table, -0.048 + smooth(0.56, 0.72, pool) * 0.085, smooth(0.2, 0.8, mud))
    if (shallow > 0) {
      const bar = fbm(x * 0.35, y * 0.28, 41, 3)
      table = Math.max(table, mix(-0.05, 0.05 + 0.24 * smooth(0.72, 0.34, bar), smooth(0.05, 0.75, shallow)))
    }
    if (sand > 0) table = Math.max(table, (x + (fbm(y * 0.3, 2.5, 51, 2) - 0.5) * 2.4 - SEA) * 0.075)
    data[k] = s
    data[k + 1] = table
    data[k + 2] = (fbm(x * 0.28, y * 0.28, 61) - 0.5) * 0.9 * (1 - 0.75 * shallow) * (1 - 0.8 * clamp(1 - Math.abs(s - 5)))
    data[k + 3] = fbm(x * 0.6, y * 0.6, 71, 4)
  }
  const at = (x, y, c) => data[(clamp(Math.floor(y / CELL), 0, GH - 1) * GW + clamp(Math.floor(x / CELL), 0, GW - 1)) * 4 + c]
  return {
    data, w: GW, h: GH,
    coord: (x, y) => at(x, y, 0),
    ground: (x, y) => Math.round(at(x, y, 0)),
    water: (x, y) => at(x, y, 1),
    tint: (x, y) => at(x, y, 3)
  }
}

// 隣り合う 2 つの地面の性質を混ぜて返す
export function blend(s, key) {
  const i = clamp(Math.floor(s), 0, N - 1), j = Math.min(i + 1, N - 1)
  return mix(GROUNDS[i][key], GROUNDS[j][key], s - i)
}

/** t 秒前の跡がどれだけ読めるか(1 = くっきり、0 = 消えた) */
export function remains(ground, age) {
  const { life } = GROUNDS[ground]
  return life === Infinity ? 1 : clamp(1 - age / life)
}

// 波打ち際の上下(m)。GPU 側の swash() と同じ式
export function swash(y, t) {
  const a = Math.sin(t * 0.62 + y * 0.21), b = Math.sin(t * 0.37 - y * 0.34 + 1.7)
  return 0.052 * a + 0.034 * b - 0.012
}
export const SWASH_GLSL = `float swash(float y,float t){return .052*sin(t*.62+y*.21)+.034*sin(t*.37-y*.34+1.7)-.012;}`

// キツネの通り道。右へ進みながら上下に大きく蛇行する
export function buildRoute(seed) {
  const r = rng(seed), pts = [[7.2, 9.4]]
  let up = r() < 0.5
  for (let x = 10.2; x < SEA - 3; x += 2.9 + r() * 1.3) {
    pts.push([x, up ? mix(3.6, 7.4, r()) : mix(11.0, 15.2, r())])
    if (r() < 0.72) up = !up
  }
  pts.push([SEA - 1.5, 9.8])
  // Catmull–Rom で滑らかにつなぎ、10cm おきの点にする
  const line = []
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)]
    const n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 0.1)
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t
      line.push([0, 1].map(q => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3)))
    }
  }
  line.push(pts[pts.length - 1])
  return line
}

// 木や岩の置き場所。通り道はあける
export function buildProps(map, route, seed) {
  const r = rng(seed ^ 0x51ed), out = []
  const clear = (x, y, d) => {
    for (let i = 0; i < route.length; i += 4) if (Math.hypot(route[i][0] - x, route[i][1] - y) < d) return false
    return Math.hypot(x - 7, y - 9) > 3.2 + d * 0.3
  }
  const put = (kind, x, y, radius = 0, scale = 1, extra) => out.push({ kind, x, y, r: radius * scale, scale, flip: r() < 0.5, v: r(), ...extra })
  const kinds = [
    [['pine', 0.32, 1.35, 9], ['snowrock', 0.42, 0.9, 5], ['nanten', 0.25, 0.8, 6], ['stump', 0.25, 0.7, 2]],
    [['maple', 0.26, 1.3, 9], ['ginkgo', 0.26, 1.3, 4], ['rock', 0.4, 0.9, 4], ['mushroom', 0, 0.5, 9], ['stump', 0.25, 0.7, 3]],
    [['cedar', 0.42, 1.4, 9], ['mossrock', 0.5, 1.0, 10], ['fern', 0, 0.6, 26], ['mushroom', 0, 0.5, 6]],
    [['deadtree', 0.2, 1.1, 4], ['rock', 0.4, 0.9, 5], ['stump', 0.25, 0.7, 4], ['fern', 0, 0.6, 5]],
    [['rock', 0.42, 0.9, 10], ['mossrock', 0.45, 1.0, 5]],
    [['lantern', 0.24, 0.9, 7], ['jizo', 0.2, 0.7, 5], ['maple', 0.26, 1.3, 3], ['mossrock', 0.45, 1.0, 3]],
    [['driftwood', 0.35, 1.2, 3], ['rock', 0.42, 0.9, 5], ['blackpine', 0.28, 1.3, 3]]
  ]
  const free = (x, y, d) => out.every(p => Math.hypot(p.x - x, p.y - y) > d)
  kinds.forEach((list, g) => {
    const x0 = GROUNDS[g].x, x1 = g < N - 1 ? GROUNDS[g + 1].x : SEA - 1.6
    for (const [kind, radius, gap, count] of list) {
      for (let c = 0, tries = 0; c < count && tries < 400; tries++) {
        const x = mix(x0 + 0.4, x1 - 0.4, r()), y = mix(1.2, H - 0.7, r()), scale = mix(0.82, 1.2, r())
        if (map.ground(x, y) !== g || !clear(x, y, gap) || !free(x, y, radius ? gap * 1.15 : 0.5)) continue
        if (map.water(x, y) > 0.02 && !/rock/.test(kind)) continue
        put(kind, x, y, radius, scale); c++
      }
    }
  })
  // 上の端は木立で閉じる
  const wall = ['pine', 'maple', 'cedar', 'deadtree', 'mossrock', 'blackpine', 'blackpine']
  for (let x = 0.6; x < SEA - 2; x += mix(1.1, 1.9, r())) {
    const g = map.ground(x, 0.7)
    if (g !== 4) put(wall[g], x, mix(0.35, 0.95, r()), 0.35, mix(0.9, 1.25, r()))
  }
  // 鳥居は石畳の通り道をまたぐ
  const gate = route.find(p => p[0] > GROUNDS[5].x + 4.6)
  if (gate) {
    const near = out.filter(p => Math.hypot(p.x - gate[0], p.y - gate[1]) < 2.4)
    for (const p of near) out.splice(out.indexOf(p), 1)
    put('torii', gate[0], gate[1] - 0.1, 0, 1, { flip: false, posts: 1.32 })
  }
  return out
}

/** 踏まれた記録。10cm のマスに「どれだけ踏み固めたか」を持ち、歩く速さに使う */
export const READABLE = 0.25             // これより薄い跡は「読めない」とみなす
export class Memory {
  constructor(map) { this.map = map; this.pack = new Float32Array(GW * GH); this.stamp = new Float32Array(GW * GH); this.steps = [] }
  press(x, y, radius, amount, t) {
    const a = Math.floor((x - radius) / CELL), b = Math.floor((x + radius) / CELL)
    const c = Math.floor((y - radius) / CELL), d = Math.floor((y + radius) / CELL)
    for (let j = Math.max(0, c); j <= Math.min(GH - 1, d); j++) for (let i = Math.max(0, a); i <= Math.min(GW - 1, b); i++) {
      const k = j * GW + i
      this.pack[k] = Math.max(this.packed(k, t), amount); this.stamp[k] = t
    }
  }
  packed(k, t) { return this.pack[k] && this.pack[k] * remains(Math.round(this.map.data[k * 4]), t - this.stamp[k]) }
  speedAt(x, y, t) {
    const k = clamp(Math.floor(y / CELL), 0, GH - 1) * GW + clamp(Math.floor(x / CELL), 0, GW - 1), s = this.map.data[k * 4]
    return mix(blend(s, 'drag'), blend(s, 'packed'), this.packed(k, t))
  }
  step(who, x, y, t, wet = 0) {
    const ground = this.map.ground(x, y)
    // 石畳は、ぬれた足でしか跡がつかない
    if (ground !== 5 || wet > 0.12) this.steps.push({ who, x, y, t, ground, wet })
  }
  count(who, t) {
    const all = GROUNDS.map(() => 0), left = GROUNDS.map(() => 0)
    for (const s of this.steps) if (s.who === who) { all[s.ground]++; if (remains(s.ground, t - s.t) > READABLE) left[s.ground]++ }
    return { all, left }
  }
}
