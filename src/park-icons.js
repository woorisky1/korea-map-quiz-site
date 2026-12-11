// Original reusable vector drawings; reference screenshots supply visual direction only.
export function parkIcon(kind) {
 const content=kind==='sea'
  ? '<path d="M7 23c5-1 5-7 9-7 2 0 4 2 3 4 5-2 8 1 9 4v4H7Z" fill="#159CE3"/><path d="M10 24c2-5 5-9 8-7-4 0-4 5-1 6" fill="white"/>'
  :kind==='culture'
  ? '<path d="m8 15 10-6 10 6-2 2H10Z" fill="#8056C8"/><path d="M11 18h3v9h-3zm6 0h3v9h-3zm6 0h3v9h-3zM9 28h19v2H9Z" fill="#8056C8"/>'
  :'<path d="M7 27V17l8-7 6 5 7 3v9Z" fill="#24A36A"/><path d="m12 27 1-12 4-4 4 6 2 10Z" fill="#AC783F"/><path d="m13 15 4-4 4 6-4-2Z" fill="#F2CA8D"/>';
 return `<svg viewBox="0 0 36 36" aria-hidden="true" focusable="false"><circle cx="18" cy="18" r="17" class="park-icon-bg"/>${content.replace(/fill="([^"]+)"/g,'style="fill:$1;stroke:none"')}</svg>`;
}
