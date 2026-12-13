import {playQuizSound} from './quiz-audio.js?v=47d251dfed552f28868647982a899a800bf6a12f';
import {firstConsonant} from './beach-logic.js?v=47d251dfed552f28868647982a899a800bf6a12f';
import { normalizeSettings, regionPool, learningPool, createSession, chooseAnswer, answeredCount, gradeSession,
  retrySession, recordResult, hintFor, SECONDS_PER_QUESTION } from './quiz.js?v=47d251dfed552f28868647982a899a800bf6a12f';
import { loadState, saveState, resetStorage, emptyState } from './storage.js?v=47d251dfed552f28868647982a899a800bf6a12f';
import { MapView } from './map-view.js?v=47d251dfed552f28868647982a899a800bf6a12f';

const $ = selector => document.querySelector(selector);
const form = $('#settings-form');
let regions = [], byId, state, map, selectedId = null, storage, savingFailed = false;
let catalog, mapRequest = 0;
const svgCache = new Map();
let popupOpen=false,studyHelpMode=null;
$('#study-map-shell').append($('#answer-card'));const studyReportHost=document.createElement('section');studyReportHost.id='study-report-host';studyReportHost.hidden=true;studyReportHost.append($('#results'));$('#result-dialog').append(studyReportHost);

const assetUrl = path => { const version = document.querySelector('meta[name="app-build"]')?.content; return path + (version ? '?v=' + encodeURIComponent(version) : ''); };
const provinceFor = settings => catalog.provinces.find(p => p.id === settings.region);
const migrateProvince = value => catalog.provinces.some(p => p.id === value) ? value : byId.get(value)?.provinceId || catalog.defaultProvinceId;

async function refreshMap(settings) {
  const token = ++mapRequest, province = settings.mapScope === 'national' ? {name:'대한민국 전국', ...catalog.national[settings.includeIslands ? 'national-islands' : 'national']} : provinceFor(settings);
  const mapPath = settings.mapScope === 'national' ? province.svg : settings.includeIslands ? province.islandSvg : province.svg;
  const anchorKey = settings.mapScope === 'national' ? settings.includeIslands ? 'national-islands' : 'national' : settings.includeIslands ? 'islandSvg' : 'svg';
  $('#start-game').disabled = true; $('#game-map').setAttribute('aria-busy', 'true');
  try {
    if (!svgCache.has(mapPath)) {
      const response = await fetch(assetUrl(mapPath));
      if (!response.ok) throw new Error('선택한 시·도 지도를 불러올 수 없습니다.');
      svgCache.set(mapPath, await response.text());
    }
    if (token !== mapRequest) return;
    map?.destroy();
    const visible = learningPool(regions, { ...settings, excludeCenters: false }).map(r => ({...r,anchor:{...r.anchor,svg:r.anchor[anchorKey]},seat:r.seat ? {...r.seat,svg:r.seat[anchorKey]} : null}));
    map = new MapView($('#game-map'), svgCache.get(mapPath), visible, (id,event) => select(id, Boolean(state.session),event), regions);
    map.referenceIds = new Set(settings.excludeCenters ? settings.centerIds : []);map.onViewChange=()=>{closeStudyPopup();hideStudyHelp();updateStudyTools();};
    $('#game-map').setAttribute('aria-label', province.name + ' 학습 지도');
    $('#map-source').textContent = catalog.sourceNote + '. 경계선은 2025년 기준이며 최신 경계선 검증 전입니다.'
      + ' 작은 해상 섬은 생략했습니다(1㎢ 미만, 학습 지점 지형 유지).'
      + (province.omittedRegions ? ` 최신 명칭 연계 미확인 ${province.omittedRegions}개 구역은 출제하지 않습니다.` : '')
      + (settings.field !== 'administration' ? ' ' + catalog.poiNote + ' ' + catalog.extraNote : ' ' + catalog.seatNote);
    $('#map-help').textContent = settings.field === 'administration' ? '지역 안이나 군청 점을 누르세요. 파란 점은 확인된 군청 건물입니다. 이름이 표시된 기준 도시는 출제에서 제외됩니다.' : '시작 전 지도에는 최대 40개 대표 지점을 표시합니다. 실제 출제는 등록된 전체 자료에서 선택합니다.';
    $('#start-game').disabled = learningPool(regions, settings).length === 0;
    $('#game-map').setAttribute('aria-busy', 'false');
    render();
  } catch (error) { if (token === mapRequest) { notice(error.message); $('#game-map').setAttribute('aria-busy','false'); } }
}

