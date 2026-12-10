import { normalizeSettings, regionPool, createSession, chooseAnswer, answeredCount, gradeSession,
  retrySession, recordResult, hintFor, SECONDS_PER_QUESTION } from './quiz.js';
import { loadState, saveState, resetStorage, emptyState } from './storage.js';
import { MapView } from './map-view.js';

const $ = selector => document.querySelector(selector);
const form = $('#settings-form');
let regions = [], byId, state, map, selectedId = null, storage, savingFailed = false;

function notice(message) {
  $('#notice').textContent = message;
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
  for (const key of ['shuffleOptions', 'hints', 'timed']) values[key] = form.elements[key].checked;
  return normalizeSettings(values, regions);
}

function setForm(settings) {
  for (const [key, value] of Object.entries(settings)) {
    const control = form.elements[key];
    if (!control) continue;
    if (control.type === 'checkbox') control.checked = value;
    else control.value = value;
  }
  updateScopeNote();
}

function updateScopeNote() {
  const settings = readSettings(), count = regionPool(regions, settings.region).length;
  const actual = settings.count === 'all' ? count : Math.min(Number(settings.count), count);
  $('#scope-note').textContent = `이 범위 ${count}개 지역 중 ${actual}문제 · 선택지는 강원 전체에서 15개를 제시합니다.`;
  $('#time-note').hidden = !settings.timed;
  if (settings.timed) $('#time-note').textContent = `제한시간 ${actual * SECONDS_PER_QUESTION[settings.difficulty] / 60}분. 시간이 지나면 미입력도 오답으로 자동 채점합니다.`;
}

function start(input = readSettings(), previousIds = []) {
  try {
    const settings = normalizeSettings(input, regions);
    state.settings = settings;
    state.session = createSession(regions, settings, state.stats, Math.random, Date.now(), previousIds);
    selectedId = state.session.questions[0].id;
    $('#show-correct').checked = false;
    notice(settings.order === 'wrong' && !Object.values(state.stats).some(s => s.wrong > 0)
      ? '아직 누적 오답이 없어 무작위로 출제했습니다.' : '정답 여부는 전체 답안을 제출한 뒤에 표시합니다.');
    map.reset(); persist(); render();
    $('#quiz-heading').scrollIntoView({ block: 'start' });
  } catch (error) { notice(error.message); }
}

