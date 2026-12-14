import {commonMap,asset as sharedAsset,reproject,decorateMap,displayOptions,tools,resultMenu,reportTable,reportRows,helpLabel,popupClose,positionPopup as placePopup,legend,HelpPanel,scoreboard} from './game-ui.js?v=0160de68b8bc9747320db261b128a1d0f4057a30';
import {recordBeachHelp,beachReviewIds,reviewBeachRound} from './beach-logic.js?v=0160de68b8bc9747320db261b128a1d0f4057a30';
import {activateGame,openMainMenu} from './game-tabs.js?v=0160de68b8bc9747320db261b128a1d0f4057a30';
import {playQuizSound} from './quiz-audio.js?v=0160de68b8bc9747320db261b128a1d0f4057a30';
import {ParkMap} from './park-map.js?v=0160de68b8bc9747320db261b128a1d0f4057a30';
import {PARK_STORAGE_KEY,normalizeParkSettings,newParkRound,loadParkRound,parkOptions,chooseParkAnswer,parkScore,reviewParkErrors,answerLabel,parkReport} from './park-logic.js?v=0160de68b8bc9747320db261b128a1d0f4057a30';

const $=s=>document.querySelector(s),panel=$('#park-panel');
const asset=p=>{const sha=document.querySelector('meta[name=app-build]')?.content;return p+(sha?'?v='+encodeURIComponent(sha):'');};
let catalog,round,map,storage,loaded=false,loading=false,popupPark=null,popupAnchor=null,savingFailed=false,selectedId=null,help;
scoreboard($('#park-panel .park-scoreboard'),'park',['park-restart','park-review','park-show-result']);displayOptions($('#park-settings'),'park');tools($('#park-canvas .park-side-tools'),['park-zoom-in','park-zoom-out','park-fit','park-hint','park-answer1','park-answer2']);resultMenu($('#park-result-dialog'),['park-result-report','park-result-new','park-result-retry','park-result-settings','park-result-menu','park-result-close']);reportTable($('#park-report'),'park-report-rows');legend($('#park-panel .park-legend'));$('#park-restart').textContent='같은 설정으로 다시하기';
function message(text){$('#park-feedback').textContent=text;}
function persist(){try{storage.setItem(PARK_STORAGE_KEY,JSON.stringify(round));}catch{savingFailed=true;message('이 브라우저에서는 국립공원 기록을 저장할 수 없습니다. 현재 화면에서 학습은 계속할 수 있습니다.');}}
function sound(correct,completed=false){playQuizSound(round.settings.sound,correct,completed);}
function closePopup(restoreFocus=false){const anchor=popupAnchor;$('#park-choices').hidden=true;$('#park-choices').replaceChildren();popupPark=null;popupAnchor=null;for(const p of map?.pins.values()||[])p.node.setAttribute('aria-expanded','false');if(restoreFocus)anchor?.focus({preventScroll:true});}
function positionPopup(){
 if(!popupAnchor||$('#park-choices').hidden)return;
 const pin=popupAnchor.getBoundingClientRect(),box=$('#park-canvas').getBoundingClientRect();placePopup($('#park-choices'),$('#park-canvas'),{x:pin.left-box.left+pin.width/2,y:pin.top-box.top+pin.height/2});
}
function pick(park,anchor){
 help?.hide();selectedId=park.id;help?.update();closePopup();if(round.completionShown||round.answers[park.id]?.status==='correct'||!round.activeIds.includes(park.id))return;
 popupPark=park;popupAnchor=anchor;anchor.setAttribute('aria-expanded','true');
 const popup=$('#park-choices');popup.setAttribute('aria-label',round.settings.mode==='park'?'국립공원 이름 선택':round.settings.scope==='point'?'표시점 소재 행정구역 선택':'공원 전체 소속 행정구역 조합 선택');
 for(const option of parkOptions(catalog,round.settings)){
  const b=document.createElement('button');b.type='button';b.setAttribute('role','option');b.dataset.optionKey=option.key;b.textContent=option.label;b.setAttribute('aria-selected',String(round.answers[park.id]?.key===option.key));
  b.addEventListener('click',()=>{
   const next=chooseParkAnswer(round,catalog,park.id,option.key),correct=next.answers[park.id].status==='correct';round=next;const completed=parkReport(round,catalog).finished&&!round.completionShown;if(completed)round.completionShown=true;sound(correct,completed);closePopup();persist();render();
   message(savingFailed?'기록 저장이 제한되어 있습니다. 이 화면에서 학습은 계속됩니다.':correct?`정답입니다. ${answerLabel(park,round.settings,catalog)}`:'다시 생각해 보세요. 정답은 공개하지 않습니다. 아이콘을 눌러 다시 선택하세요.');
   if(completed)showResult();else if(!correct)anchor.focus({preventScroll:true});else $('#park-feedback').focus({preventScroll:true});
  });popup.append(b);
 }
 popupClose(popup,closePopup);popup.hidden=false;positionPopup();(popup.querySelector('[aria-selected=true]')||popup.querySelector('[role=option]'))?.focus({preventScroll:true});
}
function render(){
 $('#park-restart').disabled=false;const score=parkScore(round);
 for(const [key,value] of Object.entries(score))$('#park-'+key).textContent=key==='accuracy'?value+'%':value;
 $('#park-review').disabled=!beachReviewIds(round).length;$('#park-show-result').disabled=!parkReport(round,catalog).finished;
 const settings=round.settings;
 for(const [key,value] of Object.entries(settings)){const input=$(`#park-settings [name=${key}]`);if(!input)continue;if(input.type==='checkbox')input.checked=value;else input.value=value;}
 $('#park-level-label').hidden=settings.mode!=='region';$('#park-scope-label').hidden=settings.mode!=='region';$('#park-settings [name=names]').disabled=settings.mode==='region';$('#park-settings [name=names]').checked=settings.mode==='park'&&settings.names;
 $('#park-name-note').textContent=settings.mode==='region'?settings.scope==='point'?'표시점 위치: 연결선 끝의 원래 표시점이 속한 행정구역 한 곳을 고르세요. 공원 전체 소속과는 다르며, 해상 표시점은 공원 소속 중 인접 행정구역을 기준으로 합니다. 지도 행정구역명은 숨깁니다.':'공원 전체 소속: 공원이 걸쳐 있는 모든 행정구역의 조합을 고르세요. 지도 행정구역명은 숨깁니다.':'공원명은 정답 전까지 숨깁니다. 전체 지도는 주요 도시를, 확대하면 시·군 이름을 함께 표시합니다.';
 map.render(round);
 for(const {node,label,park} of map.pins.values()){
  if(round.completionShown)node.disabled=true;node.setAttribute('aria-haspopup','listbox');node.setAttribute('aria-controls','park-choices');
  if(round.answers[park.id]?.status==='correct'){
   const answer=answerLabel(park,settings,catalog);node.title=answer;
   if(settings.mode==='region'){label.textContent=park.shortName+' · '+answer;node.setAttribute('aria-label',park.name+' · 정답 '+answer);}
  }else node.removeAttribute('title');
 }
 help?.update();$('#park-zoom-in').disabled=map.surface.view.size<=60;$('#park-zoom-out').disabled=map.surface.view.size>=1000;
}
async function initialize(){
 if(loaded||loading)return;loading=true;
 try{
  const response=await fetch(asset('data/park-game.json'));if(!response.ok)throw Error('국립공원 학습 자료를 불러올 수 없습니다.');catalog=await response.json();
  const common=await commonMap();catalog={...catalog,parks:catalog.parks.map(p=>({...p,svg:reproject(p.svg,catalog.projection,common.projection)})),labels:common.labels,seats:common.seats};const image=await fetch(sharedAsset(common.map));if(!image.ok)throw Error('국립공원 지도를 불러올 수 없습니다.');
  try{storage=window.localStorage;}catch{storage={getItem(){throw Error('denied');},setItem(){throw Error('denied');}};}
  const saved=loadParkRound(storage,catalog);round=saved.round;
  map=new ParkMap($('#park-canvas'),await image.text(),catalog,pick,()=>closePopup());map.onPosition=positionPopup;map.surface.minSize=60;decorateMap(map.svg,common);help=new HelpPanel($('#park-canvas'),Object.fromEntries(['hint','answer1','answer2'].map(k=>[k,$('#park-'+k)])),{questions:()=>catalog.parks.filter(p=>round.activeIds.includes(p.id)),selected:()=>selectedId,answer:p=>answerLabel(p,round.settings,catalog),project:p=>map.project(p.svg),record:(ids,k)=>{round=recordBeachHelp(round,ids,k);closePopup();persist();},available:()=>loaded,changed:render});map.onNavigate=()=>{help.hide();selectedId=null;};
  // The list belongs to the canvas, above the icon overlay and inside map edges.
  $('#park-canvas').append($('#park-choices'));
  loaded=true;render();message(saved.notice||'');
  $('#park-source').textContent=catalog.notes.join(' ')+' 표시·출제 제외: '+(catalog.displayPolicy?.omittedParks||[]).map(p=>p.name+' ('+p.reason+')').join(', ');$('#park-canvas').setAttribute('aria-busy','false');persist();
 }catch(error){message(error.message+' 탭을 다시 선택하면 재시도합니다.');$('#park-canvas').setAttribute('aria-busy','false');}
 finally{loading=false;}
}
document.addEventListener('game-tab-change',e=>{if(e.detail==='park'){initialize();map?.schedule();}else{help?.hide();selectedId=null;closePopup();$('#park-result-dialog').close();}});
$('#park-settings').addEventListener('change',e=>{
 if(!loaded)return;help.hide();selectedId=null;const input=e.target,key=input.name,value=input.type==='checkbox'?input.checked:input.value,settings=normalizeParkSettings({...round.settings,[key]:value});closePopup();$('#park-result-dialog').close();
 round=['mode','level','scope'].includes(key)?newParkRound(catalog,settings):{...round,settings};persist();render();if(['mode','level','scope'].includes(key))message('모드를 변경해 국립공원 진행을 새로 시작했습니다. 기존 학습 지도 기록은 유지됩니다.');
});
$('#park-settings').addEventListener('submit',e=>e.preventDefault());
function restart(){if(!loaded)return;$('#park-result-dialog').close();closePopup();help.hide();selectedId=null;round=newParkRound(catalog,round.settings);persist();render();message('같은 설정으로 새 회차를 시작합니다.');}
$('#park-restart').addEventListener('click',restart);
function retry(){if(!loaded)return;try{$('#park-result-dialog').close();closePopup();help.hide();round=reviewBeachRound(round);persist();render();message('한 번이라도 틀렸던 아이콘을 다시 선택하세요. 이전 회차 답안과 나머지 정답은 유지합니다.');}catch(e){message(e.message);}}
$('#park-review').addEventListener('click',retry);
for(const [id,factor] of [['park-zoom-in',.8],['park-zoom-out',1.25]])$('#'+id).addEventListener('click',()=>{if(!loaded)return;map.zoom(factor);render();});
$('#park-fit').addEventListener('click',()=>{if(!loaded)return;map.reset();render();});
document.addEventListener('pointerdown',e=>{if(popupPark&&!e.target.closest('#park-choices')&&!e.target.closest('.park-pin'))closePopup();});
$('#park-choices').addEventListener('keydown',e=>{
 const items=[...$('#park-choices').querySelectorAll('[role=option]')],i=items.indexOf(document.activeElement);
 if(e.key==='Escape'){e.preventDefault();closePopup(true);return;}
 if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const index=e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;items[index]?.focus();}
});
if(location.hash==='#parks')activateGame('park');