function softFeedback(correct=false,completed=false){playQuizSound(state.session?.settings.audioFeedback,correct,completed);}

function notice(message) {
  if (savingFailed) message = '이 브라우저에서 기록을 저장할 수 없습니다. 현재 탭에서 학습은 계속할 수 있습니다. 기록 JSON을 백업해 주세요.';
  $('#notice').textContent = message;$('#study-feedback').textContent=message;
  $('#notice').hidden = !message;
}

function persist() {
  if (!saveState(storage, state) && !savingFailed) {
    savingFailed = true;
    notice('이 브라우저에서 기록을 저장할 수 없습니다. 현재 탭에서 학습은 계속할 수 있습니다. 기록 JSON을 백업해 주세요.');
  }
}

function readSettings() {
  const values = Object.fromEntries(new FormData(form));
  values.displayPolicyVersion = 4;
  for (const key of ['shuffleOptions', 'hints', 'timed', 'excludeCenters', 'includeIslands', 'audioFeedback']) values[key] = form.elements[key].checked;
  const choices = [...form.querySelectorAll('[name=centerChoice]')];
  delete values.centerChoice;
  const previous = state?.settings.centerIds || regions.filter(r => r.isCenter).map(r => r.id);
  values.centerIds = [...previous.filter(id => !choices.some(c => c.value === id)), ...choices.filter(c => c.checked).map(c => c.value)];
  return normalizeSettings(values, regions);
}

function renderCenterChoices(settings) {
  const host = $('#center-choices'); host.replaceChildren();
  for (const region of regions.filter(r => (settings.mapScope === 'national' || r.provinceId === settings.region) && r.field === 'administration' && r.baseName.endsWith('시'))) {
    const label = document.createElement('label'), input = document.createElement('input');
    input.type = 'checkbox'; input.name = 'centerChoice'; input.value = region.id;
    input.checked = (settings.centerIds || []).includes(region.id);
    label.append(input, document.createTextNode(region.baseName)); host.append(label);
  }
  $('#center-settings').hidden = !host.childElementCount;
  $('#center-note').textContent = settings.excludeCenters
    ? '출제 제외: ' + (regions.filter(r => (settings.mapScope === 'national' || r.provinceId === settings.region) && (settings.centerIds || []).includes(r.id)).map(r => r.baseName).join(' · ') || '없음') + '. 목록은 아래에서 변경할 수 있습니다.'
    : '중심 도시도 문제에 포함합니다.';
  $('#gunwi-note').hidden = !['22','37'].includes(settings.region);
}

function setForm(settings) {
  for (const [key, value] of Object.entries(settings)) {
    const control = form.elements[key];
    if (!control) continue;
    if (control.type === 'checkbox') control.checked = value;
    else control.value = value;
  }
  renderCenterChoices(settings); updateScopeNote();
}

function updateScopeNote() {
  const settings = readSettings(), count = learningPool(regions, settings).length;
  $('#setting-region').closest('label').hidden = settings.mapScope === 'national';
  for (const option of $('#setting-region').options) option.hidden = option.value === '39' && !settings.includeIslands;
  const actual = settings.count === 'all' ? count : Math.min(Number(settings.count), count);
  $('#scope-note').textContent = `등록된 ${count}개 중 ${actual}문제 · 같은 범위·분야에서 최대 15개 선택지`;
  if (!state?.session && map) $('#start-game').disabled = count === 0;
  $('#field-note').textContent = count ? (settings.field === 'administration' ? '시·도 안의 행정구역을 학습합니다.' : '관광자원은 등록된 대표 지점 기준입니다. 자료 출처는 지도 아래에서 확인하세요.') : '이 범위에는 해당 분야 자료가 없습니다. 전국 지도·다른 시도 또는 주요 섬 포함을 선택하세요.';
  if(count === 1) $('#field-note').textContent += ' 자료가 1개라 지도 보기 학습으로 사용하거나 전국으로 넓혀 보세요.';
  $('#time-note').hidden = !settings.timed;
  if (settings.timed) $('#time-note').textContent = `제한시간 ${actual * SECONDS_PER_QUESTION[settings.difficulty] / 60}분. 시간이 지나면 미입력도 오답으로 자동 채점합니다.`;
}

