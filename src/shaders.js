// 1 フレームを作るシェーダー。順番は render.js を参照
import { COMMON } from './glsl.js'

// ---- 1. 組み立て: 見えている範囲を真上から見た「高さ」と「色」にまとめる
export const COMPOSE = COMMON + `
in vec2 vUv;uniform vec4 uWin;uniform sampler2D uField,uMap;uniform sampler2DArray uTileC,uTileI;uniform float uTime,uTile,uRaw;
layout(location=0) out vec4 oH;layout(location=1) out vec4 oC;
// 同じタイルの繰り返しが目に付かないよう、ずらして縮めたもう 1 枚と場所ごとに入れ替える
void fetch(vec2 t,float k,vec2 gx,vec2 gy,float m,out vec4 c,out vec4 i){
  if(k==5.)m=0.;vec2 u=t.yx*vec2(.83,-.83)+.37;if(k==0.||k==6.)u=t*vec2(-.83,.83)+.37;
  if(m<1.){c=textureGrad(uTileC,vec3(t,k),gx,gy);i=textureGrad(uTileI,vec3(t,k),gx,gy);}
  if(m>0.){vec4 a=textureGrad(uTileC,vec3(u,k),gx,gy),b=textureGrad(uTileI,vec3(u,k),gx,gy);if(m>=1.){c=a;i=b;}else{c=mix(c,a,m);i=mix(i,b,m);}}}
void main(){
  vec2 p=uWin.xy+vUv*uWin.zw;vec4 M=texture(uMap,p/WORLD),F=texture(uField,p/WORLD);float s=clamp(M.r,0.,6.);float i=min(floor(s),5.),f=s-i;
  vec2 t=p/uTile,gx=dFdx(t),gy=dFdy(t);float sw=smoothstep(.46,.54,fbm(p*.75,0,7,3));vec4 ca,ia;fetch(t,i,gx,gy,sw,ca,ia);
  if(f>.002){vec4 cb,ib;fetch(t,i+1.,gx,gy,sw,cb,ib);
    // 境目は高いほうを勝たせる。葉が雪から顔を出し、石の目地に砂がたまる
    float w=smoothstep(.36,.64,f+(ib.r-ia.r)*14.*f*(1.-f)*4.);ca=mix(ca,cb,w);ia=mix(ia,ib,w);}
  float press=F.g,d=F.r,H=ia.r*(1.-.72*press)+d;vec3 c=ca.rgb;float ro=ia.g,ao=ia.b;
  float sn=sat(1.-s),lf=sat(1.-abs(s-1.)),ms=sat(1.-abs(s-2.)),md=sat(1.-abs(s-3.)),gr=sat(1.-abs(s-4.)),st=sat(1.-abs(s-5.)),sa=sat(s-5.);
  float n=noise(p*48.,0,9),n2=fbm(p*9.,0,19,3);
  c*=mix(1.,.80+.42*M.a,1.-.7*sn);
  c=mix(c,c*vec3(.86,.92,1.),sn*press*.6);
  float bare=sn*smoothstep(-.088,-.125,d+(n-.5)*.03);c=mix(c,vec3(.16,.105,.065)*(.6+.8*n),bare*.8);   // 深い底に土がのぞく
  float torn=lf*smoothstep(.15,.6,press)*smoothstep(.16,.44,n2+press*.12);c=mix(c,vec3(.042,.025,.015)*(.5+.9*n),torn*.90);H-=torn*.012;
  c*=1.-ms*press*.46;c=mix(c,c*vec3(.66,.60,.56),md*press*.55);ro=mix(ro,.26,md*press*.7);
  c=mix(c,c*vec3(.60,.52,.47),sa*smoothstep(-.012,-.05,d)*.75);                                          // 掘ると湿った砂が出る
  c*=1.+.9*max(0.,d)*sa*6.;
  c=mix(c,vec3(.060,.036,.022)*(.7+.6*n),sat(F.a)*.86);                                                  // 靴が運んだ泥
  // 水: 地面の高さが水位より低ければ、差がそのまま水深になる
  float table=M.g;if(s>5.2)table+=swash(p.y,uTime);float still=step(.0,M.g)*step(s,5.2)+step(5.2,s);float seep=md*F.b;
  float wd=(table-H)*max(still,seep);if(md>.5&&M.g<0.)wd=(M.g*.6-H)*seep;
  float damp=max(st*smoothstep(.015,.27,F.b),max(smoothstep(-.035,.004,table-H)*step(2.4,s),max(md*.42,sa*F.b)));
  float porous=mix(1.,mix(.5,.30,st),damp);c*=porous;ro=mix(ro,mix(.30,.16,st),damp*.85);
  if(uRaw>.5){c=ca.rgb;}
  oH=vec4(H,wd,ro,press);oC=vec4(max(c,0.),ao);}`

