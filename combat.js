'use strict';
// Fictional board-game parameters; no real-world performance claims.
const COMBAT = Object.freeze({
 '素手':[10,1,0,1,0,Infinity], '包丁':[90,1,5,1,0,Infinity], 'ナイフ':[90,1,5,1,0,Infinity], '木刀':[60,2,5,1,0,Infinity], 'バール':[70,1,10,2,0,Infinity], '金属バット':[80,2,10,2,0,Infinity], '日本刀':[100,2,20,2,0,Infinity], '槍':[100,3,20,2,0,Infinity], '催涙スプレー':[1,2,5,1,3,1], '熊スプレー':[1,3,5,1,5,1], 'スタンガン':[5,1,5,1,2,5], 'さすまた':[0,3,10,2,5,Infinity], '強力な懐中電灯':[0,4,5,1,1,Infinity]
});
const spray=n=>['催涙スプレー','熊スプレー'].includes(n);
function newItem(name,id,pos){return {name,id,pos,uses:COMBAT[name]?.[5]??Infinity,drawn:name!=='日本刀'};}
function initCombat(a){const s=a.session,m=a.m,i=indexOfDifficulty(m.id);s.player.hp=s.player.maxHp;s.player.fatigue=0;s.player.clothing='パジャマ';s.player.leftHand=null;s.player.rightHand=null;s.player.pocket=['スマートフォン'];s.pet.hp=1;
 a.hero={id:0, fatigue:0,maxFatigue:s.player.maxFatigue,status:{},hands:[null,null],armor:false,pocket:newItem('スマートフォン',-1,null)};a.items=[];a.serial=1;a.outcome=null;a.draw=null;a.combatEvents=[];
 const bed=m.rooms.find(r=>r.bed),other=spearRoom(m);
 for(const name of s.purchases){if(!COMBAT[name]&&!['防護服','防護盾','防犯ブザー','緊急通報ボタン'].includes(name))continue;const r=name==='槍'?other:bed;if(r)a.items.push(newItem(name,a.serial++,name==='槍'?{x:r.x,y:r.y}:{...bed.bed}));}
 a.knownItems=a.items.map(it=>({...it,pos:{...it.pos}}));
 for(const n of a.actors){n.fatigue=0;n.maxFatigue=[20,60,150,300][i];n.status={};n.item=n.weapon==='素手'?null:newItem(n.weapon,a.serial++,null);}
 a.throwCounts=Object.fromEntries(m.rooms.map(r=>[r.name,r.kind!=='room'||r.name==='玄関'?0:Math.ceil(([2,4,6,8][i]+(/リビング|LDK/.test(r.name)?2:0)+(/DK|キッチン/.test(r.name)?3:0)+(r.name==='書斎'?2:0))*a.effects.throwCountMultiplier)]));
}
const posOf=(a,n)=>n.id===0?a.m.player:n.pos||n.guard;
const hpOf=(a,n)=>n.id===0?a.m.hp:n.hp;
function setHP(a,n,h){h=Math.max(0,h);if(n.id===0){a.m.hp=h;a.session.player.hp=h;}else n.hp=h;}
const held=n=>n.id===0?[...new Set(n.hands.filter(Boolean))]:n.item?[n.item]:[];
function syncHero(a){const h=a.hero,p=a.session.player;p.fatigue=h.fatigue;p.leftHand=h.hands[0]?.name??null;p.rightHand=h.hands[1]?.name??null;p.clothing=h.armor?'防護服':'パジャマ';p.pocket=h.pocket?[h.pocket.name]:[];}
function equip(n,item){if(n.id!==0){if(n.item)return false;n.item=item;n.weapon=item.name;item.pos=null;delete item.droppedBy;return true;}const need=item.pet?item.hands:COMBAT[item.name]?.[3]??1,free=n.hands.map((v,i)=>v? -1:i).filter(i=>i>=0);if(free.length<need)return false;for(const i of free.slice(0,need))n.hands[i]=item;item.pos=null;delete item.droppedBy;return true;}
function removeHeld(n,item,a){
 const wasHeld=held(n).includes(item);
 if(n.id===0)n.hands=n.hands.map(v=>v===item?null:v);else if(n.item===item){n.item=null;n.weapon='素手';}
 // C18: losing the actual item sustaining a shared board-game status ends it immediately.
 if(a&&wasHeld&&item?.name==='さすまた'){
  const released=(a.bindings??[]).filter(pair=>pair.source===n.id&&pair.itemId===item.id);
  for(const pair of released){
   for(const id of pair.ids){const member=[a.hero,...a.actors].find(x=>x.id===id);if(member){member.status.bind=0;delete member.boundBy;if(member.statusConsumed?.key==='bind')member.statusConsumed.refresh=0;}}
   trace(a,'binding-release',{ids:[...pair.ids],reason:'item-loss',itemId:item.id});
  }
  if(released.length)a.bindings=a.bindings.filter(pair=>!released.includes(pair));
 }
}
function dropHeld(a,n){for(const item of held(n)){removeHeld(n,item,a);if(item.pet){if(item.name==='金魚')killPet(a);else a.m.pet={...posOf(a,n)};}else{item.pos={...posOf(a,n)};item.droppedBy=n.id;a.items.push(item);if(n.id===0&&weaponName(item.name))trace(a,'fall-drop',{actor:0,itemId:item.id,name:item.name});}}if(n.id===0){a.draw=null;syncHero(a);}}
function distance(p,q){return Math.max(Math.abs(p.x-q.x),Math.abs(p.y-q.y));}
function reachable(a,p,q,r){if(!p||!q||distance(p,q)>r)return false; // grid line, both axes must be open at diagonal corners
 let x=p.x,y=p.y;const open=(x,y,u,v)=>['floor','open-door'].includes(edgeKind(a.m,key(x,y),key(u,v)));while(x!==q.x||y!==q.y){const u=x+Math.sign(q.x-x),v=y+Math.sign(q.y-y);if(u!==x&&v!==y){if(!((open(x,y,u,y)&&open(u,y,u,v))||(open(x,y,x,v)&&open(x,v,u,v))))return false;}else if(!open(x,y,u,v))return false;x=u;y=v;}return true;}
