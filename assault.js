'use strict';
// Stage 4: fictional board-game simulation. Combat and rescue are not active.
const DIRECTIONS=[[0,-1],[-1,0],[1,0],[0,1]];
const sameCell=(a,b)=>!!a&&!!b&&a.x===b.x&&a.y===b.y;
const roomAt=(m,p)=>p?m.tiles[key(p.x,p.y)]?.room:null;
const indexOfDifficulty=id=>DIFFICULTIES.findIndex(d=>d.id===id);
let assault=null;
function startAssault(s,rng=Math.random){
 applyPreparation(s);const m=buildMap(s.difficulty),i=indexOfDifficulty(s.difficulty),e=s.effects;
 const a={m,turn:0,detected:null,wakeAt:null,awake:false,entered:false,finished:false,entryAt:[8,5,3,5][i]+e.securityDelayBonus,baseDetection:Math.max(0,12-e.detectionBonus),outdoor:e.outdoorCamera,outdoorObservation:e.outdoorCamera?{turn:0,text:"監視開始・映像に異変なし"}:null,indoor:e.indoorCamera,indoorStopAt:null,log:[],actors:[],searched:['玄関'],target:null,petSearched:[],petTarget:null,run:false,rng,reported:false};
 const count=DIFFICULTIES[i].enemyCount,arms=Array(count).fill('素手');
 if(i===1)arms[0]='ナイフ';if(i===2){arms[0]=arms[4]='バール';arms[1+Math.min(2,Math.floor(rng()*3))]='バール';}if(i===3)arms.fill('バール');
 for(let j=0;j<count;j++)a.actors.push({id:j+1,weapon:arms[j],hp:[50,100,125,150][i],role:'集団',pos:null,fallen:false,lootRoom:null,lootTurns:0,guard:null});
 const bed=m.rooms.find(r=>r.name.startsWith('寝室'));const capacity=Object.values(m.tiles).filter(t=>t.room===bed.name&&!isFurniture(m,t.x,t.y)&&!isGold(m,t.x,t.y)).length;
 const guards=i===3?Math.max(0,count-capacity):[0,1,2][i];
 for(let j=0;j<guards;j++){const actor=a.actors[count-1-j];actor.role='見張り';actor.guard=m.exits[j%m.exits.length];}
 m.knownFixtures=Object.fromEntries(m.rooms.map(r=>[r.name,{gold:r.gold,furniture:r.furniture?{...r.furniture}:null}]));m.occupied=[];m.visibleRooms=[];m.hideUnknownDoors=true;m.knownDoorStates={};a.effects={...e};s.phase='assault';a.session=s;
 a.history=s.events.map(e=>({turn:0,...e}));initCombat(a);initSurvival(a);trace(a,'initial-state',{difficulty:m.id,purchases:[...s.purchases],preparations:[...s.preparations],hero:recordActor(a,a.hero),actors:a.actors.map(n=>recordActor(a,n)),items:a.items.map(it=>({...recordItem(it),position:{...it.pos}})),pet:{kind:s.pet.kind,hp:s.pet.hp,position:{...m.pet}}});note(a,'襲撃フェーズ開始。主人公は就寝中。');advanceEvents(a);autoAdvance(a);return a;
}
function note(a,msg,visible=true){const line=`T${a.turn}：${msg}`;trace(a,'event',{message:msg,visible});if(visible)a.log.push(line);}
function detect(a,reason){if(a.detected!==null)return;a.detected=a.turn;a.wakeAt=a.turn+a.effects.wakeTurns;note(a,`異変を検知（${reason}）。`);if(a.effects.securityContract){reportRescue(a,true);}}
function advanceEvents(a){
 if(a.turn===a.baseDetection)detect(a,'検知イベント');
 // C01: confirmed abstract board-game event schedule.
 if(a.outdoor&&a.turn===1){a.outdoorObservation={turn:a.turn,text:'屋外に異変を確認'};note(a,'屋外カメラ：屋外に異変を確認。');detect(a,'屋外カメラ');a.outdoor=false;note(a,'屋外カメラの映像が停止しました。');}
 if(!a.entered&&a.turn>=a.entryAt){a.entered=true;note(a,'侵入イベント成立。',a.m.id==='EASY'&&a.session.pet.hp>0);if(a.m.id==='EASY'&&a.session.pet.hp>0){note(a,'犬が吠えました。');detect(a,'犬の鳴き声');}}
 if(a.wakeAt!==null&&a.turn>=a.wakeAt&&!a.awake){a.awake=true;note(a,'起床しました。');if(a.m.id==='EASY'&&a.session.pet.hp>0)a.m.pet={...a.m.player};}
}
function refreshOccupancy(a){a.m.occupied=a.actors.filter(n=>n.pos&&n.hp>0).map(n=>n.pos);}
function visibleRoom(a,name){return roomAt(a.m,a.m.player)===name||a.indoor&&name===cameraRoom(a);}
function cameraRoom(a){return a.m.id==='LUNATIC'?'寝室兼キッチン':a.m.id==='EASY'?'リビング':'LDK';}
function route(a,n,goal,allowPlayerInPlan=false){const m=a.m;if(!n.pos)return null;const start=n.pos,q=[{p:start,first:null}],seen=new Set([key(start.x,start.y)]);for(let k=0;k<q.length;k++){const {p,first}=q[k];if(goal(p))return first;for(const [dx,dy] of DIRECTIONS){const u={x:p.x+dx,y:p.y+dy},uk=key(u.x,u.y),kind=edgeKind(m,key(p.x,p.y),uk);if(seen.has(uk)||kind==='wall'||isFurniture(m,u.x,u.y)||isGold(m,u.x,u.y)||(!allowPlayerInPlan&&sameCell(m.player,u))||a.actors.some(o=>o!==n&&o.hp>0&&sameCell(o.pos,u)))continue;seen.add(uk);q.push({p:u,first:first||u});}}return null;}
function walkActor(a,n,goal,run=false){
 const before=recordActor(a,n),doors=a.m.doors.map(d=>({open:d.open,remaining:d.barricadeRemaining})),start=a.history.length;
 const ok=walkActorCore(a,n,goal,run);
 const changed=a.m.doors.flatMap((d,i)=>d.open!==doors[i].open||d.barricadeRemaining!==doors[i].remaining?[{a:d.a,b:d.b,open:d.open,remaining:d.barricadeRemaining??0}]:[]);
 trace(a,'enemy-move',{actor:n.id,run,ok,before,after:recordActor(a,n),doors:changed,events:a.history.slice(start).filter(e=>e.type==='event').map(e=>e.message)});
 return ok;
}
// A player can occupy the only entrance to a room. Plan toward the existing
// objective even if that cell is the obstruction, but never enter that cell.
function walkActorCore(a,n,goal,run=false){const m=a.m,u=route(a,n,goal)||route(a,n,goal,true);if(!u)return false;const d=edge(m,key(n.pos.x,n.pos.y),key(u.x,u.y));if(d&&!d.open){if(d.barricadeTouchedTurn===a.turn)return true;if(d.barricadeRemaining>0){d.barricadeTouchedTurn=a.turn;d.barricadeRemaining--;note(a,`バリケードによる足止め（残り${d.barricadeRemaining}ターン）。`,visibleRoom(a,roomAt(m,n.pos))||visibleRoom(a,roomAt(m,u)));return true;}d.open=true;d.openedByEnemy=n.id;note(a,`犯人${n.id}：引き戸を開けた。`,visibleRoom(a,roomAt(m,n.pos))||visibleRoom(a,roomAt(m,u)));if(sameCell(m.player,u))markDiscovery(a,n,true);return true;}
 if(sameCell(m.player,u)){markDiscovery(a,n,true);return true;}
 const odds=(run?[50,5,1,0]:[20,1,0,0])[indexOfDifficulty(m.id)]*a.effects.moveFallMultiplier;
 const fall=a.rng()*100<odds;
 if(!fall||run){n.pos=u;if(run&&!fall&&!goal(u)&&!contact(a,n)){const v=route(a,n,goal);if(v&&['floor','open-door'].includes(edgeKind(m,key(u.x,u.y),key(v.x,v.y))))n.pos=v;}}
 if(run)recordRun(a,n);
 if(fall){combatFall(a,n);note(a,`犯人${n.id}：転倒。`,visibleRoom(a,roomAt(m,n.pos)));}
 return true;}

