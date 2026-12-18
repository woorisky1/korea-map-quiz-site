import {TOPICS} from './study-topics.js?v=3be434e445bebad338dae0ab9af5c681e7e9bb7f';
const tabs=[...Object.keys(TOPICS).map(key=>[key,'tab-'+key,'study-app']),['park','tab-park','park-panel'],['beach','tab-beach','beach-panel']];
let studyTopic='study';
export const getStudyTopic=()=>studyTopic;
export function activateGame(which){
 if(!tabs.some(t=>t[0]===which))which='park';
 const study=Object.hasOwn(TOPICS,which);if(study)studyTopic=which;
 for(const panel of ['study-app','park-panel','beach-panel'])document.getElementById(panel).hidden=panel!==(study?'study-app':which==='park'?'park-panel':'beach-panel');
 for(const [key,id] of tabs){const b=document.getElementById(id),active=key===which;b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;}
 document.getElementById('study-app').setAttribute('aria-labelledby',study?'tab-'+which:'tab-'+studyTopic);
 document.getElementById('study-nav').hidden=false;document.body.classList.toggle('park-active',!study);document.body.classList.toggle('beach-active',which==='beach');
 history.replaceState(null,'',which==='park'?'#parks':which==='beach'?'#beaches':'#'+which);
 document.dispatchEvent(new CustomEvent('game-tab-change',{detail:study?'study':which}));
}
for(const [key,id] of tabs){const b=document.getElementById(id);b.addEventListener('click',()=>activateGame(key));b.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const i=tabs.findIndex(t=>t[1]===id),target=e.key==='Home'?tabs[0]:e.key==='End'?tabs.at(-1):tabs[(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length];document.getElementById(target[1]).click();document.getElementById(target[1]).focus();});}
export function openMainMenu(){document.dispatchEvent(new Event('game-full-map'));const menu=document.getElementById('main-menu-dialog');if(!menu.open)menu.showModal();}
document.getElementById('open-main-menu').addEventListener('click',openMainMenu);
for(const button of document.querySelectorAll('[data-game-choice]'))button.addEventListener('click',()=>{document.getElementById('main-menu-dialog').close();activateGame(button.dataset.gameChoice);document.dispatchEvent(new Event('game-full-map'));});
for(const dialog of document.querySelectorAll('dialog')){
 const x=document.createElement('button');x.type='button';x.className='dialog-x';x.textContent='×';x.setAttribute('aria-label','닫기');x.addEventListener('click',()=>dialog.close());dialog.prepend(x);
 const close=document.createElement('button');close.type='button';close.className='dialog-close';close.textContent='닫기';close.addEventListener('click',()=>dialog.close());dialog.append(close);
}
window.addEventListener('DOMContentLoaded',()=>{const key=location.hash.slice(1);activateGame(key==='parks'?'park':key==='beaches'?'beach':Object.hasOwn(TOPICS,key)?key:'park');});