function chance(a,p){return a.rng()*100<p;}
function applyStatus(a,n,k,t){
 if(t<=0)return;
 const before=n.status[k]||0;
 const consumed=n.statusConsumed;
 if(consumed?.turn===a.turn&&consumed.key===k){
  // A new application after this actor's blocked hand cannot consume its new duration yet.
  if(n.statusApplied?.[k]!==a.turn)consumed.refresh=Math.max(consumed.refresh||0,t);
  else if(consumed.refresh)consumed.refresh=Math.max(consumed.refresh,t);
  else n.status[k]=Math.max(n.status[k]||0,t);
 }else n.status[k]=Math.max(n.status[k]||0,t);
 (n.statusApplied??={})[k]=a.turn;
 trace(a,'status-apply',{actor:n.id,status:k,before,after:n.status[k],requested:t,pendingRefresh:consumed?.turn===a.turn&&consumed.key===k?consumed.refresh||0:0});
}
function blocked(n){return Object.values(n.status).some(v=>v>0);}
function consumeStatus(a,n){if(!blocked(n))return false;if(n.statusConsumed?.turn===a.turn)return true;const k=['bind','flinch','fall','special'].find(k=>n.status[k]>0);if(!k)return false;n.statusConsumed={turn:a.turn,key:k,refresh:0};trace(a,'status-hand',{actor:n.id,status:k,remaining:n.status[k]});note(a,`${n.id?'犯人'+n.id:'主人公'}：${k==='fall'?'起き上がり':'行動不能'}。`,!n.id||visibleRoom(a,roomAt(a.m,posOf(a,n))));return true;}
// A linked game status has one duration, consumed only by a paired blocked turn.
function linkBinding(a,att,target,t,item=null){
 applyStatus(a,att,'bind',t);applyStatus(a,target,'bind',t);
 att.boundBy=target.id;target.boundBy=att.id;
 const left=Math.max(att.status.bind,target.status.bind);
 att.status.bind=target.status.bind=left;
 (a.bindings??=[]).push({ids:[att.id,target.id],left,source:att.id,itemId:item?.id??null});
}
function endStatusTurn(a){
 if(a.finished)return;
 const actors=[a.hero,...a.actors],linked=new Set(),before=actors.map(n=>({...n.status}));
 for(const pair of a.bindings??[]){
  const members=pair.ids.map(id=>actors.find(n=>n.id===id));
  for(const n of members)linked.add(n.id);
  if(members.some(n=>hpOf(a,n)<=0))pair.left=0;
  else if(members.every(n=>n.statusConsumed?.turn===a.turn&&n.statusConsumed.key==='bind'))pair.left=Math.max(0,pair.left-1);
  for(const n of members){n.status.bind=pair.left;if(!pair.left)delete n.boundBy;}
 }
 a.bindings=(a.bindings??[]).filter(p=>p.left>0);
 for(const n of actors){
  const c=n.statusConsumed;
  if(c?.turn!==a.turn)continue;
  if(c.key!=='bind'||!linked.has(n.id))n.status[c.key]=Math.max(0,(n.status[c.key]||0)-1,c.refresh);
  delete n.statusConsumed;
 }
 for(const [i,n] of actors.entries())for(const k of Object.keys(before[i]))if(before[i][k]!==n.status[k])trace(a,'status-end',{actor:n.id,status:k,before:before[i][k],after:n.status[k]||0});
}
function combatFall(a,n){if(n.status.fall>0||n.lastFall===a.turn)return;n.lastFall=a.turn;if(n.id===0)trace(a,'fall');applyStatus(a,n,'fall',1);const protectedHero=n.id===0&&(n.armor||held(n).some(it=>it.name==='防護盾'));if(!protectedHero)setHP(a,n,hpOf(a,n)-1);dropHeld(a,n);}
function damageActor(a,n,damage,ordinary=true,shieldAllowed=true){const i=indexOfDifficulty(a.m.id),h=n.id===0;let d=damage;if(h&&shieldAllowed&&held(n).some(it=>it.name==='防護盾')&&chance(a,a.effects.shieldAccuracy))d=0;else if(h&&n.armor)d=Math.ceil(d/5);setHP(a,n,hpOf(a,n)-d);if(ordinary&&hpOf(a,n)>0){if(chance(a,(h?[0,20,50,100]:[100,50,20,0])[i]))applyStatus(a,n,'flinch',1);if(chance(a,(h?[0,10,30,100]:[100,30,10,0])[i]))combatFall(a,n);}return d;}
function resistance(a,n){const i=indexOfDifficulty(a.m.id);return (n.id===0?[100,50,20,0]:[0,20,50,100])[i];}
// One result decision after all effects of an action. Never overwrite a committed result.
function endCombat(a){return resolveOutcome(a);}
function retreatCheck(a,targets,success){const i=indexOfDifficulty(a.m.id);const retreat=success&&(i===0||i===1&&targets.some(n=>n.hp<=50)||i===2&&targets.some(n=>n.hp<=0));return resolveOutcome(a,retreat);}
function combatAttack(a,att,item,target,throwing=false){const h=att.id===0,name=item?.name||(throwing?'日用品':'素手'),data=COMBAT[name],i=indexOfDifficulty(a.m.id),p=posOf(a,att);if(!throwing&&(!data||item&&(!held(att).includes(item)||item.uses<=0||!item.drawn||att.fatigue>=att.maxFatigue)||!item&&att.id===0&&att.hands.every(Boolean)))return false;const range=throwing?3:data[1];const area=!throwing&&spray(name);let targets=area?a.actors.filter(n=>n.hp>0&&reachable(a,p,posOf(a,n),range)):target&&hpOf(a,target)>0&&reachable(a,p,posOf(a,target),range)?[target]:[];if(!area&&!targets.length)return false;
 let success=false,hit=false,affected=[];const event={turn:a.turn,actor:att.id,name,throwing,targets:targets.map(n=>n.id),roomEnemies:a.actors.filter(n=>n.hp>0&&roomAt(a.m,posOf(a,n))===roomAt(a.m,p)).length,results:[],itemId:item?.id??null,drawn:item?.drawn,reported:a.reported,armor:att.armor,previouslyUsed:!!item?.used,stolen:!!item?.stolen};for(const n of targets){if(!area&&!chance(a,h?a.effects.accuracy:[10,40,70,100][i])){event.results.push({target:n.id,hit:false,damage:0,effect:false});note(a,`${h?'主人公':'犯人'+att.id}：攻撃失敗。`);continue;}hit=true;if(item&&h)item.heroHit=true;if(!h&&n.status.bind>0&&n.boundBy!==att.id)trace(a,'bound-hit',{actor:att.id});const damage=throwing?(item&&data?20:10):data[0],special=throwing?0:data[4];const d=damageActor(a,n,damage,!special);let effect=false;if(special&&!chance(a,resistance(a,n))&&hpOf(a,n)>0){effect=true;if(name==='さすまた')linkBinding(a,att,n,special,item);else applyStatus(a,n,'special',special);}success ||= damage>0||effect;if(damage>0)affected.push(n);event.results.push({target:n.id,hit:true,damage:d,effect});note(a,`${h?'主人公':'犯人'+att.id}：${name}${throwing?'投擲':''} 命中（${d}ダメージ${effect?'・行動阻害':''}）。`);}
 if(area){damageActor(a,att,1,false,false);if(!chance(a,resistance(a,att)))applyStatus(a,att,'special',name==='熊スプレー'?2:1);if(reachable(a,p,a.m.pet,range)){killPet(a);}}
 if(item&&!throwing)item.used=true;if(item&&throwing){removeHeld(att,item,a);if(item.pet)killPet(a);}if(item&&!throwing){att.fatigue=Math.min(att.maxFatigue,att.fatigue+data[2]);item.uses--;if(item.uses<=0)removeHeld(att,item,a);else if(att.fatigue>=att.maxFatigue){removeHeld(att,item,a);const receiver=target;if(receiver&&hpOf(a,receiver)>0&&!held(receiver).some(it=>COMBAT[it.name])&&equip(receiver,item)){trace(a,'transfer',{from:att.id,to:receiver.id,hit:!!item.heroHit,returned:!!item.lostByHero,itemId:item.id});if(h)item.lostByHero=true;else item.stolen=true;note(a,'武器が相手に奪われました。');}else note(a,'疲労上限：武器を失いました。');}}
 if(a.m.hp<=0){if(!h)a.deathReason='犯人の攻撃によって死亡しました。';else if(area)a.deathReason='使用したスプレーの自己ダメージによって死亡しました。';}a.combatEvents.push({...event,success,hit});trace(a,'combat',{...event,success,hit,actorPos:{x:p.x,y:p.y},targetPos:target?{x:posOf(a,target).x,y:posOf(a,target).y}:null,targetRoom:roomAt(a.m,a.m.player)});syncHero(a);if(h)retreatCheck(a,affected,success);else endCombat(a);return true;}
