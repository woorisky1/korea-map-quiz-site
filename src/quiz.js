import {matchesField,corePool,isMetroDistrict} from './study-topics.js?v=3be434e445bebad338dae0ab9af5c681e7e9bb7f';
export const DEFAULT_SETTINGS = Object.freeze({
  region: 'all', field: 'administration', count: 'all', difficulty: 'beginner',
  order: 'random', shuffleOptions: true, hints: true, timed: false, excludeCenters: true,
  mapScope: 'province', includeIslands: false, audioFeedback: true,
});
export const SECONDS_PER_QUESTION = { beginner: 60, intermediate: 45, advanced: 30 };
export const FIELD_IDS = ['administration','attractions','mountains','waters','temples','heritage','caves','natural_caves','springs','tradition','heritage_cultural','heritage_natural','hot_springs','beaches','unesco','unesco_cultural','unesco_natural','mixed'];

export function normalizeSettings(input = {}, regions = []) {
  const settings = { ...DEFAULT_SETTINGS, ...input };
  const provinces = regions.map(r => r.provinceId ?? r.code?.slice(0, 2)).filter(Boolean);
  if (!['all', 'cities', 'counties', ...provinces, ...regions.map(r => r.id)].includes(settings.region)) settings.region = regions.some(r => r.provinceId) ? '32' : 'all';
  if (!['5', '10', '15', '30', 'all'].includes(String(settings.count))) settings.count = '10';
  settings.count = String(settings.count);
  if (!['beginner', 'intermediate', 'advanced'].includes(settings.difficulty)) settings.difficulty = 'beginner';
  if (!['sequential', 'random', 'wrong'].includes(settings.order)) settings.order = 'random';
  for (const key of ['shuffleOptions', 'hints', 'timed']) settings[key] = settings[key] === true;
  settings.excludeCenters = settings.excludeCenters !== false;
  settings.mapScope = input.mapScope === 'national' ? 'national' : 'province';
  settings.includeIslands = input.includeIslands === true;
  settings.audioFeedback = input.audioFeedback !== false;
  settings.studyLevel = input.studyLevel === 'core' ? 'core' : 'all';
  settings.centerIds = [...new Set((Array.isArray(input.centerIds) ? input.centerIds : regions.filter(r => r.isCenter).map(r => r.id))
    .filter(id => regions.some(r => r.id === id && (r.field || 'administration') === 'administration')))];
  if (!FIELD_IDS.includes(settings.field)) settings.field = 'administration';
  return settings;
}

