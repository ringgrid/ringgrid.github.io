// Placeholder for Phase 2 boards. Shows the planned puzzle schema from the mode's data file.
import { h } from '../core/dom.js';

export default {
  id: 'stub',
  mount(el, ctx) {
    const preview = ctx.pf && ctx.pf.schemaPreview;
    el.replaceChildren(
      h('div', { class: 'stub' },
        h('h3', null, '🚧 Coming next'),
        h('p', null, ctx.mode.blurb),
        h('p', { class: 'muted' }, 'This board is registered and its data file is ready. Drop in js/games/' + ctx.mode.id + '.js to make it playable.'),
        preview ? h('pre', { class: 'code' }, JSON.stringify(preview, null, 2)) : null),
    );
  },
};
