// 足跡の「場」。世界全体を 1 枚の画像で持ち、R=沈み(m) G=踏み固め B=ぬれ A=付いた泥 を覚える。
import { Program, full, bind, target } from './gl.js'
import { COMMON } from './glsl.js'
import { W, H } from './world.js'

const VS = `void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`

// 判子: 足や車輪の形を距離で表し、沈みとふちの盛り上がりを書き込む
const STAMP = COMMON + `
uniform sampler2D uField,uMap,uText;uniform ivec2 uOrigin;uniform float uCell;
uniform int uShape;uniform vec2 uPos,uDir,uFrom,uHalf;uniform float uWeight,uKick,uWet,uDirt,uSide,uTravel;
out vec4 o;
float ell(vec2 p,vec2 c,vec2 r){vec2 q=(p-c)/r;float k=length(q);return (k-1.)*min(r.x,r.y);}
// 戻り値: x=輪郭までの距離(内側が負) y=底の模様(0〜1)
vec2 shape(vec2 q,vec2 raw){
  vec2 hs=uHalf;
  if(uShape==0){ // 長靴: つま先側とかかとを、くびれた土踏まずでつなぐ
    float x=q.x*uSide,ball=ell(vec2(x,q.y),vec2(.0,.36*hs.y),vec2(hs.x,.64*hs.y)),heel=ell(vec2(x,q.y),vec2(.04*hs.x,-.62*hs.y),vec2(.80*hs.x,.38*hs.y));
    float arch=max(abs(x-.10*hs.x)-.56*hs.x,abs(q.y+.2*hs.y)-.4*hs.y);float d=min(min(ball,heel),arch);
    float lug=smoothstep(.10,.36,abs(fract(q.y/.046+abs(x)*5.5)-.5));lug*=smoothstep(.004,.012,abs(x));float gap=smoothstep(.02,.05,abs(q.y+.22*hs.y));
    return vec2(d,mix(.35,1.,lug)*mix(.45,1.,gap));}
  if(uShape==1){ // キツネ: 肉球 1 つと指 4 本、前に爪
    vec2 p=q/hs;float pad=ell(p,vec2(0,-.36),vec2(.52,.42));pad=max(pad,-ell(p,vec2(0,-.92),vec2(.24,.26)));
    float t=min(ell(p,vec2(-.27,.42),vec2(.215,.36)),ell(p,vec2(.27,.42),vec2(.215,.36)));t=min(t,min(ell(p,vec2(-.72,.02),vec2(.20,.32)),ell(p,vec2(.72,.02),vec2(.20,.32))));
    float cl=min(ell(p,vec2(-.27,.93),vec2(.06,.13)),ell(p,vec2(.27,.93),vec2(.06,.13)));return vec2(min(min(pad,t),cl)*min(hs.x,hs.y),1.);}
  if(uShape==2){ // うさぎ: 細長い後ろ足
    return vec2(ell(q,vec2(0),hs),1.);}
  // ここから先は、前の位置からの線分をなぞる
  vec2 a=raw-uFrom,b=uPos-uFrom;float l=max(length(b),1e-5),t=clamp(dot(a,b)/(l*l),0.,1.);vec2 r=a-b*t;
  if(uShape==3){ // 車輪: 溝は転がった距離で決まる
    vec2 n=uDir;float across=dot(raw-uPos,vec2(-n.y,n.x)),along=uTravel+dot(raw-uPos,n);float d=max(length(r)-uHalf.x*1.02,abs(across)-uHalf.x);
    float bar=smoothstep(.12,.30,abs(fract(along/.085+abs(across)*4.2+step(0.,across)*.5)-.5));return vec2(d,mix(.42,1.,bar));}
  float d=length(r)-uHalf.x; if(uShape==4)return vec2(d,sqrt(sat(1.-dot(r,r)/(uHalf.x*uHalf.x)))); // 玉
  return vec2(d,1.);} // 指
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy)+uOrigin;vec4 F=texelFetch(uField,c,0);vec2 p=(vec2(c)+.5)*uCell;float s=texture(uMap,p/WORLD).r;
  vec2 rel=p-uPos;vec2 q=vec2(dot(rel,vec2(-uDir.y,uDir.x)),dot(rel,uDir));
  float D=pick(DEPTH,s)*uWeight,rim=pick(RIM,s);float n1=noise(p*70.,0,5),n2=fbm(p*24.,0,6,3);
  vec2 S;if(uShape==6){float m=texture(uText,rel/(uHalf*2.)+.5).r;S=vec2((.5-m)*.09+.07*(1.-smoothstep(0.,.10,m)),1.);}else S=shape(q,p);
  // 粒の荒い地面ほど、輪郭が欠ける
  float rag=mix(.010,.003,sat(abs(s-3.)))*(n2-.5)*2.+(n1-.5)*.004;float d=S.x+rag;
  float m=smoothstep(.006,-.010,d),bed=m*(.80+.20*S.y);if(uShape==4)bed=m*S.y;
  // すでに固まっていれば、それ以上は沈みにくい
  float goal=-D*bed*(1.-.22*F.g)*(.94+.12*n2);float nd=min(F.r,mix(F.r,goal,step(.001,D)*m));
  float ring=exp(-pow((d-.016)/.017,2.))*(1.-m);vec2 away=normalize(rel+1e-5);float back=1.+uKick*max(0.,dot(away,-uDir));
  float lift=D*rim*ring*(.35+1.3*n2)*back*(1.-F.g);nd=max(nd,min(nd+lift,.058));
  float stone=sat(1.-abs(s-5.)*1.4),mark=m*S.y;
  F.r=nd;F.g=max(F.g,m*sat(uWeight*1.15));F.b=max(F.b,stone*m*(.62+.38*S.y)*uWet);F.a=max(F.a,mark*uDirt*(.35+.65*n1)*step(.18,n2+uDirt*.4));
  o=F;}`