function roomGoal(a,name){return p=>roomAt(a.m,p)===name;}
// The room entrance is a shared tile. Let occupants move inward so the
// next piece can enter; this is a board occupancy rule, not a combat tactic.
function packRoom(a,n,name){const m=a.m,door=m.doors.find(d=>[d.a,d.b].some(k=>m.tiles[k]?.room===name));if(!door)return false;const k=[door.a,door.b].find(k=>m.tiles[k]?.room===name),[x,y]=k.split(',').map(Number),depth=p=>Math.abs(p.x-x)+Math.abs(p.y-y);return walkActor(a,n,p=>roomAt(m,p)===name&&depth(p)>depth(n.pos));}

function contact(a,n){return n.pos&&roomAt(a.m,n.pos)===roomAt(a.m,a.m.player);}
function markDiscovery(a,n,obstructed=false){if(n.hp<=0||n.role==='見張り'||n.role==='追跡'||(!contact(a,n)&&!obstructed))return false;if(n.role==='集団'){for(const member of a.actors.filter(o=>o.role==='集団'))member.role='追跡';}n.role='追跡';n.lootRoom=null;note(a,`犯人${n.id}が主人公を発見。`);return true;}

function nextSearchRoom(a){return a.m.rooms.find(r=>r.kind==='room'&&!a.searched.includes(r.name))?.name??null;}
function completeGroupSearch(a,n){
 if(n.role!=='集団'||!a.target||roomAt(a.m,n.pos)!==a.target||contact(a,n)||a.searched.includes(a.target))return false;
 const r=a.m.rooms.find(x=>x.name===a.target);if(!r)return false;
 a.searched.push(r.name);note(a,`${r.name}の探索が終了。`,visibleRoom(a,r.name));
 // C21: a room is assigned once; an incapacitated looter is not replaced.
 if(r.gold){const last=a.actors.filter(o=>o.role==='集団'&&o.hp>0).at(-1);if(last){last.role='物色';last.lootRoom=r.name;last.lootTurns=0;}}
 a.target=nextSearchRoom(a);return true;
}

