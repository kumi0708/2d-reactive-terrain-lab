// WebGL2 の薄い道具。外部ライブラリは使わない。
export function createGL(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false })
  if (!gl) return null
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null
  gl.getExtension('EXT_color_buffer_half_float')
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.emptyVAO = gl.createVertexArray()
  gl.quadFBO = gl.createFramebuffer()
  return gl
}

const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler2DArray;\n'
export const FULL_VS = 'out vec2 vUv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUv=p;gl_Position=vec4(p*2.-1.,0.,1.);}'

export class Program {
  constructor(gl, vs, fs, name = '') {
    this.gl = gl; this.name = name
    const p = this.p = gl.createProgram()
    this.shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
      const s = gl.createShader(type); gl.shaderSource(s, HEAD + src); gl.compileShader(s); gl.attachShader(p, s); return s
    })
    gl.linkProgram(p)
  }
  // 結果を聞くのは最初に使うときまで待つ。ドライバーが並列にコンパイルできる
  ready() {
    if (this.u) return
    const { gl, p } = this
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = this.shaders.map(s => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p)
      throw new Error(`shader ${this.name}: ${log}`)
    }
    this.u = {}
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS)
    let unit = 0
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i), key = a.name.replace(/\[0\]$/, '')
      const tex = a.type === gl.SAMPLER_2D || a.type === gl.SAMPLER_2D_ARRAY
      this.u[key] = { loc: gl.getUniformLocation(p, a.name), type: a.type, size: a.size, unit: tex ? unit++ : -1 }
    }
  }
  use(values = {}) {
    this.ready()
    this.gl.useProgram(this.p)
    return this.set(values)
  }
  set(values) {
    const { gl } = this
    for (const key in values) {
      const u = this.u[key], v = values[key]
      if (!u) continue
      switch (u.type) {
        case gl.FLOAT: v.length ? gl.uniform1fv(u.loc, v) : gl.uniform1f(u.loc, v); break
        case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break
        case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break
        case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break
        case gl.INT: case gl.BOOL: gl.uniform1i(u.loc, v); break
        case gl.INT_VEC2: gl.uniform2iv(u.loc, v); break
        case gl.SAMPLER_2D: case gl.SAMPLER_2D_ARRAY:
          gl.activeTexture(gl.TEXTURE0 + u.unit)
          gl.bindTexture(u.type === gl.SAMPLER_2D ? gl.TEXTURE_2D : gl.TEXTURE_2D_ARRAY, v.tex || v)
          gl.uniform1i(u.loc, u.unit); break
        default: throw new Error('uniform ' + key)
      }
    }
    return this
  }
}

const FORMATS = gl => ({
  rgba16f: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT], rg16f: [gl.RG16F, gl.RG, gl.HALF_FLOAT],
  rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], srgb8: [gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE], r8: [gl.R8, gl.RED, gl.UNSIGNED_BYTE]
})

export function texture(gl, w, h, format = 'rgba8', { mip = false, wrap = 'clamp', filter = 'linear', data = null, type = null } = {}) {
  const [internal, fmt, ty] = FORMATS(gl)[format], tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  if (data) gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, fmt, type || ty, data)
  else gl.texStorage2D(gl.TEXTURE_2D, mip ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, internal, w, h)
  const mag = filter === 'linear' ? gl.LINEAR : gl.NEAREST, wr = wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : mag)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr)
  return { tex, w, h, format }
}

export function target(gl, w, h, formats = ['rgba16f'], opt = {}) {
  const textures = formats.map(f => texture(gl, w, h, f, opt)), fbo = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
  textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t.tex, 0))
  gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer ' + formats)
  return { fbo, textures, tex: textures[0].tex, w, h, dispose() { textures.forEach(t => gl.deleteTexture(t.tex)); gl.deleteFramebuffer(fbo) } }
}

export function bind(gl, t, w = t?.w, h = t?.h) { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, w, h) }
export function full(gl) { gl.bindVertexArray(gl.emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3) }

// 同じ形を場所だけ変えてたくさん描くための入れ物
export class Instances {
  constructor(gl, layout, capacity) {
    this.gl = gl; this.stride = layout.reduce((a, b) => a + b, 0)
    this.data = new Float32Array(this.stride * capacity); this.capacity = capacity; this.layout = layout
    this.vao = gl.createVertexArray(); this.buf = gl.createBuffer()
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW)
    layout.forEach((_, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1) })
    this.point(0); gl.bindVertexArray(null)
  }
  point(first) {
    const { gl } = this; let o = first * this.stride * 4
    this.layout.forEach((n, i) => { gl.vertexAttribPointer(i, n, gl.FLOAT, false, this.stride * 4, o); o += n * 4 })
  }
  upload(count) {
    const { gl } = this; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, count * this.stride)
  }
  draw(count, verts = 4, first = 0) {
    if (!count) return
    const { gl } = this; gl.bindVertexArray(this.vao)
    if (first || this.moved) { gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); this.point(first); this.moved = first > 0 }
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, verts, count)
  }
}
