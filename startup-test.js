const fs=require('fs'),vm=require('vm'),assert=require('assert'),acorn=require('acorn');
const base='build/usr/palm/applications/com.roomremote.alpine/';
const read=f=>fs.readFileSync(base+f,'utf8');
const initial=read('index.html'), panels=read('panels.js');
for(let x of [...initial.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).concat(panels))acorn.parse(x,{ecmaVersion:5});
assert(!initial.includes('window.alpineCollection=')&&panels.includes('window.alpineCollection='));
let events={},tags=[],tasks=new Map(),seq=0,requests=[],keys=[],time=600,toggled=0;
function X(){
 this.open=(method,url)=>this.url=url;this.setRequestHeader=()=>{};
 this.abort=()=>{this.aborted=true};this.send=()=>requests.push(this);
}
const w={alpineKey:'test',alpineMenuKey:()=>false,alpineTileKey:k=>keys.push(k),addEventListener:(k,f)=>events[k]=f,PalmServiceBridge:function(){this.call=()=>toggled++}};
const d={hidden:true,head:{appendChild:s=>tags.push(s)},addEventListener:w.addEventListener,createElement:()=>({}),getElementById:()=>({})};
const env={document:d,window:w,XMLHttpRequest:X,Date:{now:()=>time},setTimeout(f,n){tasks.set(++seq,{f,n});return seq},clearTimeout(n){tasks.delete(n)}};
const test=name=>vm.runInNewContext(read(name+'.js'),env);
test('early');assert.equal(toggled,1);d.hidden=false;events.visibilitychange();assert.equal(toggled,1);
test('deferred');let seen=0;
w.alpinePanels(()=>seen++);w.alpineCancelPanel();assert.equal(tags.length,1);
w.alpineShop=w.alpineFind=w.browseChannel=()=>{};tags[0].onload();assert.equal(seen,0);
w.alpinePanels(()=>seen++);assert.equal(seen,1);
test('keys');let flow=requests.shift();assert(flow.url.endsWith('flow/grid'));
flow.status=200;flow.readyState=3;flow.responseText='hello 24\n';flow.onprogress();
function ack(status){let r=requests.shift();assert(r.url.endsWith('ready/24/grid'));r.status=status;r.onload();}
ack(204);assert(w.alpineKeysReady);
time+=500;events.webOSRelaunch();ack(204);assert(!flow.aborted);
flow.responseText+='right\n';flow.onprogress();assert.deepEqual(keys,[39]);
time+=500;events.online();ack(409);assert(flow.aborted&&!w.alpineKeysReady);
let retry=[...tasks.values()].find(t=>t.n===75);assert(retry);retry.f();
assert.equal(requests.length,1);assert(requests.shift().url.endsWith('flow/grid'));
console.log('Bundled ES5, early hook, optional panel cancellation, healthy wake, first direction and stale stream recovery passed');