function select(id, moveFocus = false) {
  selectedId = id;
  renderMap(); renderQuestion(); renderQuestionList();
  if (!state.session) $('#study-name').textContent = byId.get(id)?.name || '강원 18개 시군';
  if (moveFocus && state.session) {
    $('#answer-card').scrollIntoView({ block: 'nearest' });
    $('#answer-title').setAttribute('tabindex', '-1'); $('#answer-title').focus({ preventScroll: true });
  }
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
  const graded = session.status === 'graded', locked = !session.activeIds.includes(question.id);
  $('#question-number').textContent = `문제 ${index + 1} / ${session.questions.length}${locked && !graded ? ' · 이전 정답 유지' : ''}`;
  $('#answer-title').textContent = graded ? name : `지도 속 ${index + 1}번 빈칸`;
  $('#answer-instruction').textContent = graded ? '선택한 답과 실제 정답을 비교하세요.'
    : locked ? '이전에 맞힌 답을 유지했습니다. 오답 문항을 선택해 주세요.' : '15개 중 하나를 고르세요. 제출 전까지 바꿀 수 있습니다.';
  const options = $('#options'); options.replaceChildren(); options.hidden = graded;
  if (!graded) for (const id of question.options) {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = byId.get(id).name; button.dataset.answerId = id;
    button.setAttribute('aria-pressed', String(session.answers[question.id] === id));
    button.disabled = locked;
    button.addEventListener('click', () => {
      state.session = chooseAnswer(state.session, question.id, id);
      persist(); render();
      // Preserve keyboard position when the options are rebuilt after selecting.
      $('#options').querySelector(`[data-answer-id="${id}"]`)?.focus({ preventScroll: true });
    });
    options.append(button);
  }
  $('#hint-button').hidden = graded || locked || !session.settings.hints;
  $('#hint-text').hidden = true;
  $('#comparison').hidden = !graded;
  if (graded) {
    const chosen = byId.get(session.answers[question.id])?.name || '미입력';
    $('#comparison').textContent = `선택한 답: ${chosen} / 실제 정답: ${name}`;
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
    button.textContent = `${index + 1}. ${answer || '미입력'}`;
    button.setAttribute('aria-pressed', String(question.id === selectedId));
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
  $('#result-title').textContent = result.expired ? '제한시간이 끝나 답안을 채점했습니다' : result.wrong ? '오답을 확인하고 한 번 더 기억해 보세요' : '모든 문제를 맞혔습니다!';
  const summary = $('#result-summary'); summary.replaceChildren();
  for (const [label, value] of [['전체 문제', result.total], ['정답', result.correct], ['오답·미입력', result.wrong], ['정답률', result.accuracy + '%'], ['환산 점수', result.score + '점']]) {
    const metric = document.createElement('div'); metric.className = 'metric';
    const strong = document.createElement('strong'), span = document.createElement('span');
    strong.textContent = value; span.textContent = label; metric.append(strong, span); summary.append(metric);
  }
  $('#retry-wrong').disabled = result.wrong === 0;
  const tbody = $('#result-table'); tbody.replaceChildren();
  for (const [index, question] of session.questions.entries()) {
    const tr = document.createElement('tr'), correct = session.answers[question.id] === question.id;
    for (const [column, value] of [index + 1, byId.get(session.answers[question.id])?.name || '미입력', byId.get(question.id).name, correct ? '정답' : '오답'].entries()) {
      const td = document.createElement('td'); td.textContent = value;
      if (column === 3) td.className = correct ? 'status-correct' : 'status-wrong';
      tr.append(td);
    }
    tbody.append(tr);
  }
}

function render() {
  const session = state.session;
  const mapCard = $('.map-card');
  if (session) $('.board').prepend(mapCard);
  else $('#setup-section').prepend(mapCard);
  $('.board').hidden = !session;
  $('#setup-section').hidden = Boolean(session);
  $('#quiz-section').hidden = !session;
  $('#question-list-section').hidden = !session;
  if (session) {
    if (!session.questions.some(q => q.id === selectedId)) selectedId = session.questions[0].id;
    const count = answeredCount(session);
    $('#progress-text').textContent = session.status === 'graded' ? `${session.questions.length}문제 채점 완료` : `${count} / ${session.questions.length} 답 입력${session.retryMode === 'wrong' ? ` · ${session.questions.length - session.activeIds.length}개 정답 유지` : ''}`;
    $('#answer-progress').max = session.questions.length; $('#answer-progress').value = count;
    $('#round-label').textContent = session.retryMode === 'wrong' ? '오답만 다시 학습' : '오늘의 지도 학습';
    $('#quiz-heading').textContent = session.status === 'graded' ? '지도에서 정답과 오답을 확인하세요' : '빈칸에 알맞은 지명을 골라 주세요';
  }
  renderMap(); renderQuestion(); renderQuestionList(); renderResults(); tick();
}

function submit(expired = false) {
  if (!state.session || state.session.status !== 'playing') return;
  try {
    state.session = gradeSession(state.session, { expired });
    state = recordResult(state, state.session);
    persist(); render(); $('#result-title').focus({ preventScroll: true });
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
  try {
    state.session = retrySession(state.session, wrongOnly);
    selectedId = state.session.activeIds[0]; $('#show-correct').checked = false;
    notice(wrongOnly ? '기존 정답은 유지하고 틀린 문제만 비웠습니다.' : '같은 문제의 답을 모두 비웠습니다.');
    persist(); render(); $('#quiz-heading').scrollIntoView({ block: 'start' });
  } catch (error) { notice(error.message); }
}

function settingsScreen() {
  if (state.session?.status === 'playing' && !confirm('진행 중인 답안을 종료하고 설정으로 돌아갈까요? 학습 결과 기록은 유지됩니다.')) return;
  state.session = null; selectedId = null; $('#show-names').checked = true;
  map.reset(); setForm(state.settings); persist(); render(); $('#settings-form').scrollIntoView({ block: 'start' });
}

function history() {
  const host = $('#history-content'); host.replaceChildren();
  const summary = document.createElement('p'); summary.className = 'history-summary';
  const average = state.history.length ? Math.round(state.history.reduce((sum, r) => sum + r.score, 0) / state.history.length) : 0;
  summary.textContent = `누적 학습 ${state.history.length}회 · 평균 ${average}점`;
  host.append(summary);
  const heading = document.createElement('h3'); heading.textContent = '누적 오답이 많은 지역'; host.append(heading);
  const weak = Object.entries(state.stats).filter(([, s]) => s.wrong > 0).sort((a, b) => b[1].wrong - a[1].wrong);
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
  const responses = await Promise.all([fetch('data/gangwon-regions.json'), fetch('maps/gangwon.svg')]);
  if (responses.some(r => !r.ok)) throw new Error('학습 자료를 불러오지 못했습니다. 페이지를 새로고침해 주세요.');
  const [data, markup] = await Promise.all([responses[0].json(), responses[1].text()]);
  regions = data.regions; byId = new Map(regions.map(r => [r.id, r]));
  for (const region of regions) $('#setting-region').add(new Option(`개별 · ${region.name}`, region.id));
  const loaded = loadState(storage, regions); state = loaded.state; notice(loaded.notice);
  setForm(state.settings);
  map = new MapView($('#game-map'), markup, regions, id => select(id, Boolean(state.session)));
  $('#game-map').setAttribute('aria-busy', 'false'); $('#start-game').disabled = false;
  if (state.session?.status === 'graded') state = recordResult(state, state.session);
  form.addEventListener('change', () => { state.settings = readSettings(); updateScopeNote(); persist(); });
  form.addEventListener('submit', event => { event.preventDefault(); start(); });
  $('#submit-game').addEventListener('click', () => submit());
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
  $('#answer-map').addEventListener('click', () => { $('#show-correct').checked = true; renderMap(); $('#game-map').scrollIntoView({ block: 'center' }); });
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
    setForm(state.settings); map.reset(); $('#show-names').checked = true;
    render(); notice(removed ? '지도 게임의 모든 기록을 초기화했습니다.' : '현재 학습은 초기화했지만 브라우저 기록 삭제가 제한되어 있습니다.');
  });
  render(); setInterval(tick, 1000);
} catch (error) {
  notice(error.message + ' 로컬에서는 HTTP 서버로 실행해야 합니다. README를 확인해 주세요.');
  $('#game-map').setAttribute('aria-busy', 'false');
}