function showResult(){
 if(!loaded)return;const report=parkReport(round,catalog);if(!report.finished)return;closePopup();help.hide();
 $('#park-result-summary').textContent=`${round.review?'오답 복습 · ':''}총 ${report.total}문제 · 첫 시도 정답률 ${report.firstAccuracy}% · 최종 정답 ${report.correct}개 · 최종 오답 ${report.wrong}개 · 오답 선택 ${report.mistakes}회 · 도움받은 정답 ${round.activeIds.filter(id=>round.help?.[id]?.hint||round.help?.[id]?.answer).length}개`;
 $('#park-result-retry').disabled=!beachReviewIds(round).length;$('#park-report').hidden=true;$('#park-report-rows').replaceChildren();
 reportRows($('#park-report-rows'),report.rows.map(r=>{const p=catalog.parks.find(p=>p.id===r.id);return [r.name,p.members.map(m=>m.provinceName+' '+m.name).join(' · '),r.firstAnswer,r.answer,r.correctAnswer,String(r.mistakes),helpLabel(round.help?.[r.id])];}));
 if(!$('#park-result-dialog').open)$('#park-result-dialog').showModal();
}
$('#park-show-result').addEventListener('click',showResult);
$('#park-result-report').addEventListener('click',()=>{$('#park-report').hidden=!$('#park-report').hidden;});
$('#park-result-new').addEventListener('click',restart);$('#park-result-retry').addEventListener('click',retry);
$('#park-result-settings').addEventListener('click',()=>{$('#park-result-dialog').close();map.reset();render();$('#park-settings').scrollIntoView({behavior:'smooth',block:'start'});$('#park-settings [name=mode]').focus({preventScroll:true});message('처음 설정으로 돌아왔습니다. 모드·문제 기준·지역 단위를 바꾸면 새 회차를 시작합니다. 현재 결과는 결과 보기에서 다시 확인할 수 있습니다.');});
$('#park-result-close').addEventListener('click',()=>$('#park-result-dialog').close());

document.addEventListener('game-full-map',()=>{if(loaded){help.hide();map.reset();render();}});
$('#park-result-menu').onclick=()=>{$('#park-result-dialog').close();openMainMenu();};