function actorStep(a,n){
 const m=a.m;if(n.hp<=0)return;if(n.fallen){n.fallen=false;note(a,`犯人${n.id}：起き上がった。`,!!n.pos&&visibleRoom(a,roomAt(m,n.pos)));return;}
 if(n.role==='見張り'){const touching=sameCell(m.player,n.guard);if(touching&&!n.contacting)note(a,`出口で犯人${n.id}と接触。`);n.contacting=touching;return;}
 if(!a.entered)return;
 if(!n.pos){const e=m.exits.find(x=>x.label==='玄関');if(!sameCell(e,m.player)&&!a.actors.some(o=>o.hp>0&&sameCell(o.pos,e))){n.pos={x:e.x,y:e.y};note(a,`犯人${n.id}がマップに登場。`,visibleRoom(a,'玄関'));}return;}
 if(contact(a,n)){markDiscovery(a,n);if(!n.contacting)note(a,`犯人${n.id}と同室。`);n.contacting=true;if(a.actors.some(o=>o!==n&&o.hp>0&&o.role==='追跡'&&roomAt(m,o.pos)!==roomAt(m,n.pos)))packRoom(a,n,roomAt(m,n.pos));return;}
 n.contacting=false;
 if(n.role==='追跡'){walkActor(a,n,roomGoal(a,roomAt(m,m.player)),true);return;}
 if(n.role==='物色'){
  if(roomAt(m,n.pos)!==n.lootRoom){walkActor(a,n,roomGoal(a,n.lootRoom));return;}
  n.lootTurns++;if(n.lootTurns>=3){const r=m.rooms.find(x=>x.name===n.lootRoom);r.gold=false;note(a,`犯人${n.id}の物色が終了。`,visibleRoom(a,r.name));n.role='合流';n.lootRoom=null;}return;
 }
 if(n.role==='合流'){const leader=a.actors.find(o=>['集団','追跡'].includes(o.role)&&o.pos&&o.hp>0);if(!leader){n.role='集団';return;}const name=roomAt(m,leader.pos);if(roomAt(m,n.pos)===name){n.role=leader.role;return;}const r=m.rooms.find(x=>x.name===name);const free=Object.values(m.tiles).some(t=>t.room===name&&!isFurniture(m,t.x,t.y)&&!isGold(m,t.x,t.y)&&!sameCell(t,m.player)&&!a.actors.some(o=>o.hp>0&&sameCell(o.pos,t)));if(r&&!free){const exit=m.exits.find(e=>!a.actors.some(o=>o.role==='見張り'&&o.guard===e));if(exit||m.id==='LUNATIC'){n.role='見張り';n.guard=exit||m.exits[0];n.pos=null;note(a,`犯人${n.id}が見張りに合流。`,false);}return;}if(leader.role==='集団'&&name!=='廊下'&&name!=='玄関')return;walkActor(a,n,roomGoal(a,name));return;}
 const members=a.actors.filter(o=>o.role==='集団'&&o.hp>0),leader=members[0];
 if(!a.target)a.target=nextSearchRoom(a);
 if(n!==leader){
  // Queue the board-game pieces outside the room while the first piece explores.
  // Do not occupy the doorway or fill a room just to mark it as searched.
  const previous=members[members.indexOf(n)-1];
  if(previous?.pos&&roomAt(m,previous.pos)==='廊下'){
   walkActor(a,n,p=>roomAt(m,p)==='廊下'&&Math.abs(p.x-previous.pos.x)+Math.abs(p.y-previous.pos.y)===1);
  }
  return;
 }
 // Search completion depends on the leader alone, not on every group's position.
 completeGroupSearch(a,n);
 if(n.role!=='集団')return;
 if(!a.target){petSearchStep(a,n);return;}
 if(roomAt(m,n.pos)!==a.target){
  walkActor(a,n,roomGoal(a,a.target));
  if(!markDiscovery(a,n))completeGroupSearch(a,n);
 }
}
function enemyPhase(a){if(a.finished)return;if(a.m.id==='LUNATIC'){if(currentExit(a)){if(a.lunaticExitArrival==null)a.lunaticExitArrival=a.turn;}else a.lunaticExitArrival=null;}advanceEvents(a);if(a.indoor&&a.indoorStopAt!==null&&a.turn>=a.indoorStopAt){a.indoor=false;note(a,'屋内カメラの映像が停止しました。');}for(const n of a.actors){if(a.finished)break;const before=recordActor(a,n),heroBefore=recordActor(a,a.hero),petBefore=a.session.pet.hp,start=a.history.length,attacks=a.combatEvents.length,searchBefore={room:a.target,petRoom:a.petTarget};
 let kind='board';if(n.hp<=0)kind='dead';if(enemyCombat(a,n)){if(kind!=='dead')kind=a.combatEvents.length>attacks?'attack':n.statusConsumed?.turn===a.turn?'blocked':a.history.slice(start).some(e=>e.type==='recover-drop')?'recover':a.history.slice(start).some(e=>e.type==='enemy-move')?'move':'combat-other';}else if(petEnemyAction(a,n))kind='pet';else{actorStep(a,n);const moves=a.history.slice(start).filter(e=>e.type==='enemy-move');if(moves.length)kind=moves.some(e=>e.doors.length)?'door':'move';else if(!before.onBoard&&n.pos)kind='enter';else if(before.role==='物色'&&(before.lootTurns!==n.lootTurns||n.role==='合流'))kind='loot';else if(before.role!==n.role)kind='role-change';else if(n.role==='見張り')kind='guard';else if(!n.pos)kind='outside-wait';else kind='wait';}
 const ended=resolveOutcome(a);if(!ended){markDiscovery(a,n);if(a.indoor&&a.indoorStopAt===null&&n.pos&&roomAt(a.m,n.pos)===cameraRoom(a))a.indoorStopAt=a.turn+1;}
 trace(a,'enemy-turn',{actor:n.id,kind,before,after:recordActor(a,n),heroBefore,heroAfter:recordActor(a,a.hero),petBefore,petAfter:a.session.pet.hp,searchBefore,searchAfter:{room:a.target,petRoom:a.petTarget},combatEvents:a.combatEvents.slice(attacks).map(e=>({...e})),events:a.history.slice(start).filter(e=>e.type==='event').map(e=>e.message),outcome:a.outcome});if(ended)break;}
 if(!a.finished){refreshOccupancy(a);resolveOutcome(a);}}
