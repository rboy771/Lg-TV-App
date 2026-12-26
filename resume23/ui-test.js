const vm=require('vm'),fs=require('fs'),assert=require('assert');
function node(){
 const n={style:{},children:[],appendChild(x){this.children.push(x)}};
 Object.defineProperty(n,'textContent',{set(t){this.children=[];this.text=t},get(){return this.text}});
 return n;
}
const root=node(),events={},launched=[],d={getElementById:()=>root,createElement:node,addEventListener:(name,f)=>events[name]=f};
const w={alpineStations:[['netflix','Channel','UK']],addEventListener(){},alpineLaunch(...args){launched.push(args)}};
let db={enabled:false,items:[]},calls=[];
function xhr(){this.open=(m,url)=>this.url=url;this.setRequestHeader=()=>{};this.send=()=>{
 const path=this.url.split('/').pop();calls.push(path);this.status=200;
 if(path==='enable')db.enabled=true;
 if(path==='disable'||path==='clear')db={enabled:path==='clear',items:[]};
 this.responseText=JSON.stringify(path==='discover'?{apps:[['amazon','Prime'],['netflix','Netflix']],recent:['amazon','netflix']}:db);this.onload()
}}
vm.runInNewContext(fs.readFileSync('../app/find.js','utf8'),{window:w,document:d,XMLHttpRequest:xhr,clearTimeout,setTimeout});
const key=(...ks)=>ks.forEach(k=>w.alpineMenuKey(k));
w.alpineFind(true);key(40,40,40,13);assert(!db.enabled);key(13);assert(db.enabled);
db.items=[{app:'amazon',title:'Alpine Valley',season:2,episode:5,position:754,total:2880}];key(461);
w.alpineFind(true);const info=root.children[0].children[3];assert.equal(info.children[1].text,'Alpine Valley');assert.equal(info.children[4].text,'12:34   /   48:00');
key(13);assert.deepEqual(launched[0],['amazon',null,true]);
w.alpineFind(true);key(40,40,40,40,13,13);assert(!db.items.length&&db.enabled);
key(40,40,40,13,13);assert(!db.enabled);console.log('Enabled, rendered title and progress, opened service, cleared and disabled.');
