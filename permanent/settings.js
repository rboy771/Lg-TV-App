'use strict';
var l=require('./lib/luna').call;
var options={'lg':{homeAutoLaunch:'on'},'alpine':{homeAutoLaunch:'off'},'tracking-original':{lmt:'off'},'private':{lmt:'on'}};
var n=process.argv[2];if(!Object.prototype.hasOwnProperty.call(options,n))throw Error('Unknown switch');
l('com.webos.settingsservice/setSystemSettings',{category:'general',settings:options[n]},function(r){if(!r||!r.returnValue)throw Error('Setting not applied');console.log('Applied',n);});