function start(input = readSettings(), previousIds = []) {
  $('#result-dialog').close();closeStudyPopup();hideStudyHelp();
  try {
    const settings = normalizeSettings(input, regions);
    state.settings = settings;
    state.session = createSession(regions, settings, state.stats, Math.random, Date.now(), previousIds);
    selectedId = state.session.questions[0].id;
    $('#show-correct').checked = false;
    notice(settings.order === 'wrong' && !Object.values(state.stats).some(s => s.wrong > 0)
      ? '아직 누적 오답이 없어 무작위로 출제했습니다.' : '맞는 지명만 입력됩니다. 틀린 선택은 다시 고를 수 있으며 첫시도 정답률에 기록됩니다.');
    map.reset(); persist(); render();
    $('#quiz-heading').scrollIntoView({ block: 'start' });
  } catch (error) { notice(error.message); }
}

function select(id, moveFocus = false,event) {
  hideStudyHelp();selectedId = id;popupOpen=Boolean(state.session?.status==='playing'&&state.session.answers[id]!==id);
  renderMap(); renderQuestion(); renderQuestionList();
  if (!state.session) $('#study-name').textContent = byId.get(id)?.name || provinceFor(state.settings)?.name || '지도 학습';
  $('#answer-card').hidden=!popupOpen;if(popupOpen)$('#study-map-shell').scrollIntoView({block:'nearest'});positionStudyPopup();if(moveFocus&&popupOpen)$('#options button:not(:disabled)')?.focus({preventScroll:true});
}

function renderMap() {
  const session = state.session;
  $('#show-names').disabled = Boolean(session);
  if (session?.status === 'playing') $('#show-names').checked = false;
  map.render(session, selectedId, $('#show-names').checked, $('#show-correct').checked);
  $('#map-legend').hidden = session?.status !== 'graded';
  $('#zoom-in').disabled = map.view.size <= 200;
  $('#zoom-out').disabled = map.view.size >= 1000;
}

function renderQuestion() {
  const session = state.session;
  $('#study-message').hidden = Boolean(session);
  $('#question-panel').hidden = !session;
  $('#submit-panel').hidden = !session || session.status !== 'playing';
  if (!session) return;
  const index = session.questions.findIndex(q => q.id === selectedId);
  if (index < 0) return;
  const question = session.questions[index], name = byId.get(question.id).name;
  const graded = session.status === 'graded', locked = !session.activeIds.includes(question.id) || session.answers[question.id] === question.id;
  $('#question-number').textContent = `문제 ${index + 1} / ${session.questions.length}${locked && !graded ? ' · 이전 정답 유지' : ''}`;
  $('#answer-title').textContent=graded?name:session.settings.field==='administration'?'선택한 지역의 지명은?':'선택한 지점의 이름은?';
  $('#answer-instruction').textContent = graded ? '선택한 답과 실제 정답을 비교하세요.'
    : locked ? '정답을 입력했습니다. 아직 풀지 않은 지역을 선택해 주세요.' : `${question.options.length}개 중 하나를 고르세요. 틀린 선택은 입력되지 않습니다.`;
  const options = $('#options'); options.replaceChildren(); options.hidden = graded;
  if (!graded) for (const id of question.options) {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = byId.get(id).name; button.dataset.answerId = id;
    button.setAttribute('aria-pressed', String(session.answers[question.id] === id));
    button.disabled = locked;
    button.addEventListener('click', () => {
      state.session = chooseAnswer(state.session, question.id, id);
      if(id !== question.id) { softFeedback(false); const message='다른 지명을 골라 보세요. 답은 입력되지 않았습니다.'; notice(message); setTimeout(()=>{if($('#notice').textContent===message)notice('');},1800); }
      else notice('정답입니다. 다음 지역을 선택하세요.');
      popupOpen=false;hideStudyHelp();const finished=id===question.id&&state.session.questions.every(q=>state.session.answers[q.id]===q.id);
      if(id===question.id)softFeedback(true,finished);persist();render();if(finished)submit();
      // Preserve keyboard position when the options are rebuilt after selecting.
      if(!finished)$('#study-feedback').focus({preventScroll:true});
    });
    options.append(button);
  }
  $('#hint-button').hidden = graded || locked || !session.settings.hints;
  $('#hint-text').hidden = true;
  $('#comparison').hidden = !graded;
  if (graded) {
    const chosen = byId.get(session.answers[question.id])?.name || '미입력';
    $('#comparison').textContent = `선택한 답: ${chosen} / 실제 정답: ${name}` + (byId.get(question.id).explanation ? ' · ' + byId.get(question.id).explanation : '');
  }
  $('#submit-game').disabled = answeredCount(session) !== session.questions.length;
  $('#submit-note').textContent = answeredCount(session) === session.questions.length ? '모든 답을 입력했습니다. 제출하면 한 번에 채점합니다.' : '모든 문제에 답을 입력하면 제출할 수 있습니다.';
}

