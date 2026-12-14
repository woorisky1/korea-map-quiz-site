import {ParkMap} from './park-map.js?v=0160de68b8bc9747320db261b128a1d0f4057a30';
import {beachClusters,beachIcon} from './beach-logic.js?v=0160de68b8bc9747320db261b128a1d0f4057a30';
export class BeachMap extends ParkMap{
 constructor(canvas,markup,catalog,onPick,onClose,onGroup){super(canvas,markup,catalog,onPick,onClose);this.surface.minSize=.1;this.onGroup=onGroup;this.groups=document.createElement('div');this.groups.className='beach-clusters';this.overlay.append(this.groups);for(const {node,label} of this.pins.values()){node.classList.add('beach-pin');node.dataset.beachId=node.dataset.parkId;node.innerHTML=beachIcon();node.append(label);}this.fitIds(catalog.parks.map(p=>p.id),true);}
 position(){if(!this.groups)return;const box=this.canvas.getBoundingClientRect();if(!box.width)return;const active=this.round?.activeIds||this.catalog.parks.map(p=>p.id),points=[];this.groups.replaceChildren();this.leaders.replaceChildren();if(this.expandedAt!==JSON.stringify(this.surface.view))this.expandedIds=null;
  for(const {node,park} of this.pins.values()){const p=this.project(park.svg);delete node.dataset.connectedInset;node.hidden=!p||!active.includes(park.id)||p.x<0||p.y<0||p.x>box.width||p.y>box.height;if(node.hidden)continue;node.style.left=p.x+'px';node.style.top=p.y+'px';points.push({...p,id:park.id});}
  for(const group of beachClusters(points)){if(group.length<2)continue;if(this.expandedIds&&group.every(p=>this.expandedIds.has(p.id))){this.spreadCoincident(group,box);continue;}for(const p of group)this.pins.get(p.id).node.hidden=true;const b=document.createElement('button');b.type='button';b.className='beach-cluster';b.textContent=group.length;b.style.left=group.reduce((n,p)=>n+p.x,0)/group.length+'px';b.style.top=group.reduce((n,p)=>n+p.y,0)/group.length+'px';b.dataset.ids=group.map(p=>p.id).join(',');b.setAttribute('aria-label',`해수욕장 ${group.length}곳 묶음 · 눌러 확대`);b.addEventListener('click',()=>{this.onClose();if(this.surface.view.size>this.surface.minSize){this.fitIds(group.map(p=>p.id));this.canvas.focus({preventScroll:true});}else{this.expandedIds=new Set(group.map(p=>p.id));this.expandedAt=JSON.stringify(this.surface.view);this.schedule();}});this.groups.append(b);}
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
 spreadCoincident(group,box){
  // At the true zoom limit, use an explicitly connected inset arrangement.
  // Source SVG/lonLat coordinates are unchanged; clicking a point opens answers directly.
  const cols=Math.max(1,Math.min(Math.ceil(Math.sqrt(group.length)),Math.floor((box.width-110)/56))),rows=Math.ceil(group.length/cols),width=(cols-1)*56,height=(rows-1)*56;
  const cx=Math.max(width/2+24,Math.min(box.width-100-width/2,group.reduce((n,p)=>n+p.x,0)/group.length)),cy=Math.max(height/2+45,Math.min(box.height-30-height/2,group.reduce((n,p)=>n+p.y,0)/group.length));
  group.forEach((p,i)=>{const x=cx-width/2+(i%cols)*56,y=cy-height/2+Math.floor(i/cols)*56,node=this.pins.get(p.id).node;node.style.left=x+'px';node.style.top=y+'px';node.dataset.connectedInset='true';const line=document.createElement('span');line.className='cluster-connector';line.style.cssText=`left:${p.x}px;top:${p.y}px;width:${Math.hypot(x-p.x,y-p.y)}px;transform:rotate(${Math.atan2(y-p.y,x-p.x)}rad)`;this.groups.append(line);});
  const note=document.createElement('span');note.className='cluster-inset-note';note.textContent='겹친 위치 · 연결선 끝의 점을 선택하세요';note.style.left=Math.max(4,cx-width/2-12)+'px';note.style.top=Math.max(4,cy-height/2-32)+'px';this.groups.append(note);
 }

 fullReset(){this.onClose();if(this.round?.settings.sea&&this.round.settings.sea!=='all')this.fitIds(this.catalog.parks.filter(p=>p.sea===this.round.settings.sea).map(p=>p.id),true);else{this.surface.reset();this.schedule();}}
 reset(){if(this.round&&(this.round.review||this.round.settings.area!=='all'))this.fitIds(this.round.activeIds,true);else this.fullReset();}
}
