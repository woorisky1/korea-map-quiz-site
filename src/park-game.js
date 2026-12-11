import {ParkMap} from './park-map.js?v=6873a924aa0643d0b74288d993b1c9d241e04b0d';
import {PARK_STORAGE_KEY,normalizeParkSettings,newParkRound,loadParkRound,parkOptions,chooseParkAnswer,parkScore,reviewParkErrors,answerLabel} from './park-logic.js?v=6873a924aa0643d0b74288d993b1c9d241e04b0d';

const $=s=>document.querySelector(s),panel=$('#park-panel');
const asset=p=>{const sha=document.querySelector('meta[name=app-build]')?.content;return p+(sha?'?v='+encodeURIComponent(sha):'');};
let catalog,round,map,storage,loaded=false,loading=false,popupPark=null,popupAnchor=null,audio,savingFailed=false;
function message(text){$('#park-feedback').textContent=text;}
function persist(){try{storage.setItem(PARK_STORAGE_KEY,JSON.stringify(round));}catch{savingFailed=true;message('이 브라우저에서는 국립공원 기록을 저장할 수 없습니다. 현재 화면에서 학습은 계속할 수 있습니다.');}}
function sound(correct){
 if(!round.settings.sound)return;
 try{const Audio=window.AudioContext||window.webkitAudioContext;audio ||= new Audio();audio.resume().catch(()=>{});const t=audio.currentTime;
  for(const [offset,frequency] of correct?[[0,523.25],[.09,659.25]]:[[0,349.23]]){
   const o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.setValueAtTime(frequency,t+offset);g.gain.setValueAtTime(0,t+offset);g.gain.linearRampToValueAtTime(.035,t+offset+.02);g.gain.exponentialRampToValueAtTime(.0001,t+offset+.17);o.connect(g);g.connect(audio.destination);o.start(t+offset);o.stop(t+offset+.18);
  }
 }catch{}
}
function closePopup(restoreFocus=false){const anchor=popupAnchor;$('#park-choices').hidden=true;$('#park-choices').replaceChildren();popupPark=null;popupAnchor=null;for(const p of map?.pins.values()||[])p.node.setAttribute('aria-expanded','false');if(restoreFocus)anchor?.focus({preventScroll:true});}
function positionPopup(){
 if(!popupAnchor||$('#park-choices').hidden)return;
 const popup=$('#park-choices'),box=$('#park-canvas').getBoundingClientRect(),pin=popupAnchor.getBoundingClientRect();
 if(popupAnchor.hidden){closePopup();return;}
 const width=Math.min(420,box.width-88),height=Math.min(320,box.height-32);popup.style.width=width+'px';popup.style.maxHeight=height+'px';
 const desiredLeft=pin.left-box.left+pin.width/2-width/2,left=Math.max(8,Math.min(box.width-width-80,desiredLeft));
 const actualHeight=Math.min(popup.scrollHeight,height),below=pin.bottom-box.top+8,above=pin.top-box.top-actualHeight-8;
 popup.style.left=left+'px';popup.style.top=Math.max(8,Math.min(box.height-actualHeight-8,below+actualHeight<box.height-8?below:above))+'px';
}
function pick(park,anchor){
 closePopup();if(round.answers[park.id]?.status==='correct'||!round.activeIds.includes(park.id))return;
 popupPark=park;popupAnchor=anchor;anchor.setAttribute('aria-expanded','true');
 const popup=$('#park-choices');popup.setAttribute('aria-label',round.settings.mode==='park'?'국립공원 이름 선택':'전체 소속 행정구역 조합 선택');
 for(const option of parkOptions(catalog,round.settings)){
  const b=document.createElement('button');b.type='button';b.setAttribute('role','option');b.dataset.optionKey=option.key;b.textContent=option.label;b.setAttribute('aria-selected',String(round.answers[park.id]?.key===option.key));
  b.addEventListener('click',()=>{
   const next=chooseParkAnswer(round,catalog,park.id,option.key),correct=next.answers[park.id].status==='correct';round=next;sound(correct);closePopup();persist();render();
   message(savingFailed?'기록 저장이 제한되어 있습니다. 이 화면에서 학습은 계속됩니다.':correct?`정답입니다. ${answerLabel(park,round.settings,catalog)}`:'다시 생각해 보세요. 정답은 공개하지 않습니다. 아이콘을 눌러 다시 선택하세요.');
   if(!correct)anchor.focus({preventScroll:true});else $('#park-feedback').focus({preventScroll:true});
  });popup.append(b);
 }
 popup.hidden=false;positionPopup();(popup.querySelector('[aria-selected=true]')||popup.firstElementChild)?.focus({preventScroll:true});
}
function render(){
 const score=parkScore(round);
 for(const [key,value] of Object.entries(score))$('#park-'+key).textContent=key==='accuracy'?value+'%':value;
 $('#park-round-note').textContent=(round.review?`오답 복습 ${score.total}문제 · 기존 정답 유지. `:'')+'정답률 = 응답한 문항 중 최근 답안이 정답인 비율. 미응답은 제외합니다.';
 $('#park-review').disabled=score.wrong===0;
 const settings=round.settings;
 for(const [key,value] of Object.entries(settings)){const input=$(`#park-settings [name=${key}]`);if(!input)continue;if(input.type==='checkbox')input.checked=value;else input.value=value;}
 $('#park-level-label').hidden=settings.mode!=='region';$('#park-setting-names').disabled=settings.mode==='region';$('#park-setting-names').checked=settings.mode==='park'&&settings.names;
 $('#park-name-note').textContent=settings.mode==='region'?'지역명 문제에서는 정답 노출을 막기 위해 지도 행정구역명을 숨깁니다. 여러 지역은 전체 조합을 선택하세요.':'공원명은 정답 전까지 숨깁니다. 전체 지도는 주요 도시를, 확대하면 시·군 이름을 함께 표시합니다.';
 map.render(round);
 for(const {node,label,park} of map.pins.values()){
  node.setAttribute('aria-haspopup','listbox');node.setAttribute('aria-controls','park-choices');
  if(round.answers[park.id]?.status==='correct'){
   const answer=answerLabel(park,settings,catalog);node.title=answer;
   if(settings.mode==='region'){label.textContent=park.shortName+' · '+(settings.level==='province'?park.provinceIds.map(id=>catalog.provinces.find(p=>p.id===id).name).join('·'):park.members.map(r=>r.name).join('·'));node.setAttribute('aria-label',park.name+' · 정답 '+answer);}
  }else node.removeAttribute('title');
 }
 $('#park-zoom-in').disabled=map.surface.view.size<=200;$('#park-zoom-out').disabled=map.surface.view.size>=1000;
}
async function initialize(){
 if(loaded||loading)return;loading=true;
 try{
  const response=await fetch(asset('data/park-game.json'));if(!response.ok)throw Error('국립공원 학습 자료를 불러올 수 없습니다.');catalog=await response.json();
  const image=await fetch(asset(catalog.map));if(!image.ok)throw Error('국립공원 지도를 불러올 수 없습니다.');
  try{storage=window.localStorage;}catch{storage={getItem(){throw Error('denied');},setItem(){throw Error('denied');}};}
  const saved=loadParkRound(storage,catalog);round=saved.round;
  map=new ParkMap($('#park-canvas'),await image.text(),catalog,pick,()=>closePopup());map.onPosition=positionPopup;
  // The list belongs to the canvas, above the icon overlay and inside map edges.
  $('#park-canvas').append($('#park-choices'));
  loaded=true;render();message(saved.notice||'');
  $('#park-source').textContent=catalog.notes.join(' ')+' 표시·출제 제외: '+(catalog.displayPolicy?.omittedParks||[]).map(p=>p.name+' ('+p.reason+')').join(', ');$('#park-canvas').setAttribute('aria-busy','false');persist();
 }catch(error){message(error.message+' 탭을 다시 선택하면 재시도합니다.');$('#park-canvas').setAttribute('aria-busy','false');}
 finally{loading=false;}
}
function tab(which){
 const isPark=which==='park';$('#study-app').hidden=isPark;panel.hidden=!isPark;$('#study-nav').hidden=isPark;document.body.classList.toggle('park-active',isPark);
 for(const [id,active] of [['tab-study',!isPark],['tab-park',isPark]]){$('#'+id).setAttribute('aria-selected',String(active));$('#'+id).tabIndex=active?0:-1;}
 if(isPark){initialize();map?.schedule();}else closePopup();
 history.replaceState(null,'',isPark?'#parks':location.pathname+location.search);
}
$('#tab-study').addEventListener('click',()=>tab('study'));$('#tab-park').addEventListener('click',()=>tab('park'));
for(const id of ['tab-study','tab-park'])$('#'+id).addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const target=e.key==='Home'?'tab-study':e.key==='End'?'tab-park':id==='tab-study'?'tab-park':'tab-study';$('#'+target).click();$('#'+target).focus();}});
$('#park-settings').addEventListener('change',e=>{
 if(!loaded)return;const input=e.target,key=input.name,value=input.type==='checkbox'?input.checked:input.value,settings=normalizeParkSettings({...round.settings,[key]:value});closePopup();
 round=['mode','level'].includes(key)?newParkRound(catalog,settings):{...round,settings};persist();render();if(['mode','level'].includes(key))message('모드를 변경해 국립공원 진행을 새로 시작했습니다. 기존 학습 지도 기록은 유지됩니다.');
});
$('#park-settings').addEventListener('submit',e=>e.preventDefault());
$('#park-restart').addEventListener('click',()=>{if(!loaded)return;closePopup();round=newParkRound(catalog,round.settings);persist();render();message('전체 국립공원을 다시 시작합니다.');});
$('#park-review').addEventListener('click',()=>{if(!loaded)return;try{closePopup();round=reviewParkErrors(round,catalog);persist();render();message('오답이었던 아이콘만 다시 선택하세요. 나머지 정답은 유지합니다.');}catch(e){message(e.message);}});
for(const [id,factor] of [['park-zoom-in',.8],['park-zoom-out',1.25]])$('#'+id).addEventListener('click',()=>{if(!loaded)return;map.zoom(factor);render();});
$('#park-fit').addEventListener('click',()=>{if(!loaded)return;map.reset();render();});
document.addEventListener('pointerdown',e=>{if(popupPark&&!e.target.closest('#park-choices')&&!e.target.closest('.park-pin'))closePopup();});
$('#park-choices').addEventListener('keydown',e=>{
 const items=[...$('#park-choices').querySelectorAll('[role=option]')],i=items.indexOf(document.activeElement);
 if(e.key==='Escape'){e.preventDefault();closePopup(true);return;}
 if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const index=e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;items[index]?.focus();}
});
if(location.hash==='#parks')tab('park');