// 散らばった落ち葉。1 枚が 1 つの四角で、地面と同じ 2 枚の画像へ描き込む
export const LEAF_VS = COMMON + `
layout(location=0) in vec4 aPos;layout(location=1) in vec4 aLook;uniform vec4 uWin;uniform sampler2D uField;out vec2 vQ;flat out vec4 vL;flat out float vH;flat out vec2 vTilt;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vec4 F=textureLod(uField,aPos.xy/WORLD,0.);vL=aLook;vQ=c*1.06;
  vH=F.r+.012+aLook.w*.012;vTilt=(vec2(fract(aLook.y*17.),fract(aLook.y*31.))-.5)*.02*(1.-F.g);
  vec2 p=aPos.xy+rot(-aPos.w)*(vQ*aLook.x);gl_Position=vec4((p-uWin.xy)/uWin.zw*2.-1.,0.,1.);if(aPos.z>.004)gl_Position=vec4(9.);}`
export const LEAF_FS = COMMON + `
in vec2 vQ;flat in vec4 vL;flat in float vH;flat in vec2 vTilt;layout(location=0) out vec4 oH;layout(location=1) out vec4 oC;
void main(){int type=int(vL.z);vec2 L=leafShape(vQ,type);if(L.x<=0.)discard;float k=type==1?mix(.64,.86,vL.y):vL.y;
  vec3 c=leafColor(k,vL.w*.5)*(.78+.34*fract(vL.y*91.))*(1.-.32*L.y)*(.85+.3*noise(vQ*6.+vL.y*50.,0,3));
  oH=vec4(vH+dot(vQ,vTilt)+(1.-smoothstep(0.,.16,L.x))*.004,-1.,.52,0.);oC=vec4(c,1.);}`

// ---- 水面: 高さ h と速さ v の 2 つだけで波を伝える
export const WAVE = COMMON + `
in vec2 vUv;uniform sampler2D uWave,uField,uMap;uniform vec4 uBox;uniform vec2 uPx;uniform vec4 uDrop[8];uniform int uDrops;uniform float uTime;out vec4 o;
void main(){vec2 p=uBox.xy+vUv*uBox.zw;vec2 w=texture(uWave,vUv).rg;float s=texture(uMap,p/WORLD).r,wet=step(.004,texture(uMap,p/WORLD).g);
  float l=texture(uWave,vUv-vec2(uPx.x,0)).r+texture(uWave,vUv+vec2(uPx.x,0)).r+texture(uWave,vUv-vec2(0,uPx.y)).r+texture(uWave,vUv+vec2(0,uPx.y)).r;
  float v=(w.y+(l*.25-w.x)*.92)*.988,h=w.x+v+(l*.25-w.x)*.12; // 最後の項は、格子の目の細かさで残るざらつきを消す
 
  for(int i=0;i<uDrops;i++){float d=length(p-uDrop[i].xy)/uDrop[i].z;h-=uDrop[i].w*exp(-d*d*3.);}
  o=vec4(clamp(h*wet,-.4,.4),v*wet,0.,1.);}`