function autoAdvance(a){if(a.finished)return;if(a.m.fallen){a.m.fallen=false;applyStatus(a,a.hero,'fall',1);}let limit=500;while(!a.finished&&(!a.awake||a.m.fallen||blocked(a.hero)||a.draw)&&limit-->0){const before=recordActor(a,a.hero),kind=!a.awake?'sleep':blocked(a.hero)?'blocked':'draw';if(a.awake&&blocked(a.hero)){consumeStatus(a,a.hero);}else if(a.awake&&a.draw){const it=held(a.hero).find(x=>x.id===a.draw.id);if(it){a.draw.left--;if(a.draw.left<=0){it.drawn=true;a.draw=null;trace(a,'draw-complete');note(a,'抜刀完了。');}}else a.draw=null;}trace(a,'hero-auto-turn',{kind,before,after:recordActor(a,a.hero),drawRemaining:a.draw?.left??0});endStatusTurn(a);a.turn++;enemyPhase(a);}if(limit<=0&&!a.finished){a.finished=true;note(a,'自動進行の上限に達したため中断しました。');}a.m.turn=a.turn;a.session.turn=a.turn;}
function barricadeAvailable(a){const m=a.m,r=m.rooms.find(r=>r.name===roomAt(m,m.player)),d=nearbyDoor(m);return !!(r?.furniture&&d&&!d.broken&&!(d.barricadeRemaining>0));}
function installBarricade(a){const m=a.m,k=key(m.player.x,m.player.y),r=m.rooms.find(r=>r.name===roomAt(m,m.player));const d=m.doors.find(d=>d.a===k||d.b===k);if(!barricadeAvailable(a)){m.log='家具のある居室の扉の前で設置できます。';return false;}d.open=false;delete d.openedByEnemy;d.barricadeRemaining=[4,3,2,1][indexOfDifficulty(m.id)];r.furniture=null;m.log='バリケードを設置しました。';return true;}
function recordRun(a,actor=null){const m=a.m,room=roomAt(m,actor?actor.pos:m.player),heard={};for(const t of Object.values(m.tiles)){if(t.room!==room)continue;for(const [dx,dy] of DIRECTIONS){const u=m.tiles[key(t.x+dx,t.y+dy)];if(u&&u.kind!=='blocked'&&u.room!==room&&edgeKind(m,key(t.x,t.y),key(u.x,u.y))!=='wall'){const dir=dx>0?'左':dx<0?'右':dy>0?'上':'下';(heard[u.room]??=new Set()).add(dir);}}}const directions=Object.fromEntries(Object.entries(heard).map(([r,dirs])=>[r,[...dirs].join('・')]));if(actor){const dir=directions[roomAt(m,m.player)];if(dir&&a.awake)note(a,`走行音が${dir}方向から聞こえました。`);return;}
 for(const n of a.actors){if(n.hp<=0||!n.pos||n.role==='見張り')continue;const dir=directions[roomAt(m,n.pos)];if(dir){n.heardRun={turn:a.turn,direction:dir};note(a,`犯人${n.id}：走行音を${dir}方向に認識。`,false);}}note(a,'走行音イベントを記録。',false);}

