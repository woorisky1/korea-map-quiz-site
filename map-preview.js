const container = document.querySelector('#map-container');
const picker = document.querySelector('#region-picker');
const nameDisplay = document.querySelector('#selected-name');
const detailDisplay = document.querySelector('#selected-detail');
const zoomIn = document.querySelector('#zoom-in');
const zoomOut = document.querySelector('#zoom-out');
const labels = document.querySelector('#show-labels');

try {
  const responses = await Promise.all([fetch('maps/gangwon.svg'), fetch('data/gangwon-regions.json')]);
  if (responses.some(response => !response.ok)) throw new Error('지도 파일을 불러올 수 없습니다.');
  const [markup, data] = await Promise.all([responses[0].text(), responses[1].json()]);
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  if (doc.querySelector('parsererror')) throw new Error('지도 파일 형식에 오류가 있습니다.');
  const svg = document.importNode(doc.documentElement, true);
  container.replaceChildren(svg);
  const regions = new Map(data.regions.map(region => [region.id, region]));
  for (const region of data.regions) picker.add(new Option(region.name, region.id));
  const view = { x: 0, y: 0, size: 1000 };
  let drag = null;
  let suppressClick = false;

  function drawView() {
    view.x = Math.max(-100, Math.min(1100 - view.size, view.x));
    view.y = Math.max(-100, Math.min(1100 - view.size, view.y));
    svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.size} ${view.size}`);
    zoomIn.disabled = view.size <= 250;
    zoomOut.disabled = view.size >= 1000;
  }
  function zoom(factor) {
    const size = Math.max(250, Math.min(1000, view.size * factor));
    view.x += (view.size - size) / 2;
    view.y += (view.size - size) / 2;
    view.size = size;
    drawView();
  }
  function select(id) {
    const region = regions.get(id);
    if (!region) return;
    for (const path of svg.querySelectorAll('[data-region-id]')) {
      path.setAttribute('aria-pressed', String(path.dataset.regionId === id));
    }
    picker.value = id;
    nameDisplay.textContent = region.name;
    detailDisplay.textContent = '강원특별자치도의 ' + (region.name.endsWith('시') ? '시' : '군') + '입니다.';
  }
  zoomIn.addEventListener('click', () => zoom(0.8));
  zoomOut.addEventListener('click', () => zoom(1.25));
  document.querySelector('#reset-view').addEventListener('click', () => {
    Object.assign(view, { x: 0, y: 0, size: 1000 }); drawView();
  });
  labels.addEventListener('change', () => {
    svg.querySelector('#map-labels').style.display = labels.checked ? '' : 'none';
  });
  picker.addEventListener('change', () => select(picker.value));
  svg.addEventListener('click', event => {
    if (suppressClick) return;
    select(event.target.closest('[data-region-id]')?.dataset.regionId);
  });
  svg.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      const id = event.target.closest('[data-region-id]')?.dataset.regionId;
      if (id) { event.preventDefault(); select(id); }
    }
  });
  container.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      startX: view.x, startY: view.y, size: view.size, moved: false };
  });
  container.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    if (!drag.moved) container.setPointerCapture(event.pointerId);
    drag.moved = true;
    suppressClick = true;
    container.classList.add('dragging');
    const unit = drag.size / svg.getBoundingClientRect().width;
    view.x = drag.startX - dx * unit; view.y = drag.startY - dy * unit;
    drawView();
  });
  const endDrag = () => { drag = null; container.classList.remove('dragging'); };
  container.addEventListener('pointerup', endDrag);
  container.addEventListener('pointercancel', endDrag);
  drawView();
  container.setAttribute('aria-busy', 'false');
} catch (error) {
  container.setAttribute('aria-busy', 'false');
  container.textContent = error.message + ' 로컬 HTTP 서버로 열어주세요.';
  zoomIn.disabled = zoomOut.disabled = picker.disabled = true;
}