function renderQuestionList() {
  const session = state.session, list = $('#question-list'); list.replaceChildren();
  if (!session) return;
  for (const [index, question] of session.questions.entries()) {
    const button = document.createElement('button'), answer = byId.get(session.answers[question.id])?.name;
    button.type = 'button'; button.dataset.questionId = question.id;
    button.textContent = `${index + 1}. ${answer || '지역 선택'}`;
    button.setAttribute('aria-pressed', String(question.id === selectedId));if(session.status==='playing'){button.classList.toggle('correct',session.answers[question.id]===question.id);button.classList.toggle('wrong',session.answers[question.id]!==question.id&&session.mistakes?.[question.id]>0);}
    if (question.id === selectedId) button.classList.add('selected');
    if (session.status === 'graded') {
      const correct = session.answers[question.id] === question.id;
      button.classList.add(correct ? 'correct' : 'wrong');
      button.setAttribute('aria-label', `문제 ${index + 1}, ${answer || '미입력'}, ${correct ? '정답' : '오답'}`);
    } else if (!session.activeIds.includes(question.id)) {
      button.classList.add('locked'); button.textContent += ' · 유지';
    }
    button.addEventListener('click', () => select(question.id, true));
    list.append(button);
  }
}

function renderResults() {
  const session = state.session, result = session?.result;
  $('#results').hidden = !result;
  if (!result) return;
  $('#result-title').textContent = result.expired ? '제한시간이 끝나 답안을 채점했습니다' : result.wrong ? '첫 시도에서 헷갈렸던 문제를 복습하세요' : '모든 문제를 맞혔습니다!';
  const summary = $('#result-summary'); summary.replaceChildren();
  for (const [label, value] of [['전체 문제', result.total], ['첫시도 정답', result.correct], ['오답 경험·미입력', result.wrong], ['첫시도 정답률', result.accuracy + '%'], ['도움받은 정답',session.activeIds.filter(id=>session.answers[id]===id&&(session.help?.[id]?.hint||session.help?.[id]?.answer)).length],['오답 선택', (result.mistakeCount || 0) + '회'], ['환산 점수', result.score + '점']]) {
    const metric = document.createElement('div'); metric.className = 'metric';
    const strong = document.createElement('strong'), span = document.createElement('span');
    strong.textContent = value; span.textContent = label; metric.append(strong, span); summary.append(metric);
  }
  $('#retry-wrong').disabled = !studyReviewIds().length;
  const tbody = $('#result-table'); tbody.replaceChildren();
  for (const [index, question] of session.questions.entries()) {
    const tr = document.createElement('tr'), correct = session.answers[question.id] === question.id && !session.mistakes?.[question.id];
    for (const [column, value] of [index + 1, byId.get(session.answers[question.id])?.name || '미입력', byId.get(question.id).name, (correct ? '정답' : '오답')+(session.help?.[question.id]?.hint?' · 힌트':'')+(session.help?.[question.id]?.answer?' · 정답 확인':'')].entries()) {
      const td = document.createElement('td'); td.textContent = value;
      if (column === 3) td.className = correct ? 'status-correct' : 'status-wrong';
      tr.append(td);
    }
    tbody.append(tr);
  }
}