// ---- 3. 光: 斜めから見た画面の 1 画素ごとに、地面のどこが見えるかをたどって明るさを決める
export const LIGHT = COMMON + `
uniform vec3 uSun,uSunC,uSky,uSkyHi,uSkyLo;uniform float uTime,uDapple,uRain;uniform vec4 uLamp[4];
float canopy(vec2 p,float t){vec2 q=p*.62+vec2(sin(t*.23)*.12,cos(t*.19)*.10);float a=fbm(q,0,81,3),b=noise(q*4.6+sin(t*.5)*.10,0,91);return smoothstep(.44,.60,a*.72+b*.28);}
vec3 lamps(vec3 P,vec3 N,float wrap){vec3 c=vec3(0);for(int i=0;i<4;i++){if(uLamp[i].w<=0.)continue;vec3 d=vec3(uLamp[i].xy,.72)-P;float r2=dot(d,d);d/=sqrt(r2);c+=vec3(1.,.47,.15)*uLamp[i].w*max(0.,(dot(N,d)+wrap)/(1.+wrap))/(.35+r2*1.5);}return c;}
`
export const GROUND = LIGHT + `
in vec2 vUv;uniform vec4 uWin,uCam;uniform vec2 uHPx;uniform sampler2D uH,uC,uMap,uShade,uRefl,uWave,uField;uniform vec4 uBox;uniform int uMode;uniform float uTop,uFlat;out vec4 o;
vec2 win(vec2 p){return (p-uWin.xy)/uWin.zw;}
float hAt(vec2 p){return textureLod(uH,win(p),0.).r;}
float ggx(float nh,float r){float a=r*r;a*=a;float d=nh*nh*(a-1.)+1.;return a/(PI*d*d);}
vec3 heat(float t){return mix(mix(vec3(.03,.05,.14),vec3(.10,.42,.52),sat(t*3.)),mix(vec3(.98,.72,.18),vec3(1.,.96,.82),sat(t*3.-2.)),sat(t*3.-1.));}
void main(){
  float ky=uTop>.5?1.:KY,kz=uTop>.5?0.:KZ;vec2 sc=(vec2(vUv.x,1.-vUv.y)-.5)*uCam.zw;
  // 高い所から低い所へ順に探し、最初にぶつかった地面を見えている地面とする
  vec2 p=vec2(uCam.x+sc.x,uCam.y+sc.y/ky);float h=0.;
  if(kz>0.){float hi=.085,lo=-.165,prev=hi,pd=1.;for(int i=1;i<=16;i++){float t=mix(hi,lo,float(i)/16.);vec2 q=vec2(p.x,uCam.y+(sc.y+t*kz)/ky);float dd=t-hAt(q);
      if(dd<=0.){float k=pd/(pd-dd);h=mix(prev,t,k);break;}prev=t;pd=dd;h=t;}
    p.y=uCam.y+(sc.y+h*kz)/ky;}
  vec2 uv=win(p);vec4 A=textureLod(uH,uv,0.);vec4 M=texture(uMap,p/WORLD);float s=M.r;
  vec2 e=uHPx*uWin.zw*1.0;vec2 g=vec2(hAt(p+vec2(e.x,0))-hAt(p-vec2(e.x,0)),hAt(p+vec2(0,e.y))-hAt(p-vec2(0,e.y)))/(2.*e);
  vec2 e2=e*3.;vec2 g2=vec2(hAt(p+vec2(e2.x,0))-hAt(p-vec2(e2.x,0)),hAt(p+vec2(0,e2.y))-hAt(p-vec2(0,e2.y)))/(2.*e2);g=mix(g,g2,.35);
  vec2 mg=vec2(texture(uMap,(p+vec2(.3,0))/WORLD).b-texture(uMap,(p-vec2(.3,0))/WORLD).b,texture(uMap,(p+vec2(0,.3))/WORLD).b-texture(uMap,(p-vec2(0,.3))/WORLD).b)/.6;
  float sn=sat(1.-s),sa=sat(s-5.),md=sat(1.-abs(s-3.)),ms=sat(1.-abs(s-2.)),st=sat(1.-abs(s-5.));
  g*=mix(1.,.8,ms);vec3 N=normalize(vec3(-g-mg*.55,1.)),V=vec3(0.,kz>0.?KZ:0.,kz>0.?KY:1.),L=uSun,Hv=normalize(L+V);
  // 影: 太陽へ向かって高さの画像をたどる
  float occ=0.,j=rnd(ivec2(gl_FragCoord.xy),3);float reach=(.095-A.r)/max(L.z,.12);for(int i=0;i<10;i++){float t=reach*pow((float(i)+.4+j*.6)/10.,1.4);occ=max(occ,(hAt(p+L.xy*t)-(A.r+.0015+L.z*t))/(t*.16+.0035));}
  float shadow=1.-sat(occ);vec2 px=1./vec2(textureSize(uShade,0));float sh=0.;for(int i=0;i<5;i++){vec2 q=i==4?vec2(0):vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.);sh+=textureLod(uShade,vUv+q*px*1.4,0.).r;}sh*=.2;
  float cano=mix(1.,canopy(p,uTime),uDapple);float sun=shadow*(1.-sh*.93)*mix(.10,1.,cano);
  float wide=textureLod(uH,uv,3.6).r,wider=textureLod(uH,uv,5.2).r;float ao=exp(-max(0.,wide-A.r)*34.-max(0.,wider-A.r)*15.);
  vec4 C=textureLod(uC,uv,0.);vec3 alb=C.rgb;ao*=mix(C.a,1.,.25);ao*=1.-sh*.28;float ro=clamp(A.b,.08,1.);
  float nl=max(0.,dot(N,L));vec3 P=vec3(p,A.r);
  // 雪は中へ入った光が青くにじみ出る。ほかは普通の拡散
  float wrapped=sat((dot(N,L)+.35)/1.35);vec3 dif=uSunC*sun*mix(nl,mix(nl,wrapped,.6),sn);
  vec3 amb=mix(uSkyLo,uSky,N.z*.5+.5)*ao;amb+=sn*vec3(.05,.12,.26)*(1.-ao)*lum(uSky)*2.2;
  vec3 bounce=alb*uSunC*sun*.10*(1.-ao);
  vec3 lam=lamps(P,N,.15)*mix(ao,1.,.3);
  vec3 col=alb*(dif+amb+lam)+bounce;
  // コケと葉は日なたの縁が透ける
  col+=ms*alb*alb*uSunC*sun*pow(sat(1.-N.z),1.)*2.2;
  float nh=max(0.,dot(N,Hv)),fr=.04+.96*pow(1.-sat(dot(V,Hv)),5.);vec3 spec=uSunC*sun*nl*ggx(nh,ro)*fr*.35*(1.-ro*.6);col+=spec;
  // 雪と砂のきらめき: 粒ごとに決まった向きが、光と視線の間に来たときだけ光る
  if(sn+sa>.01){ivec2 cc=ivec2(floor(p*150.));vec2 q=fract(p*150.)-.5;float r=rnd(cc,5);vec3 gn=normalize(vec3((rnd2(cc,6)-.5)*1.5,1.));float gl=pow(max(0.,dot(gn,Hv)),260.)*step(.80,r)*smoothstep(.5,.1,length(q));col+=(sn*9.+sa*2.2*uSunC)*uSunC*gl*sun*1.3;}
  float wd=A.g;
  // ぬれた面の映り込み
  vec2 ruv=vUv+N.xy*vec2(.05,-.05);vec4 R=textureLod(uRefl,ruv,ro*6.);vec3 sky=mix(uSkyLo,uSkyHi,sat(.55+N.y*.9));vec3 env=sky*(1.-R.a)+R.rgb;
  float wetness=sat((.55-ro)*2.6);col+=env*wetness*(.05+.30*pow(1.-sat(dot(N,V)),2.))*ao*mix(1.,.45,st);
  if(wd>0.){ // 水の中
    vec2 wp=(p-uBox.xy)/uBox.zw;vec2 rip=vec2(0);float still=sat(1.-abs(s-4.));
    if(wp.x>0.&&wp.x<1.&&wp.y>0.&&wp.y<1.){vec2 q=2./vec2(textureSize(uWave,0));rip=vec2(textureLod(uWave,wp+vec2(q.x,0),0.).r-textureLod(uWave,wp-vec2(q.x,0),0.).r,textureLod(uWave,wp+vec2(0,q.y),0.).r-textureLod(uWave,wp-vec2(0,q.y),0.).r)*4.5;}
    vec2 fl=vec2(0,-uTime*.32);float amp=mix(.03,.20,still)+sa*.22;vec2 fp=p*vec2(5.5,3.2);
    rip+=amp*(vec2(noise(fp+fl*2.,0,61),noise(fp*1.1+fl*2.3+9.,0,62))-.5)+amp*.7*(vec2(noise(fp*2.7+fl*4.+3.,0,63),noise(fp*2.9+fl*4.4,0,64))-.5);
    if(uRain>.01)for(int k=0;k<2;k++){vec2 q=p*5.+float(k)*7.3;ivec2 c=ivec2(floor(q));float ph=fract(uTime*1.1+rnd(c,20+k)),al=step(.45,rnd(c+int(uTime*1.1+rnd(c,20+k)),22));vec2 d=fract(q)-.5-(rnd2(c,24)-.5)*.4;float r=length(d);rip+=uRain*al*d/max(r,.02)*sin((r-ph*.45)*60.)*exp(-pow((r-ph*.45)*16.,2.))*(1.-ph)*1.1;}
    vec3 Nw=normalize(vec3(-rip,1.));vec2 off=Nw.xy*min(wd,.25)*.7;vec4 B=textureLod(uC,win(p+off),0.);
    float ca=0.;if(still+sa>.05){vec2 cq=p*3.4+rip*.6;vec4 c1=cells(cq+vec2(uTime*.12,-uTime*.36),0,33,.95),c2=cells(cq*1.37+vec2(-uTime*.10,-uTime*.30)+4.,0,34,.95);ca=pow(sat(1.-(c1.y-c1.x)*2.6),3.)*pow(sat(1.-(c2.y-c2.x)*1.9),2.)*2.6;}
    float dep=wd;vec3 absorb=exp(-dep*mix(vec3(9.,2.6,1.9),vec3(16.,22.,30.),md));vec3 scat=mix(mix(vec3(.045,.17,.17),vec3(.03,.12,.17),sa),vec3(.075,.050,.032),md);
    vec3 under=B.rgb*(uSunC*sun*nl*(1.+ca*sat(dep*14.)*1.6)+uSky*ao+lam);under=mix(scat*(uSky*1.3+uSunC*.30*mix(1.,sun,.6)),under,absorb);
    vec4 Rw=textureLod(uRefl,vUv+vec2(Nw.x,-Nw.y)*vec2(.09,.13),1.2);vec3 sk=mix(uSkyLo,uSkyHi,sat(.5+Nw.y*2.4+(fbm(p*.55+vec2(uTime*.05,uTime*.02),0,70,3)-.5)*2.2));vec3 ew=sk*(1.-Rw.a)+Rw.rgb;
    float F=.045+.62*pow(1.-sat(dot(Nw,V)),1.7);F=mix(F,.42,md*.8);vec3 wc=mix(under,ew,sat(F));
    vec3 hw=normalize(L+V);float gls=pow(max(0.,dot(normalize(vec3(Nw.xy*1.5,1.)),hw)),240.);vec2 tp=rot(.62)*p;float tw=smoothstep(.16,.52,noise(tp*21.+vec2(uTime*2.,-uTime*3.),0,67)*noise(rot(1.1)*p*33.-vec2(uTime*3.,uTime),0,68));wc+=uSunC*gls*tw*(1.-sh)*mix(.3,1.,cano)*.8*(1.-md);
    if(sa>.3){float gt=pow(sat(noise(p*vec2(9.,26.)+vec2(uTime*.9,uTime*.4),0,65)*noise(p*vec2(14.,34.)-vec2(uTime*.7,0),0,66)*1.9),7.);wc+=uSunC*gt*smoothstep(.02,.22,wd)*2.3;}
    float edge=smoothstep(0.,mix(.012,.004,md),wd);
    float fo=0.;if(sa>.3){float lace=cells(p*6.5+vec2(sin(uTime*.4)*.3,0.),0,35,1.).x;fo=smoothstep(.042,.0,wd)*smoothstep(.30,.62,lace+.35*(1.-smoothstep(0.,.02,wd)))+smoothstep(.62,.80,noise(vec2(p.x*2.2-uTime*.5,p.y*.7),0,36))*smoothstep(.45,.75,lace)*smoothstep(.30,.05,wd)*.7;}
    else if(still>.3)fo=smoothstep(.010,.0,wd)*.18*noise(p*40.,0,37);
    wc=mix(wc,(uSunC*.55*(1.-sh)+uSky)*.92,sat(fo));col=mix(col,wc,edge);
    if(uMode==2)N=Nw;}
  if(uMode==1){vec2 q=win(p);float v=A.r;vec3 c=v<0.?mix(vec3(.93,.93,.90),vec3(.03,.16,.42),sat(-v/.11)):mix(vec3(.93,.93,.90),vec3(.85,.30,.05),sat(v/.055));float ln=abs(fract(v/.01)-.5);col=c*(.80+.2*smoothstep(.03,.10,ln*1.));}
  else if(uMode==2)col=pow(vec3(N.x,-N.y,N.z)*.5+.5,vec3(2.2));
  else if(uMode==3)col=alb*.95;
  else if(uMode==4)col=vec3((sun*nl*.95+ao*.22));
  else if(uMode==5){col=vec3(lum(alb))*.35+vec3(.02);col=mix(col,vec3(.05,.45,.85),sat(wd>0.?.35+wd*4.:0.));col+=vec3(.05,.40,.5)*wetness*.8;}
  else if(uMode==6){vec4 F=texture(uField,p/WORLD);float m=max(sat(abs(F.r)/.07),max(F.g*.55,st*F.b));col=mix(vec3(lum(alb))*.10+vec3(.006,.009,.02),heat(m),smoothstep(.02,.12,m));}
  o=vec4(uMode>0?col*uFlat:col,1.);}`

