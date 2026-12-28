'use strict';
const RECORD_KEY='bouhan-masters.records.v1';
const emptyRecord=()=>({plays:0,wins:0,deaths:0,best:null,worst:null,longest:0,falls:0,fallStreak:0,misses:0,defeated:0,medals:[]});
let recordWarning='',recordReadBlocked=false;
function readRecord(r){
  if(!r || typeof r!=='object' || Array.isArray(r)) throw Error('record format');
  const clean=emptyRecord();
  for(const k of Object.keys(clean)){
    // Older records may omit counters introduced in later versions.
    if(!Object.prototype.hasOwnProperty.call(r,k)) continue;
    const value=r[k];
    if(k==='medals'){
      if(!Array.isArray(value) || !value.every(id=>typeof id==='string' && id.trim().length>0)) throw Error('medals');
      clean.medals=[...new Set(value)];
    }else if(k==='best' || k==='worst'){
      if(value!==null && !Number.isSafeInteger(value)) throw Error('score');
      clean[k]=value;
    }else{
      if(!Number.isSafeInteger(value) || value<0) throw Error('counter');
      clean[k]=value;
    }
  }
  return clean;
}
function loadRecords(){
  const out={};
  recordReadBlocked=false;
  recordWarning='';
  try{
    const raw=localStorage.getItem(RECORD_KEY);
    if(raw===null) return out;
    const v=JSON.parse(raw);
    if(!v || v.version!==1 || !v.records || typeof v.records!=='object' || Array.isArray(v.records)) throw Error('format');
    for(const id of ['EASY','NORMAL','HARD','LUNATIC']){
      if(!Object.prototype.hasOwnProperty.call(v.records,id)) continue;
      try{out[id]=readRecord(v.records[id]);}
      catch(e){recordReadBlocked=true;}
    }
  }catch(e){recordReadBlocked=true;}
  // All difficulties share one storage key. Never overwrite a damaged entry.
  if(recordReadBlocked) recordWarning='保存データの一部または全部を読み込めません。元のデータを保護するため、新しい記録はページを閉じるか再読み込みするまでの間だけ保持します。';
  return out;
}
let records=loadRecords();
function persistRecords(){if(recordReadBlocked)return;try{localStorage.setItem(RECORD_KEY,JSON.stringify({version:1,records}));recordWarning='';}catch(e){recordWarning='ブラウザに保存できません。この画面内のみ記録します。';}}
function scoreResult(a){const base={'逃走成功':100,'救援成功':80,'撃退成功':60,'ゲームオーバー':0}[a.outcome];const injury=100*(a.session.player.maxHp-a.m.hp)/a.session.player.maxHp,pet=a.session.pet.hp<=0?50:0,numerator=(base-pet)*a.session.player.maxHp-100*(a.session.player.maxHp-a.m.hp),den=a.session.player.maxHp;return {base,injury,pet,score:Math.sign(numerator)*Math.floor((2*Math.abs(numerator)+den)/(2*den))||0};}
function trace(a,type,data={}){const entry={turn:a.turn,type,...data};(a.history??=[]).push(entry);return entry;}
// Record snapshots are detached from the mutable board state.
function recordItem(it){return it?{id:it.id,name:it.name,uses:Number.isFinite(it.uses)?it.uses:null,drawn:it.drawn}:null;}
function recordActor(a,n){const p=posOf(a,n);return {id:n.id,position:p?{x:p.x,y:p.y}:null,room:roomAt(a.m,p),onBoard:!!(n.id===0||n.pos),role:n.role??'主人公',hp:hpOf(a,n),fatigue:n.fatigue,status:{...n.status},items:held(n).map(recordItem),hands:n.id===0?n.hands.map(recordItem):null,pocket:n.id===0?recordItem(n.pocket):null,armor:!!n.armor,boundBy:n.boundBy??null,lootRoom:n.lootRoom??null,lootTurns:n.lootTurns??0};}
function weaponName(name){return name!=='素手'&&Object.prototype.hasOwnProperty.call(COMBAT,name);}
function unusedWeaponDeath(a,s){return a.outcome==='ゲームオーバー'&&a.m.hp===0&&
 (a.session.purchases.some(weaponName)||a.history.some(e=>e.type==='action'&&e.ok&&e.action.startsWith('take:')&&e.acquired&&weaponName(e.acquired.name))||a.history.some(e=>e.type==='transfer'&&e.to===0))&&
 !s.attacks.some(e=>weaponName(e.name));}
