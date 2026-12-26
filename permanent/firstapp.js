'use strict';
// Optional bootd preferences on this webOS 3.9.3 TV. Leave system configuration intact.
var fs=require('fs'),pref='/var/luna/preferences/bootd.json',copy='bootd.alpine.json',id='com.roomremote.alpine';
var exists=fs.existsSync(pref);
function read(p){return fs.readFileSync(p,'utf8');}
if(exists && (!fs.lstatSync(pref).isFile()||!fs.existsSync(copy)||read(copy)!==read(pref)))throw Error('Existing LG override is not ours. Leaving it alone.');
if(process.argv[2]==='lg'){
 if(exists)fs.unlinkSync(pref);
 console.log('LG startup preference restored');
}else if(process.argv[2]==='alpine'){
 var base=JSON.parse(read('/etc/palm/bootd.json'));
 var app=JSON.parse(read('/media/developer/apps/usr/palm/applications/'+id+'/appinfo.json'));
 if(app.id!==id||!fs.existsSync('/media/developer/apps/usr/palm/applications/'+id+'/index.html'))throw Error('Alpine missing');
 var common=base.common;
 if(common.firstApp.firstAppInNormal!=='{LAST_INPUT_APP}'||common.firstAppByPowerOnReason.remoteKey!=='{LAST_APP}'||common.firstAppByPowerOnReason.localKey!=='{LAST_APP}')throw Error('Unknown boot config');
 common.firstApp.firstAppInNormal=id;
 common.firstAppByPowerOnReason.remoteKey=id;
 common.firstAppByPowerOnReason.localKey=id;
 var data=JSON.stringify(base,null,4)+'\n';
 if(!exists){
   fs.writeFileSync(copy,data,{mode:384});
   var tmp=pref+'.alpine-'+process.pid;
   fs.writeFileSync(tmp,data,{flag:'wx',mode:420});
   fs.chmodSync(tmp,420);
   if(read(tmp)!==data)throw Error('Verification failed');
   fs.renameSync(tmp,pref);
 }
 if(read(pref)!==data)throw Error('Preference mismatch');
 console.log('LG first app preference verified',id);
}