// ---- 立ち絵(木・岩・人)。同じ頂点の計算で、本体・水面の映り込み・影の 3 回描く
export const SPRITE_VS = COMMON + `
layout(location=0) in vec4 aPos;layout(location=1) in vec4 aSize;layout(location=2) in vec4 aUv;uniform vec4 uCam;uniform int uPass;uniform vec3 uSun;uniform float uTime;out vec2 vUv;flat out vec3 vP;out float vUp;flat out vec4 vS;flat out float vSub;
void main(){vSub=-aPos.z;vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);vec2 q=c;if(aSize.w<0.)q.x=1.-q.x;vUv=aUv.xy+vec2(q.x,1.-c.y)*aUv.zw;vS=aSize;
  float up=(c.y-aPos.w)*aSize.y,x=(c.x-.5)*aSize.x;float sway=abs(aSize.w)>1.5?sin(uTime*1.3+aPos.x*2.)*.012*up*up:0.;vP=vec3(aPos.xy,max(up,0.));vUp=up;vec2 s;
  if(uPass==0)s=vec2(aPos.x+x+sway,aPos.y*KY-aPos.z*KZ-up);
  else if(uPass==1)s=vec2(aPos.x+x+sway,aPos.y*KY+aPos.z*KZ+up*.94+(c.y<.5?-.05:0.));
  else{float ht=(up/.95+aPos.z);vec2 d=-uSun.xy/max(uSun.z,.34)*ht;s=vec2(aPos.x+x+d.x,(aPos.y+d.y)*KY-min(up,0.)*.4);}
  gl_Position=vec4((s.x-uCam.x)/uCam.z*2.,-((s.y-uCam.y*KY)/uCam.w*2.),0.,1.);}`
