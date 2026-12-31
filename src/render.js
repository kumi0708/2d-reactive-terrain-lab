// 1 フレームの流れ: 場を進める → 組み立て → 影と映り込み → 光 → 立ち絵と草を奥から順に → 粒 → 仕上げ
import { Program, FULL_VS, Instances, texture, target, bind, full } from './gl.js'
import { bakeTiles, TILE } from './tiles.js'
import { Field } from './field.js'
import { paintAtlas } from './art.js'
import * as S from './shaders.js'
import { W, H, KY, N, GROUNDS, SEA, rng, mix, clamp, GW, GH } from './world.js'

// 地面ごとの空気。歩くにつれて、雪の夜明けから砂浜の夕焼けまで 1 日が進む
export const AIR = [
  { sun: [-0.80, -0.50, 0.46], c: [2.15, 1.62, 1.16], sky: [0.40, 0.52, 0.78], hi: [0.60, 0.76, 1.02], lo: [0.28, 0.34, 0.50], tint: [0.97, 1.0, 1.06], dapple: 0.0, rain: 0, shaft: 0.02 },
  { sun: [-0.72, -0.56, 0.52], c: [2.50, 1.90, 1.18], sky: [0.40, 0.43, 0.50], hi: [0.85, 0.80, 0.70], lo: [0.24, 0.20, 0.17], tint: [1.06, 1.0, 0.92], dapple: 0.62, rain: 0, shaft: 0.075 },
  { sun: [-0.42, -0.62, 0.70], c: [2.75, 2.45, 1.55], sky: [0.29, 0.40, 0.33], hi: [0.62, 0.80, 0.58], lo: [0.13, 0.18, 0.11], tint: [1.0, 1.04, 0.95], dapple: 0.90, rain: 0, shaft: 0.11 },
  { sun: [-0.20, -0.66, 0.64], c: [1.00, 1.02, 1.06], sky: [0.62, 0.68, 0.76], hi: [1.05, 1.12, 1.22], lo: [0.24, 0.28, 0.34], tint: [0.94, 0.99, 1.05], dapple: 0.0, rain: 1, shaft: 0 },
  { sun: [0.30, -0.62, 0.68], c: [2.55, 2.30, 1.90], sky: [0.40, 0.52, 0.64], hi: [0.70, 0.90, 1.10], lo: [0.30, 0.42, 0.46], tint: [1.0, 1.02, 1.0], dapple: 0.12, rain: 0, shaft: 0.03 },
  { sun: [0.72, -0.50, 0.40], c: [1.35, 0.74, 0.46], sky: [0.27, 0.27, 0.42], hi: [0.86, 0.52, 0.44], lo: [0.20, 0.17, 0.30], tint: [1.04, 0.97, 1.02], dapple: 0.25, rain: 0, shaft: 0.02 },
  { sun: [0.88, -0.34, 0.30], c: [2.70, 1.34, 0.62], sky: [0.40, 0.33, 0.46], hi: [1.45, 0.80, 0.46], lo: [0.44, 0.30, 0.46], tint: [1.07, 0.98, 0.94], dapple: 0, rain: 0, shaft: 0.05 }
]
export function airAt(s) {
  const i = clamp(Math.floor(s), 0, N - 2), f = s - i, a = AIR[i], b = AIR[i + 1], out = {}
  for (const k in a) out[k] = Array.isArray(a[k]) ? a[k].map((v, q) => mix(v, b[k][q], f)) : mix(a[k], b[k], f)
  const l = Math.hypot(...out.sun); out.sun = out.sun.map(v => v / l)
  return out
}