function actAssault(a,action,move,run=false){if(a.finished||!a.awake||blocked(a.hero)||a.m.fallen)return false;let ok=false;const m=a.m,oldHP=m.hp,oldPos={...m.player},oldHands=held(a.hero).map(it=>({id:it.id,name:it.name})),fromRoom=roomAt(m,oldPos),heroBefore=recordActor(a,a.hero);if(action.startsWith('survival:'))ok=survivalAction(a,action.split(':')[1]);else if(action.includes(':'))ok=combatAction(a,action);else if(action==='move'){const [dx,dy]=move;ok=moveMap(m,dx,dy,run,()=>a.rng()/a.effects.moveFallMultiplier);}else if(action==='door'){const k=key(m.player.x,m.player.y),d=m.doors.find(d=>d.a===k||d.b===k);if(d?.barricadeRemaining>0){m.log='バリケードで扉が塞がれています。';}else{const enemyOpened=d?.open?d.openedByEnemy:null;ok=openMapDoor(m);if(ok){if(enemyOpened&&!d.open)trace(a,'enemy-door-close',{doorA:d.a,doorB:d.b,actor:enemyOpened});delete d.openedByEnemy;}if(!ok)m.log='ここから開けられる引き戸はありません。';}}else if(action==='barricade')ok=installBarricade(a);else if(action==='wait'){ok=true;m.log='待機しました。';}const room=roomAt(m,m.player),looters=ok&&action==='move'&&room!==fromRoom?a.actors.filter(n=>n.hp>0&&n.role==='物色'&&n.lootRoom===room&&roomAt(m,n.pos)===room).map(n=>n.id):[];const acquired=ok&&action.startsWith('take:')?recordItem(held(a.hero).find(it=>it.id===Number(action.split(':')[1]))):null;const actionRecord=trace(a,'action',{action,move:move??null,run,ok,from:oldPos,to:{...m.player},hands:oldHands,fromRoom,room,looters,acquired,heroBefore,heroAfter:recordActor(a,a.hero),hpBefore:oldHP,hp:m.hp,detail:m.log});if(!ok){note(a,m.log||'行動できません。');return false;}if(action==='move'&&!m.fallen)trace(a,'move-ok',{room:roomAt(m,m.player)});if(action==='move'&&m.fallen){m.fallen=false;applyStatus(a,a.hero,'fall',1);a.hero.lastFall=a.turn;trace(a,'fall');if(a.hero.armor||held(a.hero).some(it=>it.name==='防護盾'))m.hp=oldHP;dropHeld(a,a.hero);if(m.hp<=0)a.deathReason='移動中の転倒によって死亡しました。';}syncPet(a);actionRecord.heroAfter=recordActor(a,a.hero);actionRecord.hp=m.hp;actionRecord.petHp=a.session.pet.hp;note(a,m.log);if(action==='move'&&run)recordRun(a);a.session.player.hp=m.hp;if(resolveOutcome(a))return true;if(action==='survival:open-exit'&&a.effects.exitOpenTurns===0)return true;if(action.startsWith('dress:')&&a.effects.dressTurns===0||action.startsWith('draw:')&&a.effects.drawTurns===0)return true;endStatusTurn(a);a.turn++;enemyPhase(a);autoAdvance(a);return true;}
function assaultMap(a){const m=a.m;const all=Object.values(m.tiles),minX=Math.min(...all.map(t=>t.x)),minY=Math.min(...all.map(t=>t.y)),X=x=>(x-minX)*32+8,Y=y=>(y-minY)*32+8;m.visibleRooms=a.indoor?[cameraRoom(a)]:[];let out='';for(const d of m.doors){if(!(d.barricadeRemaining>0))continue;const [x,y]=d.a.split(',').map(Number),[u,v]=d.b.split(',').map(Number);if(!visibleRoom(a,m.tiles[d.a].room)&&!visibleRoom(a,m.tiles[d.b].room))continue;out+=`<rect x="${(X(x)+X(u))/2+7}" y="${(Y(y)+Y(v))/2+11}" width="18" height="10" rx="2" fill="#be895b" stroke="#ffe0b9"/><text x="${(X(x)+X(u))/2+16}" y="${(Y(y)+Y(v))/2+19}" font-size="8" text-anchor="middle" fill="#fff">${d.barricadeRemaining}</text>`;}a.knownItems=(a.knownItems||[]).filter(it=>!visibleRoom(a,roomAt(m,it.pos)));for(const it of a.items.filter(it=>visibleRoom(a,roomAt(m,it.pos))))a.knownItems.push({...it,pos:{...it.pos}});const itemCells=new Map();for(const it of a.knownItems){if(!it.pos)continue;const k=key(it.pos.x,it.pos.y);if(!itemCells.has(k))itemCells.set(k,[]);itemCells.get(k).push(it);}for(const group of itemCells.values()){const pos=group[0].pos,spear=group.some(it=>it.name==='槍'),label=spear?'槍':'品',x=X(pos.x)+1,y=Y(pos.y)+1;out+=`<g class="${spear?'spear-marker':'item-marker'}"><title>${[...new Set(group.map(it=>it.name))].join('、')}</title><rect x="${x}" y="${y}" width="15" height="15" rx="3" fill="${spear?'#d1e4ff':'#b9d4fa'}" stroke="${spear?'#ffffff':'#101923'}" stroke-width="1.5"/><text x="${x+8}" y="${y+11}" text-anchor="middle" font-size="11" font-weight="bold" fill="#14262b">${label}</text></g>`;}const guardsShown=new Set();for(const n of a.actors){const p=n.pos||n.guard;if(!p||n.hp<=0||(!visibleRoom(a,roomAt(m,p))))continue;const guardKey=n.guard?key(n.guard.x,n.guard.y):null;if(n.role==='見張り'){if(guardsShown.has(guardKey))continue;guardsShown.add(guardKey);}const guardCount=n.role==='見張り'?a.actors.filter(o=>o.role==='見張り'&&sameCell(o.guard,n.guard)&&o.hp>0).length:0;const isGuard=n.role==='見張り',cy=Y(p.y)+(isGuard?(n.guard.side==='top'?6:26):16);out+=`<circle cx="${X(p.x)+16}" cy="${cy}" r="${isGuard?7:10}" fill="#b94452" stroke="#ffd2d2"/><text x="${X(p.x)+16}" y="${cy+3}" font-size="${isGuard?9:13}" font-weight="bold" text-anchor="middle" fill="white">${n.role==='見張り'?'見'+(guardCount>1?guardCount:''):n.id}</text>`;}return mapView(m,new Set(itemCells.keys())).replace('</svg>',out+'</svg>');}
function outdoorCameraPanel(a){if(!a.effects.outdoorCamera)return '';const obs=a.outdoorObservation;return `<section class="panel outdoor-camera-panel"><h3>屋外カメラ</h3><p>${a.outdoor?'監視中':'映像停止'}</p><div class="camera-observation" role="img" aria-label="${obs?.text||'映像なし'}"><svg viewBox="0 0 180 48" width="180" height="48" aria-hidden="true"><rect width="180" height="48" rx="5" fill="#101923"/><path d="M0 34H180" stroke="#54717e"/><path d="M5 30L30 12 55 30V34H5Z" fill="#334b59"/><circle cx="150" cy="10" r="5" fill="${a.outdoor?'#9ee8db':'#e47b80'}"/>${obs?.turn===1?'<text x="90" y="28" fill="#ffd28e" font-size="22" text-anchor="middle">!</text>':''}</svg></div><p>${a.outdoor?'現在の状況':'最後の記録'}：${obs?`T${obs.turn} ${obs.text}`:'なし'}</p></section>`;}
function renderAssault(){const a=assault;if(a.finished){app.innerHTML=resultScreen(a);const details=app.querySelector('.result-log');if(details)details.addEventListener('toggle',()=>{if(details.open){const log=details.querySelector('.assault-log');log.scrollTop=log.scrollHeight;}});return;}const m=a.m,disabled=a.finished?'disabled':'',d=nearbyDoor(m),canDoor=!a.finished&&a.awake&&!blocked(a.hero)&&!m.fallen&&d&&!d.broken&&!(d.barricadeRemaining>0),canBarr=!a.finished&&a.awake&&!blocked(a.hero)&&!m.fallen&&barricadeAvailable(a);m.highlightFurniture=canBarr?roomAt(m,m.player):null;app.innerHTML=`<div class="assault-heading"><h2>襲撃フェーズ</h2><span class="muted">${m.id}</span><button data-action="help">ヘルプ</button><button data-action="legend">凡例</button></div><div class="assault-status"><div class="mapstats"><span>現在地：${roomAt(m,m.player)}（${m.player.x}, ${m.player.y}）</span><span>${a.turn} ターン</span><span>${a.finished?(a.outcome||'終了'):a.awake?'行動可能':'就寝中'}</span></div><div class="meters"><label>HP ${m.hp} / ${a.session.player.maxHp}<progress style="accent-color:${m.hp/a.session.player.maxHp<=.25?'#e47b80':m.hp/a.session.player.maxHp<=.5?'#e6bc78':'#80cba9'}" class="hp-meter" value="${m.hp}" max="${a.session.player.maxHp}"></progress></label><label>疲労 ${a.hero.fatigue} / ${a.hero.maxFatigue}<progress style="accent-color:${a.hero.fatigue/a.hero.maxFatigue>=.75?'#e47b80':a.hero.fatigue/a.hero.maxFatigue>=.5?'#e6bc78':'#80cba9'}" class="fatigue-meter" value="${a.hero.fatigue}" max="${a.hero.maxFatigue}"></progress></label><span>状態：${[...Object.entries(a.hero.status).filter(([k,v])=>v>0).map(([k,v])=>({flinch:'ひるみ',fall:'転倒',special:'行動阻害',bind:'拘束'}[k]||k)+' '+v),...(m.fallen?['転倒']:[])].join('・')||'なし'}</span><span>左手：${a.hero.hands[0]?.name||'空'} ／ 右手：${a.hero.hands[1]?.name||'空'} ／ ${a.hero.armor?'防護服':'パジャマ'}</span></div></div><div class="assault-grid"><div class="map-scroll assault-map-wide">${assaultMap(a)}</div><div class="assault-left">${a.knownItems?.some(it=>it.name==='槍')?`<p class="spear-location">槍の確認済み位置：${a.knownItems.filter(it=>it.name==='槍').map(it=>`${roomAt(m,it.pos)}（${it.pos.x}, ${it.pos.y}）`).join('、')}</p>`:''}<p class="muted">屋外カメラ：${a.effects.outdoorCamera?(a.outdoor?'表示中':'停止'):'未購入'} ／ 屋内カメラ：${a.effects.indoorCamera?(a.indoor?'表示中':'停止'):'未購入'}</p>${outdoorCameraPanel(a)}<p class="muted">主：主人公 ／ 橙：ペット ／ 品・槍：所持品 ／ 赤：犯人・見張り</p><section class="panel operation-panel map-controls"><h3>操作</h3><h4>移動</h4><label><input id="assault-run" type="checkbox" ${a.run?'checked':''}> 走行（最大2マス）</label><div class="dpad">${[['0,-1','↑'],['-1,0','←'],['0,1','↓'],['1,0','→']].map(([v,t])=>`<button data-assault-move="${v}" ${disabled}>${t}</button>`).join('')}</div><h4>住宅・脱出</h4><div class="actions">${doorControl(a,canDoor,d)}<button data-assault="barricade" ${canBarr?'':'disabled'}>バリケード設置</button>${survivalButtons(a,['escape'])}</div><small class="muted">${canBarr?'バリケード設置可能':!d?'バリケード：扉前で設置':d.barricadeRemaining>0?'バリケード：設置済み':'バリケード：使用可能な家具なし'} ／ ${currentExit(a)?'出口：開放後に脱出':canDoor?'開閉可能':!d?'扉・出口のマスで操作':d.barricadeRemaining>0?'引き戸：バリケード設置済み':d.broken?'引き戸：破損':'引き戸：現在操作不可'}</small>${exitStatus(a)}<h4>通報・救援</h4>${rescueStatus(a)}<div class="actions">${survivalButtons(a,['call','emergency','buzzer'])}</div><h4>ペット</h4>${petStatus(a)}<div class="actions">${survivalButtons(a,['pet'])}${held(a.hero).includes(a.petItem)?`<button data-assault="drop:${a.petItem.id}">ペットを下ろす</button>`:''}</div><h4>その他</h4><div class="actions"><button data-assault="wait" ${disabled}>待機（1ターン）</button></div></section></div><div class="assault-right">${combatPanel(a)}<section class="panel log-panel"><h3>経過記録 <small class="muted">新しい記録は下</small></h3><div class="assault-log" id="live-assault-log">${logEntries(a.log.slice(-20))}</div></section></div></div>${a.finished?resultPanel(a):''}<div class="actions"><button data-assault="restart">同じ準備でやり直す</button><button data-action="title">タイトルへ</button></div>`;const log=app.querySelector('#live-assault-log');if(log)log.scrollTop=log.scrollHeight;}