function render() {
  const session = state.session;
  document.body.classList.toggle('resource-field', (session?.settings || state.settings).field !== 'administration');
  $('.board').hidden=false;$('#setup-section').hidden=false;$('#quiz-section').hidden=!session;$('#question-list-section').hidden=!session;$('#start-game').textContent=session?'같은 설정으로 새 회차':'학습 시작';
  if (session) {
    if (!session.questions.some(q => q.id === selectedId)) selectedId = session.questions[0].id;
    const count = answeredCount(session);
    $('#progress-text').textContent = session.status === 'graded' ? `${session.questions.length}문제 채점 완료` : `${count} / ${session.questions.length} 답 입력${session.retryMode === 'wrong' ? ` · ${session.questions.length - session.activeIds.length}개 정답 유지` : ''}`;
    $('#answer-progress').max = session.questions.length; $('#answer-progress').value = count;
    $('#round-label').textContent = session.retryMode === 'wrong' ? '오답만 다시 학습' : '오늘의 지도 학습';
    $('#quiz-heading').textContent = session.status === 'graded' ? '지도에서 정답과 오답을 확인하세요' : '선택한 지역의 지명을 골라 주세요';
  }
  renderMap();renderQuestion();renderQuestionList();renderResults();renderStudyScore();$('#answer-card').hidden=!popupOpen;positionStudyPopup();tick();
}

function submit(expired = false) {
  if (!state.session || state.session.status !== 'playing') return;
  try {
    state.session = gradeSession(state.session, { expired });if(expired)softFeedback(true,true);
    state = recordResult(state, state.session);
    popupOpen=false;hideStudyHelp();persist();render();
    $('#modal-summary').textContent = `첫시도 정답률 ${state.session.result.accuracy}% · 오답 선택 ${state.session.result.mistakeCount || 0}회`;
    $('#modal-retry').disabled = !studyReviewIds().length;$('#study-report-host').hidden=true;
    $('#result-dialog').showModal();
    notice(expired ? '시간제한에 따라 미입력 문항을 포함해 자동 채점했습니다.' : '채점이 끝났습니다. 결과와 오답을 확인하세요.');
  } catch (error) { notice(error.message); }
}

function tick() {
  const session = state?.session;
  const running = session?.status === 'playing' && session.deadline;
  $('#timer').hidden = !running;
  if (!running) return;
  const left = Math.max(0, Math.ceil((session.deadline - Date.now()) / 1000));
  $('#timer').textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
  if (left === 0) submit(true);
}

function retry(wrongOnly) {
  $('#result-dialog').close();
  try {
    const priorHelp={...state.session.priorHelp,...state.session.help};const reviewIds=studyReviewIds();state.session = retrySession(wrongOnly?{...state.session,result:{...state.session.result,wrongIds:reviewIds}}:state.session,wrongOnly);state.session.priorHelp=priorHelp;state.session.help={};popupOpen=false;hideStudyHelp();
    selectedId = state.session.activeIds[0]; $('#show-correct').checked = false;
    notice(wrongOnly ? '기존 정답은 유지하고 틀린 문제만 비웠습니다.' : '같은 문제의 답을 모두 비웠습니다.');
    persist(); render(); $('#quiz-heading').scrollIntoView({ block: 'start' });
  } catch (error) { notice(error.message); }
}

function settingsScreen(){$('#result-dialog').close();closeStudyPopup();hideStudyHelp();map.reset();setForm(state.session?.settings||state.settings);persist();render();$('#settings-form').scrollIntoView({block:'start'});form.elements.mapScope.focus({preventScroll:true});}

function history() {
  const host = $('#history-content'); host.replaceChildren();
  const summary = document.createElement('p'); summary.className = 'history-summary';
  const average = state.history.length ? Math.round(state.history.reduce((sum, r) => sum + r.score, 0) / state.history.length) : 0;
  summary.textContent = `누적 학습 ${state.history.length}회 · 평균 ${average}점`;
  host.append(summary);
  const heading = document.createElement('h3'); heading.textContent = '누적 오답이 많은 지역'; host.append(heading);
  const weak = Object.entries(state.stats).filter(([id, s]) => byId.has(id) && s.wrong > 0).sort((a, b) => b[1].wrong - a[1].wrong);
  const list = document.createElement('ul');
  for (const [id, stat] of weak) { const li = document.createElement('li'); li.textContent = `${byId.get(id).name}: 오답 ${stat.wrong}회 / 학습 ${stat.attempts}회`; list.append(li); }
  if (!weak.length) { const li = document.createElement('li'); li.textContent = '아직 누적 오답이 없습니다.'; list.append(li); }
  host.append(list);
  const recent = document.createElement('h3'); recent.textContent = '최근 결과 (최대 100회 저장)'; host.append(recent);
  const recentList = document.createElement('ul');
  for (const result of [...state.history].reverse().slice(0, 10)) {
    const li = document.createElement('li'); li.textContent = `${new Date(result.submittedAt).toLocaleString('ko-KR')} · ${result.correct}/${result.total} · ${result.score}점`; recentList.append(li);
  }
  if (!state.history.length) { const p = document.createElement('p'); p.textContent = '첫 학습을 시작해 보세요.'; host.append(p); }
  host.append(recentList); $('#history-dialog').showModal();
}