function recoverOwnDrop(a,n){
 if(n.item||!n.pos||n.role==='見張り'||n.hp<=0||blocked(n)||n.fallen)return false;
 const it=a.items.find(it=>it.droppedBy===n.id&&COMBAT[it.name]&&sameCell(it.pos,n.pos));
 if(!it||!equip(n,it))return false;
 a.items=a.items.filter(x=>x!==it);trace(a,'recover-drop',{actor:n.id,itemId:it.id,name:it.name});
 note(a,`犯人${n.id}：落とした所持品を回収。`,visibleRoom(a,roomAt(a.m,n.pos)));return true;
}
function enemyCombat(a,n){if(a.finished||n.hp<=0)return true;if(consumeStatus(a,n))return true;if(n.fallen){n.fallen=false;return true;}if(n.role==='見張り'&&lunaticExitGrace(a,n.guard))return true;if(recoverOwnDrop(a,n))return true;const item=n.fatigue<n.maxFatigue?n.item:null,range=COMBAT[item?.name||'素手']?.[1]??1;if(reachable(a,posOf(a,n),a.m.player,range)&& (n.role==='見張り'?true:contact(a,n)||n.role==='追跡')){if(combatAttack(a,n,item,a.hero))return true;}if(n.pos&&contact(a,n)&&n.role!=='見張り'){markDiscovery(a,n);if(walkActor(a,n,p=>reachable(a,p,a.m.player,range)))return true;}return false;}
function combatAction(a,action){const h=a.hero,m=a.m,[cmd,arg,targetId]=action.split(':'),id=Number(arg),item=held(h).find(it=>it.id===id),target=a.actors.find(n=>n.id===Number(targetId));let ok=false;
 // C17: targeted player commands must match the visibility constraint used by the UI. Area effects remain exempt.
 if((cmd==='throw'||cmd==='daily'||cmd==='attack'&&!spray(item?.name))&&(!target||!posOf(a,target)||!visibleRoom(a,roomAt(m,posOf(a,target)))))return false;
 if(cmd==='take'){const it=a.items.find(it=>it.id===id);if(it&&reachable(a,m.player,it.pos,1)&&equip(h,it)){a.items=a.items.filter(x=>x!==it);ok=true;}}
 if(cmd==='drop'&&item){removeHeld(h,item,a);if(item.pet)m.pet={...m.player};else{item.pos={...m.player};a.items.push(item);}a.draw=null;ok=true;}
 if(cmd==='dress'&&!h.armor){const garment=item?.name==='防護服'?item:a.items.find(it=>it.id===id&&it.name==='防護服'&&reachable(a,m.player,it.pos,1));if(garment){removeHeld(h,garment,a);a.items=a.items.filter(it=>it!==garment);h.armor=true;ok=true;}}
 if(cmd==='phone'&&h.pocket&&equip(h,h.pocket)){h.pocket=null;ok=true;}
 if(cmd==='draw'&&item?.name==='日本刀'&&!item.drawn){if(!a.draw||a.draw.id!==item.id)a.draw={id:item.id,left:a.effects.drawTurns};a.draw.left--;if(a.draw.left<=0){item.drawn=true;a.draw=null;trace(a,'draw-complete');}ok=true;}
 if(cmd==='attack'&&(id===0||item))ok=combatAttack(a,h,item,target);
 if(cmd==='throw'&&item)ok=combatAttack(a,h,item,target,true);
 if(cmd==='daily'&&h.hands.some(v=>!v)&&a.throwCounts[roomAt(m,m.player)]>0){ok=combatAttack(a,h,null,target,true);if(ok)a.throwCounts[roomAt(m,m.player)]--;}
 if(ok){syncHero(a);m.log='行動：'+({take:'取得',drop:'手放す',dress:'着替え',phone:'スマートフォン取得',draw:'抜刀',attack:'攻撃',throw:'投擲',daily:'日用品投擲'}[cmd]);}return ok;}
