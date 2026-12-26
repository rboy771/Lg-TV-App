window.alpineKey="offline-test-only";
var virtual=[],installs=0;var events=[],calls=[],launched=[],testReady=false;
window.PalmServiceBridge=function(){this.call=function(path,payload){
 if(/\/install$/.test(path)){installs++;this.onservicecallback('{"progress":58}');virtual.push(JSON.parse(payload).id);this.onservicecallback('{"returnValue":true,"finished":true}');return;}
 if(/autostart/.test(path))events.push('startup:'+!!document.body);
 if(/launch/.test(path))launched.push(JSON.parse(payload).id);
 this.onservicecallback('{"returnValue":true}');
}};
window.XMLHttpRequest=function(){
 this.open=function(m,url){this.lib=url.indexOf('/library')>0;this.ack=url.indexOf("ready")!==-1;this.nav=url.indexOf('51909')!==-1;};this.setRequestHeader=this.abort=function(){};
 this.send=function(b){if(this.lib){this.status=200;this.responseText=JSON.stringify(virtual);this.onload();return;}if(this.nav){if(this.ack)return;window.navRequest=this;return;}var a=JSON.parse(b).Action;calls.push(a);
 if(!testReady){this.onerror();return;}
 this.status=200;this.responseText=JSON.stringify({Devices:[{Paired:true,Online:true,Label:'test'}],Slot:1,QR:'AA==',Code:'test',Seconds:180});this.onload();
 };
};