// Confirmed encounter definition: entering a room with an active looter, then
// being attacked from opposing sides in the same enemy phase before leaving it.
function lootEncounter(a){let encounter=null;for(const e of a.history||[]){
 if(e.type==='action'&&e.ok&&e.action==='move'&&e.fromRoom!==e.room){encounter=null;if(e.looters?.length)encounter={room:e.room,looters:e.looters,turn:null,attacks:[]};}
 if(!encounter||e.type!=='combat'||e.actor===0||!e.targets.includes(0)||e.targetRoom!==encounter.room||!e.actorPos||!e.targetPos)continue;
 if(encounter.turn!==e.turn){encounter.turn=e.turn;encounter.attacks=[];}
 for(const other of encounter.attacks){
  if(other.actor===e.actor||!encounter.looters.some(id=>id===other.actor||id===e.actor)||other.targetPos.x!==e.targetPos.x||other.targetPos.y!==e.targetPos.y)continue;
  const x=e.targetPos.x,y=e.targetPos.y;
  if((other.actorPos.x-x)*(e.actorPos.x-x)+(other.actorPos.y-y)*(e.actorPos.y-y)<0)return true;
 }
 encounter.attacks.push(e);
 }return false;}
function movedInAction(e){return e.type==='action'&&e.ok&&e.action==='move'&&e.from&&e.to&&(e.from.x!==e.to.x||e.from.y!==e.to.y);}
function survived(a){return ['逃走成功','救援成功','撃退成功'].includes(a.outcome)&&a.m.hp>0;}

