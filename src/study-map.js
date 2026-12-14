import {BeachMap} from './beach-map.js?v=0160de68b8bc9747320db261b128a1d0f4057a30';

// SVG is scenery only. Use the same HTML-button overlay as the park/beach maps.
export class StudyMap extends BeachMap {
  constructor(container, markup, regions, onPick, onClose, onGroup) {
    const records=regions.map(r=>({id:r.id,name:r.name,shortName:r.baseName||r.name,kind:'sea',svg:r.seat?.svg||r.anchor.svg,lonLat:r.seat?.lonLat||r.anchor.lonLat,members:[]}));
    super(container,markup,{parks:records,labels:[],seats:[]},(p,node)=>onPick(p.id,node),onClose,(parks,node)=>onGroup(parks.map(p=>p.id),node));
    this.regions=new Map(regions.map(r=>[r.id,r]));this.leaders.remove();
    this.svg.setAttribute('aria-label','학습 배경 지도');
    this.svg.querySelectorAll('[tabindex],[role=button]').forEach(n=>{n.removeAttribute('tabindex');n.removeAttribute('role');});
    for(const [id,{node,label}] of this.pins){
      node.classList.remove('park-pin','beach-pin');node.classList.add('study-pin');delete node.dataset.parkId;delete node.dataset.beachId;node.dataset.studyId=id;
      const dot=document.createElement('span');dot.className='study-dot';dot.setAttribute('aria-hidden','true');node.replaceChildren(dot,label);label.className='study-pin-label';
    }
  }
  get view(){return this.surface.view;}
  set view(value){this.surface.view=value;}
  drawView(){this.surface.drawView();}
  position(){super.position();if(this.groups)for(const button of this.groups.querySelectorAll('button')){button.className='study-cluster';button.setAttribute('aria-label',`문제 ${button.textContent}개 묶음 · 눌러 확대`);}}
  render(session,selectedId){
    const activeIds=session?.questions.map(q=>q.id)||[];
    const answers=Object.fromEntries(activeIds.map(id=>[id,session.answers[id]===id?{status:'correct'}:session.mistakes?.[id]>0?{status:'wrong'}:undefined]));
    super.render({activeIds,answers,settings:{mode:'park',names:true,seats:false,provinceBorders:true,countyBorders:true,metroDistricts:false}});
    for(const [id,{node,label}] of this.pins){
      const correct=session?.answers[id]===id;node.classList.toggle('selected',id===selectedId);node.disabled=!session||session.status!=='playing'||correct||!session.activeIds.includes(id);
      node.setAttribute('aria-label',correct?'정답 완료 · '+this.regions.get(id).name:answers[id]?.status==='wrong'?'문제 지점 · 오답, 다시 선택하세요':'문제 지점 선택');
      node.setAttribute('aria-haspopup','listbox');node.setAttribute('aria-controls','answer-card');node.setAttribute('aria-pressed',String(id===selectedId));label.textContent=correct?'✓ '+this.regions.get(id).name:'';label.hidden=!correct;
    }
  }
  destroy(){this.surface.destroy();this.observer.disconnect();this.resize.disconnect();if(this.frame)cancelAnimationFrame(this.frame);this.overlay.remove();this.host.remove();}
}
