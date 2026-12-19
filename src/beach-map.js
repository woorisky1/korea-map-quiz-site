import {clusterProgress,radialLayout,orbitHit} from './cluster-layout.js?v=a7fb665908c9ba5c09cd51c10434360d71f7feff';
import {ParkMap} from './park-map.js?v=a7fb665908c9ba5c09cd51c10434360d71f7feff';
import {beachClusters,beachIcon} from './beach-logic.js?v=a7fb665908c9ba5c09cd51c10434360d71f7feff';
export class BeachMap extends ParkMap{
 constructor(canvas,markup,catalog,onPick,onClose,onGroup){super(canvas,markup,catalog,onPick,onClose);this.surface.minSize=.1;this.onGroup=onGroup;this.clusterPages=new Map();this.onPick=onPick;this.overlay.addEventListener('click',e=>{
 if(e.detail===0)return;
 const box=this.canvas.getBoundingClientRect(),point={x:e.clientX-box.left,y:e.clientY-box.top};
 const targets=[...this.pins.values()].filter(p=>!p.node.hidden&&p.node.classList.contains('radial-pin')).map(p=>({...p,x:parseFloat(p.node.style.left),y:parseFloat(p.node.style.top),disabled:p.node.disabled}));
 if(!targets.length)return;
 const centers=[...this.groups.querySelectorAll('.cluster-progress')].map(node=>({node,x:parseFloat(node.style.left),y:parseFloat(node.style.top)}));
 const hit=orbitHit(point,targets,centers);if(!hit)return;
 e.preventDefault();e.stopImmediatePropagation();if(hit.kind==='center')hit.target.node.click();else if(hit.kind==='point')this.onPick(hit.target.park,hit.target.node);
 },true);this.groups=document.createElement('div');this.groups.className='beach-clusters';this.overlay.append(this.groups);for(const {node,label} of this.pins.values()){node.classList.add('beach-pin');node.dataset.beachId=node.dataset.parkId;node.innerHTML=beachIcon();node.append(label);}this.fitIds(catalog.parks.map(p=>p.id),true);}
 position(){if(!this.groups)return;const box=this.canvas.getBoundingClientRect();if(!box.width)return;const active=this.round?.activeIds||this.catalog.parks.map(p=>p.id),points=[];this.groups.replaceChildren();this.leaders.replaceChildren();if(this.radialView!==JSON.stringify(this.surface.view)){this.openClusterKey=null;this.closedClusters=new Set();this.radialView=JSON.stringify(this.surface.view);}const occupied=[];
  for(const {node,park} of this.pins.values()){const p=this.project(park.svg);node.dataset.sourceX=String(park.svg[0]);node.dataset.sourceY=String(park.svg[1]);delete node.dataset.connectedInset;delete node.dataset.directionPoint;node.classList.remove('radial-pin');node.removeAttribute('title');node.setAttribute('aria-label',(node.getAttribute('aria-label')||'문제 지점 선택').replace(/ · (?:동쪽|남동쪽|남쪽|남서쪽|서쪽|북서쪽|북쪽|북동쪽|같은 위치|겹친 위치) 선택점$/,''));node.hidden=!p||!active.includes(park.id)||p.x<0||p.y<0||p.x>box.width||p.y>box.height;if(node.hidden)continue;node.style.left=p.x+'px';node.style.top=p.y+'px';points.push({...p,id:park.id});}
  for(const group of beachClusters(points)){
   if(group.length<2)continue;
   for(const p of group)this.pins.get(p.id).node.hidden=true;
   const key=group.map(p=>p.id).sort().join('|'),progress=clusterProgress(group,this.round?.answers),b=document.createElement('button');
   b.type='button';b.className='beach-cluster cluster-progress';b.textContent=progress.correct+'/'+progress.total;b.dataset.ids=group.map(p=>p.id).join(',');b.dataset.progress=progress.state;
   const pageSize=6,pages=Math.ceil(group.length/pageSize),page=Math.min(this.clusterPages.get(key)||0,pages-1),selected=group.slice(page*pageSize,(page+1)*pageSize);
   const layout=radialLayout(selected,box,{radius:34,paged:pages>1,origin:{x:group.reduce((n,p)=>n+p.x,0)/group.length,y:group.reduce((n,p)=>n+p.y,0)/group.length}});
   const auto=(!this.openClusterKey||this.openClusterKey===key)&&group.length<=4&&!this.closedClusters?.has(key)&&!occupied.some(p=>Math.hypot(p.x-layout.x,p.y-layout.y)<160);
   const open=this.openClusterKey===key||auto;b.dataset.page=String(page);
   const center=open?layout:{x:group.reduce((n,p)=>n+p.x,0)/group.length,y:group.reduce((n,p)=>n+p.y,0)/group.length};
   b.style.left=center.x+'px';b.style.top=center.y+'px';b.setAttribute('aria-label',`${progress.total}개 중 ${progress.correct}개 정답 · 방향점 ${open?'접기':'펼치기'}`);b.setAttribute('aria-expanded',String(open));
   b.addEventListener('click',()=>{this.onClose();if(open){this.openClusterKey=null;this.closedClusters.add(key);}else{this.openClusterKey=key;this.closedClusters.delete(key);this.focusClusterKey=key;}this.schedule();});this.groups.append(b);
   if(open){occupied.push(layout);this.drawRadial(group,selected,layout,key,page,pages,progress);}
  }
  this.overlay.classList.toggle('wide-view',this.surface.view.size>400);for(const entry of [...this.labels,...this.seats]){const p=this.project(entry.record.svg);if(p){entry.node.style.left=p.x+'px';entry.node.style.top=p.y+'px';}}this.onPosition?.();
 }
 render(round){this.round=round;super.render(round);}
 zoom(factor){this.onClose();const v=this.surface.view,size=Math.max(this.surface.minSize,Math.min(1000,v.size*factor));v.x+=(v.size-size)/2;v.y+=(v.size-size)/2;v.size=size;this.surface.drawView();this.schedule();}
 fitIds(ids,initial=false){this.onClose();const pts=ids.map(id=>this.pins.get(id)?.park.svg).filter(Boolean);if(!pts.length)return;const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),span=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));let size=Math.min(1000,span*1.8+70);
  if(initial)size=Math.max(60,size);else{
   let nearest=Infinity;for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++){const d=Math.hypot(pts[i][0]-pts[j][0],pts[i][1]-pts[j][1]);if(d>0)nearest=Math.min(nearest,d);}
   const m=this.svg.getScreenCTM(),pixelSpan=m?Math.hypot(m.a,m.b)*this.surface.view.size:Math.min(this.canvas.clientWidth,this.canvas.clientHeight);
   size=pts.length===2?Math.min(size,this.surface.view.size*.45,nearest*pixelSpan/64):Math.min(this.surface.view.size*.55,span*1.5);
  }
  size=Math.max(this.surface.minSize,size);this.surface.view={x:(Math.min(...xs)+Math.max(...xs)-size)/2,y:(Math.min(...ys)+Math.max(...ys)-size)/2,size};this.surface.drawView();this.schedule();}
 drawRadial(group,selected,layout,key,page,pages,progress){
  for(const p of layout.points){const node=this.pins.get(p.id).node;node.hidden=false;node.classList.add('radial-pin');node.dataset.directionPoint='true';node.style.left=p.x+'px';node.style.top=p.y+'px';
   const source=group.find(q=>q.id===p.id),dx=source.x-layout.mean.x,dy=source.y-layout.mean.y,direction=Math.hypot(dx,dy)<1e-9?'겹친 위치':['동쪽','남동쪽','남쪽','남서쪽','서쪽','북서쪽','북쪽','북동쪽'][(Math.round(Math.atan2(dy,dx)/(Math.PI/4))+8)%8];
   node.title=direction+' 선택점';node.setAttribute('aria-label',(node.getAttribute('aria-label')||'문제 지점 선택').replace(/ · [^·]+ 선택점$/,'')+' · '+direction+' 선택점');
   const line=document.createElement('span');line.className='cluster-connector radial-guide';line.style.cssText=`left:${layout.x}px;top:${layout.y}px;width:${Math.hypot(p.x-layout.x,p.y-layout.y)}px;transform:rotate(${Math.atan2(p.y-layout.y,p.x-layout.x)}rad)`;this.groups.append(line);
  }
  if(Math.hypot(layout.x-layout.mean.x,layout.y-layout.mean.y)>3){const line=document.createElement('span');line.className='cluster-connector radial-origin';line.style.cssText=`left:${layout.mean.x}px;top:${layout.mean.y}px;width:${Math.hypot(layout.x-layout.mean.x,layout.y-layout.mean.y)}px;transform:rotate(${Math.atan2(layout.y-layout.mean.y,layout.x-layout.mean.x)}rad)`;this.groups.append(line);}
  if(layout.uncertain){const note=document.createElement('span');note.className='cluster-inset-note';note.textContent='겹친 위치 · 방향 안내';note.style.left=layout.x-58+'px';note.style.top=layout.y+82+'px';this.groups.append(note);}
  if(pages>1){for(const [delta,text] of [[-1,'이전'],[1,'다음']]){const nav=document.createElement('button');nav.type='button';nav.className='radial-page';nav.dataset.radialPage=String(delta);nav.textContent=delta<0?'‹':'›';nav.setAttribute('aria-label',`${text} 방향점 · ${page+1}/${pages}쪽`);nav.disabled=delta<0?page===0:page===pages-1;nav.style.left=layout.x+delta*28+'px';nav.style.top=layout.y-106+'px';nav.onclick=()=>{this.onClose();this.openClusterKey=key;this.clusterPages.set(key,page+delta);this.focusClusterKey=key;this.schedule();};this.groups.append(nav);}const count=document.createElement('span');count.className='radial-page-label';count.textContent=`${page*6+1}–${Math.min(group.length,(page+1)*6)} / ${group.length}`;count.style.left=layout.x+'px';count.style.top=layout.y-144+'px';this.groups.append(count);}
  if(this.focusClusterKey===key){this.focusClusterKey=null;const next=selected.map(p=>this.pins.get(p.id).node).find(n=>!n.disabled);requestAnimationFrame(()=>next?.focus({preventScroll:true}));}
 }

 fullReset(){this.onClose();if(this.round?.settings.sea&&this.round.settings.sea!=='all')this.fitIds(this.catalog.parks.filter(p=>p.sea===this.round.settings.sea).map(p=>p.id),true);else{this.surface.reset();this.schedule();}}
 reset(){if(this.round&&(this.round.review||this.round.settings.area!=='all'))this.fitIds(this.round.activeIds,true);else this.fullReset();}
}
