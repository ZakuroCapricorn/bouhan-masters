'use strict';
// Provisional tile coordinates; independent of the future assault simulation.
const ROOM_LAYOUTS={
 EASY:[['玄関',3,3],['客間',4,4,'窓',true],['書斎',4,4,null,true],['リビング',6,6],['DK',5,5,'勝手口'],['趣味部屋',4,4,'窓'],['物置',3,3],['寝室',5,5,null,true]],
 NORMAL:[['玄関',2,3],['客間',3,3,null,true],['LDK',5,5,'勝手口'],['書斎',3,3,'窓'],['寝室',4,4,null,true]],
 HARD:[['玄関',2,2],['LDK',4,4],['物置',2,2,'窓'],['寝室',3,4,null,true]],
 LUNATIC:[['玄関',1,2],['寝室兼キッチン',3,3]]
};
const key=(x,y)=>`${x},${y}`;
function buildMap(id){
 const tiles={},rooms=[],doors=[],exits=[];let x=0;
 function rect(name,x,y,w,h,kind='room',gold=false){const r={name,x,y,w,h,kind,gold};rooms.push(r);for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){if(tiles[key(i,j)])throw Error('overlap');tiles[key(i,j)]={x:i,y:j,room:name,kind};}return r;}
 const layout=ROOM_LAYOUTS[id];
 if(id==='LUNATIC'){
  rect('玄関',1,0,1,2);rect('廊下',1,2,1,2,'hall');rect('風呂',0,2,1,1,'blocked');rect('トイレ',0,3,1,1,'blocked');rect('寝室兼キッチン',0,4,3,3);
  doors.push({a:key(1,3),b:key(1,4),open:false});exits.push({x:1,y:0,label:'玄関',side:'top'});
 }else{
  for(const [name,w,h,exit,gold] of layout){const r=rect(name,x,1,w,h,'room',!!gold);let cx=x+Math.floor((w-1)/2);doors.push({a:key(cx,0),b:key(cx,1),open:false});if(name==='玄関')exits.push({x:cx,y:h,label:'玄関',side:'bottom'});if(exit)exits.push({x:cx,y:h,label:exit,side:'bottom'});x+=w;}
  rect('廊下',0,0,x,1,'hall');rect('風呂',0,-2,2,2,'blocked');rect('トイレ',2,-1,1,1,'blocked');
 }
 const bed=rooms.find(r=>r.name.startsWith('寝室'));const player={x:bed.x+Math.floor(bed.w/2),y:bed.y+bed.h-1};const pet={x:bed.x,y:bed.y+bed.h-1};
 for(const r of rooms.filter(r=>r.kind==='room'&&r.name!=='玄関')){
  const cx=r.x+Math.floor((r.w-1)/2);
  r.furniture={x:cx>r.x?cx-1:cx+1,y:r.y};
 }
 bed.bed={...player};
 for(const r of rooms.filter(r=>r.gold))r.goldTile={x:r.x+r.w-1,y:r.y+r.h-1};
 return {id,tiles,rooms,doors,exits,player,pet,turn:0,hp:({EASY:150,NORMAL:100,HARD:75,LUNATIC:50})[id],fallen:false,log:''};
}
function edge(m,a,b){return m.doors.find(d=>(d.a===a&&d.b===b)||(d.a===b&&d.b===a));}
// Walls and movement share the same edge classification.
function edgeKind(m,a,b){
 const t=m.tiles[a],u=m.tiles[b];
 if(!t||!u||t.kind==='blocked'||u.kind==='blocked')return 'wall';
 const d=edge(m,a,b);if(d)return d.open?'open-door':'closed-door';
 if(t.room===u.room)return 'floor';
 if(m.id==='LUNATIC'&&new Set([t.room,u.room]).size===2&&[t.room,u.room].includes('玄関')&&[t.room,u.room].includes('廊下'))return 'floor';
 return 'wall';
}
function isFurniture(m,x,y){return m.rooms.some(r=>[r.furniture,r.bed].some(f=>f&&f.x===x&&f.y===y));}
function isGold(m,x,y){return m.rooms.some(r=>r.gold&&r.goldTile&&r.goldTile.x===x&&r.goldTile.y===y);}
function canStep(m,p,dx,dy){
 if(Math.abs(dx)+Math.abs(dy)!==1)return false;
 const x=p.x+dx,y=p.y+dy,k=edgeKind(m,key(p.x,p.y),key(x,y));
 return (k==='floor'||k==='open-door')&&!isFurniture(m,x,y)&&!isGold(m,x,y)&&!m.occupied?.some(p=>p.x===x&&p.y===y);
}
function moveMap(m,dx,dy,run=false,rng=Math.random){if(m.fallen||m.hp<=0||Math.abs(dx)+Math.abs(dy)!==1)return false;let path=[],p={...m.player};for(let i=0;i<(run?2:1);i++){if(!canStep(m,p,dx,dy)){if(path.length>0)break;m.log=`移動不可：${isFurniture(m,p.x+dx,p.y+dy)?'家具・寝具':isGold(m,p.x+dx,p.y+dy)?'金品':m.occupied?.some(o=>o.x===p.x+dx&&o.y===p.y+dy)?'犯人':edgeKind(m,key(p.x,p.y),key(p.x+dx,p.y+dy))==='closed-door'?'閉じた扉':'壁・立入不可領域'}。`;return false;}p={x:p.x+dx,y:p.y+dy};path.push(p);}const odds=({EASY:[0,0],NORMAL:[0,1],HARD:[1,5],LUNATIC:[20,50]})[m.id][run?1:0];const fall=rng()*100<odds;if(fall){m.fallen=true;m.hp=Math.max(0,m.hp-1);if(run)m.player=path[0];m.log='転倒しました。';}else{m.player=path.at(-1);m.log=run?`${path.length}マス走行${path.length===1?'（障害物の手前で停止）':''}`:'1マス歩行';}if(m.id==='EASY')m.pet={...m.player};m.turn++;return true;}
function nearbyDoor(m){const k=key(m.player.x,m.player.y);return m.doors.find(d=>d.a===k||d.b===k);}
function openMapDoor(m){if(m.fallen||m.hp<=0)return false;const k=key(m.player.x,m.player.y),d=nearbyDoor(m);if(!d||d.broken||d.barricadeRemaining>0)return false;d.open=!d.open;m.turn++;m.log=d.open?'引き戸を開けました。':'引き戸を閉めました。';return true;}
function mapView(m,overlayCells=new Set()){const all=Object.values(m.tiles),minX=Math.min(...all.map(t=>t.x)),maxX=Math.max(...all.map(t=>t.x)),minY=Math.min(...all.map(t=>t.y)),maxY=Math.max(...all.map(t=>t.y)),s=32,X=x=>(x-minX)*s+8,Y=y=>(y-minY)*s+8;const current=m.tiles[key(m.player.x,m.player.y)].room;let svg=`<svg class="floor-map" style="width:${(maxX-minX+1)*42+16}px;max-width:100%;min-width:0" viewBox="0 0 ${(maxX-minX+1)*s+16} ${(maxY-minY+1)*s+16}" role="img" aria-label="住宅マップ">`;
 for(const t of all)svg+=`<rect x="${X(t.x)}" y="${Y(t.y)}" width="32" height="32" data-tile="${key(t.x,t.y)}" fill="${t.kind==='blocked'?'#303740':t.room===current?'#41616a':t.kind==='hall'?'#344653':'#243544'}" stroke="#60717d" stroke-width=".45"/>`;
 for(const r of m.rooms){svg+=`<text x="${X(r.x)+r.w*s/2}" y="${Y(r.y)+14}" text-anchor="middle" class="room-label" font-size="${r.w===1?9:13}" fill="#eaf1f5">${r.name}</text>`;const visible=r.name===current||m.visibleRooms?.includes(r.name);const known=(m.knownFixtures??={});if(visible||!known[r.name])known[r.name]={gold:r.gold,furniture:r.furniture?{...r.furniture}:null};const shown=known[r.name];if(shown.gold)svg+=`<rect x="${X(r.goldTile.x)+7}" y="${Y(r.goldTile.y)+7}" width="18" height="18" rx="2" fill="#d1b76b"/><text x="${X(r.goldTile.x)+16}" y="${Y(r.goldTile.y)+20}" text-anchor="middle" font-size="12" font-weight="bold" fill="#14262b">金</text>`;if(shown.furniture)svg+=`<rect x="${X(shown.furniture.x)+2}" y="${Y(shown.furniture.y)+2}" width="28" height="28" rx="2" fill="#987451" stroke="${m.highlightFurniture===r.name?'#9ee8db':'#e1bb94'}" stroke-width="${m.highlightFurniture===r.name?3:1}"/><text x="${X(shown.furniture.x)+16}" y="${Y(shown.furniture.y)+(overlayCells.has(key(shown.furniture.x,shown.furniture.y))?27:20)}" text-anchor="middle" font-size="12" font-weight="bold" fill="#fff">家具</text>`;}
 // Draw each edge once; no solid wall is drawn on a traversable edge.
 const drawn=new Set();
 for(const t of all)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
  const a=key(t.x,t.y),b=key(t.x+dx,t.y+dy),id=[a,b].sort().join('|');if(drawn.has(id))continue;drawn.add(id);
  let k=edgeKind(m,a,b);const door=edge(m,a,b);if(door&&m.hideUnknownDoors){const visible=[m.tiles[a]?.room,m.tiles[b]?.room].some(r=>r===current||m.visibleRooms?.includes(r));const cache=m.knownDoorStates??={};if(visible)cache[id]=door.open;k=cache[id]?'open-door':'closed-door';}if(k==='floor')continue;
  const x=X(t.x)+(dx===1?s:0),y=Y(t.y)+(dy===1?s:0);
  const path=dx?`M${x} ${y}v${s}`:`M${x} ${y}h${s}`;
  svg+=`<path data-edge="${id}" data-kind="${k}" d="${path}" fill="none" stroke="${k==='wall'?'#a7bac6':k==='closed-door'?'#e6bc78':'#9ee8db'}" stroke-width="${k==='wall'?5:5}" ${k==='open-door'?'stroke-dasharray="4 3"':''}/>`;
 }
 for(const e of m.exits){const y=Y(e.y)+(e.side==='top'?2:30);svg+=`<path d="M${X(e.x)+3} ${y}h26" stroke="#80cba9" stroke-width="5"/><text x="${X(e.x)+16}" y="${Y(e.y)+23}" class="exit-label" font-size="11" text-anchor="middle" fill="#c8f4db">${e.label}</text>`;}
 const bed=m.rooms.find(r=>r.name.startsWith('寝室'));svg+=`<rect x="${X(bed.x+Math.floor(bed.w/2))+4}" y="${Y(bed.y+bed.h-1)+3}" width="24" height="26" rx="3" fill="#647b9a" stroke="#a9b9cc"/><rect x="${X(bed.x+Math.floor(bed.w/2))+8}" y="${Y(bed.y+bed.h-1)+5}" width="16" height="5" fill="#e1e5e9"/>`;
 const petVisible=!m.petDead&&(m.tiles[key(m.pet.x,m.pet.y)].room===current||m.visibleRooms?.includes(m.tiles[key(m.pet.x,m.pet.y)].room));
 const petLabel=({EASY:'犬',NORMAL:'猫',HARD:'ハム',LUNATIC:'金魚'})[m.id];
 svg+=`<circle cx="${X(m.player.x)+16}" cy="${Y(m.player.y)+16}" r="11" fill="#9ee8db" stroke="#101923" stroke-width="2"/><text x="${X(m.player.x)+16}" y="${Y(m.player.y)+20}" font-size="13" font-weight="bold" text-anchor="middle" fill="#14262b">主</text>`;
 if(petVisible){const shared=m.pet.x===m.player.x&&m.pet.y===m.player.y;const px=X(m.pet.x)+(shared?22:16),py=Y(m.pet.y)+(shared?26:16),w=petLabel.length>1?27:19;svg+=`<g class="pet-marker" aria-label="${petLabel}"><rect x="${px-w/2}" y="${py-8}" width="${w}" height="16" rx="7" fill="#ffd28e" stroke="#101923" stroke-width="1.5"/><text x="${px}" y="${py+4}" text-anchor="middle" font-size="11" font-weight="bold" fill="#24190e">${petLabel}</text></g>`;}svg+='</svg>';return svg;}