// Only an actual failed hit roll is an attack miss; an empty area effect has no roll.
function attackMiss(e){return !e.hit&&(!Array.isArray(e.results)||e.results.some(r=>!r.hit));}
function medalStats(a){const attacks=a.combatEvents.filter(e=>e.actor===0),falls=(a.history||[]).filter(e=>e.type==='fall').length;let streak=0,maxStreak=0;for(const e of a.history){if(e.type==='fall'){streak++;maxStreak=Math.max(streak,maxStreak);}if(e.type==='move-ok')streak=0;}return {attacks,falls,maxStreak,enemyDoorCloses:a.history.filter(e=>e.type==='enemy-door-close').length,misses:attacks.filter(attackMiss).length,defeated:a.actors.filter(n=>n.hp<=0).length};}
const MEDALS=[];
function medal(id,name,condition,test,hidden=false,lunatic=false){MEDALS.push({id,name,condition,test,hidden,lunatic});}
medal('perfect','満点','100点を獲得',(a,s,r)=>r.score===100);
for(const name of Object.keys(COMBAT).filter(n=>n!=='ナイフ'))medal('weapon:'+name,name+'で撃退',name+'の通常使用のみで撃退',(a,s)=>a.outcome==='撃退成功'&&s.attacks.length>0&&s.attacks.every(e=>!e.throwing&&(e.name==='ナイフ'?'包丁':e.name)===name));
medal('throw','投擲で撃退','投擲のみで撃退',(a,s)=>a.outcome==='撃退成功'&&s.attacks.length>0&&s.attacks.every(e=>e.throwing));
medal('peace','非戦闘救援','攻撃せず救援成功',(a,s)=>a.outcome==='救援成功'&&!s.attacks.length);
medal('lowhp','九死に一生','HP10％以下で生還',a=>survived(a)&&a.m.hp*10<=a.session.player.maxHp);
medal('noequip','身軽な生還','武器・防具を追加購入せず生還',a=>survived(a)&&!a.session.purchases.some(n=>PRODUCTS.some(p=>p.name===n&&p.group==='武器・防具')&&!(a.m.id==='LUNATIC'&&n==='日本刀')));
medal('security','完全防備','全防犯設備購入で生還',a=>survived(a)&&PRODUCTS.filter(p=>p.group==='防犯設備').every(p=>a.session.purchases.includes(p.name)));
medal('stolen','奪取した武器','奪取した武器を使用して撃退',(a,s)=>a.outcome==='撃退成功'&&s.attacks.some(e=>e.stolen));
for(const n of [1,5,10,20])medal('fall'+n,'転倒 '+n+'回','1プレイで'+n+'回転倒',(a,s)=>s.falls>=n);
medal('negative','苦い生還','負のスコアで生還',(a,s,r)=>survived(a)&&r.score<0);
medal('bottom','最悪の結末','−150点を獲得',(a,s,r)=>r.score===-150);
medal('phone','通報手段の放棄','通報前にスマートフォンを投擲',(a,s)=>s.attacks.some(e=>e.throwing&&e.name==='スマートフォン'&&!e.reported),true);
medal('sheathed','鞘のまま','未抜刀の日本刀を投擲',(a,s)=>s.attacks.some(e=>e.throwing&&e.name==='日本刀'&&!e.drawn),true);
medal('light','光らない活躍','未使用の懐中電灯を投擲して撃退',(a,s)=>a.outcome==='撃退成功'&&(()=>{const e=s.attacks.at(-1);return !!(e?.throwing&&e.name==='強力な懐中電灯'&&!e.previouslyUsed&&e.success);})(),true);
medal('armor','着ない防護服','未着用の防護服を投擲',(a,s)=>s.attacks.some(e=>e.throwing&&e.name==='防護服'&&!e.armor),true);
medal('unusedlost','一度も当たらず','未命中の武器を奪われる',a=>a.history.some(e=>e.type==='transfer'&&e.from===0&&!e.hit),true);
medal('retake','取り返した武器','奪われた武器を再奪取',a=>a.history.some(e=>e.type==='transfer'&&e.to===0&&e.returned),true);
medal('bound','拘束中の被害','拘束中に別の敵から命中を受ける',a=>a.history.some(e=>e.type==='bound-hit'),true);
medal('unuseddeath','使わず終わる','武器を購入・初期所持・取得したが、一度も通常使用・投擲せず死亡',unusedWeaponDeath,true);
medal('loot-pincer','物色部屋の挟み撃ち','物色中の犯人がいる部屋に自ら入り、退出前の同一敵手番でその犯人と別の犯人から反対方向の攻撃を受ける（空振り含む）',lootEncounter,true);
medal('sleepdeath','眠ったまま','起床前に死亡',a=>a.m.hp===0&&!a.awake,true);
medal('empty','空振りの噴霧','犯人のいない部屋でスプレー使用',(a,s)=>s.attacks.some(e=>!e.throwing&&spray(e.name)&&e.roomEnemies===0),true);
medal('spear','届かなかった槍','槍購入後、保管部屋未訪問で死亡',a=>a.m.hp===0&&a.session.purchases.includes('槍')&&!a.history.some(e=>(movedInAction(e)||e.type==='move-ok')&&e.room===spearRoom(a.m)?.name),true);
medal('bare','買ったのに素手','購入した武器を使わず素手のみで撃退',(a,s)=>a.outcome==='撃退成功'&&a.session.purchases.some(n=>COMBAT[n])&&s.attacks.length>0&&s.attacks.every(e=>e.name==='素手'&&!e.throwing),true);
medal('almost','あと一歩','救援予定の1ターン以内に死亡',a=>a.m.hp===0&&['police','guard'].some(k=>a.rescue[k]!==null&&a.rescue[k]-a.turn>=0&&a.rescue[k]-a.turn<=1),true);
medal('miss10','全攻撃失敗','10回以上攻撃し全て失敗',(a,s)=>s.attacks.length>=10&&s.attacks.every(attackMiss),true);
medal('door10','開けたら閉めろ','1プレイで犯人が開けた引き戸を10回以上閉める',(a,s)=>s.enemyDoorCloses>=10,true);
medal('door50','無限戸締まり編','1プレイで犯人が開けた引き戸を50回以上閉める',(a,s)=>s.enemyDoorCloses>=50,true);
medal('door-rescue','開閉戦争','犯人が開けた引き戸を10回以上閉めて救援成功',(a,s)=>s.enemyDoorCloses>=10&&a.outcome==='救援成功',true);
for(const [id,name,test] of [['wake','起床',a=>a.awake],['move','移動',a=>a.history.some(e=>movedInAction(e)||e.type==='move-ok')],['call','通報',a=>a.reported],['draw','抜刀',a=>a.history.some(e=>e.type==='draw-complete')],['hit','命中',(a,s)=>s.attacks.some(e=>e.hit)],['kill','敵1人戦闘不能',(a,s)=>s.defeated>0],['leave','寝室退出',a=>a.history.some(e=>(movedInAction(e)||e.type==='move-ok')&&e.room&&!e.room.startsWith('寝室'))],['escape','住宅脱出',a=>a.escaped]])medal('L:'+id,name,name+'を達成',test,false,true);
// Exclusions include rule contradictions, bounds, and explicitly approved design exclusions.
// A null reason means applicable, not a proof of attainability.
function medalExclusion(m,id){const d=DIFFICULTIES.find(d=>d.id===id);
 if(m.lunatic&&id!=='LUNATIC')return 'LUNATIC専用';
 // 0.9.9: waking is possible. Remove the old timing-dependent exclusion.
 // Preserve independent exclusions; unproved reachability is not an exclusion.
 if(m.lunatic)return null;
 if(m.id==='unusedlost'&&['NORMAL','HARD'].includes(id))return '0.9.9d8承認済み設計除外（到達未証明）';
 if(id==='LUNATIC'&&['lowhp','negative'].includes(m.id))return '0.9.9d8承認済み設計除外（到達未証明）';
 if(id==='HARD'&&m.id==='sleepdeath')return '最遅起床20T、最早攻撃20T、起床が先';
 if(id==='LUNATIC'&&['armor','stolen','unusedlost','retake','bound'].includes(m.id))return ({armor:'防護服購入後の資金では起床不能',stolen:'敵の武器移転が成立しない',unusedlost:'敵の武器奪取が成立しない',retake:'敵の武器奪取が成立しない',bound:'特殊耐性100％・拘束成立不可'})[m.id];
 if(id==='EASY'&&m.id==='miss10')return '命中率100％、対象なしの範囲攻撃は命中判定失敗ではない';
 if(id==='LUNATIC'&&m.id==='perfect')return '逃走による生還なし、救援・撃退の基本点は100未満';
 if(id==='EASY'&&/^fall\d+$/.test(m.id))return '主人公の移動・被攻撃転倒率が0';
 if(id==='EASY'&&['bound','loot-pincer','retake','unusedlost','stolen'].includes(m.id))return ['bound','loot-pincer'].includes(m.id)?'犯人が1人のみ':'命中率100％・初期犯人は素手・最初の有効攻撃で即撃退';
 if(m.id==='sleepdeath'&&id==='EASY')return '犬が侵入時に検知、翌ターンまでに起床、初回犯人手番は玄関への登場';
 if(m.id==='sleepdeath'&&id==='NORMAL')return '最遅起床16T、最早侵入5T、寝室入口まで歩行16マス以上（開扉を除いても間に合わない）';
 if(id==='LUNATIC'&&m.id==='loot-pincer')return '金品のある部屋なし';
 if(id==='LUNATIC'&&m.id==='throw'){
  // Deliberately generous bound: spend all money on the cheapest throwable,
  // count each as 20 damage, add every initial enemy item and daily throw.
  const cheapest=Math.min(...PRODUCTS.filter(p=>weaponName(p.name)||['防護服','防護盾','防犯ブザー','緊急通報ボタン'].includes(p.name)).map(p=>p.price*d.multiplier));
  const upper=20*(Math.floor(d.money/cheapest)+d.enemyCount+1)+10*(11+2);
  if(upper<d.enemyCount*150)return '購入品・初期品・全敵武器・日用品を最大限投擲しても全犯人HPに届かない';
 }
 if(m.id==='security'&&PRODUCTS.filter(p=>p.group==='防犯設備').reduce((v,p)=>v+p.price*d.multiplier,0)>d.money)return '全設備の購入資金不足';
 if(m.id==='spear'&&(id==='LUNATIC'||300000*d.multiplier>d.money))return '槍を購入不可';
 if(m.id.startsWith('weapon:')&&m.id!=='weapon:素手'){
  const name=m.id.slice(7),p=PRODUCTS.find(p=>p.name===name);
  if(name==='槍'&&id==='LUNATIC')return '槍を購入不可';
  const enemyHas=name==='包丁'&&id==='NORMAL'||name==='バール'&&['HARD','LUNATIC'].includes(id);
  if(p&&p.price*d.multiplier>d.money&&d.initialWeapon!==name&&!enemyHas)return '購入資金不足・他の入手経路なし';
  if(id==='LUNATIC'){
   const [damage,,fatigue]=COMBAT[name];
   // Every attack uses fatigue, enemy falls deal no damage in this mode,
   // sprays are resisted but can hit multiple targets. Bound even assuming all hit.
   const upper=Math.ceil(d.fatigue/fatigue)*damage*(spray(name)?d.enemyCount:1);
   if(upper<d.enemyCount*150)return '単独通常使用の総ダメージ上限が全犯人HPを下回る';
  }
 }
 return null;
}
function applicableMedal(m,id){return medalExclusion(m,id)===null;}
// The save ID and visibility category stay stable; only the approved difficulty variants change.
const EFFECT_MEDAL_WEAPONS=new Set(['催涙スプレー','熊スプレー','スタンガン','さすまた','強力な懐中電灯']);
function bareHit(s){return s.attacks.length>0&&s.attacks.every(e=>e.name==='素手'&&!e.throwing)&&s.attacks.some(e=>e.hit);}
// A fall-drop is emitted only by the actual fall-handling routine, never by voluntary release.
function recoveredWeapon(a){const dropped=new Set();for(const e of a.history){
 if(e.type==='transfer'&&e.to===0&&e.returned)return true;
 if(e.type==='fall-drop'&&e.actor===0&&weaponName(e.name))dropped.add(e.itemId);
 if(e.type==='action'&&e.ok&&e.action.startsWith('take:')&&e.acquired&&dropped.has(e.acquired.id))return true;
 }return false;}
