const SVG_NS = 'http://www.w3.org/2000/svg';

function element(name, attributes = {}, text) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

export class MapView {
  constructor(container, markup, regions, onSelect, allRegions = regions) {
    this.listeners = [];
    this.container = container;
    this.regions = new Map(regions.map(r => [r.id, r]));
    this.answerNames = new Map(allRegions.map(r => [r.id, r.name]));
    const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
    if (doc.querySelector('parsererror')) throw new Error('지도 파일 형식에 오류가 있습니다.');
    this.svg = document.importNode(doc.documentElement, true);
    this.svg.querySelector('#map-labels').remove();
    this.svg.querySelectorAll('path title').forEach(title => title.remove());
    this.layer = element('g', { id: 'question-markers' });
    this.svg.append(this.layer);
    container.replaceChildren(this.svg);
    this.view = { x: 0, y: 0, size: 1000 };
    this.session = null;
    let drag = null, suppressClick = false;
    const select = event => {
      const id = event.target.closest('[data-region-id]')?.dataset.regionId;
      if (id && this.regions.has(id) && (!this.session || this.session.questions.some(q => q.id === id))) onSelect(id);
    };
    this.listen(this.svg, 'click', event => { if (!suppressClick) select(event); });
    this.listen(this.svg, 'keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(event); }
    });
    this.listen(container, 'pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      suppressClick = false;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: this.view.x,
        startY: this.view.y, size: this.view.size, moved: false };
    });
    this.listen(container, 'pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      if (!drag.moved) container.setPointerCapture(event.pointerId);
      drag.moved = suppressClick = true;
      const unit = drag.size / this.svg.getBoundingClientRect().width;
      this.view.x = drag.startX - dx * unit; this.view.y = drag.startY - dy * unit;
      this.drawView();
    });
    const finish = () => { drag = null; };
    this.listen(container, 'pointerup', finish);
    this.listen(container, 'pointercancel', finish);
    this.drawView();
  }

  listen(node, event, listener) {
    node.addEventListener(event, listener); this.listeners.push(() => node.removeEventListener(event, listener));
  }
  destroy() { this.listeners.forEach(remove => remove()); }

  drawView() {
    const view = this.view;
    view.x = Math.max(-100, Math.min(1100 - view.size, view.x));
    view.y = Math.max(-100, Math.min(1100 - view.size, view.y));
    this.svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.size} ${view.size}`);
  }

  zoom(factor) {
    const view = this.view, size = Math.max(200, Math.min(1000, view.size * factor));
    view.x += (view.size - size) / 2; view.y += (view.size - size) / 2; view.size = size;
    this.drawView();
  }

  reset() { this.view = { x: 0, y: 0, size: 1000 }; this.drawView(); }

  render(session, selectedId, showNames = true, showCorrect = false) {
    this.session = session;
    const graded = session?.status === 'graded';
    const questions = session?.questions || [...this.regions.values()].slice(0, [...this.regions.values()].some(r => r.field === 'attractions') ? 40 : Infinity).map(r => ({ id: r.id }));
    const questionIds = new Set(questions.map(q => q.id));
    for (const path of this.svg.querySelectorAll('path')) {
      const id = path.dataset.regionId;
      path.setAttribute('tabindex', '-1');
      path.setAttribute('role', 'presentation');
      path.removeAttribute('aria-label');
      path.removeAttribute('aria-pressed');
      path.style.fill = graded && questionIds.has(id) ? (session.answers[id] === id ? '#8FD19E' : '#F28B82')
        : id === selectedId ? '#FFE08A' : '#fff';
    }
    this.layer.replaceChildren();
    const occupied = [];
    for (const [index, question] of questions.entries()) {
      const region = this.regions.get(question.id), [x, y] = region.anchor.svg;
      let label;
      const shorten = name => name && name.length > 9 ? name.slice(0, 8) + '…' : name;
      if (!session) label = showNames ? shorten(region.baseName || region.name) : '＋';
      else label = `${index + 1}. ${shorten(graded && showCorrect ? region.name : this.answerNames.get(session.answers[question.id])) || '빈칸'}`;
      const estimatedWidth = [...label].reduce((sum, char) => sum + (/[가-힣]/.test(char) ? 17 : 9), 18);
      const width = !session && !showNames ? 32 : Math.max(84, Math.min(190, estimatedWidth)), height = 32;
      let mx = x, my = y;
      const offsets = [[0, 0], [0, -38], [0, 38], [-65, 0], [65, 0], [0, -76], [0, 76]];
      for (const [dx, dy] of offsets) {
        const candidate = { x: x + dx, y: y + dy };
        if (!occupied.some(b => Math.abs(candidate.x - b.x) < (width + b.width) / 2 + 3
          && Math.abs(candidate.y - b.y) < height + 3)) { mx = candidate.x; my = candidate.y; break; }
      }
      occupied.push({ x: mx, y: my, width });
      const correct = session?.answers[question.id] === question.id;
      const fill = graded ? (correct ? '#8FD19E' : '#F28B82') : selectedId === question.id ? '#FFE08A' : '#fff';
      const chosen = session?.answers[question.id];
      const group = element('g', { 'data-region-id': question.id, class: 'question-marker', role: 'button', tabindex: '0',
        'aria-label': session ? `문제 ${index + 1}${chosen ? ', 선택한 답 ' + this.answerNames.get(chosen) : ', 미입력'}` : showNames ? region.name : '지역 선택',
        'aria-pressed': String(selectedId === question.id) });
      if (mx !== x || my !== y) {
        group.append(element('line', { x1: x, y1: y, x2: mx, y2: my, stroke: '#444', 'stroke-width': 1.2 }),
          element('circle', { cx: x, cy: y, r: 3, fill: '#444' }));
      }
      group.append(element('rect', { x: mx - width / 2, y: my - height / 2, width, height, rx: 5,
        fill, stroke: '#444', 'stroke-width': selectedId === question.id ? 2 : 1 }),
      element('text', { x: mx, y: my, 'text-anchor': 'middle', 'dominant-baseline': 'central',
        style: 'font:600 17px system-ui,sans-serif;stroke:none;fill:#000;pointer-events:none' }, label));
      this.layer.append(group);
    }
  }
}
