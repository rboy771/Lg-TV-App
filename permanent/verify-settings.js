var l=require('./lib/luna').call;
[['general','lmt'],['option','livePlus'],['general','homePromotion'],['general','homeAutoLaunch']].forEach(function(pair){l('com.webos.settingsservice/getSystemSettings',{category:pair[0],keys:[pair[1]]},function(r){console.log(r&&r.settings)})});