// Each enemy phase has a unique turn; an attack attempt counts even on a miss.
function concentratedAttack(a){const turns=new Map();for(const e of a.combatEvents){
 if(e.actor===0||!e.targets.includes(0))continue;
 const actors=turns.get(e.turn)??new Set();actors.add(e.actor);turns.set(e.turn,actors);if(actors.size>=2)return true;
 }return false;}
function medalForDifficulty(m,id){
 const variant=(name,condition,test)=>({...m,name,condition,test});
 if(id==='HARD'&&m.id==='perfect')return variant('無傷の逃走','HPが最大値のまま逃走成功（終了時判定・ペット生死不問）',a=>a.outcome==='逃走成功'&&a.m.hp===a.session.player.maxHp);
 if(id==='HARD'&&m.id==='throw')return variant('投擲で命中','1プレイで攻撃を投擲のみで行い、犯人に1回以上命中（勝敗不問）',(a,s)=>s.attacks.length>0&&s.attacks.every(e=>e.throwing)&&s.attacks.some(e=>e.hit));
 if(id==='HARD'&&m.id==='stolen')return variant(m.name,'犯人から武器を1回以上奪取（使用・勝敗不問）',a=>a.history.some(e=>e.type==='transfer'&&e.from>0&&e.to===0));
 if(['NORMAL','HARD'].includes(id)&&m.id==='retake')return variant(m.name,'奪われた武器を再奪取、または転倒で落とした同一の武器を拾い直す（勝敗不問）',recoveredWeapon);
 if(['NORMAL','HARD'].includes(id)&&m.id==='loot-pincer')return variant('集中攻撃','同一敵手番で異なる2人以上の犯人から攻撃される（空振り含む・勝敗不問）',concentratedAttack);

 if(['NORMAL','HARD'].includes(id)&&m.id.startsWith('weapon:')&&EFFECT_MEDAL_WEAPONS.has(m.id.slice(7))){
  const name=m.id.slice(7);return variant(name+'で行動阻害',name+'の通常使用で犯人の行動阻害に1回以上成功（勝敗・他武器併用不問）',(a,s)=>s.attacks.some(e=>!e.throwing&&e.name===name&&e.results?.some(r=>r.target!==0&&r.effect===true)));
 }
 if(id!=='EASY'&&['fall10','fall20'].includes(m.id)){const n=Number(m.id.slice(4));return variant('累計転倒 '+n+'回','同一難易度の完了プレイで累計'+n+'回転倒（今回分込み）',(a,s,result,prior)=> (prior?.falls??0)+s.falls>=n);}
 if(['NORMAL','LUNATIC'].includes(id)&&m.id==='light')return variant(m.name,'未使用の強力な懐中電灯を投擲して犯人に命中（勝敗不問）',(a,s)=>s.attacks.some(e=>e.throwing&&e.name==='強力な懐中電灯'&&!e.previouslyUsed&&e.hit));
 if(id!=='EASY'&&m.id==='miss10'){const n=id==='LUNATIC'?2:3;return variant(m.name,'1プレイで'+n+'回以上攻撃し全て命中失敗（無対象の範囲攻撃は失敗に含めない）',(a,s)=>s.attacks.length>=n&&s.attacks.every(attackMiss));}
 if(id==='LUNATIC'&&m.id==='weapon:素手')return variant('素手で命中','素手の通常使用のみで1回以上命中（勝敗不問）',(a,s)=>bareHit(s));
 if(id==='LUNATIC'&&m.id==='bare')return variant(m.name,'初期日本刀以外の武器を追加購入し、素手の通常使用のみで1回以上命中（勝敗不問）',(a,s)=>a.session.purchases.some(n=>n!=='日本刀'&&weaponName(n))&&bareHit(s));
 return m;
}
function medalsForDifficulty(id){return MEDALS.filter(m=>applicableMedal(m,id)).map(m=>medalForDifficulty(m,id));}