// 時間を進める: 崩れる・積もる・起き上がる・しみ出す・乾く
const STEP = COMMON + `
uniform sampler2D uField,uMap;uniform ivec2 uOrigin,uMax;uniform float uCell,uDt,uTime,uSpeed,uSnow,uWind;out vec4 o;
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy)+uOrigin;vec4 F=texelFetch(uField,c,0);vec2 p=(vec2(c)+.5)*uCell;vec4 M=texture(uMap,p/WORLD);float s=M.r,dt=uDt*uSpeed;
  float lim=pick(REPOSE,s)*uCell,k=min(.24,pick(SLUMP,s));if(s>5.&&F.b>.4)lim*=2.6; // ぬれた砂は崩れにくい
  // 砂山: 隣との段差が安息角を超えた分だけ、低いほうへ同じ量を渡す
  float flow=0.;for(int i=0;i<4;i++){ivec2 e=i==0?ivec2(1,0):i==1?ivec2(-1,0):i==2?ivec2(0,1):ivec2(0,-1);ivec2 q=c+e;if(q.x<0||q.y<0||q.x>uMax.x||q.y>uMax.y)continue;
    float g=texelFetch(uField,q,0).r-F.r;flow+=sign(g)*max(0.,abs(g)-lim);}
  float d=F.r+flow*k*min(1.,uDt*40.);
  float sn=sat(1.-s),sd=sat(s-5.);
  float fill=pick(FILL,s)*uSnow*dt;d=d<0.?min(0.,d+fill*(.7+.6*noise(p*30.,0,3))):max(0.,d-fill*.5);
  float tau=pick(TAU,s);if(sd>0.)tau/=max(.15,uWind);if(tau>.05)d*=exp(-dt/tau);
  float forget=sn*.018*uSnow+sat(1.-abs(s-2.))/16.+sat(1.-abs(s-4.))/2.+sd*.030*uWind+sat(1.-abs(s-5.))/14.;F.g*=exp(-dt*forget);
  // しみ出し: 底が水位より低ければ、水が少しずつ上がってくる
  float deep=M.g-d;float mud=sat(1.-abs(s-3.)*1.2),stone=sat(1.-abs(s-5.)*1.4);
  if(mud>.01)F.b=mix(F.b,step(.004,deep),1.-exp(-dt*(deep>.004?.55:.05)));else if(stone>.01)F.b*=exp(-dt/pick(DRY,s));else F.b*=exp(-dt/6.);
  // 波が来た砂は平らになり、ぬれる
  if(s>5.2){float w=M.g+swash(p.y,uTime)-d;if(w>.002){d*=exp(-uDt*2.6);F.g*=exp(-uDt*2.6);F.b=1.;}}
  F.a*=exp(-dt*(sat(1.-abs(s-4.))*1.5+.012+sn*.02));
  // 16bit の丸めで小さな変化が消えないよう、端数を確率で切り上げる
  if(dt>0.&&abs(d)>1e-5){float ulp=exp2(floor(log2(max(abs(d),1e-4)))-10.);d+=(rnd(c,int(uTime*60.)&1023)-.5)*ulp;}
  o=vec4(clamp(d,-.3,.12),F.g<.004?0.:F.g,F.b<.004?0.:F.b,F.a<.004?0.:F.a);}`