try {
  try { storage = window.localStorage; } catch { storage = { getItem() { throw new Error('storage denied'); }, setItem() { throw new Error('storage denied'); }, removeItem() { throw new Error('storage denied'); } }; }
  const response = await fetch(assetUrl('data/learning-catalog.json'));
  if (!response.ok) throw new Error('학습 자료를 불러오지 못했습니다. 새로고침해 주세요.');
  catalog = await response.json();
  regions = catalog.regions; byId = new Map(regions.map(r => [r.id, r]));
  $('#setting-region').replaceChildren(...catalog.provinces.map(p => new Option(p.name, p.id)));
  form.elements.field.replaceChildren(...catalog.fields.map(f => new Option(f.name, f.id)));
  const sourceResponse = await fetch(assetUrl('data/catalog.json'));
  if (!sourceResponse.ok) throw new Error('이전 학습 기록용 자료를 불러오지 못했습니다.');
  const sourceCatalog = await sourceResponse.json();
  const compatibilityRegions = [...regions, ...sourceCatalog.regions.filter(r => !byId.has(r.id))];
  const loaded = loadState(storage, compatibilityRegions); state = loaded.state;
  // Keep historical results and statistics; restart rounds whose geometry/options changed.
  if (state.session && !state.session.questions.every(q => byId.has(q.id) && q.options.every(id => byId.has(id)))) {
    state.session = null; loaded.notice = '시군 통합·섬 제외로 진행 중 문제를 초기화했습니다. 기존 학습 결과와 누적 기록은 유지했습니다.';
  }
  if (state.settings.displayPolicyVersion !== 4) {
    if (state.session) { state.session = null; loaded.notice = '지도 학습 구성이 변경되어 진행 중 문제를 초기화했습니다. 기존 학습 결과와 누적 기록은 유지했습니다.'; }
    for (const region of regions.filter(r => r.sourceIds?.length > 1)) {
      if (!state.stats[region.id]) {
        const sourceStats = region.sourceIds.map(id => state.stats[id]).filter(Boolean);
        if (sourceStats.length) state.stats[region.id] = sourceStats.reduce((sum,s) => ({attempts:sum.attempts+s.attempts,correct:sum.correct+s.correct,wrong:sum.wrong+s.wrong}),{attempts:0,correct:0,wrong:0});
      }
    }
    state.settings = normalizeSettings({ ...state.settings, count:'all', excludeCenters:true, centerIds:undefined, displayPolicyVersion:4 }, regions);
  }
  state.settings.region = migrateProvince(state.settings.region);
  if (!state.settings.includeIslands && state.settings.region === '39') state.settings.region = catalog.defaultProvinceId;
  if (state.session) state.session.settings.region = migrateProvince(state.session.settings.region);
  notice(loaded.notice);
  setForm(state.settings);
  persist();
  await refreshMap(state.session?.settings || state.settings);
  if (state.session?.status === 'graded') state = recordResult(state, state.session);
  form.addEventListener('change',async event=>{const running=Boolean(state.session);state.settings=readSettings();if(!state.settings.includeIslands&&state.settings.region==='39'){state.settings.region=catalog.defaultProvinceId;form.elements.region.value=state.settings.region;}popupOpen=false;hideStudyHelp();selectedId=null;if(['audioFeedback','hints'].includes(event.target.name)&&state.session){state.session.settings={...state.session.settings,[event.target.name]:state.settings[event.target.name]};persist();render();return;}if(running)state.session=null;renderCenterChoices(state.settings);updateScopeNote();persist();await refreshMap(state.settings);if(running)start(state.settings);});
  form.addEventListener('submit', event => { event.preventDefault(); start(); });
  $('#submit-game').addEventListener('click', () => submit());
  for(const [id,action] of [['modal-retry',()=>retry(true)],['modal-new',()=>start(state.session.settings,state.session.questions.map(q=>q.id))],['modal-settings',settingsScreen]]) $('#' + id).addEventListener('click',()=>{ $('#result-dialog').close(); action(); });
  $('#retry-wrong').addEventListener('click', () => retry(true));
  $('#retry-all').addEventListener('click', () => retry(false));
  $('#new-game').addEventListener('click', () => start(state.session.settings, state.session.questions.map(q => q.id)));
  for (const id of ['back-settings', 'result-settings']) $('#' + id).addEventListener('click', settingsScreen);
  $('#hint-button').addEventListener('click', () => {
    $('#hint-text').textContent = hintFor(byId.get(selectedId), state.session.settings.difficulty);
    $('#hint-text').hidden = !$('#hint-text').hidden;
  });
  $('#zoom-in').addEventListener('click', () => { map.zoom(.8); renderMap(); });
  $('#zoom-out').addEventListener('click', () => { map.zoom(1.25); renderMap(); });
  $('#reset-view').addEventListener('click', () => { map.reset(); renderMap(); });
  $('#show-names').addEventListener('change', renderMap);
  $('#show-correct').addEventListener('change', renderMap);
  $('#answer-map').addEventListener('click', () => {$('#result-dialog').close(); $('#show-correct').checked = true; renderMap(); $('#game-map').scrollIntoView({ block: 'center' }); });
  $('#open-history').addEventListener('click', history);
  $('#open-help').addEventListener('click', () => $('#help-dialog').showModal());
  document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => $('#' + button.dataset.close).close()));
  $('#export-records').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = `korea-map-quiz-${new Date().toISOString().slice(0, 10)}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $('#reset-all').addEventListener('click', () => {
    if (!confirm('이 브라우저의 지도 게임 진행·결과·누적 오답을 모두 지울까요? 다른 사이트의 기록은 지우지 않습니다.')) return;
    const removed = resetStorage(storage); state = emptyState(); selectedId = null; savingFailed = false;
    state.settings = normalizeSettings({ ...state.settings, region:catalog.defaultProvinceId, displayPolicyVersion:4 }, regions); setForm(state.settings); map.reset(); $('#show-names').checked = true;
    refreshMap(state.settings); notice(removed ? '지도 게임의 모든 기록을 초기화했습니다.' : '현재 학습은 초기화했지만 브라우저 기록 삭제가 제한되어 있습니다.');
  });
  render(); setInterval(tick, 1000);
} catch (error) {
  notice(error.message + ' 로컬에서는 HTTP 서버로 실행해야 합니다. README를 확인해 주세요.');
  $('#game-map').setAttribute('aria-busy', 'false');
}

document.addEventListener('game-tab-change',e=>{if(e.detail==='study')map?.drawView();});
document.addEventListener('game-full-map',()=>{map?.reset();});
document.getElementById('modal-menu').addEventListener('click',()=>{document.getElementById('result-dialog').close();document.getElementById('open-main-menu').click();});

function closeStudyPopup(){popupOpen=false;$('#answer-card').hidden=true;}
function studyReviewIds(){const session=state?.session;if(!session)return [];return session.questions.filter(q=>(session.mistakes?.[q.id]||0)>0||session.answers[q.id]!==q.id||session.help?.[q.id]?.answer||session.priorHelp?.[q.id]?.answer).map(q=>q.id);}
function positionStudyPopup(){if(!popupOpen||!map)return;const box=$('#study-map-shell').getBoundingClientRect(),region=map.regions.get(selectedId);if(!region)return;const matrix=map.svg.getScreenCTM();if(!matrix)return;const pt=new DOMPoint(...(region.seat?.svg||region.anchor.svg)).matrixTransform(matrix),popup=$('#answer-card'),width=Math.min(420,box.width-104),height=Math.min(320,box.height-24);popup.style.width=width+'px';popup.style.maxHeight=height+'px';const h=Math.min(popup.scrollHeight,height);popup.style.left=Math.max(8,Math.min(box.width-width-96,pt.x-box.left-width/2))+'px';popup.style.top=Math.max(8,Math.min(box.height-h-8,pt.y-box.top+15))+'px';}
function updateStudyTools(){const session=state?.session,active=Boolean(session&&selectedId&&session.questions.some(q=>q.id===selectedId));for(const kind of ['hint','answer1','answer2']){$('#study-'+kind).disabled=!session||(kind!=='answer2'&&!active)||(kind==='hint'&&!session.settings.hints);$('#study-'+kind).setAttribute('aria-pressed',String(studyHelpMode===kind));}if(map){$('#zoom-in').disabled=map.view.size<=200;$('#zoom-out').disabled=map.view.size>=1000;}}
function renderStudyScore(){const session=state.session,ids=session?.activeIds||[],correct=ids.filter(id=>session.answers[id]===id).length,wrong=ids.filter(id=>session.answers[id]!==id&&session.mistakes?.[id]>0).length;for(const [k,v] of Object.entries({total:ids.length,correct,wrong,unanswered:ids.length-correct-wrong,accuracy:correct+wrong?Math.round(correct/(correct+wrong)*100)+'%':'0%'}))$('#study-'+k).textContent=v;$('#study-restart').disabled=!session;$('#study-review').disabled=!session||session.status!=='graded'||!studyReviewIds().length;$('#study-result').disabled=session?.status!=='graded';updateStudyTools();}
function hideStudyHelp(){studyHelpMode=null;$('#study-map-shell').querySelector('.study-help')?.remove();$('#study-map-shell').querySelectorAll('.study-help-number').forEach(n=>n.remove());if(state)updateStudyTools();}
function toggleStudyHelp(kind){const session=state.session;if(!session)return;const previous=studyHelpMode;hideStudyHelp();closeStudyPopup();if(previous===kind)return;const matrix=map.svg.getScreenCTM(),box=$('#game-map').getBoundingClientRect(),questions=session.questions.filter(q=>{if(kind!=='answer2')return q.id===selectedId;const r=map.regions.get(q.id);if(!r||!matrix)return false;const p=new DOMPoint(...(r.seat?.svg||r.anchor.svg)).matrixTransform(matrix);return p.x>=box.left&&p.x<=box.right&&p.y>=box.top&&p.y<=box.bottom;});if(!questions.length){notice('문제를 먼저 선택하세요.');return;}studyHelpMode=kind;session.help||={};const help=document.createElement('section');help.className='study-help';help.setAttribute('aria-live','polite');const title=document.createElement('strong');title.textContent=kind==='hint'?'선택 문제 초성':kind==='answer1'?'선택 문제 정답':`화면 안 ${questions.length}문제 정답`;help.append(title);const list=document.createElement('ol');for(const q of questions){session.help[q.id]={...session.help[q.id],[kind==='hint'?'hint':'answer']:true};const li=document.createElement('li');li.textContent=kind==='hint'?firstConsonant(byId.get(q.id).baseName||byId.get(q.id).name):byId.get(q.id).name;list.append(li);if(kind==='answer2'){const r=map.regions.get(q.id),pt=new DOMPoint(...(r.seat?.svg||r.anchor.svg)).matrixTransform(matrix),n=document.createElement('span');n.className='beach-help-number study-help-number';n.textContent=String(list.children.length);n.style.left=pt.x-box.left+'px';n.style.top=pt.y-box.top+'px';n.setAttribute('aria-hidden','true');$('#study-map-shell').append(n);}}help.append(list);$('#study-map-shell').append(help);persist();updateStudyTools();}
for(const kind of ['hint','answer1','answer2'])$('#study-'+kind).addEventListener('click',()=>toggleStudyHelp(kind));
$('#study-popup-close').onclick=closeStudyPopup;$('#study-feedback').tabIndex=-1;
$('#study-restart').onclick=()=>{if(state.session)start(state.session.settings,state.session.questions.map(q=>q.id));};$('#study-review').onclick=()=>retry(true);$('#study-result').onclick=()=>{if(state.session?.status==='graded'){$('#study-report-host').hidden=true;$('#result-dialog').showModal();}};$('#modal-report').onclick=()=>{$('#study-report-host').hidden=!$('#study-report-host').hidden;};$('#modal-view').onclick=()=>$('#result-dialog').close();
document.addEventListener('pointerdown',e=>{if(popupOpen&&!e.target.closest('#answer-card,.question-marker,#question-list,.park-side-tools'))closeStudyPopup();});
document.addEventListener('game-tab-change',e=>{if(e.detail!=='study'){closeStudyPopup();hideStudyHelp();$('#result-dialog').close();}});
$('#answer-card').addEventListener('keydown',e=>{if(e.key==='Escape'){closeStudyPopup();return;}const items=[...$('#options button:not(:disabled)')],i=items.indexOf(document.activeElement);if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus();}});

$('#modal-all').onclick=()=>retry(false);
