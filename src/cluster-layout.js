// Presentation positions only; original map coordinates and answer identities are immutable.
export function clusterProgress(points,answers={}){const correct=points.filter(p=>answers[p.id]?.status==='correct').length;return {correct,total:points.length,state:correct===points.length?'complete':correct?'partial':'unanswered'};}
export function radialLayout(points,box,{right=90,radius=34,paged=false,origin}={}){
 const mean=origin||{x:points.reduce((s,p)=>s+p.x,0)/points.length,y:points.reduce((s,p)=>s+p.y,0)/points.length};
 const x=Math.max(radius+24,Math.min(box.width-right-radius-24,mean.x)),y=Math.max(radius+(paged?118:24),Math.min(box.height-radius-26,mean.y));
 let angles=points.map((p,i)=>({p,angle:Math.atan2(p.y-mean.y,p.x-mean.x),i})).sort((a,b)=>a.angle-b.angle);
 const uncertain=points.every(p=>Math.hypot(p.x-mean.x,p.y-mean.y)<1e-9);
 if(uncertain)angles=angles.map((a,i)=>({...a,angle:-Math.PI/2+i*2*Math.PI/points.length}));
 let cut=0,gap=-1;for(let i=0;i<angles.length;i++){const d=(angles[(i+1)%angles.length].angle-angles[i].angle+2*Math.PI)%(2*Math.PI);if(d>gap){gap=d;cut=(i+1)%angles.length;}}
 const ordered=[...angles.slice(cut),...angles.slice(0,cut)];for(let i=1;i<ordered.length;i++)while(ordered[i].angle<ordered[i-1].angle)ordered[i].angle+=2*Math.PI;
 const step=2*Math.asin(12/radius),placed=[];for(const a of ordered)placed.push(Math.max(a.angle,placed.length?placed.at(-1)+step:-Infinity));
 if(placed.at(-1)-placed[0]>2*Math.PI-step)for(let i=0;i<placed.length;i++)placed[i]=placed[0]+i*2*Math.PI/placed.length;
 const shift=ordered.reduce((s,a,i)=>s+a.angle-placed[i],0)/ordered.length;
 return {x,y,mean,uncertain,points:ordered.map((a,i)=>({id:a.p.id,x:x+Math.cos(placed[i]+shift)*radius,y:y+Math.sin(placed[i]+shift)*radius}))};
}

export function orbitHit(point,targets,centers){
 const distance=t=>Math.hypot(point.x-t.x,point.y-t.y);
 const center=centers.find(t=>distance(t)<=24);if(center)return {kind:'center',target:center};
 const visible=targets.filter(t=>distance(t)<=8).sort((a,b)=>distance(a)-distance(b))[0];if(visible)return {kind:visible.disabled?'blocked':'point',target:visible};
 const near=targets.filter(t=>!t.disabled&&distance(t)<=22).sort((a,b)=>distance(a)-distance(b))[0];return near?{kind:'point',target:near}:null;
}