// Stage 6: abstract survival objectives and pet state.
function initSurvival(a){a.rescue={police:null,guard:null,arrived:[],buzzer:false};a.openExits=new Set();a.petItem=newItem(a.session.pet.kind,a.serial++,null);a.petItem.pet=true;a.petItem.hands=a.m.id==='LUNATIC'?2:1;}
function reportRescue(a,automatic=false){if(a.reported)return false;const i=indexOfDifficulty(a.m.id),bonus=a.effects.rescueBonus+(a.rescue.buzzer&&a.effects.buzzerEnabled?3:0);a.reported=true;a.rescue.automatic=automatic;a.rescue.police=a.turn+[20,30,40,60][i]-bonus;if(automatic)a.rescue.guard=a.turn+[15,25,35,55][i]-bonus;note(a,automatic?'警備会社から自動通報。':'警察への通報成立。');return true;}
function resolveOutcome(a,retreat=false){
 if(a.finished)return true;
 const due=['police','guard'].filter(k=>a.rescue[k]!==null&&a.rescue[k]<=a.turn&&!a.rescue.arrived.includes(k));
 const outcome=a.m.hp<=0?'ゲームオーバー':a.escaped&&a.m.id!=='LUNATIC'?'逃走成功':due.length?'救援成功':retreat||a.actors.every(n=>n.hp<=0)?'撃退成功':null;
 if(outcome==='救援成功'){const k=due[0];a.rescue.arrived.push(k);note(a,(k==='police'?'警察':'警備員')+'が到着しました。');}
 if(!outcome)return false;
 const reason=outcome==='ゲームオーバー'?(a.escaped&&a.m.id==='LUNATIC'?`${a.escapeExit||'出口'}から脱出しましたが、生還できませんでした。`:a.deathReason||'主人公のHPが0になりました。'):outcome==='逃走成功'?`${a.escapeExit||'出口'}から脱出し、安全な場所に逃げ込みました。`:outcome==='救援成功'?`${due[0]==='guard'?'警備員':'警察'}が到着しました。${a.rescue.automatic?'（警備会社からの自動通報）':''}`:retreat?'犯人が撤退しました。':'犯人全員が戦闘不能になりました。';
 a.finished=true;a.outcome=outcome;a.outcomeReason=reason;a.resultNoted=true;a.session.player.hp=a.m.hp;a.session.turn=a.turn;a.m.turn=a.turn;
 if(outcome==='撃退成功'&&retreat)note(a,'犯人が撤退しました。');note(a,outcome);return true;
}
function checkRescue(a){return resolveOutcome(a);}
function killPet(a){if(a.session.pet.hp<=0)return;a.session.pet.hp=0;a.m.petDead=true;removeHeld(a.hero,a.petItem,a);syncHero(a);note(a,'ペットが死亡しました。');}
function syncPet(a){if(a.session.pet.hp>0&&(held(a.hero).includes(a.petItem)||a.m.id==='EASY'&&a.awake))a.m.pet={...a.m.player};}
// B01: additional board search pass, using only room observations.
function pendingLoot(a){return a.actors.some(n=>n.hp>0&&n.role==='物色');}
function petSearchStep(a,n){
 const m=a.m;
 if(n.role!=='集団'||n.hp<=0||!n.pos||blocked(n)||contact(a,n)||nextSearchRoom(a)!==null||pendingLoot(a))return;
 if(a.session.pet.hp<=0){a.petTarget=null;const bed=m.rooms.find(r=>r.bed);if(roomAt(m,n.pos)!==bed.name)walkActor(a,n,roomGoal(a,bed.name));return;}
 const rooms=m.rooms.filter(r=>r.kind==='room'||r.kind==='hall');
 if(!a.petTarget){
  if(rooms.every(r=>a.petSearched.includes(r.name)))a.petSearched=[];
  a.petTarget=rooms.find(r=>!a.petSearched.includes(r.name))?.name??null;
 }
 if(!a.petTarget)return;
 const current=roomAt(m,n.pos);
 if(current!==a.petTarget){walkActor(a,n,roomGoal(a,a.petTarget));return;}
 // No remote pet position is used to choose a room.
 if(roomAt(m,m.pet)===current&&!m.rooms.find(r=>r.name===current)?.gold){
  // Adjacent interaction itself is handled by petEnemyAction on a separate hand.
  if(!reachable(a,n.pos,m.pet,1))walkActor(a,n,p=>roomAt(m,p)===current&&reachable(a,p,m.pet,1));
  return;
 }
 a.petSearched.push(current);a.petTarget=null;
 note(a,`${current}のペット探索が終了。`,visibleRoom(a,current));
}
function petEnemyAction(a,n){
 if(a.session.pet.hp<=0||!n.pos||n.hp<=0||blocked(n)||n.fallen||n.role==='追跡'||n.role==='見張り'||n.role==='物色'||contact(a,n))return false;
 const r=a.m.rooms.find(r=>r.name===roomAt(a.m,n.pos));
 // C20: ordinary incidental encounters also respect player and gold priority.
 if(r?.gold||roomAt(a.m,a.m.pet)!==r?.name||pendingLoot(a))return false;
 if(reachable(a,n.pos,a.m.pet,1)){
  const hit=chance(a,[10,40,70,100][indexOfDifficulty(a.m.id)]);
  if(hit)killPet(a);
  trace(a,'pet-attack',{actor:n.id,target:a.session.pet.kind,hit,hp:a.session.pet.hp});
  return true;
 }
 return false;
}
function currentExit(a){return a.m.exits.find(e=>sameCell(e,a.m.player));}
// LUNATIC trial: a two-enemy-phase window at the exit, without a survival reward.
function lunaticExitGrace(a,e){return a.m.id==='LUNATIC'&&!!e&&currentExit(a)===e&&(a.lunaticExitArrival==null||a.turn-a.lunaticExitArrival<2);}
function exitBlocked(a,e){if(lunaticExitGrace(a,e))return false;return a.actors.some(n=>n.hp>0&&n.role==='見張り'&&sameCell(n.guard,e)&&!blocked(n)&&!n.fallen);}
function survivalOptions(a){const h=a.hero,e=currentExit(a),alive=a.session.pet.hp>0,carried=held(h).includes(a.petItem),free=h.hands.filter(v=>!v).length,device=name=>held(h).some(it=>it.name===name)||(name!=='スマートフォン'&&free>0&&a.items.some(it=>it.name===name&&reachable(a,a.m.player,it.pos,1))),ready=a.awake&&!a.finished&&!blocked(h)&&!a.m.fallen;return [
 ['pet','ペットを抱える',alive&&a.m.id!=='EASY'&&!carried&&free>=a.petItem.hands&&reachable(a,a.m.player,a.m.pet,1)],
 ['call','スマホで通報',device('スマートフォン')&&!a.reported],
 ['emergency','緊急通報ボタン',device('緊急通報ボタン')&&!a.reported],
 ['buzzer','防犯ブザーを鳴らす',device('防犯ブザー')&&!a.rescue.buzzer],
 ['open-exit','出口を開ける',!!e&&!a.openExits.has(e)&&!exitBlocked(a,e)],
 ['escape','住宅から脱出',!!e&&a.openExits.has(e)&&!exitBlocked(a,e)]
 ].map(([id,label,ok])=>[id,label,!!ok&&ready]);}
