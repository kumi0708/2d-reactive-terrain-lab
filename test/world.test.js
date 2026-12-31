import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GROUNDS, N, W, H, SEA, READABLE, Memory, blend, buildMap, buildProps, buildRoute, remains, rng, swash, SWASH_GLSL } from '../src/world.js'

const map = buildMap()

test('同じ種なら同じ乱数・同じ通り道・同じ配置になる', () => {
  const a = rng(5), b = rng(5)
  for (let i = 0; i < 50; i++) assert.equal(a(), b())
  assert.deepEqual(buildRoute(3), buildRoute(3))
  const r = buildRoute(3)
  assert.deepEqual(buildProps(map, r, 3), buildProps(map, r, 3))
  assert.notDeepEqual(buildRoute(3), buildRoute(4))
})

// 境目はノイズで波打つので、飛び地で 1 つ戻ることはある。隣でない地面へ飛ばないことを確かめる
test('西から東へ 7 つの地面が並び、隣どうしにしか移らない', () => {
  for (const y of [2, 9.6, 17]) {
    let last = 0
    for (let x = 0.5; x < W; x += 0.25) { const g = map.ground(x, y); assert.ok(Math.abs(g - last) <= 1, `x=${x} で ${last} から ${g} へ飛んだ`); last = g }
    assert.equal(last, N - 1)
    GROUNDS.forEach((q, i) => { const x1 = i < N - 1 ? GROUNDS[i + 1].x : W; assert.equal(map.ground((q.x + x1) / 2, y), i, `${q.id} の中央`) })
  }
})

test('地図の値はすべて有限で、水は泥・浅瀬・海にだけある', () => {
  for (const v of map.data) assert.ok(Number.isFinite(v))
  for (let x = 0.5; x < 33; x += 0.5) assert.ok(map.water(x, 9) < 0)
  assert.ok(map.water(W - 0.5, 9) > 0.2)
  let wet = 0; for (let y = 1; y < H; y += 0.5) if (map.water(48.7, y) > 0) wet++
  assert.ok(wet > 20)
})

test('キツネの通り道は地面の中に収まり、どの種でも木や岩にふさがれない', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const route = buildRoute(seed), props = buildProps(map, route, seed)
    for (let i = 1; i < route.length; i++) {
      const [x, y] = route[i]
      assert.ok(x > 0 && x < W && y > 1.3 && y < H - 0.6, `種 ${seed}: (${x}, ${y})`)
      assert.ok(Math.hypot(x - route[i - 1][0], y - route[i - 1][1]) < 0.4)
    }
    assert.ok(route.at(-1)[0] < SEA)
    for (const p of props) if (p.r) { const d = Math.min(...route.map(q => Math.hypot(q[0] - p.x, q[1] - p.y))); assert.ok(d > p.r + 0.15, `種 ${seed}: ${p.kind} が道をふさぐ (${d.toFixed(2)}m)`) }
  }
})

test('忘れかた: 落ち葉と泥は残り、浅瀬がいちばん早い', () => {
  const at = age => GROUNDS.map((_, i) => remains(i, age))
  assert.deepEqual(at(0), Array(N).fill(1))
  const later = at(600)
  assert.equal(later[1], 1); assert.equal(later[3], 1)
  for (const i of [0, 2, 4, 5, 6]) assert.equal(later[i], 0)
  assert.equal(Math.min(...GROUNDS.map(g => g.life)), GROUNDS[4].life)
})

test('雪が埋まる時間は、深さと積もる速さから決まる値とそろっている', () => {
  const s = GROUNDS[0]
  assert.ok(Math.abs(s.depth / s.fill - s.life) < 2)
})

test('踏み固めた雪は速く歩け、時間がたつと元の速さに戻る', () => {
  const m = new Memory(map), x = 6, y = 9, fresh = m.speedAt(x, y, 0)
  m.press(x, y, 0.15, 1, 0)
  assert.ok(m.speedAt(x, y, 0.1) > fresh * 1.3)
  assert.ok(Math.abs(m.speedAt(x, y, 500) - fresh) < 1e-6)
})

test('石畳は、ぬれた足だけを数える', () => {
  const m = new Memory(map), stone = [58, 9.6]
  assert.equal(map.ground(...stone), 5)
  m.step('you', ...stone, 0, 0); assert.equal(m.steps.length, 0)
  m.step('you', ...stone, 0, 0.8); assert.equal(m.steps.length, 1)
  assert.equal(m.count('you', 0).left[5], 1)
  assert.equal(m.count('you', GROUNDS[5].life * (1 - READABLE) + 1).left[5], 0)
})

test('境目では隣り合う地面の性質が混ざる', () => {
  assert.equal(blend(0, 'depth'), GROUNDS[0].depth)
  assert.equal(blend(6, 'depth'), GROUNDS[6].depth)
  assert.ok(Math.abs(blend(0.5, 'depth') - (GROUNDS[0].depth + GROUNDS[1].depth) / 2) < 1e-9)
})

test('波の式は CPU と GPU で同じ', () => {
  const body = SWASH_GLSL.match(/return (.*);\}/)[1].replace(/sin/g, 'Math.sin')
  const gpu = new Function('y', 't', 'return ' + body)
  for (const [y, t] of [[0, 0], [3.3, 12], [17, 99.5]]) assert.ok(Math.abs(gpu(y, t) - swash(y, t)) < 1e-9)
})

test('外部のライブラリも画像も読み込まない', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.ok(!/<script[^>]+src="https?:/.test(html))
  for (const f of ['main', 'render', 'art', 'life', 'actors', 'tiles', 'field', 'gl', 'glsl', 'shaders', 'world', 'audio', 'i18n']) {
    const s = readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8')
    assert.ok(!/from ['"]https?:|new Image\(|fetch\(['"`]/.test(s), f)
  }
})
