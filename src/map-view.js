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
    this.svg.querySelector('#map-labels')?.remove();
    this.svg.querySelectorAll('path title').forEach(title => title.remove());
    this.layer = element('g', { id: 'question-markers' });
    this.references = element('g', { id: 'map-reference-labels' });
    this.svg.append(this.references);
    this.svg.append(this.layer);
    container.replaceChildren(this.svg);
    this.view = { x: 0, y: 0, size: 1000 };
    this.session = null;
    this.minSize = 60;
    const wheelTarget = container.closest('.park-canvas') || container;
    this.listen(wheelTarget, 'wheel', event => {
      if(event.ctrlKey || event.target.closest('.park-choices,.park-side-tools,.beach-help,.study-help,dialog,select,input,textarea'))return;
      if(!event.deltaY)return;event.preventDefault();
      const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?wheelTarget.clientHeight:1);
      this.wheelDelta=(this.wheelDelta||0)+delta;this.wheelPoint=[event.clientX,event.clientY];
      if(this.wheelFrame)return;this.wheelFrame=requestAnimationFrame(()=>{this.wheelFrame=null;const factor=Math.exp(Math.max(-150,Math.min(150,this.wheelDelta))*.0015);this.wheelDelta=0;this.zoomAt(factor,...this.wheelPoint);});
    }, {passive:false});
    let drag = null, suppressClick = false;
    const select = event => {
      const id = event.target.closest('[data-region-id]')?.dataset.regionId;
      if (id && this.regions.has(id) && (!this.session || this.session.questions.some(q => q.id === id))) onSelect(id,event);
    };
    this.listen(this.svg, 'click', event => { if (!suppressClick) select(event); });
    this.listen(this.svg, 'keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(event); }
    });
    const dragTarget=container.closest('.park-canvas')||container;
    this.listen(dragTarget,'click',event=>{if(suppressClick&&event.detail>0){event.preventDefault();event.stopImmediatePropagation();}},true);
    this.listen(dragTarget, 'pointerdown', event => {
      suppressClick=false;
      if(event.target.closest('.park-choices,.park-side-tools,.game-help'))return;
      if (!event.isPrimary || event.button !== 0) return;
      suppressClick = false;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: this.view.x,
        startY: this.view.y, inverse: this.svg.getScreenCTM()?.inverse(), moved: false };
    });
    this.listen(dragTarget, 'pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      if (!drag.moved) dragTarget.setPointerCapture(event.pointerId);
      drag.moved = suppressClick = true;
      if(!drag.inverse)return;
      const a=new DOMPoint(drag.x,drag.y).matrixTransform(drag.inverse),b=new DOMPoint(event.clientX,event.clientY).matrixTransform(drag.inverse);
      this.view.x = drag.startX - (b.x-a.x); this.view.y = drag.startY - (b.y-a.y);
      this.drawView();
    });
    const finish = () => { drag = null; };
    this.listen(dragTarget, 'pointerup', finish);
    this.listen(dragTarget, 'pointercancel', finish);
    this.drawView();
  }

  listen(node, event, listener, options) {
    node.addEventListener(event, listener, options); this.listeners.push(() => node.removeEventListener(event, listener, options));
  }
  destroy() { if(this.wheelFrame)cancelAnimationFrame(this.wheelFrame);this.listeners.forEach(remove => remove()); this.resizeObserver?.disconnect(); }

  drawView() {
    const view = this.view;
    view.x = Math.max(-100, Math.min(1100 - view.size, view.x));
    view.y = Math.max(-100, Math.min(1100 - view.size, view.y));
    this.svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.size} ${view.size}`);
    this.resizeDots();
    this.onViewChange?.();
  }

  resizeDots() {
    const matrix=this.svg.getScreenCTM(),scale=matrix&&Math.hypot(matrix.a,matrix.b);if(!scale)return;
    for(const dot of this.svg.querySelectorAll('.seat-dot,.resource-dot'))dot.setAttribute('r',3/scale);
    if(this.svg.classList.contains('common-map'))for(const label of this.svg.querySelectorAll('#question-markers text')){label.style.fontSize=12/scale+'px';label.style.strokeWidth=3/scale+'px';}
  }

  zoomAt(factor,clientX,clientY) {
    const matrix=this.svg.getScreenCTM();if(!matrix)return;const point=new DOMPoint(clientX,clientY).matrixTransform(matrix.inverse()),v=this.view,size=Math.max(this.minSize,Math.min(1000,v.size*factor)),u=(point.x-v.x)/v.size,w=(point.y-v.y)/v.size;
    v.x=point.x-u*size;v.y=point.y-w*size;v.size=size;this.drawView();
  }

  zoom(factor) {
    const view = this.view, size = Math.max(this.minSize, Math.min(1000, view.size * factor));
    view.x += (view.size - size) / 2; view.y += (view.size - size) / 2; view.size = size;
    this.drawView();
  }

  reset() { this.view = { x: 0, y: 0, size: 1000 }; this.drawView(); }

  render(session, selectedId, showNames = true, showCorrect = false) {
    this.session = session;
    const graded = session?.status === 'graded';
    const visible = [...this.regions.values()];
    const questions = session?.questions || visible.filter(r => r.field === 'administration').concat(visible.filter(r => r.field !== 'administration').slice(0,40)).map(r => ({ id: r.id }));
    const questionIds = new Set(questions.map(q => q.id));
    const contextual = session ? visible.filter(r => r.field === 'administration' && !questionIds.has(r.id)).map(r => ({id:r.id})) : [];
    for (const path of this.svg.querySelectorAll('path[data-region-id]')) {
      const id = path.dataset.regionId;
      path.setAttribute('tabindex', '-1');
      path.setAttribute('role', 'presentation');
      path.removeAttribute('aria-label');
      path.removeAttribute('aria-pressed');
      if ((!session || questionIds.has(id)) && this.regions.has(id)) {
        path.setAttribute('role','button'); path.setAttribute('tabindex','0');
        path.setAttribute('aria-label', session ? '문제 지역 선택' : '지역 선택');
      }
      const correct=session?.answers[id]===id,wrong=session?.mistakes?.[id]>0&&!correct;
      path.style.fill = !graded&&correct?'#B9E8C5':!graded&&wrong?'#FFB6AE':graded && questionIds.has(id) ? (session.answers[id] === id ? '#B9E8C5' : '#FFB6AE')
        : id === selectedId ? '#FFE08A' : this.container.id==='game-map'?'#F2F7E9':'#fff';
    }
    this.layer.replaceChildren();
    this.references.replaceChildren();
    const occupied = [];
    for (const [index, question] of [...questions, ...contextual].entries()) {
      const region = this.regions.get(question.id), [x, y] = region.anchor.svg;
      const reference = !questionIds.has(question.id) || (!session && this.referenceIds?.has(question.id));
      let label;
      const shorten = name => name && name.length > 12 ? name.slice(0, 8) + '…' + (/\d$/.test(name) ? name.at(-1) : '') : name;
      if (reference) label = shorten(region.baseName || region.name);
      else if (!session) label = showNames ? shorten(region.baseName || region.name) : '';
      else label = shorten(graded && showCorrect ? region.baseName || region.name : this.answerNames.get(session.answers[question.id])) || '';
      if(session&&questionIds.has(question.id)){if(session.answers[question.id]===question.id)label='✓ '+label;else if(session.mistakes?.[question.id]>0)label='!';}
      const estimatedWidth = [...label].reduce((sum, char) => sum + (/[가-힣]/.test(char) ? 17 : 9), 8);
      const width = label === '?' ? 24 : Math.min(170,estimatedWidth), height = label === '?' ? 24 : 26;
      let mx = x, my = y;
      const offsets = [[0, 0]];
      for (let step=1;step<=8;step++) offsets.push([0,-28*step],[0,28*step],[-45*step,0],[45*step,0],[-45*step,-28*step],[45*step,28*step]);
      for (const [dx, dy] of offsets) {
        const candidate = { x: x + dx, y: y + dy };
        if (!occupied.some(b => Math.abs(candidate.x - b.x) < (width + b.width) / 2 + 3
          && Math.abs(candidate.y - b.y) < height + 3)) { mx = candidate.x; my = candidate.y; break; }
      }
      occupied.push({ x: mx, y: my, width });
      const correct = session?.answers[question.id] === question.id;
      const fill = graded ? (correct ? '#B9E8C5' : '#FFB6AE') : selectedId === question.id ? '#FFE08A' : '#fff';
      const chosen = session?.answers[question.id];
      const group = element('g', { 'data-region-id': question.id, class: reference ? 'reference-marker' : 'question-marker', role: reference ? 'img' : 'button', tabindex: reference ? '-1' : '0',
        'aria-label': session ? `문제 ${index + 1}${chosen ? ', 선택한 답 ' + this.answerNames.get(chosen) : ', 미입력'}` : showNames ? region.name : '지역 선택',
        'aria-pressed': String(selectedId === question.id) });
      if (label && region.field !== 'administration' && Math.hypot(mx-x,my-y)>15) group.append(element('line',{x1:x,y1:y,x2:mx,y2:my,stroke:'#999','stroke-width':.7,'pointer-events':'none'}));
      if (region.seat || region.field !== 'administration') {
        const point = region.seat?.svg || region.anchor.svg;
        group.append(element('circle', { cx:point[0], cy:point[1], r:3, fill:correct?'#198754':session?.mistakes?.[question.id]>0?'#D94C4C':'#3498DB', stroke:'none', class:region.seat ? 'seat-dot' : 'resource-dot' }));
      }
      if (label) group.append(element('text', { x: mx, y: my, 'text-anchor': 'middle', 'dominant-baseline': 'central',
        style: `font:600 ${label === '?' ? 23 : 17}px system-ui,sans-serif;stroke:#fff;stroke-width:3px;paint-order:stroke;fill:${reference ? '#555' : '#000'};pointer-events:none` }, label));
      if (group.childElementCount) (reference ? this.references : this.layer).append(group);
    }
    this.resizeDots();
    if (!this.resizeObserver) { this.resizeObserver = new ResizeObserver(() => this.resizeDots()); this.resizeObserver.observe(this.svg); }
  }
}
