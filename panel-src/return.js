(function(){
'use strict';
// Close only this overlay. Allow the channel to handle deeper panels itself.
window.addEventListener('keydown',function(e){
 if(e.keyCode!==461&&e.keyCode!==27&&e.keyCode!==8)return;
 if(document.activeElement&&/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName))return;
 if(document.title!=='Homebrew Channel' && document.title!=='webos-homebrew-channel')return;
 e.preventDefault();e.stopImmediatePropagation();window.close();
},true);
})();

// Use only models from the live configured public repository. Never take
// URLs, package metadata or install commands from a launcher parameter.
window.alpineDetails=function(browser){
 var id='',tries=0;
 try{id=JSON.parse(window.PalmSystem.launchParams||'{}').alpineDetail;}catch(e){}
 if(typeof id!=='string'||!/^[a-zA-Z0-9._-]{1,120}$/.test(id))return;
 function next(){
  var repo=browser.repository;
  if(!repo||!repo.length){if(++tries<32)setTimeout(next,300);return;}
  for(var i=0;i<repo.length;i++){
   var m=repo.at(i);
   if(m&&m.get('id')===id&&m.get('repository')==='https://repo.webosbrew.org/api/apps.json'){
    browser.itemSelected(null,{model:m});return;
   }
  }
 }
 setTimeout(next,700);
};
