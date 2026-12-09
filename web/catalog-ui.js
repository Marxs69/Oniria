/* Oniria — catálogo na interface: junta as traduções do idioma escolhido (I18N_CAT em web/lang/<código>.js)
   ao catálogo-fonte (web/catalog.js, português e inglês) e monta as listas, as dicas e a comparação de tags. */
'use strict';
(() => { const tc = I18N_CAT[LANG]; if (!tc) return;                // tradução: chave = texto em inglês
  CATALOG.groups.forEach(g => { if ((tc.groups || {})[g.name.en]) g.name[LANG] = tc.groups[g.name.en];
    g.tags.forEach(x => { const v = (tc.tags || {})[x.t.en]; if (v) { x.t[LANG] = v[0]; if (v[1]) x.h[LANG] = v[1]; } }); });
  CATALOG.cats.forEach(c => { const v = (tc.categories || {})[c.t.en]; if (v) { c.t[LANG] = v[0]; if (v[1]) c.h[LANG] = v[1]; } });
})();
/* catálogo (web/catalog.js): o texto no idioma da interface; a tag salva é esse texto.
   tagKeys compara sem acento, sem "(a)" e sem a/o no fim, para "tímida", "tímido" e "tímido(a)" serem a mesma tag (também entre idiomas). */
const tr = o => (o && (o[LANG] || o.en || o.pt)) || '';
const tagKeys = s => String(s || '').toLowerCase().split('/').map(x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\((a|ona)\)/g, '').trim().replace(/[ao]$/, '')).filter(Boolean);
const CAT_INDEX = (() => { const m = new Map(); const add = (it, g) => Object.values(it.t).forEach(l => tagKeys(l).forEach(k => { if (!m.has(k)) m.set(k, { it, g }); }));
  CATALOG.groups.forEach(g => g.tags.forEach(x => add(x, g))); CATALOG.cats.forEach(c => add(c, null)); return m; })();   // tags primeiro: "yandere" é tag e categoria
const catItem = s => { for (const k of tagKeys(s)) { const r = CAT_INDEX.get(k); if (r) return r; } return null; };
const CATS = CATALOG.cats.map(c => tr(c.t));
const catHint = s => { const c = CATALOG.cats.find(x => Object.values(x.t).some(l => sameTag(l, s))); return c ? tr(c.h) : tagHint(s); };
const TAGS = Object.fromEntries(CATALOG.groups.map(g => [tr(g.name), g.tags.map(x => tr(x.t))]));
const tagHint = s => { const r = catItem(s); return r ? tr(r.it.h) : ''; };
const tagBehaves = s => { const r = catItem(s); return !!(r && r.g && r.g.behave); };
const tagLabel = s => { const r = catItem(s); return r ? tr(r.it.t) : s; };   // a tag salva, mostrada no idioma da interface
const catLabel = s => { const c = CATALOG.cats.find(x => Object.values(x.t).some(l => sameTag(l, s))); return c ? tr(c.t) : tagLabel(s); };
const sameTag = (a, b) => { const A = new Set(tagKeys(a)); return tagKeys(b).some(k => A.has(k)); };