export const SPRITE_FS = LIGHT + `
in vec2 vUv;flat in vec3 vP;in float vUp;flat in vec4 vS;flat in float vSub;uniform sampler2D uA,uN;uniform int uPass,uMode;uniform float uRound,uFlat;out vec4 o;
void main(){vec4 a=texture(uA,vUv);if(a.a<.004)discard;float al=a.a*vS.z;if(uRound>.5&&uPass<2)al*=mix(1.,.22,smoothstep(.0,.03,vSub)*step(vUp,vSub));if(uPass==2){o=vec4(smoothstep(.2,.8,a.a)*min(1.,vS.z*1.5));return;}
  vec3 c=pow(a.rgb/max(a.a,1e-3),vec3(2.2));vec3 n;float glow=0.;
  if(uRound>.5){ // 人物は法線の絵を持たない。ぼかした輪郭の傾きから丸みを作る
    vec2 px=1./vec2(textureSize(uA,0));float l=3.6;vec2 g=vec2(textureLod(uA,vUv+vec2(px.x*9.,0),l).a-textureLod(uA,vUv-vec2(px.x*9.,0),l).a,textureLod(uA,vUv+vec2(0,px.y*9.),l).a-textureLod(uA,vUv-vec2(0,px.y*9.),l).a);
    n=normalize(vec3(-g.x,g.y,.62)*vec3(1.5,1.5,1.));}
  else{vec4 t=texture(uN,vUv);n=t.rgb/max(t.a,1e-3)*2.-1.;glow=1.-smoothstep(.02,.12,n.z);n=normalize(n);if(vS.w<0.)n.x=-n.x;}
  // 画面の向き(右・上・手前)を世界の向き(東・南・上)へ直す
  vec3 N=normalize(vec3(n.x,-n.y*KY+n.z*KZ,n.y*KZ+n.z*KY));float nl=dot(N,uSun);
  vec2 gp=vec2(vP.x,vP.y+max(0.,vUp)*.2);float cano=mix(1.,canopy(gp+vec2(0.,-vUp*.4),uTime),uDapple*.8);
  float w=uRound>.5?.45:.25;vec3 sun=uSunC*sat((nl+w)/(1.+w))*mix(.16,1.,cano);float ground=smoothstep(-.02,.45,vUp);
  vec3 col=c*(sun+mix(uSkyLo,uSky,N.z*.5+.5)*mix(.52,1.,ground)*1.05+lamps(vec3(vP.xy,vUp),N,.3));
  float rim=pow(1.-sat(n.z),2.5)*sat(dot(normalize(vec2(N.x,N.y)+1e-4),normalize(uSun.xy+1e-4)));col+=uSunC*rim*c*(uRound>.5?1.5:.9)*cano;
  col+=glow*c*vec3(5.2,3.2,1.5);
  if(uMode==2)col=pow(n*.5+.5,vec3(2.2))*uFlat;else if(uMode==3)col=c*uFlat;else if(uMode==1||uMode>=4)col=vec3(lum(c))*.35*uFlat;
  o=vec4(col*al,al);}`

