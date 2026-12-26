'use strict';
var fs=require('fs'),path='/media/developer/apps/usr/palm/applications/com.roomremote.alpine/';
if(require(path+'appinfo.json').id!=='com.roomremote.alpine')throw Error('Wrong package');
if(!fs.existsSync('family/access'))throw Error('Missing existing access');
require('../provision');
var token=fs.readFileSync('combined/token','utf8');
if(!/^[a-f0-9]{64}$/.test(token))throw Error('Keyboard token missing');
var t=path+'kb.js',v='window.alpineInputToken='+JSON.stringify(token)+';';
if(fs.existsSync(t)){
 var m=fs.lstatSync(t);
 if(!m.isFile()||m.nlink!==1||fs.readFileSync(t,'utf8')!==v)throw Error('Unexpected keyboard file');
}else fs.writeFileSync(t,v,{flag:'wx',mode:384});
fs.chownSync(t,0,505);fs.chmodSync(t,416);
