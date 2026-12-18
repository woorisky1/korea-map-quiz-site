import {TOPICS} from './study-topics.js?v=3be434e445bebad338dae0ab9af5c681e7e9bb7f';
import { DEFAULT_SETTINGS, normalizeSettings, gradeSession, optionPool } from './quiz.js?v=3be434e445bebad338dae0ab9af5c681e7e9bb7f';

export const STORAGE_KEY = 'korea-map-quiz:v1';
export const emptyState = () => ({ version: 1, settings: { ...DEFAULT_SETTINGS }, session: null, history: [], stats: {} });

export function validateSession(session, regions) {
  if (!session || !['gangwon-20250630-v1','korea-20250630-v2','korea-learning-v4'].includes(session.dataVersion) || typeof session.id !== 'string') return null;
  if (session.dataVersion === 'korea-learning-v4' && session.feedbackMode !== 'immediate') return null;
  const ids = new Set(regions.map(r => r.id));
  if (!Array.isArray(session.questions) || !session.questions.length || session.questions.length > regions.length) return null;
  const questionIds = new Set(session.questions.map(q => q.id));
  if (questionIds.size !== session.questions.length || !session.questions.every(q => ids.has(q.id)
    && Array.isArray(q.options) && q.options.length >= 1 && q.options.length <= 15 && new Set(q.options).size === q.options.length
    && q.options.includes(q.id) && q.options.every(id => ids.has(id)))) return null;
  if (!Array.isArray(session.activeIds) || !session.activeIds.length || new Set(session.activeIds).size !== session.activeIds.length
    || !session.activeIds.every(id => questionIds.has(id))) return null;
  if (!session.answers || typeof session.answers !== 'object' || Array.isArray(session.answers)
    || !Object.entries(session.answers).every(([id, answer]) => session.questions.find(q => q.id === id)?.options.includes(answer))) return null;
  if (!['playing', 'graded'].includes(session.status) || !Number.isFinite(session.startedAt)) return null;
  if (session.deadline !== null && (!Number.isFinite(session.deadline) || session.deadline <= session.startedAt)) return null;
  if (!session.questions.filter(q => !session.activeIds.includes(q.id)).every(q => session.answers[q.id] === q.id)) return null;
  if (session.feedbackMode === 'immediate') {
    if (!session.attempts || !session.mistakes || [session.attempts,session.mistakes].some(map => typeof map !== 'object' || Array.isArray(map)
      || !Object.entries(map).every(([id,n]) => questionIds.has(id) && Number.isInteger(n) && n >= 0))) return null;
    if (!session.questions.every(q => (session.attempts[q.id] || 0) === (session.mistakes[q.id] || 0) + Number(session.answers[q.id] === q.id)
      && (!session.answers[q.id] || session.answers[q.id] === q.id))) return null;
  }
  for(const records of [session.help||{},session.priorHelp||{}]){if(typeof records!=='object'||Array.isArray(records)||Object.entries(records).some(([id,h])=>!questionIds.has(id)||!h||typeof h!=='object'||Object.entries(h).some(([k,v])=>!['hint','answer'].includes(k)||v!==true)))return null;}
  for(const records of [session.firstAnswers||{},session.priorFirstAnswers||{}])if(typeof records!=='object'||Array.isArray(records)||Object.entries(records).some(([id,a])=>!session.questions.find(q=>q.id===id)?.options.includes(a)))return null;
  const safe = { ...session, settings: normalizeSettings(session.settings, regions) };
  if (session.dataVersion === 'korea-learning-v4') {
    const allowed = new Set(optionPool(regions, {...safe.settings,legacyDistricts:session.settings?.questionPolicy!==2}).map(r=>r.id));
    if (!session.questions.every(q=>allowed.has(q.id) && q.options.every(id=>allowed.has(id)))) return null;
  }
  if (safe.status === 'graded') {
    const expired = safe.result?.expired === true;
    safe.result = gradeSession({ ...safe, status: 'playing' }, { expired: true, now: safe.result?.submittedAt || Date.now() }).result;
    safe.result.expired = expired;
  } else safe.result = null;
  return safe;
}

export function loadState(storage, regions) {
  const state = emptyState();
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { state, notice: '' };
    const saved = JSON.parse(raw);
    if (saved.version !== 1) return { state, notice: '기록 형식이 변경되어 새 학습을 시작합니다.' };
    state.settings = normalizeSettings(saved.settings, regions);
    if(saved.display&&typeof saved.display==='object')state.display=Object.fromEntries(['provinceBorders','countyBorders','names','seats','metroDistricts'].filter(k=>typeof saved.display[k]==='boolean').map(k=>[k,saved.display[k]]));
    state.session = validateSession(saved.session, regions);
    state.topic=Object.hasOwn(TOPICS,saved.topic)?saved.topic:null;
    state.topics={};
    for(const key of Object.keys(TOPICS)){
      const entry=saved.topics?.[key];
      if(entry&&typeof entry==='object'){try{state.topics[key]={settings:normalizeSettings(entry.settings||{},regions),session:validateSession(entry.session,regions)};}catch{/* Reject only the damaged topic; keep other rounds and history. */}}
    }
    if (Array.isArray(saved.history)) state.history = saved.history.filter(r => typeof r.id === 'string'
      && Number.isFinite(r.score) && r.score >= 0 && r.score <= 100 && Number.isFinite(r.submittedAt)).slice(-100);
    if (saved.stats && typeof saved.stats === 'object') {
      for (const region of regions) {
        const stat = saved.stats[region.id];
        if (stat && ['attempts', 'correct', 'wrong'].every(k => Number.isInteger(stat[k]) && stat[k] >= 0)
          && stat.attempts === stat.correct + stat.wrong) state.stats[region.id] = stat;
      }
    }
    return { state, notice: saved.session && !state.session ? '이전 진행 기록을 읽을 수 없어 초기화했습니다. 기존 학습 결과와 누적 기록은 유지했습니다.' : state.session ? '이전 학습을 복구했습니다.' : '' };
  } catch {
    return { state, notice: '저장된 기록을 읽을 수 없습니다. 새 학습은 가능하며 기록 저장이 제한될 수 있습니다.' };
  }
}

export function saveState(storage, state) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; } catch { return false; }
}

export function resetStorage(storage) {
  try { storage.removeItem(STORAGE_KEY); return true; } catch { return false; }
}