// ---- 草: 帯を曲げて描く。根元の踏み固めを読み、踏まれた分だけ倒れる
export const BLADE_VS = LIGHT + `
layout(location=0) in vec4 aPos;layout(location=1) in vec4 aLook;uniform vec4 uCam;uniform sampler2D uField;uniform vec4 uBody[2];uniform int uPass;out vec3 vC;out float vT;
void main(){float t=float(gl_VertexID>>1)/5.,side=float(gl_VertexID&1)*2.-1.;vec4 F=textureLod(uField,aPos.xy/WORLD,0.);float h=aPos.z,seed=aPos.w;
  float a=seed*6.283;vec2 dir=vec2(cos(a),sin(a)*.8);float wind=(noise(aPos.xy*.42-vec2(uTime*.75,uTime*.12),0,77)-.32)*.95+sin(uTime*2.7+seed*40.)*.05;
  vec2 bend=dir*aLook.x+vec2(1.,.12)*wind*.55;
  for(int i=0;i<2;i++){vec2 d=aPos.xy-uBody[i].xy;float r=length(d);bend+=d/max(r,.05)*uBody[i].w*smoothstep(uBody[i].z,.0,r)*1.5;}
  float flat_=smoothstep(.08,.75,F.g);bend=mix(bend,normalize(dir+vec2(.01))*2.6,flat_);float k=length(bend);vec2 bd=bend/max(k,.001);float ang=min(k,1.52)*pow(t,.85);
  vec3 q=vec3(bd*sin(ang)*h*t,cos(ang)*h*t);q.z+=F.r;float wdt=aLook.y*(1.-t*t*.92);vec2 s=vec2(aPos.x+q.x+side*wdt,(aPos.y+q.y)*KY-q.z*KZ);if(uPass==1)s.y=(aPos.y+q.y)*KY+q.z*KZ;
  gl_Position=vec4((s.x-uCam.x)/uCam.z*2.,-((s.y-uCam.y*KY)/uCam.w*2.),0.,1.);
  int kind=int(aLook.z);float v=fract(seed*13.7);vec3 root,tip;
  if(kind==0){root=vec3(.018,.050,.008);tip=mix(vec3(.14,.28,.03),vec3(.36,.42,.06),v);}else if(kind==1){root=vec3(.09,.10,.04);tip=mix(vec3(.34,.32,.10),vec3(.22,.34,.08),v);}
  else if(kind==2){root=vec3(.26,.22,.11);tip=mix(vec3(.52,.44,.20),vec3(.38,.44,.17),v);}else{root=vec3(.26,.18,.10);tip=mix(vec3(.48,.35,.17),vec3(.62,.50,.28),v);}
  float cano=mix(1.,canopy(aPos.xy,uTime),uDapple);vec3 N=normalize(vec3(bd*cos(ang)*-.6+vec2(side*.4,.3),.6));vec3 c=mix(root,tip,t*t*.4+t*.6);
  vC=c*(uSunC*(max(0.,dot(N,uSun))*.7+.42*t)*mix(.14,1.,cano)+uSky*mix(.35,1.,t)+lamps(vec3(aPos.xy,q.z),N,.5));vT=t;}`
