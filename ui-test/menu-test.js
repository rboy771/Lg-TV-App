(function(){
var orig=window.XMLHttpRequest;window.alpineState.available=true;document.getElementById('serviceState').style.display='none';
var apps=[['com.apple.appletv.web','1.0.7'],['amazon','3.50.32'],['spotify-beehive','2.0.26'],['youtube.leanback.v4','1.0.54'],['com.disney.disneyplus-prod','24.5.8']].map(function(d,i){return {id:d[0],version:d[1],title:d[0],ready:i<4};});
var start=0,job=null;
window.XMLHttpRequest=function(){var x=new orig(),prev=x.open;
 x.open=function(m,url){this.url=url;prev.call(this,m,url);};
 x.send=function(){
 if(this.url.indexOf('/updates/')===-1)return;
 if(this.url.indexOf('/start/')!==-1){start++;job={items:apps.slice(0,4),active:true,done:[],phase:'updating',current:apps[0].id,percent:63};}
 this.responseText=JSON.stringify({apps:apps,tickets:{all:'all','spotify-beehive':'spotify'},job:job});this.status=200;this.onload();};return x;};
function key(n){window.alpineMenuKey(n,false);}
function check(cond){if(!cond)throw Error('unexpected screen '+document.getElementById('panel').textContent.slice(0,180));}
try{
 window.alpineTileKey(38);window.alpineTileKey(13);
 check(document.getElementById('menu').children.length===7);
 key(40);key(40);key(40);key(13);check(document.getElementById('detail').textContent.indexOf('Spotify')!==-1);
 key(13);check(!start);key(13);key(40);key(13);check(start===1&&!launched.length);
 check(document.getElementById('detail').textContent.indexOf('63%')!==-1);
 if(location.hash!=='#progress'){job=null;key(461);window.alpineUpdates();}
}catch(e){document.body.textContent='ERROR '+e;}
})();
