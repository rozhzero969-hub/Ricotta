/* Living light, drawn by the graphics chip: behind the order code (qrGlow) and behind the pages (pageLight).

   The light behind the order code (Rozh, 2026-12-23): green color opens from the middle like a flower (Bloom),
   then sinks and settles into a light rising from the bottom edge (Glow floor). It is one picture the whole
   way, so there is no moment where one motion stops and the other starts. The tiny dots and the code are
   drawn above it by qr-play.js. The light leans to the finger or mouse and a press sends a ring through it.
   Behind the code itself it stays dark enough for any camera. Without WebGL the plain dark page stays. */
(function(){
  const FS = `precision highp float;
uniform vec2 R,M,V,C;uniform float t,A,S,Q,D;uniform vec3 K;
const vec3 c0=vec3(.024,.043,.036),c1=vec3(.11,.478,.337),c2=vec3(.059,.29,.282),c3=vec3(.549,.941,.753);
// D: on a light page the same light is ink: it takes away instead of adding, so its shape and colour stay
vec3 dayInk(vec3 c,vec3 z,vec3 page){vec3 d=max(c-z,0.);float m=max(d.r,max(d.g,d.b));return page*exp(-(vec3(m)-d)*1.05-m*.42);}
float h(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float ss(float a,float b,float x){return smoothstep(a,b,x);}
float soft(float x){x=clamp(x,0.,1.);return x*x*x*(x*(x*6.-15.)+10.);}
vec2 warp(vec2 q){for(int i=1;i<5;i++){float f=float(i);q.x+=.62/f*sin(f*1.35*q.y+t*.34+f*1.7);q.y+=.56/f*cos(f*1.25*q.x-t*.27+f*2.3);}return q;}
void main(){
 float m=min(R.x,R.y);vec2 uv=gl_FragCoord.xy/R,p=(gl_FragCoord.xy-.5*R)/m;
 vec2 d=p-M;float g=exp(-dot(d,d)*5.5)*A;
 vec2 q=p-V*g*.6-d*g*.2;
 float kr=length(p-K.xy),ring=0.;if(K.z<3.){float w=kr-K.z*.95;ring=exp(-w*w*46.)*exp(-K.z*1.7);q+=(p-K.xy)/max(kr,.001)*ring*-.1;}
 float sink=soft((S-1.5)/4.2),rise=soft((S-1.9)/4.6),fall=soft((S-2.)/4.4);
 vec3 c=c0;
 // the flower: opens from the code, then flattens and sinks to the bottom edge
 if(fall<1.){float half_=.5*R.y/m;vec2 b=q-C;b.y+=sink*(half_+C.y)*.92;b.x*=mix(1.,.62,sink);b.y*=mix(1.12,1.9,sink);
  float x=1.-exp(-S*1.05),l=length(b),an=atan(b.y,b.x);
  float ed=x*max(1.45,R.x/m*.95)+.05*sin(an*3.+t*.6)*x*(1.-sink),w=l-ed;vec2 z=warp(q*.8);float n=.5+.5*sin(z.x+z.y);
  float in_=ss(.1,mix(-.5,-1.1,sink),w);
  c+=(mix(c1,c2,n)*in_*(.3+.56*n)+c3*exp(-abs(w)*(w>0.?14.:6.))*.5*(1.-x*.86)*ss(0.,.14,S)+c3*pow(n,8.)*.08*in_)*(1.-fall);}
 // the floor: rises as the flower comes down
 if(rise>0.){float x=q.x*m/R.x,b1=exp(-pow((x-.36*sin(t*.42))*4.4,2.)),b2=exp(-pow((x+.42*sin(t*.31+1.6))*4.,2.)),lean=exp(-pow((p.x-M.x)*2.1,2.))*A;
  float hh=(.13+.15*b1+.09*b2+.13*lean+.03*sin(x*5.+t*.6))*mix(1.7,1.,rise),y=(uv.y+ring*.12)/hh;
  float o=exp(-pow(max(y,0.)*.62,2.)),i=exp(-pow(max(y,0.)*1.08,2.)),k=exp(-pow(max(y,0.)*2.1,2.));
  float cool=clamp(1.-1.5*b1-.6*lean+.35*b2,0.,1.);
  c+=(mix(c1,c2,cool*.85)*o*.72+mix(c1,c3,.2)*i*.42+mix(c1,c3,.3)*k*.4*rise)*rise;}
 c+=(c1*.5+c3*.12)*g*.2+c3*ring*.12;
 // quieter right behind the code
 vec2 a=abs(p-C)/Q;float near=1.-ss(.85,1.55,length(max(a-.35,0.))/.65);c=c0+(c-c0)*(1.-.55*near);
 vec3 day=c;c=1.-exp(-c*1.28);c=mix(c,c*c*(3.-2.*c),.22);c=mix(c,dayInk(day,c0,vec3(.949,.955,.953)),D);
 gl_FragColor=vec4(c+(h(gl_FragCoord.xy)-.5)/170.,1.);}`;
  /* The light behind the pages (Rozh, 2026-12-24: her own choice for each page, all green). One picture holds all five
     movements, so a page never cuts to the next: the new movement flows in over the old one like water from the same
     side, both keep moving on the same clock, and the glass sidebar (side-glass.js) uses these very lines.
     1 silk, 2 northern lights, 3 bloom, 4 floor, 5 tide. X is the page before, Y this page, Z how far between them. */
  const LOOKS = `uniform float X,Y,Z;uniform vec3 c0,c1,c2,c3;
float ss(float a,float b,float x){return smoothstep(a,b,x);}
vec3 look(float k,vec2 q,float y,float g){
 if(k<1.5){float s=(q.x*.86+q.y*.62)*2.7+.5*sin(q.y*1.7+t*.2)+.34*sin(q.x*2.3-t*.16)+W*(.42*sin(q.x*3.1+t*1.5)+.2*sin(q.x*5.3-t*2.1));
  float a=.5+.5*sin(s*1.9+t*.24),b=.5+.5*sin(s*1.15-t*.17+1.);
  vec3 c=mix(c0,c1,pow(a,1.7)*.86);c=mix(c,c2,pow(b,2.4)*.62);c+=c3*pow(a,16.)*.2+c3*pow(b,26.)*.1;return c*(.62+.5*ss(-.75,.7,q.x-q.y))-c0;}
 if(k<2.5){float x=q.x*1.5+.24*sin(q.y*1.5+t*.23),a=.5+.5*sin(x*2.1+t*.21+sin(x*1.35-t*.17)*1.25),u=.5+.5*sin(x*3.4-t*.26+sin(x*.9+t*.14)*1.5),r=.9+.1*sin(x*17.+sin(x*4.+t*.4)*2.+t*.3),b=.4+.06*sin(x*2.1+t*.3)-g*.07;
  return c1*pow(a,1.6)*ss(b-.2,b+.12,y)*exp(-max(y-b,0.)*2.1)*r*1.35+c2*pow(u,1.8)*ss(b-.05,b+.26,y)*exp(-max(y-b-.14,0.)*2.1)*r*1.4+c3*pow(a,5.)*exp(-pow((y-b)*8.,2.))*.3+c1*.1;}
 if(k<3.5){vec2 b=q-vec2(0.,.34);float l=length(b),n=atan(b.y,b.x),w=l-(.7+.08*sin(t*.32)+.05*sin(n*3.+t*.5));vec2 z=q*.95;for(int i=1;i<4;i++){float f=float(i);z+=vec2(.62/f*sin(f*1.35*z.y+t*.34+f*1.7),.56/f*cos(f*1.25*z.x-t*.27+f*2.3));}
  float m=.5+.5*sin(z.x+z.y);return mix(c1,c2,m)*ss(.35,-.7,w)*(.3+.7*m)+c3*pow(m,8.)*.12*ss(.2,-.4,w)+mix(c1,c3,.4)*exp(-abs(w)*(w>0.?5.:7.))*.2+c2*.1;}
 if(k<4.5){float x=q.x,a=exp(-pow((x-.36*sin(t*.42))*2.6,2.)),b=exp(-pow((x+.42*sin(t*.31+1.6))*2.4,2.)),h=.2+.15*a+.11*b+.1*g+.03*sin(x*5.+t*.6);y=max(y,0.)/h;
  return mix(c1,c2,clamp(1.-1.5*a+.35*b,0.,1.)*.85)*exp(-pow(y*.62,2.))*.8+mix(c1,c3,.2)*exp(-pow(y*1.08,2.))*.4+mix(c1,c3,.3)*exp(-pow(y*2.1,2.))*.36+c2*.07;}
 vec3 c=c2*.08;for(int i=0;i<4;i++){float f=float(i),w=q.y-(.42-f*.36+.085*sin(q.x*(2.1+f*.5)+t*(.34-f*.05)+f*1.9)+.045*sin(q.x*4.3-t*.27+f)+g*.05);c+=mix(c1,c2,f*.3)*ss(.02,-.02,w)*exp(min(w,0.)*3.4)*(.62-f*.05)+c3*exp(-w*w*900.)*.09+c1*exp(-abs(w)*9.)*.1;}return c;}
vec3 looks(vec2 q,vec2 uv,float g){
 if(Z<=.001)return look(X,q,uv.y,g);if(Z>=.999)return look(Y,q,uv.y,g);
 float n=uv.x*.3+uv.y*.34+.18*(1.+sin(q.x*2.1+q.y*1.6+t*.3)),f=ss(n,n+.8,Z*1.8);vec2 d=vec2(.2,.16);vec3 c=vec3(0.);
 if(f<.999)c+=look(X,q-d*f,uv.y+.1*f,g)*(1.-f);if(f>.001)c+=look(Y,q+d*(1.-f),uv.y-.12*(1.-f),g)*f;return c;}
`;
  const SKY = `precision highp float;
uniform vec2 R,M,V,C;uniform float t,A,S,Q,G,L,W,E;uniform vec3 K,B,T;
${LOOKS}float h(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
 float m=min(R.x,R.y);vec2 uv=gl_FragCoord.xy/R,p=(gl_FragCoord.xy-.5*R)/max(m,R.x*.62);
 vec2 d=p-M;float g=exp(-dot(d,d)*5.5)*A;
 vec2 q=p-V*g*.5+vec2(-d.y,d.x)*g*.24*clamp(length(V)*2.2,0.,1.)-d*g*.2;
 float ring=0.;if(K.z<3.){float kr=length(p-K.xy),w=kr-K.z*.95;ring=exp(-w*w*46.)*exp(-K.z*1.7);q+=(p-K.xy)/max(kr,.001)*ring*-.12;}
 vec3 c=c0+(looks(q,uv,g)+(c1*.5+c3*.1)*g*.14+c3*ring*.1)*G;
 // W: a voice. Light comes up from below, where the words go in
 if(W>.002)c+=(c1*.95+c3*.3)*W*exp(-pow(uv.y*(2.9-1.3*W),2.))*(.7+.3*sin(q.x*2.6+t*1.2));
 // L: a light page keeps its own colour B and only takes a breath of T where the light passes
 float w=clamp(dot(c-c0,vec3(1.15)),0.,1.);
 c=1.-exp(-c*1.28);c=mix(c,c*c*(3.-2.*c),.22);c=mix(c,mix(B,T,w),L);
 // E: from the Home Screen the top melts into the strip behind the time
 if(E>0.)c=mix(B,c,ss(0.,E,1.-uv.y));
 gl_FragColor=vec4(c+(h(gl_FragCoord.xy)-.5)/170.,1.);}`;
  /* One ring for the moments that matter (Rozh, 2026-12-23: Bloom in green). C is its middle, Q its size: the page
     moves it (sign-in: the logo opens inside it). F: what is inside it, from the bloom's own petals (0) to the
     northern lights of Welcome back (1), so a right PIN lets the ring grow until its inside is the next screen. */
  const RING = `precision highp float;
uniform vec2 R,M,V,C;uniform float t,A,S,Q,D,G,F;uniform vec3 K;
const vec3 c0=vec3(.02,.043,.035),c1=vec3(.11,.478,.337),c2=vec3(.059,.29,.282),c3=vec3(.549,.941,.753);
// D: on a light page the same light is ink: it takes away instead of adding, so its shape and colour stay
vec3 dayInk(vec3 c,vec3 z,vec3 page){vec3 d=max(c-z,0.);float m=max(d.r,max(d.g,d.b));return page*exp(-(vec3(m)-d)*1.05-m*.42);}
float h(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float ss(float a,float b,float x){return smoothstep(a,b,x);}
vec2 warp(vec2 q){for(int i=1;i<5;i++){float f=float(i);q.x+=.62/f*sin(f*1.35*q.y+t*.34+f*1.7);q.y+=.56/f*cos(f*1.25*q.x-t*.27+f*2.3);}return q;}
void main(){
 float m=min(R.x,R.y);vec2 uv=gl_FragCoord.xy/R,p=(gl_FragCoord.xy-.5*R)/m;
 vec2 d=p-M;float g=exp(-dot(d,d)*5.5)*A;
 vec2 q=p-V*g*.4-d*g*.14;
 float kr=length(p-K.xy),ring=0.;if(K.z<3.){float w=kr-K.z*.95;ring=exp(-w*w*60.)*exp(-K.z*1.9);q+=(p-K.xy)/max(kr,.001)*ring*-.07;}
 vec2 b=q-C;float l=length(b),an=atan(b.y,b.x),r=max(Q,.0001);
 float ed=r*(1.+.026*sin(an*2.+t*.55)+.016*sin(an*3.-t*.41)+.012*sin(t*.9)),w=(l-ed)/min(r,.7);
 vec2 z=warp(q*.8);float n=.5+.5*sin(z.x+z.y),n2=.5+.5*sin(z.x*.8-z.y*1.2+1.3);
 float in_=ss(.03,-.62,w),born=ss(0.,.07,r);
 // around the ring: its own light falling off over the page, with slow folds in it
 vec3 c=c0+(mix(c1,c2,n)*exp(-max(w,0.)*1.05)*(.2+.5*n)+c1*pow(n2,3.)*.16)*born*(1.-in_);
 // inside: petals, darker toward the middle where the words stand
 vec3 petals=mix(c1,c2,n)*(.3+.6*n)*mix(.42,1.,ss(-.95,-.1,w))+c3*pow(n,8.)*.06;
 if(F>.001){float x=q.x*1.5+.24*sin(q.y*1.5+t*.23);
  float a=sin(x*2.1+t*.21+sin(x*1.35-t*.17)*1.25),u=sin(x*3.4-t*.26+sin(x*.9+t*.14)*1.5),rays=.86+.14*sin(x*17.+sin(x*4.+t*.4)*2.+t*.3),ba=.43+.06*sin(x*2.1+t*.3),y=uv.y+ring*.05;
  float cu=ss(ba-.17,ba+.1,y)*exp(-max(y-ba,0.)*2.5),cv=ss(ba-.05,ba+.24,y)*exp(-max(y-ba-.14,0.)*2.6);
  petals=mix(petals,c0+c1*pow(.5+.5*a,1.8)*cu*rays*1.25+c2*pow(.5+.5*u,2.)*cv*rays*1.25+c3*pow(.5+.5*a,5.)*exp(-pow((y-ba)*8.,2.))*.4,F);}
 c+=petals*in_;
 float si=.5+.5*sin(an+t*.33);
 c+=c3*(exp(-abs(w)*(w>0.?7.:13.))*(.2+.2*si)+exp(-w*w*900.)*(.12+.2*si))*G*born;
 c+=(c1*.5+c3*.12)*g*.16+c3*ring*.1;
 vec3 day=c;c=1.-exp(-c*1.28);c=mix(c,c*c*(3.-2.*c),.22);c=mix(c,dayInk(day,c0,vec3(.949,.955,.953)),D);
 gl_FragColor=vec4(c+(h(gl_FragCoord.xy)-.5)/170.,1.);}`;
  /* The kitchen streak (Rozh, 2026-12-23: Bloom that stops half way and turns into Halo, in apricot). One edge the
     whole way: it opens with petals inside, swings a little past its size, comes back, and while the petals fade
     the same edge has become the halo. F: how far to the next goal, as the bright part of the ring from the top. */
  const HALO = `precision highp float;
uniform vec2 R,M,V,C;uniform float t,A,S,Q,D,G,F;uniform vec3 K;
const vec3 c0=vec3(.036,.022,.02),c1=vec3(.847,.42,.2),c2=vec3(.52,.15,.225),c3=vec3(1.,.753,.541);
// D: on a light page the same light is ink: it takes away instead of adding, so its shape and colour stay
vec3 dayInk(vec3 c,vec3 z,vec3 page){vec3 d=max(c-z,0.);float m=max(d.r,max(d.g,d.b));return page*exp(-(vec3(m)-d)*1.5-m*.14);}
float h(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float ss(float a,float b,float x){return smoothstep(a,b,x);}
float soft(float x){x=clamp(x,0.,1.);return x*x*x*(x*(x*6.-15.)+10.);}
vec2 warp(vec2 q){for(int i=1;i<5;i++){float f=float(i);q.x+=.62/f*sin(f*1.35*q.y+t*.34+f*1.7);q.y+=.56/f*cos(f*1.25*q.x-t*.27+f*2.3);}return q;}
void main(){
 float m=min(R.x,R.y);vec2 p=(gl_FragCoord.xy-.5*R)/m;
 vec2 d=p-M;float g=exp(-dot(d,d)*5.5)*A,to=A*exp(-dot(d,d)*4.5);
 vec2 q=p-V*g*.3-d*g*.08;
 float kr=length(p-K.xy),ring=0.;if(K.z<3.){float w=kr-K.z*.95;ring=exp(-w*w*60.)*exp(-K.z*1.9);q+=(p-K.xy)/max(kr,.001)*ring*-.06;}
 vec2 b=q-C;float open=1.-exp(-S*1.5),set=soft((S-.7)/2.9),l=length(b),an=atan(b.y,b.x);
 float r=max(Q*(open*1.2-.2*set),.0001);
 float ed=r*(1.+mix(.045,.006,set)*sin(an*3.+t*.6)*open+mix(.02,.009,set)*sin(an*2.+t*.5)+.01*sin(t*.8)),w=(l-ed)/max(Q,.05)*.5;
 vec2 z=warp(q*1.1);float n=.5+.5*sin(z.x+z.y),si=.5+.5*sin(an+t*.33);
 float in_=ss(.05,-.42,w),born=ss(0.,.16,S),line0=exp(-w*w*1500.);
 vec3 c=c0;
 c+=(mix(c2,c1,n)*in_*(.34+.8*n)*mix(.45,1.,ss(-.5,-.05,w))+mix(c1,c3,.35)*exp(-abs(w)*(w>0.?9.:7.))*.8+c3*line0*.35)*(1.-set)*born;
 // the halo's own light; its bright part shows the way to the next goal
 float tu=fract(atan(b.x,b.y)/6.2831853+1.),lit=max(ss(0.,.05,tu)*(1.-ss(F-.03,F+.012,tu)),step(.999,F));
 float tip=exp(-pow(min(abs(tu-F),1.-abs(tu-F))*l*24.,2.))*step(.004,F)*step(F,.998);
 float o=exp(-abs(w)*(w>0.?4.3:9.)),line=exp(-w*w*2100.),near=exp(-abs(w)*26.);
 c+=(mix(c1,c2,si)*o*(.42+.34*si+.55*to)+mix(c1,c3,.35)*near*(.1+.42*lit)+c3*line*(.1+.62*lit+.35*to)+c3*tip*exp(-w*w*420.)*.9)*mix(.25,1.,set)*G*born;
 // sparks let go of the ring and rise
 for(int i=0;i<12;i++){float f=float(i),a=f*2.399+.4,li=fract(t*(.07+.013*mod(f,4.))+f*.37);vec2 s=C+r*vec2(cos(a),sin(a))*1.02+vec2(.05*sin(t*.7+f*2.),li*(.24+.05*mod(f,3.)));float e=length(p-s)*m;c+=c3*exp(-e*e*(.05+.03*mod(f,3.))*(900./m)*(900./m)*.16)*sin(li*3.1416)*.55*set*G;}
 c+=(c1*.5+c3*.12)*g*.1+c3*ring*.1;
 vec3 day=c;c=1.-exp(-c*1.28);c=mix(c,c*c*(3.-2.*c),.22);c=mix(c,dayInk(day,c0,vec3(.985,.968,.952)),D);
 gl_FragColor=vec4(c+(h(gl_FragCoord.xy)-.5)/170.,1.);}`;
  /* The colours, as [c0, c1, c2, c3, page, breath, L]. Light and dark, and Rico and a work page, only differ in these
     numbers, so the light flows from one into the other and never jumps. */
  const G1 = [.11,.478,.337], G2 = [.059,.29,.282], G3 = [.549,.941,.753];
  const INK = {
    rico:  [[.02,.05,.04], G1, G2, G3, [0,0,0], [0,0,0], 0],
    dark:  [[.016,.034,.033], G1, G2, G3, [0,0,0], [0,0,0], 0],
    light: [[.016,.034,.033], G1, G2, G3, [.949,.949,.969], [.70,.84,.775], 1],
  };
  /* No graphics chip (an old computer, some work machines), or only software imitating one: the light behind the
     pages is a still picture there, a new one for each page, so it never takes the time a press needs. */
  let chip = null;
  const noChip = ()=>{ if(chip === null){ const g = document.createElement('canvas').getContext('webgl', {failIfMajorPerformanceCaveat:true}), i = g?.getExtension('WEBGL_debug_renderer_info');
    chip = !!g && !/swiftshader|llvmpipe|software|basic render/i.test(g.getParameter(i ? i.UNMASKED_RENDERER_WEBGL : g.RENDERER) || ''); g?.getExtension('WEBGL_lose_context')?.loseContext(); } return !chip; };
  /* box: the layer to fill, under the dots. listen: where fingers land. spot: the square the code sits in. */
  function light(FS, box, {listen = box, spot = null, still = false, wide = false, live = null, ink = null, first = 1, top = null, from = 4, lost = null, day = null} = {}){
    const cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true'); cv.className = 'qg-canvas';
    const gl = cv.getContext('webgl', {antialias:false, alpha:false, powerPreference:'low-power'}), none = {look(){ return null; }, voice(){}, ink(){}, go(){}, hold(){}, stop(){}, replay(){}, seek(){}, mood(){}, pulse(){}, paint(){}};
    if(!gl) return none;
    if(lost) cv.addEventListener('webglcontextlost', e=>{ e.preventDefault(); if(alive) lost(); });
    const sh = (k, s)=>{ const o = gl.createShader(k); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}')); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if(!gl.getProgramParameter(pr, gl.LINK_STATUS)) return none;
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'a'), 2, gl.FLOAT, false, 0, 0);
    const U = {}; for(const n of ['R', 'M', 'V', 'C', 't', 'A', 'S', 'Q', 'K', 'G', 'F', 'L', 'D', 'W', 'E', 'X', 'Y', 'Z', 'c0', 'c1', 'c2', 'c3', 'B', 'T']) U[n] = gl.getUniformLocation(pr, n);
    box.prepend(cv);
    const soft = !still && noChip(); let resting = false;
    let W = 1, H = 1, q = soft ? .3 : 1, t = from, s = still ? 60 : 0, a = 0, to = 0, p = [0, 0], m = [0, 0], v = [0, 0], tr = [0, 0], k = [0, 0, 9], c = [0, 0], half = .4, raf = 0, last = 0, slow = 0, alive = true, gain = 1, goal = 1, vo = 0, voTo = 0, pace = 1, hurry = 1, ct = 0, crawl = 0, skip = false, held = false, X = first, Y = first, Z = 1, next = 0;
    const under = listen === document.documentElement ? listen : null;
    const flat = k=>INK[k].flat(), paint_ = ink ? flat(ink) : null; let want = paint_ && [...paint_];
    const size = r=>wide ? Math.max(Math.min(r.width, r.height), r.width * .62) : Math.min(r.width, r.height);
    const fit = ()=>{ const r = box.getBoundingClientRect(); if(!r.width) return; W = r.width; H = r.height; const n = size(r), e = spot?.getBoundingClientRect();
      if(e?.width){ c = [(e.left - r.left + e.width / 2 - W / 2) / n, -(e.top - r.top + e.height / 2 - H / 2) / n]; half = e.width / 2 / n; }
      // Soft light needs few pixels: drawn small and stretched, so phones stay cool.
      const x = Math.min(1, (under ? 640 : 1000) / Math.max(W, H)) * q; cv.width = Math.max(2, W * x | 0); cv.height = Math.max(2, H * x | 0); if(still || resting) draw(); };
    const put = (x, y)=>{ const n = size({width:W, height:H}); return [(x - W / 2) / n, -(y - H / 2) / n]; };
    // live: the page says where the ring is each frame, in its own pixels
    const draw = (dt = 0)=>{ const L = live?.(dt); if(L){ c = put(L.x, L.y); half = L.r / size({width:W, height:H}); gain = goal = L.g; gl.uniform1f(U.F, L.f); }
      gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(U.R, cv.width, cv.height); gl.uniform2f(U.M, ...m); gl.uniform2f(U.C, ...c); gl.uniform1f(U.Q, half);
      const lim = x=>Math.max(-1.1, Math.min(1.1, x * .42)); gl.uniform2f(U.V, lim(v[0]) + (m[0] - tr[0]) * .3, lim(v[1]) + (m[1] - tr[1]) * .3);
      if(paint_){ gl.uniform1f(U.X, X); gl.uniform1f(U.Y, Y); const e = Z * Z * (3 - 2 * Z); gl.uniform1f(U.Z, e); gl.uniform1f(U.E, top ? top() / H : 0); ['c0', 'c1', 'c2', 'c3', 'B', 'T'].forEach((n, i)=>gl.uniform3f(U[n], paint_[i * 3], paint_[i * 3 + 1], paint_[i * 3 + 2])); gl.uniform1f(U.L, paint_[18]); }
      gl.uniform1f(U.t, t); gl.uniform1f(U.D, day?.() ? 1 : 0); gl.uniform1f(U.G, gain); gl.uniform1f(U.W, vo); gl.uniform1f(U.A, a); gl.uniform1f(U.S, s); gl.uniform3f(U.K, ...k); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const tick = now=>{ raf = 0; if(!alive || !cv.isConnected) return; raf = requestAnimationFrame(tick);
      if(document.hidden || held || (under && under.classList.contains('moment'))){ last = ct = now; return; }   // out of sight, or behind a full-screen moment
      // A slow phone gets fewer pixels, and if that is still not enough the light simply rests as a still picture.
      const beat = now - ct; ct = now;
      { slow = slow * .95 + Math.min(beat, 160) * .05; if(slow > 26){ if(q > .45){ q -= .12; slow = 16; fit(); }else if(++crawl > 90 && !live){ rest(); return; } }else crawl = 0; }
      // Light this slow looks the same at 30 pictures a second, or 20 while nobody touches it, on any screen (some
      // show 120). While a list scrolls or a page slides in, the light waits: the whole chip belongs to that.
      if(under && window.lightWaits?.()){ last = now; return; }
      const calm = !live && Z >= 1 && vo < .004 && !voTo && a < .02 && !to && k[2] > 3 && s > 7 && Math.abs(goal - gain) < .01 && !want?.some((x, i)=>Math.abs(x - paint_[i]) > .002);
      if(under && now - last < (calm ? 46 : 30)) return;
      if(!under && calm && (skip = !skip)) return;
      const dt = Math.min(.07, (now - last) / 1000); last = now;
      if(want) for(let i = 0; i < 19; i++) paint_[i] += (want[i] - paint_[i]) * (1 - Math.exp(-dt * 3.2));
      // From one page's movement to the next. Pressed again half way, it finishes quicker and goes on from there.
      if(Z < 1){ Z = Math.min(1, Z + dt * (next ? 2.6 : 1.05)); if(Z >= 1 && next){ if(next !== Y){ X = Y; Y = next; Z = 0; } next = 0; } }
      pace += (hurry - pace) * (1 - Math.exp(-dt * 1.6)); vo += (voTo - vo) * (1 - Math.exp(-dt * (voTo > vo ? 11 : 4))); gain += (goal - gain) * (1 - Math.exp(-dt * 2.4)); t += dt * pace; s += dt; k[2] += dt; a += (to - a) * (1 - Math.exp(-dt * (to ? 3.4 : 1.5)));
      for(const i of [0, 1]){ v[i] += ((p[i] - m[i]) * 52 - v[i] * 14.4) * dt; m[i] += v[i] * dt; tr[i] += (m[i] - tr[i]) * (1 - Math.exp(-dt * 2.1)); }
      draw(dt); };
    // Too slow even so: it stays as a picture, and each page still gets its own.
    const rest = ()=>{ cancelAnimationFrame(raf); raf = 0; resting = true; X = Y = next || Y; Z = 1; next = 0; want?.forEach((x, i)=>{ paint_[i] = x; }); gain = goal; draw(); };
    const at = e=>{ const r = box.getBoundingClientRect(), n = size(r); return [(e.clientX - r.left - r.width / 2) / n, -(e.clientY - r.top - r.height / 2) / n]; };
    const on = {pointermove:e=>{ const z = at(e); if(a < .03 && !to){ m = [...z]; tr = [...z]; v = [0, 0]; } p = z; to = 1; }, pointerdown:e=>{ on.pointermove(e); k = [...p, 0]; },
      pointerup:e=>{ if(e.pointerType !== 'mouse') to = 0; }, pointerleave:()=>{ to = 0; }, pointercancel:()=>{ to = 0; }};
    if(!still) for(const n in on) listen.addEventListener(n, on[n]);
    const ro = new ResizeObserver(fit); ro.observe(box); if(spot) ro.observe(spot); fit();
    if(soft && !live){ s = 60; rest(); }
    else if(!still){ last = ct = performance.now(); raf = requestAnimationFrame(tick); }
    return {look(){ const lim = x=>Math.max(-1.1, Math.min(1.1, x * .42)); return {rest:soft || resting, t, A:a, W:vo, G:gain, M:m, X, Y, Z:Z * Z * (3 - 2 * Z), E:top ? top() : 0, V:[lim(v[0]) + (m[0] - tr[0]) * .3, lim(v[1]) + (m[1] - tr[1]) * .3], ink:paint_}; }, voice(x){ voTo = x > .015 ? x : 0; }, stop(){ alive = false; cancelAnimationFrame(raf); ro.disconnect(); for(const n in on) listen.removeEventListener(n, on[n]);
      // Handing the memory back takes a moment, so it waits until whatever just closed has finished moving.
      setTimeout(()=>{ gl.getExtension('WEBGL_lose_context')?.loseContext(); cv.remove(); }, 700); }, replay(){ if(!still) s = 0; }, seek(x){ s = x; }, live:true, canvas:cv, fit, hold(x){ held = x; },
      go(n, now = false){ if(now || resting){ X = Y = n; Z = 1; next = 0; if(resting) draw(); }else if(Z < 1){ if(n === X && !next){ [X, Y, Z] = [Y, X, 1 - Z]; }else next = n; }else if(n !== Y){ X = Y; Y = n; Z = 0; } },
      ink(name, now = false){ want = flat(name); if(now || still || resting) want.forEach((x, i)=>{ paint_[i] = x; }); if(still || resting) draw(); }, pulse(x, y){ if(!still) k = [...put(x, y), 0]; }, paint(){ if(still) draw(); }, mood(g, speed = 1){ goal = g; hurry = speed; if(still || resting){ gain = g; draw(); } }};
  }
  window.qrGlow = (box, o)=>light(FS, box, o);
  window.pageLight = (box, o)=>light(SKY, box, {ink:'rico', ...o, wide:true});
  window.PAGE_LOOKS = LOOKS;
  window.haloGlow = (box, o)=>light(HALO, box, o);
  window.ringGlow = (box, o)=>light(RING, box, o);
})();