export function shuffled(values, random = Math.random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function regionPool(regions, setting) {
  return regions.filter(r => setting === 'all' || (setting === 'cities' && r.name.endsWith('시'))
    || (setting === 'counties' && r.name.endsWith('군')) || setting === r.id || setting === r.provinceId || setting === r.code?.slice(0, 2));
}

export function learningPool(regions, settings) {
  const source=settings.studyLevel==='core'?corePool(regions,settings.field):regions;
  return regionPool(source, settings.mapScope === 'national' ? 'all' : settings.region)
    .filter(r => settings.legacyDistricts === true || !isMetroDistrict(r))
    .filter(r => settings.includeIslands || !r.isIsland)
    .filter(r => matchesField(r,settings.field))
    .filter(r => !(settings.excludeCenters !== false && (settings.centerIds || regions.filter(r => r.isCenter).map(r => r.id)).includes(r.id)));
}

export function optionPool(regions, settings) {
  return learningPool(regions, { ...settings, excludeCenters: false });
}

export function createOptions(target, regions, settings, random = Math.random) {
  if (!regions.some(r => r.id === target.id) || new Set(regions.map(r => r.id)).size !== regions.length) {
    throw new Error('선택지 범위에 정답이 없거나 중복 자료가 있습니다.');
  }
  const seen = new Set([target.name]);
  let distractors = shuffled(regions.filter(r => r.id !== target.id), random).filter(r => {
    if (seen.has(r.name)) return false; seen.add(r.name); return true;
  });
  if (settings.difficulty === 'intermediate') {
    distractors.sort((a, b) => Number(b.name.at(-1) === target.name.at(-1)) - Number(a.name.at(-1) === target.name.at(-1)));
  } else if (settings.difficulty === 'advanced') {
    const distance = r => Math.hypot(r.anchor.lonLat[0] - target.anchor.lonLat[0], r.anchor.lonLat[1] - target.anchor.lonLat[1]);
    distractors.sort((a, b) => distance(a) - distance(b));
  }
  if (target.provinceId) distractors.sort((a,b) => Number(b.provinceId === target.provinceId) - Number(a.provinceId === target.provinceId));
  const choices = [target, ...distractors.slice(0, 14)];
  return (settings.shuffleOptions ? shuffled(choices, random) : choices.sort((a, b) => a.name.localeCompare(b.name, 'ko'))).map(r => r.id);
}

export function createSession(regions, input, stats = {}, random = Math.random, now = Date.now(), previousIds = []) {
  const settings = normalizeSettings(input, regions);
  settings.questionPolicy=2;settings.legacyDistricts=false;
  let pool = learningPool(regions, settings);
  if (!pool.length) throw new Error('선택한 범위에 학습할 지역이 없습니다.');
  if (settings.order === 'random') pool = shuffled(pool, random);
  if (settings.order === 'wrong') pool = shuffled(pool, random).sort((a, b) => (stats[b.id]?.wrong || 0) - (stats[a.id]?.wrong || 0));
  const count = settings.count === 'all' ? pool.length : Math.min(Number(settings.count), pool.length);
  if (settings.order === 'sequential' && previousIds.length && count < pool.length) {
    const next = (pool.findIndex(r => r.id === previousIds.at(-1)) + 1) % pool.length;
    pool = [...pool.slice(next), ...pool.slice(0, next)];
  }
  if (settings.order === 'random' && count < pool.length && previousIds.length === count
    && pool.slice(0, count).every(r => previousIds.includes(r.id))) [pool[0], pool[count]] = [pool[count], pool[0]];
  const candidates = optionPool(regions, settings);
  const questions = pool.slice(0, count).map(r => ({ id: r.id, options: createOptions(r, candidates, settings, random) }));
  return {
    id: globalThis.crypto?.randomUUID?.() || `${now}-${Math.floor(random() * 1e9)}`,
    dataVersion: 'korea-learning-v4', feedbackMode: 'immediate', attempts: {}, mistakes: {}, settings, questions,
    activeIds: questions.map(q => q.id), answers: {}, status: 'playing', result: null,
    startedAt: now, deadline: settings.timed ? now + count * SECONDS_PER_QUESTION[settings.difficulty] * 1000 : null,
    retryMode: null,
  };
}

export function answeredCount(session) {
  return session.questions.filter(q => Boolean(session.answers[q.id])).length;
}

export function chooseAnswer(session, questionId, answerId) {
  if (session.status !== 'playing' || !session.activeIds.includes(questionId)) return session;
  const question = session.questions.find(q => q.id === questionId);
  if (!question?.options.includes(answerId)) throw new Error('선택지에 없는 답입니다.');
  if (session.feedbackMode === 'immediate') {
    if (session.answers[questionId] === questionId) return session;
    const attempts = { ...session.attempts, [questionId]: (session.attempts[questionId] || 0) + 1 };
    if (answerId !== questionId) return { ...session, attempts,
      mistakes: { ...session.mistakes, [questionId]: (session.mistakes[questionId] || 0) + 1 } };
    return { ...session, attempts, answers: { ...session.answers, [questionId]: answerId } };
  }
  return { ...session, answers: { ...session.answers, [questionId]: answerId } };
}

export function gradeSession(session, { expired = false, now = Date.now() } = {}) {
  if (session.status !== 'playing') return session;
  if (!expired && answeredCount(session) !== session.questions.length) throw new Error('모든 문제에 답을 입력해 주세요.');
  if (session.feedbackMode === 'immediate') {
    const active = session.activeIds;
    const wrongIds = active.filter(id => session.answers[id] !== id || session.mistakes[id] > 0);
    const total = active.length, correct = total - wrongIds.length;
    return { ...session, status: 'graded', result: { metric:'first-attempt', total, correct, wrong:wrongIds.length, wrongIds,
      completedCorrect: active.filter(id => session.answers[id] === id).length,
      mistakeCount: active.reduce((sum,id) => sum + (session.mistakes[id] || 0), 0),
      score:Math.round(correct/total*100), accuracy:Math.round(correct/total*1000)/10, expired, submittedAt:now } };
  }
  const wrongIds = session.questions.filter(q => session.answers[q.id] !== q.id).map(q => q.id);
  const total = session.questions.length, correct = total - wrongIds.length;
  return { ...session, status: 'graded', result: {
    total, correct, wrong: wrongIds.length, wrongIds, score: Math.round(correct / total * 100),
    accuracy: Math.round(correct / total * 1000) / 10, expired, submittedAt: now,
  } };
}

export function retrySession(session, wrongOnly, now = Date.now()) {
  if (session.status !== 'graded') throw new Error('채점 후 다시 풀 수 있습니다.');
  const activeIds = wrongOnly ? [...session.result.wrongIds] : session.questions.map(q => q.id);
  if (!activeIds.length) throw new Error('다시 풀 오답이 없습니다.');
  const answers = wrongOnly ? Object.fromEntries(Object.entries(session.answers).filter(([id]) => !activeIds.includes(id))) : {};
  return { ...session, id: globalThis.crypto?.randomUUID?.() || `${session.id}-retry-${now}`, activeIds, answers,
    attempts: Object.fromEntries(Object.entries(session.attempts || {}).filter(([id]) => !activeIds.includes(id))),
    mistakes: Object.fromEntries(Object.entries(session.mistakes || {}).filter(([id]) => !activeIds.includes(id))),
    status: 'playing', result: null, startedAt: now,
    deadline: session.settings.timed ? now + activeIds.length * SECONDS_PER_QUESTION[session.settings.difficulty] * 1000 : null,
    retryMode: wrongOnly ? 'wrong' : 'all' };
}

export function recordResult(state, session) {
  if (!session.result || state.history.some(result => result.id === session.id)) return state;
  const stats = structuredClone(state.stats);
  for (const id of session.activeIds) {
    const previous = stats[id] || { attempts: 0, correct: 0, wrong: 0 };
    const correct = session.answers[id] === id && (session.feedbackMode !== 'immediate' || !session.mistakes[id]);
    stats[id] = { attempts: previous.attempts + 1, correct: previous.correct + Number(correct),
      wrong: previous.wrong + Number(!correct), wrongSelections:(previous.wrongSelections || 0)+(session.mistakes?.[id] || 0), lastStudied: session.result.submittedAt };
  }
  const entry = { id: session.id, ...session.result, region: session.settings.region, practiced: session.activeIds.length };
  return { ...state, stats, history: [...state.history, entry].slice(-100) };
}

export function hintFor(region, difficulty) {
  if (region.provinceId) {
    const [x,y] = region.anchor.svg;
    return `${region.provinceName} 안에서 ${y < 500 ? '북쪽' : '남쪽'} · ${x < 500 ? '서쪽' : '동쪽'}에 있는 ${region.field === 'attractions' ? '경관 지점' : region.baseName.endsWith('시') ? '시' : region.baseName.endsWith('군') ? '군' : '행정구역'}입니다.`;
  }
  const [longitude, latitude] = region.anchor.lonLat;
  const location = `${latitude >= 37.8 ? '북부' : '남부'} · ${longitude >= 128.3 ? '동쪽' : '서쪽'}`;
  return difficulty === 'beginner' ? `${location}에 있는 ${region.name.endsWith('시') ? '시' : '군'}입니다.` : `${location}에 있습니다.`;
}
