// Run on the TV only. No UI capability is included in a package or a log.
'use strict';
var fs=require('fs'),crypto=require('crypto'),path='/media/developer/apps/usr/palm/applications/com.roomremote.alpine';
if(!fs.existsSync('family'))fs.mkdirSync('family',448);
var target=path+'/access.js';
if(fs.realpathSync(path)!==path || JSON.parse(fs.readFileSync(path+'/appinfo.json','utf8')).id!=='com.roomremote.alpine')throw Error('Unexpected package');
if(!fs.existsSync('family/access'))fs.writeFileSync('family/access',crypto.randomBytes(32).toString('hex'),{flag:'wx',mode:384});
var k=fs.readFileSync('family/access','utf8');
if(!/^[0-9a-f]{64}$/.test(k))throw Error('Management key unavailable');
var data='window.alpineKey="'+k+'";';
var info=fs.existsSync(target)&&fs.lstatSync(target);
if(!info||!info.isFile()||info.nlink!==1||info.uid!==0||info.gid!==505||(info.mode&511)!==416||fs.readFileSync(target,'utf8')!==data){
 var f=target+'.'+crypto.randomBytes(8).toString('hex');
 fs.writeFileSync(f,data,{flag:'wx',mode:384});fs.chownSync(f,0,505);fs.chmodSync(f,416);fs.renameSync(f,target);
}