export class Renderer {
  constructor(gl, map, { mobile = false } = {}) {
    Object.assign(this, { gl, map, mobile })
    const f = new Float32Array(map.data)
    this.mapTex = texture(gl, GW, GH, 'rgba16f', { data: f, type: gl.FLOAT })
    const big = !mobile && gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 8192
    this.field = new Field(gl, this.mapTex, big ? 0.01 : 0.02)
    this.tiles = bakeTiles(gl, big ? 1024 : 512)
    const P = (n, v, f) => (this[n] = new Program(gl, v, f, n))
    P('compose', FULL_VS, S.COMPOSE); P('leafP', S.LEAF_VS, S.LEAF_FS); P('waveP', FULL_VS, S.WAVE); P('groundP', FULL_VS, S.GROUND)
    P('spriteP', S.SPRITE_VS, S.SPRITE_FS); P('bladeP', S.BLADE_VS, S.BLADE_FS); P('dustP', S.DUST_VS, S.DUST_FS)
    P('downP', FULL_VS, S.DOWN); P('upP', FULL_VS, S.UP); P('finalP', FULL_VS, S.FINAL)
    const art = this.art = paintAtlas(big ? 1 : 0.5)
    this.atlas = [art.a, art.n].map(c => this.upload(null, c))
    this.sprites = new Instances(gl, [4, 4, 4], 512)
    this.waveBox = [42.5, 0, 13, H]
    const ww = 520, wh = 768
    this.wave = [0, 1].map(() => target(gl, ww, wh, ['rg16f'])); for (const w of this.wave) { bind(gl, w); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT) }
    this.drops = []; this.time = 0; this.mode = 0; this.raw = false; this.fade = 1; this.size = [0, 0]
    this.bodies = new Float32Array(8)
  }
  upload(old, canvas) {
    const { gl } = this, w = canvas.width, h = canvas.height, t = old || texture(gl, w, h, 'rgba8', { mip: true })
    gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.generateMipmap(gl.TEXTURE_2D); return t
  }
  resize(w, h) {
    if (this.size[0] === w && this.size[1] === h) return
    const { gl } = this; this.size = [w, h]
    for (const t of [this.scene, this.shade, this.refl, this.comp, ...(this.mips || [])]) t?.dispose()
    this.scene = target(gl, w, h, ['rgba16f']); this.shade = target(gl, w >> 1, h >> 1, ['rgba8'])
    this.refl = target(gl, w >> 1, h >> 1, ['rgba16f'], { mip: true })
    this.comp = null; this.mips = []
    for (let i = 0, a = w >> 1, b = h >> 1; i < 6 && b > 6; i++, a >>= 1, b >>= 1) this.mips.push(target(gl, a, b, ['rgba16f']))
  }
  // 見えている範囲。画面の外へ少し余分に取り、影と視差に備える
  window(cam) {
    const m = 0.36, [w, h] = this.size, ppm = Math.min(w / cam.vw, this.mobile ? 110 : 170)
    const ww = cam.vw + m * 2, wh = cam.vh / KY + m * 2, tw = Math.ceil(ww * ppm), th = Math.ceil(wh * ppm)
    if (!this.comp || this.comp.w !== tw || this.comp.h !== th) { this.comp?.dispose(); this.comp = target(this.gl, tw, th, ['rgba16f', 'srgb8'], { mip: true }) }
    const sx = tw / ppm, sy = th / ppm, snap = v => Math.round(v * ppm) / ppm   // 画素の目に合わせてちらつきを防ぐ
    return [snap(cam.x - sx / 2), snap(cam.y - sy / 2), sx, sy]
  }
  drawCompose(dst, win, leaves) {
    const { gl } = this
    bind(gl, dst); gl.disable(gl.BLEND)
    this.compose.use({ uWin: win, uField: this.field.world, uMap: this.mapTex, uTileC: { tex: this.tiles.color }, uTileI: { tex: this.tiles.info }, uTime: this.time, uTile: TILE, uRaw: this.raw ? 1 : 0 }); full(gl)
    if (leaves?.count) { this.leafP.use({ uWin: win, uField: this.field.world }); leaves.inst.draw(leaves.count) }
    gl.bindTexture(gl.TEXTURE_2D, dst.textures[0].tex); gl.generateMipmap(gl.TEXTURE_2D)
  }
  stepWave() {
    const { gl } = this, d = new Float32Array(32), n = Math.min(8, this.drops.length)
    this.drops.splice(0, n).forEach((q, i) => d.set(q, i * 4)); gl.disable(gl.BLEND)
    for (let i = 0; i < 2; i++) {
      const [a, b] = this.wave; bind(gl, b)
      this.waveP.use({ uWave: a, uMap: this.mapTex, uBox: this.waveBox, uPx: [1 / a.w, 1 / a.h], uDrop: d, uDrops: i ? 0 : n, uTime: this.time }); full(gl); this.wave.reverse()
    }
  }
  // 立ち絵の並びを GPU へ送る。list は奥から手前の順
  sendSprites(list) {
    const d = this.sprites.data; let o = 0
    for (const s of list) { d[o] = s.x; d[o + 1] = s.y; d[o + 2] = s.z || 0; d[o + 3] = s.foot; d[o + 4] = s.w; d[o + 5] = s.h; d[o + 6] = s.alpha ?? 1; d[o + 7] = (s.flip ? -1 : 1) * (s.sway ? 2 : 1); d.set(s.uv, o + 8); o += 12 }
    this.sprites.upload(list.length)
  }
  drawSprites(list, values, blades) {
    const { gl } = this, { spriteP, bladeP, sprites } = this; let i = 0, bi = blades ? blades.first : 0
    const flushBlades = until => { if (!blades) return; const from = bi; while (bi < blades.last && blades.y[bi] < until) bi++; if (bi > from) { bladeP.use({ uField: this.field.world }); gl.disable(gl.BLEND); blades.inst.draw(bi - from, 12, from); gl.enable(gl.BLEND) } }
    if (blades) bladeP.use(values.blade)
    spriteP.use(values.sprite)
    while (i < list.length) {
      const own = list[i].tex; let j = i
      if (blades) flushBlades(list[i].y)
      const stop = blades ? this.nextBlade(blades, bi) : Infinity
      while (j < list.length && list[j].tex === own && list[j].y <= stop) j++
      if (j === i) j++
      spriteP.use({ uA: own || this.atlas[0], uN: this.atlas[1], uRound: own ? 1 : 0 }); sprites.draw(j - i, 4, i); i = j
    }
    flushBlades(Infinity)
  }
  nextBlade(b, i) { return i < b.last ? b.y[i] : Infinity }

  frame(cam, world, dt, out = null) {
    const { gl } = this, [w, h] = this.size, air = world.air, C = [cam.x, cam.y, cam.vw, cam.vh]
    this.time += dt
    this.field.flush()
    if (dt > 0) { this.field.step(dt, { x: cam.x - cam.vw / 2 - 0.4, y: cam.y - cam.vh / KY / 2 - 0.4, w: cam.vw + 0.8, h: cam.vh / KY + 0.8 }); this.stepWave() }
    const win = this.window(cam); this.drawCompose(this.comp, win, world.leaves)
    const light = { uSun: air.sun, uSunC: air.c, uSky: air.sky, uSkyHi: air.hi, uSkyLo: air.lo, uTime: this.time, uDapple: air.dapple, uRain: air.rain, uLamp: world.lamps }
    const flat = { uMode: this.mode, uFlat: 1 }, list = world.sprites, blades = world.blades
    this.sendSprites(list)
    const common = { ...light, uCam: C, ...flat }
    const pass = k => ({ sprite: { ...common, uPass: k }, blade: { ...common, uPass: k, uField: this.field.world, uBody: this.bodies } })
    gl.enable(gl.BLEND)
    // 影: 重なっても濃くならないよう、濃いほうだけを残す
    bind(gl, this.shade); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE)
    this.drawSprites(list, pass(2)); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    bind(gl, this.refl); gl.clear(gl.COLOR_BUFFER_BIT); this.drawSprites(list, pass(1), blades)
    gl.bindTexture(gl.TEXTURE_2D, this.refl.tex); gl.generateMipmap(gl.TEXTURE_2D)
    bind(gl, this.scene); gl.disable(gl.BLEND)
    this.groundP.use({ ...common, uWin: win, uHPx: [1 / this.comp.w, 1 / this.comp.h], uH: this.comp.textures[0], uC: this.comp.textures[1], uMap: this.mapTex, uField: this.field.world, uShade: this.shade, uRefl: this.refl, uWave: this.wave[0], uBox: this.waveBox, uTop: 0 }); full(gl)
    gl.enable(gl.BLEND); if (!this.bare) this.drawSprites(list, pass(0), blades)
    if (world.dust?.count && !this.mode) { this.dustP.use({ uCam: C, uLit: air.c.map((v, i) => v * 0.42 + air.sky[i] * 0.9) }); world.dust.inst.draw(world.dust.count) }
    gl.disable(gl.BLEND)
    this.finish(out, w, h, cam, air)
  }
  finish(out, w, h, cam, air) {
    const { gl, mips } = this; let src = this.scene
    if (!this.mode) {
      mips.forEach((m, i) => { bind(gl, m); this.downP.use({ uT: src, uPx: [0.5 / src.w, 0.5 / src.h], uKnee: i ? 0 : 1.15 }); full(gl); src = m })
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
      for (let i = mips.length - 1; i > 0; i--) { bind(gl, mips[i - 1]); this.upP.use({ uT: mips[i], uPx: [1 / mips[i].w, 1 / mips[i].h], uGain: 0.62 }); full(gl) }
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.BLEND)
    }
    if (out) bind(gl, out); else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h) }
    this.finalP.use({ uT: this.scene, uB: mips[0], uTime: this.time, uShaft: air.shaft, uShaftC: air.c, uTint: air.tint, uPlain: this.mode ? 1 : 0, uAspect: w / h, uCamP: [cam.x, cam.y], uFade: this.fade }); full(gl)
  }
  /** 世界全体を真上から見た 1 枚。残っている足跡がそのまま写る */
  worldMap(w = 2304, leaves = null) {
    const { gl } = this, h = Math.round(w * H / W), comp = target(gl, w, h, ['rgba16f', 'srgb8'], { mip: true }), scene = target(gl, w, h, ['rgba16f']), out = target(gl, w, h, ['rgba8'])
    const blank = target(gl, 4, 4, ['rgba8']); bind(gl, blank); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
    this.drawCompose(comp, [0, 0, W, H], leaves); bind(gl, scene)
    // 縮小すると跡が浅く見えるので、地図だけは中立の光で描く
    const L = [-0.62, -0.48, 0.52], l = Math.hypot(...L), k = this.mode
    this.groundP.use({ uSun: L.map(v => v / l), uSunC: [2.3, 2.1, 1.8], uSky: [0.42, 0.47, 0.56], uSkyHi: [0.7, 0.85, 1], uSkyLo: [0.3, 0.36, 0.42], uTime: this.time, uDapple: 0, uRain: 0, uLamp: new Float32Array(16), uCam: [W / 2, H / 2, W, H], uMode: k, uFlat: 1, uWin: [0, 0, W, H], uHPx: [1 / w, 1 / h], uH: comp.textures[0], uC: comp.textures[1], uMap: this.mapTex, uField: this.field.world, uShade: blank, uRefl: blank, uWave: this.wave[0], uBox: this.waveBox, uTop: 1 }); full(gl)
    bind(gl, out); this.finalP.use({ uT: scene, uB: blank, uTime: 0, uShaft: 0, uShaftC: [0, 0, 0], uTint: [1, 1, 1], uPlain: k ? 1 : 0, uAspect: w / h, uCamP: [0, 0], uFade: 1 }); full(gl)
    const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h)
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4)
    g.putImageData(im, 0, 0); for (const t of [comp, scene, out, blank]) t.dispose(); return c
  }
}

