import {MapView} from './map-view.js?v=597abb27a22092fa359a71ba2a9814b2bde19564';
import {parkIcon} from './park-icons.js?v=597abb27a22092fa359a71ba2a9814b2bde19564';

export class ParkMap {
 constructor(canvas,markup,catalog,onPick,onClose) {
  this.canvas=canvas;this.catalog=catalog;this.pins=new Map();this.labels=[];this.seats=[];this.onClose=onClose;
  this.host=document.createElement('div');this.host.className='park-map-svg';canvas.append(this.host);
  this.surface=new MapView(this.host,markup,[],()=>{});this.svg=this.surface.svg;
  this.surface.layer.remove();this.surface.references.remove();
  this.overlay=document.createElement('div');this.overlay.className='park-overlay';canvas.append(this.overlay);
  this.leaders=document.createElementNS('http://www.w3.org/2000/svg','svg');this.leaders.classList.add('park-leaders');this.leaders.setAttribute('aria-hidden','true');this.overlay.append(this.leaders);
  for(const p of catalog.parks) {
   const b=document.createElement('button');b.type='button';b.className='park-pin';b.dataset.parkId=p.id;b.innerHTML=parkIcon(p.kind);
   const label=document.createElement('span');label.className='park-pin-label';b.append(label);b.addEventListener('click',()=>onPick(p,b));this.pins.set(p.id,{node:b,label,park:p});this.overlay.append(b);
  }
  for(const l of catalog.labels){const n=document.createElement('span');n.className='park-area-name'+(l.major?' major':'');n.textContent=l.text;this.overlay.append(n);this.labels.push({node:n,record:l});}
  for(const s of catalog.seats){const n=document.createElement('span');n.className='park-seat '+s.kind;n.setAttribute('aria-hidden','true');this.overlay.append(n);this.seats.push({node:n,record:s});}
  this.observer=new MutationObserver(()=>this.schedule());this.observer.observe(this.svg,{attributes:true,attributeFilter:['viewBox']});
  this.resize=new ResizeObserver(()=>this.schedule());this.resize.observe(canvas);
  this.host.addEventListener('pointerdown',()=>onClose());this.schedule();
 }
 schedule(){if(this.frame)cancelAnimationFrame(this.frame);this.frame=requestAnimationFrame(()=>{this.frame=null;this.position();});}
 project(point){const matrix=this.svg.getScreenCTM();if(!matrix)return null;const b=this.canvas.getBoundingClientRect(),p=new DOMPoint(...point).matrixTransform(matrix);return {x:p.x-b.left,y:p.y-b.top};}
 position() {
  const box=this.canvas.getBoundingClientRect();if(!box.width)return;
  this.overlay.classList.toggle('wide-view',this.surface.view.size>700);
  this.leaders.replaceChildren();this.leaders.setAttribute('viewBox',`0 0 ${box.width} ${box.height}`);
  const occupied=[];
  for(const {node,park} of this.pins.values()) {
   const p=this.project(park.svg);if(!p)continue;const outside=p.x<0||p.y<0||p.x>box.width||p.y>box.height;node.hidden=outside;if(outside)continue;
   let chosen={x:p.x,y:p.y};const offsets=[[0,0]];for(let n=1;n<=3;n++)offsets.push([n*40,0],[-n*40,0],[0,n*44],[0,-n*44],[n*40,-n*44],[-n*40,n*44]);
   for(const [dx,dy] of offsets){const c={x:Math.max(23,Math.min(box.width-23,p.x+dx)),y:Math.max(23,Math.min(box.height-40,p.y+dy))};if(!occupied.some(o=>Math.abs(o.x-c.x)<42&&Math.abs(o.y-c.y)<52)){chosen=c;break;}}
   occupied.push(chosen);node.style.left=chosen.x+'px';node.style.top=chosen.y+'px';
   if(Math.hypot(chosen.x-p.x,chosen.y-p.y)>4){const line=document.createElementNS(this.leaders.namespaceURI,'line');for(const [key,value] of Object.entries({x1:p.x,y1:p.y,x2:chosen.x,y2:chosen.y}))line.setAttribute(key,value);this.leaders.append(line);const dot=document.createElementNS(this.leaders.namespaceURI,'circle');dot.setAttribute('cx',p.x);dot.setAttribute('cy',p.y);dot.setAttribute('r','2');this.leaders.append(dot);}
  }
  for(const entry of [...this.labels,...this.seats]){const p=this.project(entry.record.svg);if(!p)continue;entry.node.style.left=p.x+'px';entry.node.style.top=p.y+'px';}
  this.onPosition?.();
 }
 render(round) {
  this.svg.classList.toggle('hide-provinces',!round.settings.provinceBorders);this.svg.classList.toggle('hide-counties',!round.settings.countyBorders);
  this.overlay.classList.toggle('hide-names',round.settings.mode==='region'||!round.settings.names);this.overlay.classList.toggle('hide-seats',!round.settings.seats);
  for(const {node,label,park} of this.pins.values()) {
   const a=round.answers[park.id],active=round.activeIds.includes(park.id),correct=a?.status==='correct';
   node.classList.toggle('correct',correct);node.classList.toggle('wrong',a?.status==='wrong');node.classList.toggle('inactive',!active);
   node.disabled=correct||!active;node.setAttribute('aria-label',round.settings.mode==='region'?park.name+(correct?' · 정답 완료':' 선택'):correct?park.name+' · 정답 완료':`${park.kind==='sea'?'해상·해안형':park.kind==='culture'?'역사문화형':'산악형'} 국립공원 선택`);
   label.textContent=round.settings.mode==='region'||correct?park.shortName:'';
   label.hidden=!label.textContent;
  }
  this.schedule();
 }
 zoom(factor){this.onClose();this.surface.zoom(factor);this.schedule();}
 reset(){this.onClose();this.surface.reset();this.schedule();}
}
