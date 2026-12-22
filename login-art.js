/* The sign-in's kitchen table (look C, picked by Rozh on 2026-12-22): a set table seen from above, with the
   light from the top left. Each corner is its own small drawing, so the things stay in their corners on every
   screen size and the middle stays free for the PIN. */
const LOGIN_TABLE = (()=>{
  const g = (x, y, inside, more = '')=>`<g transform="translate(${x} ${y})${more}">${inside}</g>`;
  const plate = (x, y, r, on)=>g(x, y, `<circle cx="${r * .07}" cy="${r * .1}" r="${r}" fill="#00000026"/><circle r="${r}" fill="#fff"/><circle r="${r * .72}" fill="#eceeef"/><circle r="${r * .7}" cy="${-r * .015}" fill="#fbfcfc"/>${on}`);
  const cheese = r=>`<path d="M${-r * .42} ${r * .05}C${-r * .5} ${-r * .35} ${-r * .1} ${-r * .5} ${r * .12} ${-r * .4}S${r * .5} ${-r * .05} ${r * .4} ${r * .2} ${-r * .1} ${r * .48} ${-r * .42} ${r * .05}z" fill="#dde1e2"/><path d="M${-r * .42} 0C${-r * .5} ${-r * .4} ${-r * .1} ${-r * .52} ${r * .12} ${-r * .44}S${r * .46} ${-r * .1} ${r * .36} ${r * .12} ${-r * .1} ${r * .4} ${-r * .42} 0z" fill="#fff"/>`;
  const tomato = (x, y, r)=>g(x, y, `<circle cx="${r * .12}" cy="${r * .16}" r="${r}" fill="#00000030"/><circle r="${r}" fill="#d8361f"/><path d="M${-r * .7} ${-r * .3}A${r * .8} ${r * .8} 0 0 1 ${r * .1} ${-r * .8}" stroke="#ff9c86" stroke-width="${r * .12}" fill="none" stroke-linecap="round"/><path d="${[0, 72, 144, 216, 288].map(a=>`M0 0L${(Math.cos(a * Math.PI / 180) * r * .55).toFixed(1)} ${(Math.sin(a * Math.PI / 180) * r * .55).toFixed(1)}`).join('')}" stroke="#2c7a3e" stroke-width="${r * .16}" stroke-linecap="round"/>`);
  const leaf = (x, y, s, a)=>g(x, y, '<path d="M3 5C30-22 72-22 104 5 72 32 30 32 3 5z" fill="#00000024"/><path d="M0 0C28-28 70-28 100 0 70 28 28 28 0 0z" fill="#2f8b46"/><path d="M0 0C28 28 70 28 100 0z" fill="#246f38"/><path d="M4 0H92" stroke="#8fd19c" stroke-width="2.4"/>', ` rotate(${a}) scale(${s})`);
  const lemon = (x, y, r)=>g(x, y, `<circle cx="${r * .1}" cy="${r * .14}" r="${r}" fill="#00000026"/><circle r="${r}" fill="#f4c21d"/><circle r="${r * .84}" fill="#fff6d2"/>${[0, 45, 90, 135, 180, 225, 270, 315].map(a=>`<path transform="rotate(${a})" d="M${r * .12} ${-r * .05}L${r * .7} ${-r * .24}A${r * .74} ${r * .74} 0 0 1 ${r * .7} ${r * .2}z" fill="#f9d654"/>`).join('')}`);
  const fork = g(395, 250, '<path d="M5 9V-150M-15-215v45q0 20 20 20t20-20v-45M5-215v60" stroke="#00000022" stroke-width="11"/><path d="M0 0V-160M-20-222v45q0 20 20 20t20-20v-45M0-222v60" stroke="#c9d0d3" stroke-width="10"/>', ' rotate(14)').replace('<g ', '<g class="lt-fork" fill="none" stroke-linecap="round" ');
  const knife = g(905, 760, '<path d="M-3 8h16v-110h-16z" fill="#00000022"/><rect x="-8" y="-100" width="16" height="104" rx="8" fill="#22312b"/><path d="M-8-100V-230Q14-205 14-100z" fill="#d5dbde"/>', ' rotate(-12)');
  const corner = (at, box, inside)=>`<svg class="lt lt-${at}" viewBox="${box}" aria-hidden="true">${inside}</svg>`;
  return corner('tl', '0 0 440 330', plate(170, 150, 150, cheese(150) + leaf(-10, -10, .5, -30)) + fork)
    + corner('bl', '0 400 380 400', tomato(80, 470, 52) + tomato(180, 545, 66) + leaf(40, 640, 1.1, -24) + leaf(130, 690, .9, 24) + lemon(300, 710, 58))
    + corner('tr', '900 0 380 400', leaf(1010, 90, 1, 18) + leaf(1080, 170, 1.2, -32) + tomato(1190, 120, 60) + lemon(1180, 320, 50) + tomato(950, 60, 34))
    + corner('br', '860 440 420 360', plate(1120, 640, 170, cheese(150) + tomato(56, 60, 24) + tomato(-62, 58, 20) + leaf(-20, -30, .6, 14)) + knife);
})();
