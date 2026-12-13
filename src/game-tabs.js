const tabs=[['study','tab-study','study-app'],['park','tab-park','park-panel'],['beach','tab-beach','beach-panel']];
export function activateGame(which){for(const [key,tab,panel] of tabs){const active=key===which;document.getElementById(panel).hidden=!active;const b=document.getElementById(tab);b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;}document.getElementById('study-nav').hidden=which!=='study';document.body.classList.toggle('park-active',which!=='study');document.body.classList.toggle('beach-active',which==='beach');history.replaceState(null,'',which==='study'?'#study':which==='park'?'#parks':'#beaches');document.dispatchEvent(new CustomEvent('game-tab-change',{detail:which}));}
for(const [key,id] of tabs){const b=document.getElementById(id);b.addEventListener('click',()=>activateGame(key));b.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const i=tabs.findIndex(t=>t[1]===id),target=e.key==='Home'?tabs[0]:e.key==='End'?tabs.at(-1):tabs[(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length];document.getElementById(target[1]).click();document.getElementById(target[1]).focus();});}

export function openMainMenu(){document.dispatchEvent(new Event('game-full-map'));const menu=document.getElementById('main-menu-dialog');if(!menu.open)menu.showModal();}
document.getElementById('open-main-menu').addEventListener('click',openMainMenu);
for(const button of document.querySelectorAll('[data-game-choice]'))button.addEventListener('click',()=>{document.getElementById('main-menu-dialog').close();activateGame(button.dataset.gameChoice);document.dispatchEvent(new Event('game-full-map'));});
for(const dialog of document.querySelectorAll('dialog')){
 const x=document.createElement('button');x.type='button';x.className='dialog-x';x.textContent='×';x.setAttribute('aria-label','닫기');x.addEventListener('click',()=>dialog.close());dialog.prepend(x);
 const close=document.createElement('button');close.type='button';close.className='dialog-close';close.textContent='닫기';close.addEventListener('click',()=>dialog.close());dialog.append(close);
}
window.addEventListener('DOMContentLoaded',()=>activateGame(location.hash==='#study'?'study':location.hash==='#beaches'?'beach':'park'));
