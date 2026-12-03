/* Browser-side Ricotta Assistant Live recovery. Use the actual viewer with fake network and time, so the
   tests never connect to the restaurant, fetch real frames, or send orders. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../receipts.js', import.meta.url), 'utf8');
const watcher = src.slice(src.indexOf('function rrWatchStream('), src.indexOf('// Check the connection from this device'));
const jpeg = () => new Response('fake jpeg', {headers:{'Content-Type':'image/jpeg'}});
const empty = status => new Response(null, {status});
const remoteFrame = (seq = 1) => ({ok:true, data:{online:true, image:'ZmFrZQ==', seq}});
const ready = {ok:true, data:{online:true}};
const rejected = status => ({ok:false, status});

async function run({direct, remote, tickets, onPaint, inspect}){
  let now = 100000, serial = 0, nextPolls = 0, finished;
  const complete = new Promise(resolve=>{ finished = resolve; });
  const ctl = new AbortController(), doc = new EventTarget();
  doc.hidden = false;
  const painted = [], revoked = [], slots = [], waits = [], requests = [];
  const image = {hidden:true, set src(url){ painted.push(url); onPaint?.(painted.length, ctl); }, removeAttribute(){}};
  const status = {hidden:false, textContent:''};
  const element = {querySelector:s=>s.endsWith('img') ? image : status, classList:{add(){}, remove(){}}};
  const sandbox = {
    rrWatchCursor:()=>({hide(){}, to(){}}),
    RR_WATCH_URL:'http://127.0.0.1:17692',
    document:doc, window:{}, t:key=>key, Response, Uint8Array, atob, AbortSignal,
    performance:{now:()=>now}, Date:{now:()=>now},
    URL:{createObjectURL:()=>`blob:fake/${++serial}`, revokeObjectURL:url=>revoked.push(url)},
    Image:class { decode(){ return Promise.resolve(); } },
    setInterval:f=>slots.push(f), clearInterval:()=>finished(),
    setTimeout:(f, ms)=>queueMicrotask(()=>{
      waits.push(ms);
      now += ms;
      if(++nextPolls > 40) ctl.abort();
      else for(const tick of slots) tick();
      f();
    }),
    api:async (path, options)=>{
      requests.push([path, options.body]);
      if(path === 'rico/watch') return tickets ? tickets() : {ok:true,data:{ticket:'short-lived',expires:now + 60_000}};
      assert.equal(path, 'rico/watch/remote');
      return remote ? remote(options.body.since) : rejected(503);
    },
    fetch:async (url, options)=>{
      const path=new URL(url).pathname;
      requests.push([path, options.headers?.Authorization]);
      return direct(path, options.headers?.Authorization);
    },
  };
  const stream = vm.runInNewContext(watcher + '\nrrWatchStream',sandbox);
  stream(element, {active:()=>true, signal:ctl.signal, starting:true});
  await complete;
  return inspect({painted, revoked, waits, requests, status});
}

{
  let frames = 0;
  await run({
    direct: path => {
      if(path === '/ready') return empty(204);
      if(++frames === 2) throw new TypeError('temporary network failure');
      return jpeg();
    },
    onPaint: (n,c)=>{ if(n === 2) c.abort(); },
    inspect: ({painted, requests})=>{
      assert.equal(painted.length, 2);
      assert.equal(requests.filter(([p])=>p === '/ready').length, 1, 'one lost frame must not close or reset the viewer');
    },
  });
}
{
  let frames = 0;
  await run({
    direct:path=>path === '/ready' ? empty(204) : (++frames <= 2 ? empty(503) : jpeg()),
    remote:since=>since === null ? ready : remoteFrame(),
    tickets:(()=>{ let count=0; return ()=>++count === 1 ? rejected(503) : {ok:true,data:{ticket:'new',expires:1_000_000}}; })(),
    onPaint:(_,c)=>c.abort(),
    inspect:({painted, requests})=>{
      assert.equal(painted.length, 1, 'recover by switching to remote after repeated local failures');
      assert.ok(requests.some(([p,body])=>p === 'rico/watch/remote' && body.since === -1));
    },
  });
}
{
  let frames=0;
  await run({
    direct:path=>path === '/ready' ? empty(204) : (++frames === 1 ? empty(401) : jpeg()),
    onPaint:(_,c)=>c.abort(),
    inspect:({painted, requests})=>{
      assert.equal(painted.length, 1);
      assert.equal(requests.filter(([p])=>p === 'rico/watch').length, 2, 'a rejected local ticket is refreshed');
    },
  });
}
{
  let frames=0;
  await run({
    direct:()=>{ throw new TypeError('no loopback on this device'); },
    remote:since=>{
      if(since === null) return ready;
      if(++frames === 1) return remoteFrame(10);
      if(frames === 2) return rejected(429);
      if(frames === 3) return {ok:true,data:{online:true,seq:0}};
      assert.equal(since,0,'a server sequence reset does not freeze the viewer');
      return remoteFrame();
    },
    onPaint:(n,c)=>{ if(n === 2) c.abort(); },
    inspect:({painted, revoked, waits, requests})=>{
      assert.equal(painted.length, 2);
      assert.ok(revoked.includes('blob:fake/1'), 'stale picture is released');
      assert.ok(waits.some(n=>n >= 5000), 'a real server rate limit backs off');
      assert.ok(!requests.some(([p])=>p === 'rico/watch'), 'remote viewer does not depend on a local ticket');
    },
  });
}
{
  // Ricotta Assistant's screen does not change: the server says "still" and the viewer keeps the picture up (no
  // "Connecting", nothing cleared), without the picture being sent again.
  let frames=0;
  await run({
    direct:()=>{ throw new TypeError('no loopback on this device'); },
    remote:since=>since === null ? ready : (++frames === 1 ? remoteFrame(5) : {ok:true,data:{online:true,seq:5,fresh:false,still:true}}),
    inspect:({painted, revoked, status})=>{
      assert.equal(painted.length, 1, 'one picture for an unchanged screen');
      assert.ok(frames > 20, 'kept watching for many seconds');
      assert.equal(status.hidden, true, 'no Connecting over an unchanged screen');
    },
  });
}
{
  let probes=0;
  await run({
    direct:path=>path === '/ready' ? empty(++probes === 1 ? 503 : 204) : jpeg(),
    onPaint:(_,c)=>c.abort(),
    inspect:({painted, requests})=>{
      assert.equal(painted.length,1,'a viewer opened during a helper restart waits and reconnects');
      assert.equal(requests.filter(([p])=>p === '/ready').length,2);
    },
  });
}
await run({
  direct:()=>empty(503),
  remote:()=>rejected(403),
  inspect:({painted, requests, status})=>{
    assert.equal(painted.length,0);
    assert.equal(requests.length,2,'permission denial is terminal, without retries');
    assert.equal(status.textContent,'rrWatchUnavailable');
  },
});
console.log('Ricotta Assistant Live viewer PASS: local recovery, remote fallback, ticket refresh, stale and reset recovery, an unchanged screen stays up, explicit authorization denial');
