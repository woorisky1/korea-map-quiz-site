export const PARK_STORAGE_KEY='korea-map-quiz:parks:v1';
export const PARK_DEFAULTS=Object.freeze({mode:'park',level:'province',scope:'point',provinceBorders:true,countyBorders:true,names:true,seats:true,sound:true,metroDistricts:false});
export function normalizeParkSettings(input={}) {
 const s={...PARK_DEFAULTS,...input};s.mode=s.mode==='park'?'park':'region';s.level=s.level==='county'?'county':'province';
 for(const k of ['provinceBorders','countyBorders','names','seats','sound'])s[k]=s[k]!==false;
 s.metroDistricts=input.metroDistricts===true;s.scope=input.scope==='whole'?'whole':'point';
 return s;
}
export function answerMembers(park,settings){return settings.scope==='whole'?park.members:park.members.filter(r=>r.id===park.representativeRegionId);}
export function answerKey(park,settings) {
 return settings.mode==='park'?park.id:[...(settings.level==='county'?answerMembers(park,settings).map(r=>r.id):[...new Set(answerMembers(park,settings).map(r=>r.provinceId))])].sort().join('|');
}
export function answerLabel(park,settings,catalog) {
 if(settings.mode==='park')return park.name;
 const names=settings.level==='county'?answerMembers(park,settings).map(r=>`${r.provinceName} ${r.name}`):[...new Set(answerMembers(park,settings).map(r=>r.provinceId))].map(id=>catalog.provinces.find(p=>p.id===id).name);
 return names.sort((a,b)=>a.localeCompare(b,'ko')).join(' · ');
}
export function parkOptions(catalog,settings) {
 return [...new Map(catalog.parks.map(p=>[answerKey(p,settings),{key:answerKey(p,settings),label:answerLabel(p,settings,catalog)}])).values()].sort((a,b)=>a.label.localeCompare(b.label,'ko'));
}
export function newParkRound(catalog,input={}) {
 return {version:2,completionShown:false,errorIds:[],priorAnswers:{},dataVersion:catalog.dataVersion,settings:normalizeParkSettings(input),answers:{},activeIds:catalog.parks.map(p=>p.id),review:false};
}
export function chooseParkAnswer(round,catalog,id,key) {
 if(!round.activeIds.includes(id)||round.answers[id]?.status==='correct')return round;
 const park=catalog.parks.find(p=>p.id===id);if(!park||!parkOptions(catalog,round.settings).some(o=>o.key===key))throw Error('목록에 없는 선택입니다.');
 const correct=key===answerKey(park,round.settings),previous=round.answers[id];
 return {...round,answers:{...round.answers,[id]:{status:correct?'correct':'wrong',key,attempts:(previous?.attempts||0)+1,mistakes:(previous?.mistakes||0)+Number(!correct),firstKey:previous?.firstKey||key,firstCorrect:previous?.firstCorrect??correct}},errorIds:[...new Set([...round.errorIds,...(!correct?[id]:[])])]};
}
export function parkScore(round) {
 const statuses=round.activeIds.map(id=>round.answers[id]?.status),correct=statuses.filter(s=>s==='correct').length,wrong=statuses.filter(s=>s==='wrong').length;
 return {total:statuses.length,correct,wrong,unanswered:statuses.length-correct-wrong,accuracy:correct+wrong?Math.round(correct/(correct+wrong)*100):0};
}
export function reviewParkErrors(round,catalog) {
 const ids=round.activeIds.filter(id=>round.errorIds.includes(id));if(!ids.length)throw Error('틀렸던 문항이 없습니다.');
 return {...round,completionShown:false,priorAnswers:{...round.priorAnswers,...round.answers},activeIds:ids,review:true,answers:Object.fromEntries(Object.entries(round.answers).filter(([id])=>!ids.includes(id)))};
}
export function validateParkRound(value,catalog) {
 if(!value||value.version!==2||value.dataVersion!==catalog.dataVersion||typeof value.review!=='boolean'||typeof value.completionShown!=='boolean'||!value.priorAnswers||Array.isArray(value.priorAnswers)||!Array.isArray(value.errorIds)||!value.answers||Array.isArray(value.answers))return null;
 for(const records of [value.help||{},value.priorHelp||{}]){if(typeof records!=='object'||Array.isArray(records)||Object.entries(records).some(([id,h])=>!catalog.parks.some(p=>p.id===id)||!h||typeof h!=='object'||Object.entries(h).some(([k,v])=>!['hint','answer'].includes(k)||v!==true)))return null;}
 const settings=normalizeParkSettings(value.settings),ids=new Set(catalog.parks.map(p=>p.id)),options=new Set(parkOptions(catalog,settings).map(o=>o.key));
 if(!Array.isArray(value.activeIds)||!value.activeIds.length||new Set(value.activeIds).size!==value.activeIds.length||!value.activeIds.every(id=>ids.has(id)))return null;
 if(new Set(value.errorIds).size!==value.errorIds.length||!value.errorIds.every(id=>ids.has(id)))return null;
 for(const [id,a] of [...Object.entries(value.answers),...Object.entries(value.priorAnswers)]) {
  const p=catalog.parks.find(p=>p.id===id);if(!p||!a||typeof a.firstCorrect!=='boolean'||!options.has(a.firstKey)||a.firstCorrect!==(a.firstKey===answerKey(p,settings))||(a.firstCorrect&&(a.mistakes!==0||a.attempts!==1))||(!a.firstCorrect&&a.mistakes<1)||(a.mistakes>0&&!value.errorIds.includes(id))||!['correct','wrong'].includes(a.status)||!options.has(a.key)||!Number.isInteger(a.attempts)||a.attempts<1||!Number.isInteger(a.mistakes)||a.mistakes<0||a.attempts!==a.mistakes+Number(a.status==='correct')||(a.status==='correct')!==(a.key===answerKey(p,settings)))return null;
 }
 if(value.completionShown&&value.activeIds.some(id=>!value.answers[id]))return null;
 return {...value,settings,completionShown:value.completionShown&&value.activeIds.every(id=>value.answers[id]?.status==='correct')};
}
export function loadParkRound(storage,catalog) {
 try {const raw=storage.getItem(PARK_STORAGE_KEY);if(!raw)return {round:newParkRound(catalog),notice:''};const round=validateParkRound(JSON.parse(raw),catalog);return {round:round||newParkRound(catalog),notice:round?'이전 국립공원 학습을 복구했습니다.':'국립공원 진행 형식이 달라 새 회차를 시작합니다. 기존 학습 지도 기록은 유지됩니다.'};}
 catch{return {round:newParkRound(catalog),notice:'국립공원 기록을 읽을 수 없습니다. 이 화면에서 학습은 계속할 수 있습니다.'};}
}

export function parkReport(round,catalog){
 const options=new Map(parkOptions(catalog,round.settings).map(o=>[o.key,o.label]));
 const rows=round.activeIds.map(id=>{const p=catalog.parks.find(p=>p.id===id),a=round.answers[id];return {id,name:p.name,firstAnswer:a?options.get(a.firstKey):'미응답',answer:a?options.get(a.key):'미응답',correctAnswer:answerLabel(p,round.settings,catalog),firstCorrect:a?.firstCorrect===true,correct:a?.status==='correct',mistakes:a?.mistakes||0};});
 const score=parkScore(round);return {...score,rows,finished:score.correct===score.total,firstAccuracy:Math.round(rows.filter(r=>r.firstCorrect).length/rows.length*100),mistakes:rows.reduce((n,r)=>n+r.mistakes,0),errorCount:round.activeIds.filter(id=>round.errorIds.includes(id)).length};
}
