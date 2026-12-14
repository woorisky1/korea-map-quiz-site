// Presentation/selection policy only: source facts, IDs and coordinates stay intact.
export const TOPICS={
 study:{name:'지명·행정구역',fields:[['administration','시·군 위치']]},
 nature:{name:'자연 관광자원',fields:[['mountains','산·봉우리'],['waters','강·호수'],['natural_caves','동굴'],['springs','약수'],['hot_springs','온천']]},
 culture:{name:'사찰·전통문화',fields:[['temples','사찰'],['tradition','전통문화']]},
 heritage:{name:'국가유산',fields:[['heritage','전체'],['heritage_cultural','문화유산'],['heritage_natural','자연유산']]},
 unesco:{name:'유네스코 세계유산',fields:[['unesco_cultural','세계문화유산'],['unesco_natural','세계자연유산']]},
};
export const CORE_IDS=new Set(["knps-e9d8bf353cebb0f6", "knps-0a195d15459f5922", "knps-dbb7ce09fb57fd9f", "knps-860df3c9e96e1837", "knps-08f693dc88b73133", "knps-6b5d4fc3d3a2818e", "knps-3750aad915e95d0e", "knps-ee82a9ecb67f8f4a", "spring-264", "knps-35f426b0bf18dd45", "knps-1101872d653e8f2c", "knps-54d1b977adc50c03", "knps-e28302a77c09949e", "knps-851fd23af07dc5c0", "knps-416a52cd700fdaa2", "spring-448", "knps-782744bed241c8a8", "knps-e4a9a304f56239b9", "knps-0b465dff9cc6ea33", "knps-aac105bf54cb6458", "knps-80145598a8dfb357", "knps-2b573933851f3fac", "knps-1133ec771686c9ea", "knps-b9d133006af86c59", "knps-1f2921c9f99623d8", "knps-1401fbbac6437bee", "spring-271", "knps-e068cb5767837591", "knps-ee87e21a4dbe2c0c", "knps-aabc1a4266224ecc", "knps-f4213ccbf830b3e5", "knps-3dcfc95824ee955b", "knps-86dfd2794b02b4b9", "knps-912767a10d121f9b", "knps-02546f23ed5bab06", "knps-358b5304eb268957", "knps-b21d79030082508d", "knps-8e1999421a5f67fe", "knps-82f1ea5aa26f5336", "knps-356919410eaa65ed", "knps-4e6b1b9bd2c16b57", "knps-39c8b6f02106df14"]);
export function matchesField(r,field){
 const cats=r.categories||[r.field||'administration'];
 if(field==='springs')return cats.includes('caves')&&r.name.includes('약수');
 if(field==='natural_caves')return cats.includes('caves')&&!r.name.includes('약수')&&!/석굴암/.test(r.name);
 if(field==='tradition')return /서원|마을/.test(r.name)&&(cats.includes('temples')||cats.includes('heritage')||cats.includes('unesco_cultural'));
 if(field==='heritage_natural')return cats.includes('heritage')&&/천연기념물|명승/.test(r.name);
 if(field==='heritage_cultural')return cats.includes('heritage')&&!/천연기념물|명승/.test(r.name);
 return field==='mixed'||cats.includes(field);
}
export function topicForField(field){return Object.keys(TOPICS).find(t=>TOPICS[t].fields.some(([f])=>f===field))||'nature';}
export function isMetroDistrict(r){return (r.field||'administration')==='administration'&&/구$/.test(r.baseName||r.name)&&['11','12','21','22','23','24','25','26','29'].includes(r.provinceId);}
export function corePool(records,field){
 const pool=records.filter(r=>matchesField(r,field)&&!isMetroDistrict(r));
 if(field==='administration')return pool;
 if(field.startsWith('heritage'))return pool.filter(r=>CORE_IDS.has(r.id));
 if(field==='tradition')return pool.filter(r=>!/(바라|에서 본|전경)/.test(r.name));
 if(field.startsWith('unesco')){
  // Keep one official component per listed property for an introductory round.
  // Advanced/all-data mode retains every source component and its exact coordinate.
  const seen=new Set();return pool.filter(r=>{const k=r.unescoGroup||r.id;if(seen.has(k))return false;seen.add(k);return true;});
 }
 return pool.filter(r=>CORE_IDS.has(r.id));
}
export function topicDefaults(topic){return {topic,field:TOPICS[topic].fields[0][0],studyLevel:'core',mapScope:topic==='study'?'province':'national',region:'32'};}