export class Field {
  constructor(gl, mapTex, cell) {
    this.gl = gl; this.cell = cell; this.map = mapTex
    this.w = Math.round(W / cell); this.h = Math.round(H / cell)
    this.world = target(gl, this.w, this.h, ['rgba16f'])
    this.scratch = target(gl, Math.min(1408, this.w), Math.min(1280, this.h), ['rgba16f'], { filter: 'nearest' })
    this.stampProg = new Program(gl, VS, STAMP, 'stamp'); this.stepProg = new Program(gl, VS, STEP, 'step')
    this.queue = []; this.time = 0; this.speed = 1; this.snow = 1; this.wind = 1; this.cursor = 0; this.near = 0; this.odd = false
    this.tile = [this.w / 6, this.h / 2]; this.ages = new Float32Array(12)
    this.clear()
  }
  get tex() { return this.world.textures[0] }
  clear() { const { gl } = this; bind(gl, this.world); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); this.queue.length = 0 }
  stamp(s) { this.queue.push(s) }

  // 世界の一部だけを作業用の画像に計算し、同じ場所へ書き戻す。大きな画像を 2 枚持たずに済む
  patch(x, y, w, h, prog, values) {
    const { gl, scratch } = this
    x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y)); w = Math.min(Math.ceil(w), this.w - x, scratch.w); h = Math.min(Math.ceil(h), this.h - y, scratch.h)
    if (w <= 0 || h <= 0) return
    bind(gl, scratch, w, h); gl.disable(gl.BLEND)
    prog.use({ uField: this.world, uMap: this.map, uOrigin: [x, y], uCell: this.cell, ...values }); full(gl)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scratch.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.world.fbo)
    gl.blitFramebuffer(0, 0, w, h, x, y, x + w, y + h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
  }
  flush() {
    for (const s of this.queue) {
      const from = s.from || [s.x, s.y], pad = Math.max(...s.half) + 0.09, c = this.cell
      const x0 = Math.min(s.x, from[0]) - pad, y0 = Math.min(s.y, from[1]) - pad, x1 = Math.max(s.x, from[0]) + pad, y1 = Math.max(s.y, from[1]) + pad
      const v = { uShape: s.shape, uPos: [s.x, s.y], uDir: s.dir || [1, 0], uFrom: from, uHalf: s.half, uWeight: s.weight ?? 1, uKick: s.kick || 0, uWet: s.wet || 0, uDirt: s.dirt || 0, uSide: s.side || 1, uTravel: s.travel || 0 }
      if (s.text) v.uText = s.text
      this.patch(x0 / c, y0 / c, (x1 - x0) / c, (y1 - y0) / c, this.stampProg, v)
    }
    this.queue.length = 0
  }
  /** 12 分割した世界の 1 つと、見えている範囲を、1 フレームずつ交互に進める */
  step(dt, view) {
    this.time += dt
    const base = { uMax: [this.w - 1, this.h - 1], uTime: this.time, uSpeed: this.speed, uSnow: this.snow, uWind: this.wind }
    for (let i = 0; i < 12; i++) this.ages[i] += dt
    const c = this.cell, [tw, th] = this.tile; this.near += dt
    // 近くの崩れは速いので、見えている所だけ余分に進める(積もる・起き上がるは区画ごとの計算で足りる)
    // 横に長い画面では作業用の画像に収まらないので、分けて計算する
    if (view && (this.odd = !this.odd)) {
      for (let x = view.x, x1 = view.x + view.w, m = this.scratch.w * c; x < x1; x += m) this.patch(x / c, view.y / c, Math.min(m, x1 - x) / c, view.h / c, this.stepProg, { ...base, uDt: this.near, uSpeed: 0 })
      this.near = 0; return
    }
    const i = this.cursor = (this.cursor + 1) % 12, tx = (i % 6) * tw
    const row = Math.floor(i / 6)
    this.patch(tx, row * th, tw, th, this.stepProg, { ...base, uDt: this.ages[i] })
    this.ages[i] = 0
  }
  // 横一列の高さを読み出す(断面図用)
  row(x, y, n, out) {
    const { gl } = this, i = Math.max(0, Math.min(this.w - n, Math.round(x / this.cell))), j = Math.max(0, Math.min(this.h - 1, Math.round(y / this.cell)))
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.world.fbo); gl.readPixels(i, j, n, 1, gl.RGBA, gl.FLOAT, out); return out
  }
}
