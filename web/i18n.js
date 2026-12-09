/* Oniria — idiomas da interface. O texto-fonte é o português; web/lang/<código>.js traduz (I18N.en, I18N.es…).
   t('texto {0}', x) troca {0}, {1}… Idioma inicial: inglês (ou o escolhido no seletor do topo). */
'use strict';
const LANGS = { en: 'English', pt: 'Português', es: 'Español', fr: 'Français', de: 'Deutsch', ru: 'Русский', ja: '日本語', ko: '한국어', zh: '中文' };
const LOCALES = { en: 'en-US', pt: 'pt-BR', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', ru: 'ru-RU', ja: 'ja-JP', ko: 'ko-KR', zh: 'zh-CN' };
const LANG = (() => { const ok = l => (l && LANGS[l]) ? l : ''; const u = ok(new URLSearchParams(location.search).get('lang'));
  if (u) { try { localStorage.setItem('oniria-lang', u); } catch {} return u; }
  try { const v = ok(localStorage.getItem('oniria-lang')); if (v) return v; } catch {} return 'en'; })();
const I18N = {};
const I18N_CAT = {};   // categorias e tags traduzidas (web/lang/<código>.js)
if (LANG !== 'pt' && LANG !== 'en') document.write(`<script src="/web/lang/${LANG}.js"><\/script>`);   // o inglês já vem carregado (é a reserva)
function t(s, ...a) { let r = LANG === 'pt' ? s : ((I18N[LANG] || {})[s] ?? (I18N.en || {})[s] ?? s); a.forEach((v, i) => { r = r.split('{' + i + '}').join(v); }); return r; }