export const BLADE_FS = `in vec3 vC;in float vT;uniform int uMode;uniform float uFlat;out vec4 o;void main(){vec3 c=vC;if(uMode>0)c=(uMode==3?vC*.8:vec3(dot(vC,vec3(.3)))*.3)*uFlat;o=vec4(c,1.);}`

// ---- 粒: 雪・雨・しぶき・ほこり・飛ぶ葉
export const DUST_VS = COMMON + `
layout(location=0) in vec4 aPos;layout(location=1) in vec4 aColor;layout(location=2) in vec4 aDir;uniform vec4 uCam;out vec2 vQ;out vec4 vC;flat out float vKind;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vQ=c;vC=aColor;vKind=aDir.z;vec2 s=vec2(aPos.x,aPos.y*KY-aPos.z*KZ);
  if(aDir.z<.5){vec2 v=aDir.xy;float l=length(v);vec2 d=l>1e-4?v/l:vec2(1,0);s+=d*c.x*(aPos.w+l)+vec2(-d.y,d.x)*c.y*aPos.w;}else s+=rot(aDir.x)*(c*vec2(1.,max(.25,abs(cos(aDir.y)))))*aPos.w;
  gl_Position=vec4((s.x-uCam.x)/uCam.z*2.,-((s.y-uCam.y*KY)/uCam.w*2.),0.,1.);}`
