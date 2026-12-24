/* The glass sidebar on a computer (Rozh, 2026-12-23). On a page with moving light the sidebar is clear glass over
   that same light: same colours, same movement, and it bends toward the open tab and the pointer. On a page
   without it the glass closes up in the page's own colour and nothing in it moves; drawing then stops completely.
   How clear it is follows one slider in Settings. With moving backgrounds off, or on another theme, the
   sidebar is the usual one. Only the panel itself is painted, so it costs very little.
   Depends on: pageSky (sky.js), motionOn (features.js), state. */
const sideGlass = (()=>{
  const FS = ()=>`precision highp float;
uniform vec2 R,O,M,V,N;uniform float px,ph,t,A,D,W,G,cov,emp,see,hs,js;uniform vec4 P,J,H;uniform vec3 B,T;
${window.PAGE_LOOKS}
float hh(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float rb(vec2 p,vec4 r,float k){vec2 h=r.zw*.5,q=abs(p-r.xy-h)-h+k;return min(max(q.x,q.y),0.)+length(max(q,0.))-k;}
vec2 nr(vec2 p,vec4 r,float k){vec2 e=vec2(1.,0.);return normalize(vec2(rb(p+e,r,k)-rb(p-e,r,k),rb(p+e.yx,r,k)-rb(p-e.yx,r,k))+1e-4);}
float lum;
// the same light as the page (PAGE_LOOKS in glow.js), at this place in the window
vec3 sky(vec2 z){float m=max(min(R.x,R.y),R.x*.62);vec2 p=vec2(z.x-.5*R.x,.5*R.y-z.y)/m;
 vec2 d=p-M;float g=exp(-dot(d,d)*5.5)*A;vec2 q=p-V*g*.5+vec2(-d.y,d.x)*g*.24*clamp(length(V)*2.2,0.,1.)-d*g*.2;
 vec2 j=vec2(J.x+J.z*.5-.5*R.x,.5*R.y-J.y-J.w*.5)/m,u=p-j;q-=u*exp(-dot(u*vec2(2.2,5.),u*vec2(2.2,5.))*1.6)*.42*js;
 vec3 c=c0+(looks(q,vec2(z.x/R.x,1.-z.y/R.y),g)+(c1*.5+c3*.1)*g*.14)*G;lum=clamp(dot(c-c0,vec3(1.15)),0.,1.);return c;}
vec3 tone(vec3 c){c=1.-exp(-c*1.28);return mix(c,c*c*(3.-2.*c),.22);}
void main(){vec2 p=O+vec2(gl_FragCoord.x,ph-gl_FragCoord.y)/px;float dp=rb(p,P,26.);
 vec2 np=nr(p,P,26.);float e=exp(dp/9.),jr=min(J.w*.5,24.);vec2 z=p+np*e*30.;
 float dj=rb(p,J,jr),pill=ss(.8,-.8,dj)*js;
 if(dj<1.){vec2 nj=nr(p,J,jr);z+=nj*exp(dj/6.)*22.*js;z=mix(z,J.xy+J.zw*.5,.10*pill);}
 vec3 c=sky(z);float lm=lum;
 float gl=exp(-max(dj,0.)/20.)*js,dh=rb(p,H,min(H.w*.5,22.)),hv=ss(1.,-1.,dh)*.55+.45*exp(-max(dh,0.)/15.);
 vec2 cu=(p-N)/vec2(120.,56.);float near=exp(-dot(cu,cu));
 c+=(c1+c3*.10)*gl*.55+(c1*.7+c3*.10)*hv*hs*(.35+.5*near);c=tone(c);
 // a still page: only the page's own colour is behind the glass
 float lt=ss(.4,.7,B.r)*cov;vec3 back=mix(B,T,clamp(lm+gl*.55+hv*hs*(.2+.4*near),0.,1.4)*emp);c=mix(c,back,cov);
 vec3 tint=mix(mix(vec3(.043,.10,.085),tone(c0+c1*.42),.6),mix(B,vec3(1.),.35*ss(.4,.7,B.r)+.075),cov);
 c=mix(tint,c,see);
 c=mix(c,mix(vec3(1.),vec3(.04,.17,.15),lt),ss(1.,-1.,dh)*hs*cov*(1.-emp)*mix(.09,.055,lt)*(1.-pill));
 c*=1.-.10*lt*js*exp(-max(dj,0.)/5.)*(1.-pill);
 c=mix(c,vec3(1.),pill*mix(.13+.05*ss(J.y+J.w,J.y,p.y),.92,lt));
 float rim=ss(-1.7,-.5,dp)*ss(.9,-.3,dp),tl=.5+.5*dot(np,normalize(vec2(-.55,-.85))),dm=length(p-N);
 c+=rim*(.07+.34*tl*tl+.16*(1.-tl)*(1.-tl)+.4*exp(-dm*dm/16000.)*D*max(1.-cov,emp))*mix(1.,.45,cov);c+=exp(dp/5.)*.045*(1.-cov);c-=lt*rim*.13;
 if(dj<2.&&dj>-4.){vec2 nj=nr(p,J,jr);float r2=ss(-1.7,-.5,dj)*ss(.9,-.3,dj),q=.5+.5*dot(nj,normalize(vec2(-.4,-.9)));c+=r2*js*(1.-lt)*(.10+.40*q*q+.14*(1.-q)*(1.-q));}
 gl_FragColor=vec4(c+(hh(gl_FragCoord.xy)-.5)/170.,1.);}`;
  const html = document.documentElement, NAMES = 'R O M V N px ph X Y Z t A D W G cov emp see hs js P J H c0 c1 c2 c3 B T'.split(' ');
  const mk = x=>({x, v:0, to:x}), sp = (s, k, c, dt)=>{ for(let i = 0; i < 3; i++){ s.v += ((s.to - s.x) * k - s.v * c) * dt / 3; s.x += s.v * dt / 3; } };
  const box = ()=>({t:mk(0), b:mk(0), l:mk(0), r:mk(0)}), j = box(), h = box(), hs = mk(0), js = mk(0), D = mk(0), nx = mk(0), ny = mk(0), cov = mk(1), emp = mk(0), see = mk(.35);
  let cv = null, gl = null, U = {}, dead = false, host = null, rect = null, raf = 0, last = 0, seen = 0, first = true, moving = 0, look = null, kind = '', early = null, soft = false, born = 0, tries = 0;
  const TABS = '.navbtn[data-view],.rico-side-item,.rico-side-chat';
  const find = ()=>[...document.querySelectorAll('#app .bottomnav,#app>.rico-side')].find(e=>e.offsetWidth > 40 && getComputedStyle(e).visibility !== 'hidden') || null;
  const can = ()=>!dead && !!state.account && !isPhoneLayout() && motionOn() && !/\btheme-|see-through/.test(html.className) && (!html.classList.contains('rail-outside') || html.classList.contains('rico-own'));
  function setup(){
    cv = document.createElement('canvas'); cv.className = 'side-glass-cv'; cv.setAttribute('aria-hidden', 'true');
    gl = cv.getContext('webgl', {antialias:false, alpha:false, powerPreference:'low-power', preserveDrawingBuffer:true});
    /* The browser can take a drawing back (the Mac slept, or many were open): the glass is made again by itself.
       Only a device that cannot draw it at all goes without. */
    const own = cv, bad = again=>{ if(cv !== own) return false; dead = true; cancelAnimationFrame(raf); raf = 0; cv.remove(); cv = gl = null; html.classList.remove('side-glass', 'side-ink');
      if(again){ if(performance.now() - born > 60000) tries = 0; setTimeout(()=>{ dead = false; sync(); }, Math.min(30000, 60 * 3 ** tries++)); } return false; };
    if(!gl) return bad(true);
    born = performance.now();
    const sh = (k, s)=>{ const o = gl.createShader(k); gl.shaderSource(o, s); gl.compileShader(o); return o; }, pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}')); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS())); gl.linkProgram(pr);
    if(!gl.getProgramParameter(pr, gl.LINK_STATUS)){ console.warn('sidebar glass', gl.getProgramInfoLog(pr)); return bad(gl.isContextLost()); }
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for(const n of NAMES) U[n] = gl.getUniformLocation(pr, n);
    cv.addEventListener('webglcontextlost', e=>{ e.preventDefault(); bad(true); });
    return true;
  }
  /* Where the panel is. The app's sidebar is a full column, so its panel stands 12 px in; Rico's is already one. */
  function measure(){
    const r = host.getBoundingClientRect(), own = host.classList.contains('rico-side');
    rect = own ? {left:r.left, top:r.top, width:r.width, height:r.height} : {left:r.left + 12, top:12, width:Math.max(20, r.width - 24), height:innerHeight - 24};
    const s = cv.style; s.left = rect.left + 'px'; s.top = rect.top + 'px'; s.width = rect.width + 'px'; s.height = rect.height + 'px';
    const X = soft ? .5 : Math.min(1.5, devicePixelRatio || 1), w = Math.round(rect.width * X), hh = Math.round(rect.height * X);
    if(cv.width !== w || cv.height !== hh){ cv.width = w; cv.height = hh; }
  }
  /* No graphics chip, or one too slow for the page's light (glow.js decides): the glass is drawn small too, a few
     times a second, and rests with the page, so it never takes the time a press needs. */
  const follow = ()=>{ look = pageSky.look() || look; if(!soft && look?.rest){ soft = true; measure(); } };
  const tabNow = ()=>host.querySelector(host.classList.contains('rico-side') ? '.rico-side-item.on,.rico-side-chat.on' : '.navbtn.active[data-view]');
  /* A row scrolled half out of sight keeps its light inside the panel. */
  const put = (o, r, now)=>{ for(const [k, v] of [['t', r.top], ['b', r.bottom], ['l', r.left], ['r', r.right]]){ o[k].to = v; if(now){ o[k].x = v; o[k].v = 0; } } };
  const page = ()=>html.classList.contains('dark') ? [0, 0, 0, .055, .17, .125] : [.949, .949, .969, .70, .84, .775];
  let trying = null, pg = page(), pgTo = pg;
  function sync(){
    const want = can() ? find() : null;
    if(!want || (!cv && !setup())){
      if(html.classList.contains('side-glass')) html.classList.remove('side-glass', 'side-ink');
      if(cv?.isConnected) cv.remove(); host = null; first = true; return;
    }
    const other = host && host !== want && host.className !== want.className;
    if(other) hs.to = hs.x = hs.v = 0;
    host = want; if(cv.parentNode !== host) host.prepend(cv);
    html.classList.add('side-glass'); measure();
    kind = pageSky.kind; follow();
    const dark = html.classList.contains('dark'), still = !kind || !dark;   // a light page: its breath of colour on the page's own white
    const at = early?.isConnected ? early : tabNow(), r = at?.getBoundingClientRect();
    js.to = r?.width ? 1 : 0; if(r?.width) put(j, r, js.x < .05 || first || other);
    cov.to = still ? 1 : 0; emp.to = kind && still ? 1 : 0;
    const clear = (trying ?? sideClear()) / 100; see.to = still && !emp.to ? clear * 35 / 85 : clear;
    pgTo = page();
    if(html.classList.contains('look-now')) first = true;   // the whole look changes at once
    if(first){ cov.x = cov.to; emp.x = emp.to; see.x = see.to; js.x = js.to; pg = [...pgTo]; first = false; }
    html.classList.toggle('side-ink', !dark && cov.x > .52);
    wake();
  }
  const wake = ()=>{ seen = performance.now(); if(!raf && host && cv){ last = soft ? seen - 120 : seen; raf = requestAnimationFrame(tick); } };
  function draw(){
    const f = (n, x)=>gl.uniform1f(U[n], x), c = x=>Math.min(1, Math.max(0, x)), L = look;
    gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(U.R, innerWidth, innerHeight); gl.uniform2f(U.O, rect.left, rect.top); f('px', cv.width / rect.width); f('ph', cv.height); f('X', L?.X || 1); f('Y', L?.Y || 1); f('Z', L?.Z ?? 1);
    gl.uniform2f(U.M, L?.M[0] || 0, L?.M[1] || 0); gl.uniform2f(U.V, L?.V[0] || 0, L?.V[1] || 0); gl.uniform2f(U.N, nx.x, ny.x);
    f('t', L?.t || 4); f('A', L?.A || 0); f('D', c(D.x)); f('W', L?.W || 0); f('G', Math.max(.6, L?.G ?? 1)); f('cov', c(cov.x)); f('emp', c(emp.x)); f('see', c(see.x)); f('hs', c(hs.x)); f('js', c(js.x));
    gl.uniform4f(U.P, rect.left, rect.top, rect.width, rect.height);
    for(const [n, o] of [['J', j], ['H', h]]) gl.uniform4f(U[n], o.l.x, o.t.x, Math.max(1, o.r.x - o.l.x), Math.max(1, o.b.x - o.t.x));
    const k = L?.ink || [.02, .05, .04, .11, .478, .337, .059, .29, .282, .549, .941, .753];
    ['c0', 'c1', 'c2', 'c3'].forEach((n, i)=>gl.uniform3f(U[n], k[i * 3], k[i * 3 + 1], k[i * 3 + 2])); gl.uniform3f(U.B, pg[0], pg[1], pg[2]); gl.uniform3f(U.T, pg[3], pg[4], pg[5]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function tick(now){
    raf = 0; if(!host?.isConnected || !cv) return; if(document.hidden || html.classList.contains('moment')){ last = now; if(!document.hidden) raf = requestAnimationFrame(tick); return; }
    const lit = cov.to < .5 || emp.to > .5, idle = now - seen;
    if(soft && now - last < 120){ raf = requestAnimationFrame(tick); return; }
    if((soft ? idle > 5000 : !lit && idle > 1500 && cov.x > .995) && !moving){ draw(); return; }   // a still page: the drawing stops completely
    raf = requestAnimationFrame(tick);
    // Nobody near it: as often as the page's own light, and it waits with it while a list scrolls.
    if(idle > 1500 && !(look?.W > .01) && (now - last < 46 || window.lightWaits?.())) return;
    const dt = Math.min(soft ? .12 : .06, (now - last) / 1000); last = now;
    follow();
    if(moving){ measure(); const r = tabNow()?.getBoundingClientRect(); if(r?.width) put(j, r, true); if(now > moving) moving = 0; }
    // the edge in front runs ahead, the one behind follows: the glass stretches like a drop
    const dn = j.t.to > j.t.x; sp(j.t, dn ? 120 : 260, dn ? 21 : 28, dt); sp(j.b, dn ? 260 : 120, dn ? 28 : 21, dt); sp(j.l, 240, 28, dt); sp(j.r, 240, 28, dt);
    for(const o of [h.t, h.b, h.l, h.r]) sp(o, 190, 25, dt);
    sp(hs, 90, 18, dt); sp(js, 90, 19, dt); sp(D, 60, 15, dt); sp(nx, 70, 15.5, dt); sp(ny, 70, 15.5, dt); sp(cov, 46, 13.6, dt); sp(emp, 46, 13.6, dt); sp(see, 40, 12.6, dt);
    const e2 = 1 - Math.exp(-dt * 9); pg = pg.map((x, i)=>x + (pgTo[i] - x) * e2);
    const dark = html.classList.contains('dark'), k = !dark && cov.x > .52; if(html.classList.contains('side-ink') !== k) html.classList.toggle('side-ink', k);
    draw();
  }
  addEventListener('pointermove', e=>{
    if(!host || e.pointerType !== 'mouse') return;
    const inside = rect && e.clientX > rect.left && e.clientX < rect.left + rect.width;
    if(!inside){ if(D.to || hs.to){ D.to = 0; hs.to = 0; wake(); } return; }
    if(!D.to && D.x < .03){ nx.x = e.clientX; ny.x = e.clientY; nx.v = ny.v = 0; }
    nx.to = e.clientX; ny.to = e.clientY; D.to = 1;
    const b = e.target.closest?.(TABS);
    if(b && host.contains(b)){ put(h, b.getBoundingClientRect(), hs.x < .04); hs.to = 1; } else hs.to = 0;
    wake();
  }, {passive:true});
  document.addEventListener('pointerleave', ()=>{ D.to = hs.to = 0; wake(); });
  // The light starts toward a tab the moment it is pressed; let go elsewhere, it returns.
  document.addEventListener('pointerdown', e=>{ const b = e.button === 0 && host && e.target.closest?.('.navbtn[data-view],.rico-side-item,.rico-side-chat'); if(!b || !host.contains(b)) return; early = b; put(j, b.getBoundingClientRect()); js.to = 1; wake(); setTimeout(()=>{ early = null; sync(); }, 650); }, true);
  document.addEventListener('focusin', e=>{ if(!host?.contains(e.target)) return; const b = e.target.closest(TABS); if(b?.matches(':focus-visible')){ put(h, b.getBoundingClientRect(), hs.x < .04); hs.to = 1; wake(); } });
  document.addEventListener('focusout', e=>{ if(host?.contains(e.target)){ hs.to = 0; wake(); } });
  document.addEventListener('visibilitychange', wake);
  document.addEventListener('scroll', e=>{ if(host && e.target === host || host?.contains(e.target)){ const r = tabNow()?.getBoundingClientRect(); if(r) put(j, r, true); hs.to = 0; wake(); } }, {capture:true, passive:true});
  addEventListener('resize', ()=>{ first = true; sync(); });
  // The app draws itself again (another page, language or theme): the glass goes back in before anything is shown.
  const start = ()=>{ const app = document.getElementById('app'); if(app) new MutationObserver(()=>{ if(cv && host && !host.isConnected) sync(); }).observe(app, {childList:true, subtree:true});
    // Folding, full screen or going to Rico can change which sidebar stands there without the page being drawn again.
    new MutationObserver(()=>{ if(dead || !state.account) return; const want = can() ? find() : null; if(want !== host) sync(); }).observe(html, {attributes:true, attributeFilter:['class']}); };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  return {sync, preview(x){ trying = x; sync(); }, fold(){ hs.to = hs.x = 0; moving = performance.now() + 520; wake(); for(const ms of [50, 160, 540]) setTimeout(()=>{ if((can() ? find() : null) !== host) sync(); }, ms); }};
})();