// 生えている草。y の順に並べておくと、描くときは範囲を選ぶだけで済む
export function growBlades(gl, map, route, mobile) {
  const r = rng(77), list = [], add = (x, y, h, lean, w, kind) => list.push([x, y, h, r(), lean, w, kind, 0]), k = mobile ? 0.45 : 1
  const path = (x, y) => { let d = 9; for (let i = 0; i < route.length; i += 6) d = Math.min(d, Math.hypot(route[i][0] - x, route[i][1] - y)); return d }
  const patches = [[2, 0, 190, 15, 0.10, 0.24, 0.0066], [3, 1, 60, 17, 0.20, 0.52, 0.0078], [4, 1, 84, 20, 0.26, 0.66, 0.0086], [6, 2, 74, 26, 0.20, 0.50, 0.0068], [0, 3, 46, 10, 0.12, 0.34, 0.0056], [5, 0, 60, 9, 0.05, 0.13, 0.0060], [1, 3, 40, 10, 0.10, 0.28, 0.0056]]
  for (const [g, kind, count, per, h0, h1, wd] of patches) {
    const x0 = GROUNDS[g].x - 0.3, x1 = g < N - 1 ? GROUNDS[g + 1].x + 0.3 : SEA - 2.2
    for (let c = 0, t = 0; c < count && t < 4000; t++) {
      const x = mix(x0, x1, r()), y = r() * H; if (map.ground(x, y) !== g || (g !== 2 && path(x, y) < 0.7)) continue
      const water = map.water(x, y); if (g === 4 ? water > 0.05 || water < -0.05 : water > 0.03) continue
      c++; const rad = (g === 2 ? 0.55 : 0.22) * (0.5 + r()), size = 0.7 + r() * 0.6
      for (let i = 0; i < per * k * (g === 2 ? 3 : 1.2); i++) { const a = r() * 6.283, d = Math.sqrt(r()) * rad; add(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, mix(h0, h1, r()) * size, 0.12 + r() * 0.5, wd * (0.8 + r() * 0.5), kind) }
    }
  }
  list.sort((a, b) => a[1] - b[1])
  const inst = new Instances(gl, [4, 4], list.length); list.forEach((b, i) => inst.data.set(b, i * 8)); inst.upload(list.length)
  const y = Float32Array.from(list, b => b[1])
  const find = v => { let a = 0, b = y.length; while (a < b) { const m = (a + b) >> 1; y[m] < v ? a = m + 1 : b = m } return a }
  return { inst, y, count: list.length, first: 0, last: 0, view(a, b) { this.first = find(a); this.last = find(b); return this } }
}