function groupedItems(items){const seen=new Set();return items.filter(it=>{if(!spray(it.name))return true;if(seen.has(it.name))return false;seen.add(it.name);return true;});}
function combatPanel(a){const h=a.hero,m=a.m,items=held(h),enemies=a.actors.filter(n=>n.hp>0&&visibleRoom(a,roomAt(m,posOf(a,n)))),btn=(s,label,disabled=false)=>`<button data-assault="${s}" ${disabled||a.finished?'disabled':''}>${label}</button>`,targetButtons=(id,cmd,r)=>enemies.filter(n=>reachable(a,m.player,posOf(a,n),r)).map(n=>btn(`${cmd}:${id}:${n.id}`,`${cmd==='attack'?'攻撃':cmd==='throw'?'投擲':'日用品投擲'} → 犯人${n.id}（HP ${n.hp}）`)).join('');return `<section class="panel combat-panel"><h3>戦闘・所持品</h3><p class="muted">所持品は隣接マスから取得できます。射程内に対象がいると攻撃・投擲ボタンが表示されます。</p><p>日用品：${a.throwCounts[roomAt(m,m.player)]||0} 回 ／ ペット：${a.session.pet.hp>0?'生存':'死亡'}</p><p class="muted">室内にある所持品：${groupedItems(a.items.filter(it=>roomAt(m,it.pos)===roomAt(m,m.player))).map(it=>`${it.name}${spray(it.name)?' ×'+a.items.filter(v=>v.name===it.name&&roomAt(m,v.pos)===roomAt(m,m.player)).length:''}（${it.pos.x}, ${it.pos.y}）`).join('、')||'なし'}</p><div class="actions">${groupedItems(a.items.filter(it=>reachable(a,m.player,it.pos,1))).map(it=>btn('take:'+it.id,'取得：'+it.name+(spray(it.name)?' ×'+a.items.filter(v=>v.name===it.name&&reachable(a,m.player,v.pos,1)).length:''),h.hands.filter(x=>!x).length<(COMBAT[it.name]?.[3]??1))+(it.name==='防護服'&&!h.armor?btn('dress:'+it.id,'着用（'+a.effects.dressTurns+'ターン）'):'') ).join('')}${h.pocket?btn('phone:0','スマホを取り出す',h.hands.every(Boolean)):''}</div>${items.map(it=>`<div class="combat-item-row"><div><strong>${it.name}</strong><small>${Number.isFinite(it.uses)?'残り '+it.uses+' 回':''}</small></div><div class="actions">${it.pet?'':btn('drop:'+it.id,'手放す')}${it.name==='防護服'?btn('dress:'+it.id,'着用'):''}${it.name==='日本刀'&&!it.drawn?btn('draw:'+it.id,'抜刀'+(a.draw?.id===it.id?' 残り'+a.draw.left:'')):''}${COMBAT[it.name]&&it.drawn&&h.fatigue<h.maxFatigue?(spray(it.name)?btn('attack:'+it.id+':0','使用'):targetButtons(it.id,'attack',COMBAT[it.name][1])):''}${targetButtons(it.id,'throw',3)}</div></div>`).join('')}<p>素手攻撃</p><div class="actions">${h.hands.some(x=>!x)?targetButtons(0,'attack',1):''}</div><p>日用品投擲</p><div class="actions">${a.throwCounts[roomAt(m,m.player)]>0&&h.hands.some(v=>!v)?targetButtons(0,'daily',3):''}</div>${a.outcome?`<h2>${a.outcome}</h2><p>結果は画面下部に表示されます。</p>`:''}</section>`;}
