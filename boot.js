/* Runs first, from the page head (a separate file so the page's security
   policy can forbid inline scripts). Marks when the splash appeared and loads
   the stylesheet and fonts without blocking the first paint; app.js waits
   for the "cssready" event before lifting the splash. Text is Apple's system
   font (SF Pro and SF Arabic on Apple devices); Noto Kufi Arabic covers Kurdish
   and Arabic elsewhere, and Manrope draws the ricotta logo. */
window.__splashStart = performance.now();
/* The loading screen's light (Rozh, 2026-12-24): the Order page's green silk, on the same clock, so when the loading
   screen fades the light behind the page carries on where it was. Small and soft, and only while it shows. Without
   WebGL, or with motion off, the plain dark green picture under it stays. */
(function(){
  if(window.RICOTTA_MAC_SHELL === true || !window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var start = window.__splashStart, clock = function(){ return 4 + (performance.now() - start) / 1000; };
  requestAnimationFrame(function begin(){
    var box = document.getElementById('splash');
    if(!box){ if(document.readyState === 'loading') requestAnimationFrame(begin); return; }
    var cv = document.createElement('canvas'), gl = cv.getContext('webgl', {antialias:false, alpha:false, powerPreference:'low-power'});
    if(!gl) return;
    var pr = gl.createProgram();
    [[gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'], [gl.FRAGMENT_SHADER, 'precision highp float;uniform vec2 R;uniform float t,G;void main(){vec2 q=(gl_FragCoord.xy-.5*R)/max(min(R.x,R.y),R.x*.62);vec3 c0=vec3(.016,.034,.033),c1=vec3(.11,.478,.337),c2=vec3(.059,.29,.282),c3=vec3(.549,.941,.753);float s=(q.x*.86+q.y*.62)*2.7+.5*sin(q.y*1.7+t*.2)+.34*sin(q.x*2.3-t*.16),a=.5+.5*sin(s*1.9+t*.24),b=.5+.5*sin(s*1.15-t*.17+1.);vec3 c=mix(c0,c1,pow(a,1.7)*.86);c=mix(c,c2,pow(b,2.4)*.62);c+=c3*pow(a,16.)*.2+c3*pow(b,26.)*.1;c*=.62+.5*smoothstep(-.75,.7,q.x-q.y);c=c0+(c-c0)*G;c=1.-exp(-c*1.28);c=mix(c,c*c*(3.-2.*c),.22);gl_FragColor=vec4(c+(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/170.,1.);}']].forEach(function(x){ var o = gl.createShader(x[0]); gl.shaderSource(o, x[1]); gl.compileShader(o); gl.attachShader(pr, o); });
    gl.linkProgram(pr); if(!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    var k = Math.min(1, 640 / Math.max(innerWidth, innerHeight)); cv.width = innerWidth * k; cv.height = innerHeight * k;
    gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(gl.getUniformLocation(pr, 'R'), cv.width, cv.height);
    var T = gl.getUniformLocation(pr, 't'), G = gl.getUniformLocation(pr, 'G');
    cv.className = 'splash-light'; cv.setAttribute('aria-hidden', 'true'); box.prepend(cv);
    window.splashClock = clock;
    (function draw(){
      if(!cv.isConnected){ var x = gl.getExtension('WEBGL_lose_context'); if(x) x.loseContext(); window.splashClock = null; return; }
      var t = clock(), g = Math.min(1, (t - 4) / .7); gl.uniform1f(T, t); gl.uniform1f(G, .3 + .7 * g * (2 - g)); gl.drawArrays(gl.TRIANGLES, 0, 3); requestAnimationFrame(draw);
    })();
  });
})();
/* The Scan icon (Rozh, 2026-12-21): Ricotta opened as ./?scan=1 is its own Home Screen app with the
   scanner symbol, named Scan, that opens straight on the receipt camera. Safari reads these when
   "Add to Home Screen" is pressed on that address. */
window.RICOTTA_SCAN = /[?&]scan=1\b/.test(location.search);
if(window.RICOTTA_SCAN){
  var setHead = function(sel, attr, value){ var el = document.querySelector(sel); if(el) el.setAttribute(attr, value); };
  setHead('link[rel="manifest"]', 'href', 'manifest-scan.json');
  setHead('link[rel="apple-touch-icon"]', 'href', 'scan-touch-icon.png');
  setHead('meta[name="apple-mobile-web-app-title"]', 'content', 'Scan');
  document.title = 'Scan';
}
/* Opened from the Home Screen, or inside the iPhone app, on a phone or tablet:
   run as an app, not a web page. The page itself never scrolls; only the
   screen's content scrolls inside a frame that always fits the visible area
   (see style.css). */
(function(){
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true || window.RICOTTA_NATIVE_SHELL === true;
  if(standalone && window.matchMedia && matchMedia('(pointer: coarse)').matches) document.documentElement.classList.add('app-shell');
})();
/* Inside the Mac app (macos/): the app sets window.RICOTTA_MAC_SHELL before the page runs, and
   RICOTTA_SEE_THROUGH while "Always see-through" is on, and RICOTTA_THEME for its colour theme. Then the page leaves room for the window's
   buttons and, when see-through, lets the window's blurred background show (style.css). Browsers,
   phones and the iPhone app never set these, so nothing changes there. */
(function(){
  if(window.RICOTTA_MAC_SHELL !== true) return;
  document.documentElement.classList.add('mac-shell');
  if(window.RICOTTA_SEE_THROUGH === true) document.documentElement.classList.add('see-through');
  // The colour theme chosen in the Mac app, before anything paints (only known names).
  // RICOTTA_THEME is not used any more: one Ricotta look for everyone (2026-12-07).
})();
/* Light or dark before the first screen shows: the phone's setting unless Settings chose one. */
(function(){
  try{
    var mode = JSON.parse(localStorage.getItem('ricottaOrders:lookAtStart') || localStorage.getItem('ricottaOrders:darkMode') || 'null');
    if(mode === 'on' || (mode !== 'off' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.classList.add('dark');
  }catch(e){}
  // The strip behind the time and battery is the page's own colour from the very start (2026-12-11, Rozh:
  // it stayed green in light mode). An app opened from the Home Screen keeps the colour it opened with, so
  // it is set here, before anything shows, and never to the loading screen's green.
  var bar = document.querySelector('meta[name="theme-color"]');
  if(bar) bar.content = document.documentElement.classList.contains('dark') ? '#000000' : '#F2F2F7';
})();
/* Text follows the iPhone's or iPad's text size (Settings > Display & Brightness > Text Size), like
   Apple's own apps. WebKit gives the chosen size as the -apple-system-body font (17px at the standard
   size); the app's text is sized in rem, so the root size scales all of it. It stays between 85% and
   135% (Apple's largest standard size) so every screen still fits. Computers keep the browser's size.
   Checked again whenever the app comes back to the front. */
(function(){
  if(!(window.matchMedia && matchMedia('(pointer: coarse)').matches) || !(window.CSS && CSS.supports && CSS.supports('font', '-apple-system-body'))) return;
  function follow(){
    var probe = document.createElement('i');
    probe.style.font = '-apple-system-body';
    probe.style.position = 'absolute';
    document.documentElement.appendChild(probe);
    var px = parseFloat(getComputedStyle(probe).fontSize);
    probe.remove();
    if(px > 0) document.documentElement.style.fontSize = (Math.min(Math.max(px / 17, .85), 1.35) * 100).toFixed(2) + '%';
  }
  follow();
  document.addEventListener('visibilitychange', function(){ if(document.visibilityState === 'visible') follow(); });
})();
(function(){
  function sheet(href, media, onload){
    var link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = href;
    if(media) link.media = media;
    link.onload = onload;
    document.head.appendChild(link);
    return link;
  }
  sheet('style.css', null, function(){ window.__cssReady = true; document.dispatchEvent(new Event('cssready')); });
  sheet('fonts/fonts.css');
})();