function survivalAction(a,id){if(!survivalOptions(a).some(x=>x[0]===id&&x[2]))return false;const m=a.m,e=currentExit(a);switch(id){case 'pet':if(!equip(a.hero,a.petItem))return false;syncHero(a);m.log='ペットを抱えました。';break;case 'call':case 'emergency':reportRescue(a);m.log='通報しました。';break;case 'buzzer':a.rescue.buzzer=true;if(a.effects.buzzerEnabled){if(!a.reported)reportRescue(a);else for(const k of ['police','guard'])if(a.rescue[k]!==null&&!a.rescue.arrived.includes(k))a.rescue[k]-=3;}m.log=a.effects.buzzerEnabled?'近隣住民が反応しました。':'近隣交流がなく、救援効果はありません。';break;case 'open-exit':a.openExits.add(e);m.log='出口を開けました。';break;case 'escape':{const accompanied=e.label!=='窓'&&a.session.pet.hp>0&&(m.id==='EASY'||held(a.hero).includes(a.petItem));if(!accompanied)killPet(a);a.escaped=true;a.escapeExit=e.label==='窓'?`${roomAt(m,e)}の大窓`:e.label;if(m.id==='LUNATIC'){setHP(a,a.hero,0);killPet(a);m.log='住宅を脱出しましたが、生還できませんでした。';}else{m.log='安全な場所へ逃走しました。';}resolveOutcome(a);break;}default:return false;}return true;}
// All current map exits are on cells distinct from the interior door cells.
// Only presentation is unified; the original actions retain their individual turn rules.
function doorControl(a,canDoor,d){
 const e=currentExit(a);
 if(e){const open=a.openExits.has(e),name=e.label==='窓'?'窓':e.label==='玄関'?'玄関の扉':e.label,ok=survivalOptions(a).some(([id,,enabled])=>id==='open-exit'&&enabled);return `<button data-door-control data-assault="survival:open-exit" ${ok?'':'disabled'}>${name}${open?'：開放済み':'を開ける'}</button>`;}
 return `<button data-door-control data-assault="door" ${canDoor?'':'disabled'}>${d?'引き戸':'扉'}を${d?.open?'閉める':'開ける'}</button>`;
}
function survivalButtons(a,ids){return survivalOptions(a).filter(([id])=>ids.includes(id)).map(([id,label,ok])=>`<button data-assault="survival:${id}" ${ok?'':'disabled'}>${label}</button>`).join('');}
function exitStatus(a){const e=currentExit(a);return `<p class="muted">${e?e.label+(exitBlocked(a,e)?'：見張りあり':a.openExits.has(e)?'：開放済み':'：閉鎖中'):'出口のマスで脱出操作が可能'}${e?.label==='窓'?'（ペット同行不可）':''}</p>`;}
function rescueStatus(a){const eta=k=>a.rescue.arrived.includes(k)?'到着済み':a.rescue[k]===null?'未通報':`あと ${Math.max(0,a.rescue[k]-a.turn)} ターン`;return `<p>警察：${eta('police')} ／ 警備員：${eta('guard')}</p>`;}
function petStatus(a){return `<p>${a.session.pet.kind}：${a.session.pet.hp<=0?'死亡':held(a.hero).includes(a.petItem)?'運搬中':a.m.id==='EASY'?'追従中':'待機中'} ${a.session.pet.hp>0&&visibleRoom(a,roomAt(a.m,a.m.pet))?`（${roomAt(a.m,a.m.pet)}）`:''}</p>`;}
function uiText(text){return String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function logEntries(lines){return lines.map(t=>`<div>${uiText(t)}</div>`).join('');}
function resultPanel(a){return resultScreen(a);}
