// シェーダーの共通部品
import { GROUNDS, W, H, KY, KZ, SWASH_GLSL } from './world.js'
const f = v => { const s = String(+v.toFixed(5)); return /[.e]/.test(s) ? s : s + '.' }
const list = key => `const float ${key.toUpperCase()}[8]=float[8](${[...GROUNDS, GROUNDS[6]].map(g => f(g[key])).join(',')});`

export const COMMON = `
#define PI 3.14159265
const vec2 WORLD=vec2(${f(W)},${f(H)}); const float KY=${f(KY)},KZ=${f(KZ)};
${['depth', 'rim', 'repose', 'slump', 'fill', 'tau', 'dry'].map(list).join('\n')}
float pick(float a[8],float s){int i=int(clamp(floor(s),0.,6.));return mix(a[i],a[i+1],s-float(i));}
${SWASH_GLSL}
uint scramble(uint x){x^=x>>15u;x*=0x2c1b3c6du;x^=x>>12u;x*=0x297a2d39u;x^=x>>15u;return x;}
float rnd(ivec2 c,int s){return float(scramble(uint(c.x)*1597334677u^uint(c.y)*3812015801u^uint(s)*2654435769u)>>8u)/16777215.;}
vec2 rnd2(ivec2 c,int s){return vec2(rnd(c,s),rnd(c,s+101));}
ivec2 wrap(ivec2 c,int n){return n>0?ivec2(((c.x%n)+n)%n,((c.y%n)+n)%n):c;}
// n>0 なら n マスで端がつながる
float noise(vec2 p,int n,int s){ivec2 i=ivec2(floor(p));vec2 q=fract(p);q=q*q*q*(q*(q*6.-15.)+10.);
  return mix(mix(rnd(wrap(i,n),s),rnd(wrap(i+ivec2(1,0),n),s),q.x),mix(rnd(wrap(i+ivec2(0,1),n),s),rnd(wrap(i+ivec2(1,1),n),s),q.x),q.y);}
float fbm(vec2 p,int n,int s,int oct){float v=0.,a=.5,t=0.;for(int i=0;i<oct;i++){v+=a*noise(p,n,s+i);t+=a;a*=.5;p=p*2.;n*=2;p+=n>0?vec2(0.):vec2(3.7,1.9);}return v/t;}
// 近い順の距離 2 つと、いちばん近い種の番号
vec4 cells(vec2 p,int n,int s,float jitter){ivec2 i=ivec2(floor(p));vec2 q=fract(p);float a=9.,b=9.;ivec2 id=i;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec2 o=ivec2(x,y),c=wrap(i+o,n);vec2 d=vec2(o)+.5+(rnd2(c,s)-.5)*jitter-q;float r=dot(d,d);
    if(r<a){b=a;a=r;id=c;}else if(r<b)b=r;}
  return vec4(sqrt(a),sqrt(b),vec2(id));}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float sat(float x){return clamp(x,0.,1.);}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}

// 葉の形。q は -1〜1、戻り値は x=内側なら正、y=葉脈の濃さ
vec2 leafShape(vec2 q,int type){
  if(type==0){ // もみじ: 角度ごとに長さを決める
    float a=atan(q.x,q.y+.12),r=length(q-vec2(0,-.12)),len=.32,vein=0.;
    for(int k=-3;k<=3;k++){float c=float(k)*.74,l=1.-.13*abs(float(k)),d=(a-c)/.31;float e=l*(1.-smoothstep(0.,1.,abs(d)));
      e*=.93+.07*sin(r*34.+float(k));len=max(len,e);vein=max(vein,(1.-smoothstep(.0,.03,abs(r*sin(a-c))))*step(cos(a-c),1.)*step(.5,cos(a-c))*step(r,l));}
    float stem=(1.-smoothstep(.02,.035,abs(q.x+.1*(q.y+.2)*(q.y+.2))))*step(q.y,-.1)*step(-.98,q.y);
    return vec2(max(len-r,stem*.05-.001),max(vein,stem));}
  if(type==1){ // いちょう: 扇と切れ込み
    vec2 c=q-vec2(0,-.55);float a=atan(c.x,c.y),r=length(c);float edge=1.32*(1.-.35*exp(-a*a*90.))*(.96+.04*sin(a*26.));
    float inside=min(edge-r,(1.12-abs(a))*max(r,.02));float stem=(.035-abs(c.x))*step(c.y,.05)*step(-.45,c.y);
    return vec2(max(inside,stem),(.5+.5*sin(a*44.))*.55*smoothstep(.1,.8,r)+step(0.,stem));}
  // けやき・ぶな: 先の細い楕円とぎざぎざ
  float w=.46*pow(max(0.,1.-q.y*q.y),.72)*(1.-.18*q.y)*(.95+.05*abs(sin(q.y*19.)));
  float stem=(.03-abs(q.x))*step(q.y,-.8)*step(-1.,q.y);
  float vein=max(1.-smoothstep(.0,.035,abs(q.x)),(1.-smoothstep(.0,.11,abs(fract(q.y*4.5-abs(q.x)*2.6)-.5)))*.6);
  return vec2(max(w-abs(q.x),stem),vein);}
vec3 leafColor(float k,float age){ // 葉の色。age が進むほど茶色い
  vec3 c=k<.30?mix(vec3(.50,.028,.012),vec3(.72,.09,.018),k/.3):k<.62?mix(vec3(.72,.15,.014),vec3(.80,.32,.022),(k-.3)/.32):k<.88?mix(vec3(.78,.40,.03),vec3(.86,.58,.07),(k-.62)/.26):vec3(.36,.40,.05);
  return mix(c,vec3(.17,.075,.03)*(.7+.6*k),age);}
`
