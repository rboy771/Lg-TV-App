(function(){
var tests=0,fail='',i=0;
var titles=['Netflix','Disney+','YouTube','Prime Video','Apple TV+','BBC iPlayer','ITVX','Channel 4','5','U','Spotify','BBC News','AirPlay','Live TV','Inputs','More apps','Settings','Homebrew'];
function assert(actual,msg){if(!actual)throw Error(msg);}
function check(){
 var names=document.getElementById('tileNames'),halo=document.getElementById('halo');
 var transform=halo.style.transform.replace(/\s/g,'');
 var left=i%6*291,top=[0,188,394][Math.floor(i/6)];
 assert(transform==='translate3d('+left+'px,'+top+'px,0px)','ring '+i+' '+transform);
 assert(names.style.transform.replace(/\s/g,'')==='translate3d(0px,'+(-i*72)+'px,0px)','position '+i);
 assert(names.children[i].textContent===titles[i],names.children[i].textContent+' '+i);
 tests++;
}
function move(k){
 window.alpineTileKey(k);
 if(k===39&&i%6<5)i++;if(k===37&&i%6)i--;if(k===38&&i>=6)i-=6;if(k===40&&i<12)i+=6;check();
}
try{
 check();
 var path=[37,38,39,39,37,39,40,38,40,39,39,39,39,40,37,39,40,37,37,37,37,37,37,38,38];
 for(var x=0;x<60;x++)path.forEach(move);
 assert(getComputedStyle(document.getElementById('halo')).transitionDuration==='0s','transition');
 var req=window.navRequest;
 function feed(s){req.status=200;req.readyState=3;req.responseText=(req.responseText||'')+s;req.onprogress();req.onreadystatechange();}
 feed('hello 21\nright\nri');i=1;check();feed('ght\nleft\ndown\nup\nright\nleft\n');check();
 feed('ok\n');assert(launched.length===1&&launched[0]==='com.disney.disneyplus-prod','wrong launch '+launched);
}catch(e){fail=String(e);}
document.body.innerHTML='<h1 style="font-size:37px">'+(fail||'PASS '+tests+' focus checks and immediate OK')+'</h1>';
})();