export const DUST_FS = COMMON + `in vec2 vQ;in vec4 vC;flat in float vKind;uniform vec3 uLit;out vec4 o;void main(){
  if(vKind<.5){float a=smoothstep(1.,.15,length(vQ))*abs(vC.a);o=vec4(vC.rgb*uLit*a,vC.a<0.?0.:a);}
  else{vec2 L=leafShape(vQ,int(vKind)-1);if(L.x<=0.)discard;o=vec4(leafColor(vC.r,.1)*(1.-.3*L.y)*uLit,1.);}}`

// ---- 5. 仕上げ
export const DOWN = `in vec2 vUv;uniform sampler2D uT;uniform vec2 uPx;uniform float uKnee;out vec4 o;void main(){vec3 c=vec3(0);for(int i=0;i<4;i++){vec2 q=vec2(float(i&1),float(i>>1))*2.-1.;vec3 t=textureLod(uT,vUv+q*uPx,0.).rgb;if(uKnee>0.){t=min(t,vec3(12.));float l=max(t.r,max(t.g,t.b));t*=smoothstep(uKnee,uKnee*2.4,l);}c+=t;}o=vec4(c*.25,1.);}`
export const UP = `in vec2 vUv;uniform sampler2D uT;uniform vec2 uPx;uniform float uGain;out vec4 o;void main(){vec3 c=vec3(0);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)c+=textureLod(uT,vUv+vec2(x,y)*uPx,0.).rgb*float((2-abs(x))*(2-abs(y)));o=vec4(c/16.*uGain,1.);}`
export const FINAL = COMMON + `in vec2 vUv;uniform sampler2D uT,uB;uniform float uTime,uShaft,uPlain,uAspect,uFade;uniform vec3 uShaftC,uTint;uniform vec2 uCamP;out vec4 o;
void main(){vec3 c=textureLod(uT,vUv,0.).rgb;if(uPlain>.5){o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);return;}
  c+=textureLod(uB,vUv,0.).rgb*.55;
  // 木立から差す光の帯
  if(uShaft>.01){vec2 q=vec2(vUv.x*uAspect,vUv.y);float a=q.x*.80+q.y*.52+uCamP.x*.10;float b=noise(vec2(a*4.+uTime*.05,1.),0,51)*.5+noise(vec2(a*9.-uTime*.08,2.),0,52)*.3+noise(vec2(a*23.+uTime*.1,3.),0,53)*.2;float f=pow(smoothstep(.30,.95,b),1.6)*smoothstep(-.1,1.1,vUv.y);c+=uShaftC*f*uShaft;}
  c*=uTint;vec2 v=vUv-.5;c*=1.-dot(v,v)*.62;
  float l=lum(c);c=mix(vec3(l),c,1.08);c=c*(1.+c/12.)/(1.+c*.82);c=pow(max(c,0.),vec3(1./2.2));c=mix(c,c*c*(3.-2.*c),.34);
  c+=(rnd(ivec2(gl_FragCoord.xy),int(uTime*24.)&255)-.5)*.014;o=vec4(c*uFade,1.);}`
