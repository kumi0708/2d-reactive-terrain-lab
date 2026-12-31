// 7 つの地面の質感を、起動時に GPU で 1 回だけ計算してタイルに焼く。写真は使わない。
import { Program, FULL_VS, full } from './gl.js'
import { COMMON } from './glsl.js'

export const TILE = 2.4   // タイル 1 枚が受け持つ広さ(m)

const FS = COMMON + `
in vec2 vUv; uniform int uKind; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oInfo;
// 出力: 色 / 高さ(m)・粗さ・遮蔽・特別な成分
vec3 col; float h,ro,ao,ex;

void snow(vec2 p){
  float a=fbm(p*5.,5,1,5),b=fbm(p*vec2(9.,26.),0,9,3),g=noise(p*300.,300,4),c=fbm(p*40.,40,21,3);
  h=(a-.5)*.020+(c-.5)*.0042+(g-.5)*.0011; col=mix(vec3(.80,.85,.93),vec3(.93,.95,.98),sat(a*.8+.35)); col*=.97+.05*g; ro=.62; ex=rnd(ivec2(p*620.),7);
}
// 葉を何枚も重ね、いちばん高いものを残す
void leaves(vec2 p,bool dense){
  float soil=fbm(p*9.,9,3,5),grit=noise(p*190.,190,8);
  h=(soil-.5)*.022+(grit-.5)*.002; col=mix(vec3(.030,.017,.010),vec3(.085,.050,.028),soil*.8+grit*.25); ro=.92; ao=.62+.3*soil;
  vec4 peb=cells(p*26.,26,12,.9); float ps=smoothstep(.36,.22,peb.x)*step(.86,rnd(ivec2(peb.zw),13)); h+=ps*.006; col=mix(col,vec3(.17,.15,.13),ps);
  float best=-1.;
  for(int layer=0;layer<9;layer++){
    int n=layer<4?15:13; vec2 g=p*float(n)+vec2(float(layer)*.37,float(layer)*.61); ivec2 b=ivec2(floor(g));
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
      ivec2 c=wrap(b+ivec2(x,y),n); int s=40+layer*7; if(rnd(c,s+5)>.60)continue;
      vec2 o=vec2(b+ivec2(x,y))+.5+(rnd2(c,s)-.5)*.9; float size=mix(.55,.98,rnd(c,s+1));
      vec2 q=rot(rnd(c,s+2)*6.283)*(g-o)/size; if(dot(q,q)>1.7)continue;
      float pickT=rnd(c,s+3); int type=pickT<.58?0:pickT<.76?1:2; vec2 L=leafShape(q,type); if(L.x<=0.)continue;
      float order=(float(layer)+rnd(c,s+4))/9.; if(order<best)continue; best=order;
      float age=sat(1.12-order*1.15+(rnd(c,s+6)-.5)*.5); float tone=type==1?mix(.62,.86,rnd(c,s+7)):rnd(c,s+7);
      col=leafColor(tone,age*.88)*(.72+.4*rnd(c,s+8))*(1.-.35*L.y)*(.86+.28*noise(q*7.+9.,0,s));
      h=.006+order*.020+(1.-smoothstep(0.,.18,L.x))*.0035+dot(q,vec2(rnd(c,s+9)-.5,rnd(c,s+10)-.5))*.008-L.y*.0012;
      ro=mix(.5,.85,age); ao=mix(.45,1.,order)*smoothstep(-.02,.10,L.x+.04);
    }}
  ex=max(best,0.);
}
void moss(vec2 p){
  vec2 w=p+(vec2(fbm(p*6.,6,5,3),fbm(p*6.,6,15,3))-.5)*.10;
  vec4 a=cells(w*5.,5,2,1.),b=cells(w*13.,13,3,1.);
  float dome=sqrt(sat(1.-a.x*a.x*1.5)),small=sqrt(sat(1.-b.x*b.x*1.4)); float tone=rnd(ivec2(a.zw),6),tb=rnd(ivec2(b.zw),16);
  // 星形の葉先
  float star=0.;for(int k=0;k<3;k++){int n=k==0?52:k==1?67:84;vec2 g=p*float(n)+float(k)*.31;ivec2 b0=ivec2(floor(g));for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec2 c=wrap(b0+ivec2(x,y),n);vec2 d=g-(vec2(b0+ivec2(x,y))+rnd2(c,30+k));float r=length(d),arm=.42+.58*pow(abs(cos(atan(d.y,d.x)*3.+rnd(c,33+k)*6.)),2.);star=max(star,(1.-smoothstep(.1,.78*arm+.08,r))*(.5+.5*rnd(c,36+k)));}}
  float fine=noise(p*230.,230,33);
  h=dome*.034+small*.013+star*.0062+(fine-.5)*.0018-.022;
  vec3 dark=vec3(.022,.052,.010),mid=mix(vec3(.085,.17,.018),vec3(.15,.215,.022),tone),tip=mix(vec3(.32,.42,.045),vec3(.42,.46,.08),tb);
  float lit=sat(dome*.55+small*.35-.22); col=mix(dark,mid,lit); col=mix(col,tip,star*sat(lit*1.1)*.62); col*=.8+.4*fine;
  float litter=step(.965,rnd(ivec2(b.zw),40)); vec2 L=leafShape((fract(w*13.)-.5)*rot(tone*6.)*2.6,2); if(litter>0.&&L.x>0.){col=leafColor(tb,.6)*(1.-.4*L.y);h+=.004;}
  ro=.88; ao=mix(.38,1.,sat(dome*.6+small*.55-.12)); ex=star;
}
void mud(vec2 p){
  float a=fbm(p*4.,4,2,5),b=fbm(p*17.,17,12,4),g=noise(p*210.,210,14);
  float ridge=1.-abs(2.*fbm(p*7.,7,22,4)-1.);
  h=(a-.5)*.034+(b-.5)*.013+ridge*.007+(g-.5)*.0011-.004;
  col=mix(vec3(.040,.024,.014),vec3(.120,.076,.045),sat(a*.75+b*.45-.12)); col*=.85+.3*g;
  vec4 c=cells(p*21.,21,5,.9); float peb=smoothstep(.40,.18,c.x)*step(.965,rnd(ivec2(c.zw),15)); h+=peb*.007; col=mix(col,mix(vec3(.075,.06,.05),vec3(.15,.125,.10),rnd(ivec2(c.zw),18)),peb);
  vec4 t=cells(p*12.,12,25,1.); vec2 L=leafShape((fract(p*12.)-.5)*rot(rnd(ivec2(t.zw),26)*6.)*2.8,2); if(rnd(ivec2(t.zw),27)>.95&&L.x>0.){col=leafColor(rnd(ivec2(t.zw),28),.72);h+=.003;}
  ro=mix(.34,.60,sat(b*1.3-.1)); ao=.66+.4*sat(a*.5+b*.6);
}
vec3 pebbleColor(float k,float v){vec3 c=k<.34?vec3(.17,.19,.21):k<.55?vec3(.34,.33,.31):k<.72?vec3(.30,.215,.13):k<.86?vec3(.25,.12,.085):vec3(.12,.155,.125);return c*(.65+.7*v);}
void gravel(vec2 p){
  col=vec3(.10,.085,.062)*(.7+.6*noise(p*180.,180,1)); h=(fbm(p*20.,20,2,3)-.5)*.006-.010; ro=.7; ao=.5;
  for(int k=0;k<4;k++){int n=k==0?44:k==1?24:k==2?13:7;vec2 w=p*float(n)+(vec2(noise(p*float(n)*2.,n*2,50+k),noise(p*float(n)*2.,n*2,60+k))-.5)*.35;
    vec4 c=cells(w,n,70+k*9,.75);float e=c.y-c.x;ivec2 id=ivec2(c.zw);if(k>1&&rnd(id,71+k)>(k==2?.55:.36))continue;
    float d=smoothstep(.04,.42,e),r=.5/float(n)*2.4;if(d<=.02)continue;float hh=sqrt(d)*r*.42-.012+rnd(id,73+k)*.004;
    if(hh>h){h=hh;float v=rnd(id,72+k);col=pebbleColor(rnd(id,75+k),v)*(.82+.36*fbm(p*130.,130,80,2));col=mix(col,vec3(.5),smoothstep(.93,1.,sin(dot(p,rot(v*6.)[0])*90.+v*40.+noise(p*30.,30,3)*3.))*.35*step(.7,v));ao=mix(.35,1.,d);}}
}
// 割れ目までの本当の距離。隣の石との中間線をすべて調べる
vec2 slabAt;vec3 slab(vec2 p,int n,int s,float jit){ivec2 i=ivec2(floor(p));vec2 q=fract(p),near=vec2(0);float a=9.;ivec2 id=i,at=ivec2(0);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec2 o=ivec2(x,y),c=wrap(i+o,n);vec2 d=vec2(o)+.5+(rnd2(c,s)-.5)*jit-q;float r=dot(d,d);if(r<a){a=r;near=d;id=c;at=o;}}
  float e=9.;for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ivec2 o=at+ivec2(x,y),c=wrap(i+o,n);vec2 d=vec2(o)+.5+(rnd2(c,s)-.5)*jit-q;if(dot(d-near,d-near)>1e-4)e=min(e,dot(.5*(d+near),normalize(d-near)));}
  slabAt=near;return vec3(e,vec2(id));}
void setts(vec2 p){ // 石畳: 大きさの違う石を隙間なく敷く乱張り
  vec2 q=p+(vec2(noise(p*20.,20,1),noise(p*20.,20,2))-.5)*.014;vec3 v=slab(q*5.,5,3,.92);ivec2 id=ivec2(v.yz);float e=v.x*2.4/5.;
  float sd=.016-e+(noise(p*70.,70,6)-.5)*.010;float top=smoothstep(.005,-.016,sd),dome=smoothstep(.0,-.075,sd);float g=fbm(p*70.,70,8,3),big=fbm(p*11.,11,18,3);
  vec3 stone=mix(vec3(.175,.185,.205),vec3(.36,.35,.335),rnd(id,7));stone=mix(stone,vec3(.31,.245,.20),step(.80,rnd(id,9))*.75);stone=mix(stone,vec3(.17,.215,.20),step(.84,rnd(id,19))*.7);
  float crystal=rnd(ivec2(p*430.),10);stone*=.74+.32*g+.16*(crystal-.5)+.34*(big-.5);
  float vein=1.-smoothstep(.0,.035,abs(fbm(p*5.,5,28,4)-.42-.16*rnd(id,30)));stone*=1.-vein*.22;
  float lichen=smoothstep(.62,.70,fbm(p*15.,15,28,4))*step(.5,rnd(id,29));stone=mix(stone,vec3(.36,.39,.27),lichen*.5);
  float mossy=fbm(p*8.,8,38,3);vec3 joint=mix(vec3(.05,.04,.03),vec3(.085,.145,.024),smoothstep(.34,.56,mossy))*(.55+.9*noise(p*170.,170,39));
  col=mix(joint,stone*(.80+.2*dome),top);h=mix(-.014+noise(p*110.,110,40)*.008*mossy*1.6,-.001+dome*.007+(g-.5)*.004+(big-.5)*.005+(rnd(id,11)-.5)*.009+dot(-slabAt*.48,rnd2(id,12)-.5)*.035,top);
  ro=mix(.92,.56,top);ao=mix(.42,1.,smoothstep(.012,-.03,sd));ex=top;
}
void sand(vec2 p){
  float w=fbm(p*3.,3,2,3),ph=p.y*17.+w*5.2+sin(p.x*6.283*2.)*.35;float s=fract(ph);float rip=s<.68?s/.68:(1.-s)/.32;rip=rip*rip*(3.-2.*rip);
  float amp=smoothstep(.26,.62,fbm(p*4.,4,12,3));float g=noise(p*380.,380,5),g2=rnd(ivec2(p*560.),6);
  h=rip*.0082*amp+(w-.5)*.016+(g-.5)*.0011-.004;col=mix(vec3(.56,.43,.275),vec3(.76,.62,.43),sat(rip*amp*.45+w*.6));
  col*=.86+.22*g;col=mix(col,vec3(.12,.09,.075),step(.972,g2)*.7);col=mix(col,vec3(.86,.80,.70),step(g2,.02)*.6);
  vec4 c=cells(p*15.,15,20,.9);float r=rnd(ivec2(c.zw),21);vec2 q=(fract(p*15.)-.5)*rot(r*70.);
  if(r>.965){vec2 v=q-vec2(0,-.16);float a=atan(v.x,v.y),R=length(v);float in_=min(.36-R,(1.05-abs(a))*R);if(in_>0.){col=mix(vec3(.80,.52,.42),vec3(.88,.80,.72),.5+.5*sin(R*60.))*(.8+.2*cos(a*22.));h+=.007*smoothstep(0.,.08,in_);}}
  ro=.84;ao=.84+.16*rip;ex=g2;
}
void main(){vec2 p=vUv;h=0.;ro=.8;ao=1.;ex=0.;col=vec3(0);
  if(uKind==0)snow(p);else if(uKind==1)leaves(p,true);else if(uKind==2)moss(p);else if(uKind==3)mud(p);else if(uKind==4)gravel(p);else if(uKind==5)setts(p);else sand(p);
  oColor=vec4(max(col,0.),1.);oInfo=vec4(h,ro,ao,ex);}`

export function bakeTiles(gl, size) {
  const prog = new Program(gl, FULL_VS, FS, 'tiles'), levels = Math.log2(size) + 1
  const make = format => {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex)
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, format, size, size, 7)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, w, gl.REPEAT)
    return tex
  }
  const color = make(gl.SRGB8_ALPHA8), info = make(gl.RGBA16F), fbo = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, size, size); gl.disable(gl.BLEND)
  for (let k = 0; k < 7; k++) {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, color, 0, k)
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, info, 0, k)
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1])
    prog.use({ uKind: k }); full(gl)
  }
  for (const t of [color, info]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY) }
  gl.deleteFramebuffer(fbo)
  return { color, info, size }
}