function finalizeRecord(a){if(a.resultRecord)return a.resultRecord;if(!a.finished||!['逃走成功','救援成功','撃退成功','ゲームオーバー'].includes(a.outcome))return null;const result=scoreResult(a),stats=medalStats(a),r=records[a.m.id]??=emptyRecord();const fresh=medalsForDifficulty(a.m.id).filter(m=>!r.medals.includes(m.id)&&m.test(a,stats,result,r));r.medals.push(...fresh.map(m=>m.id));r.plays++;r.wins+=Number(a.outcome!=='ゲームオーバー');r.deaths+=Number(a.outcome==='ゲームオーバー');r.best=r.best===null?result.score:Math.max(r.best,result.score);r.worst=r.worst===null?result.score:Math.min(r.worst,result.score);r.longest=Math.max(r.longest,a.turn);r.falls+=stats.falls;r.fallStreak=Math.max(r.fallStreak,stats.maxStreak);r.misses+=stats.misses;r.defeated+=stats.defeated;a.resultRecord={...result,stats,fresh};persistRecords();return a.resultRecord;}
function resultScreen(a){const r=finalizeRecord(a);if(!r)return `<h2>進行中断</h2><p>正常に終了しなかったため、今回の記録は保存されません。</p><button data-action="title">タイトルへ</button>`;return `<div class="kicker">RESULT / ${a.m.id}</div><h2>${a.outcome}</h2><p class="outcome-reason">${uiText(a.outcomeReason||'終了の詳細は記録されていません。')}</p><section class="panel"><h3>スコア</h3><div class="result-score">${r.score} 点</div><p>基本点 ${r.base} ／ 負傷 −${Number(r.injury.toFixed(2))} ／ ペット −${r.pet}</p><p>HP ${a.m.hp} / ${a.session.player.maxHp} ／ ${a.session.pet.kind}：${a.session.pet.hp>0?'生存':'死亡・置き去り'} ／ ${a.turn} ターン</p><p>転倒 ${r.stats.falls} 回 ／ 攻撃失敗 ${r.stats.misses} 回 ／ 犯人戦闘不能 ${r.stats.defeated} 人</p></section><section class="panel"><h3>新規勲章</h3>${r.fresh.length?r.fresh.map(m=>`<p><strong>${m.name}</strong> — ${m.condition}</p>`).join(''):'<p>なし</p>'}</section><details class="panel result-log"><summary>今回の経過記録（${a.log?.length||0}件）</summary><div class="assault-log">${logEntries(a.log||[])}</div></details><p class="muted">${recordWarning||'実績を保存しました。'}</p><div class="actions"><button data-action="replay">同じ準備で再プレイ</button><button data-action="select">難易度選択</button><button data-action="medals">勲章・記録</button><button data-action="title">タイトルへ</button></div>`;}
let recordDifficulty='EASY';
function renderRecords(){const r=records[recordDifficulty]||emptyRecord(),visible=medalsForDifficulty(recordDifficulty);app.innerHTML=`<h2>勲章・記録</h2><div class="actions">${DIFFICULTIES.map(d=>`<button data-record-difficulty="${d.id}" class="${d.id===recordDifficulty?'primary':''}">${d.id}</button>`).join('')}</div><section class="panel"><h3>自己記録</h3><p>最高 ${r.best??'—'} ／ 最低 ${r.worst??'—'} ／ 最長 ${r.longest} ターン</p><p>プレイ ${r.plays} ／ クリア ${r.wins} ／ 死亡 ${r.deaths} ／ 転倒 ${r.falls} ／ 連続転倒 ${r.fallStreak} ／ 攻撃失敗 ${r.misses} ／ 戦闘不能 ${r.defeated}</p></section><h3>勲章 ${visible.filter(m=>r.medals.includes(m.id)).length} / ${visible.length}</h3><div class="prep-list">${visible.map(m=>{const known=!m.hidden||Object.values(records).some(v=>v.medals.includes(m.id)),got=r.medals.includes(m.id);return `<section class="panel medal-card"><strong>${got?'獲得済み':'未獲得'}：${known?m.name:'？？？'}</strong><p>${known?m.condition:'？？？'}</p></section>`;}).join('')}</div><p>${recordWarning}</p><button data-action="title">タイトルへ</button>`;}
