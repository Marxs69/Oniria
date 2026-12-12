/* Oniria — página única: explorar, sala de conversa e criador de bot. */
'use strict';
const $ = s => document.querySelector(s);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const api = async (path, opt = {}) => {
  const r = await fetch(path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, opt, opt.body && typeof opt.body !== 'string' && !(opt.body instanceof Blob) && !(opt.body instanceof ArrayBuffer) ? { body: JSON.stringify(opt.body) } : {}));
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j;
};
/* data relativa no idioma da interface ("há 2 dias", "2 days ago") */
function ago(d) {
  const s = (d - Date.now()) / 1000, rt = new Intl.RelativeTimeFormat(LOCALES[LANG], { numeric: 'auto' });
  for (const [u, n] of [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(s) >= n) return rt.format(Math.round(s / n), u);
  return rt.format(0, 'minute');
}
/* confirmação no estilo do app: ask('Texto?', 'Botão') → Promise<bool> */
function ask(msg, okTxt, danger) {
  return new Promise(res => {
    const bg = el('div', 'modal-bg'), m = el('div', 'modal ask'); bg.append(m); document.body.append(bg);
    m.append(el('p', '', msg));
    const row = el('div', 'row'), no = el('button', 'btn ghost', t('Cancelar')), ok = el('button', 'btn' + (danger ? ' red' : ''), okTxt || 'OK');
    const done = v => { bg.remove(); document.removeEventListener('keydown', key); res(v); };
    const key = e => { if (e.key === 'Escape') done(false); if (e.key === 'Enter') done(true); };
    no.onclick = () => done(false); ok.onclick = () => done(true); bg.onclick = e => { if (e.target === bg) done(false); };
    document.addEventListener('keydown', key); row.append(no, ok); m.append(row); ok.focus();
  });
}
let toastT = 0;
/* aviso: sempre por cima de tudo e perto de onde a pessoa está olhando (logo abaixo da janela aberta, ou perto do último clique) */
let lastTap = null; document.addEventListener('pointerdown', e => { lastTap = { x: e.clientX, y: e.clientY, at: Date.now() }; }, true);
const toast = (m, ms = 3000) => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT);
  ms = Math.max(ms, 2200 + String(m).length * 45);                                   // texto longo fica mais tempo
  const md = [...document.querySelectorAll('.modal-bg .modal')].pop(), W = innerWidth, H = innerHeight, r = t.getBoundingClientRect();
  let x = W / 2, y = H - r.height - 90;
  if (md) { const b = md.getBoundingClientRect(); x = b.left + b.width / 2; y = b.bottom + 12 + r.height < H ? b.bottom + 12 : b.top - r.height - 12; }
  else if (lastTap && Date.now() - lastTap.at < 5000) { x = lastTap.x; y = lastTap.y - r.height - 18; if (y < 64) y = lastTap.y + 22; }
  x = Math.max(r.width / 2 + 10, Math.min(W - r.width / 2 - 10, x)); y = Math.max(10, Math.min(H - r.height - 10, y));
  t.style.left = x + 'px'; t.style.top = y + 'px'; t.classList.remove('pop'); void t.offsetWidth; t.classList.add('pop');
  toastT = setTimeout(() => t.hidden = true, ms); };
const imgUrl = n => n ? '/img/' + encodeURIComponent(n) : '';
/* rótulo de botão: '+ …' vira a estrela do Oniria e '✨ …' (gerar automático) vira o ícone do app antes do texto */
const ICON = () => { const i = el('span', 'ico'); i.innerHTML = STAR_SVG; return i; };   // estrela roxa do app, sem fundo
const lbl = (b, txt) => { const s = String(txt), m = s.match(/^(\+|✨)\s*/); b.textContent = ''; if (m && m[1] === '✨') { b.append(ICON(), s.slice(m[0].length)); return b; } if (m) { const i = el('span', 'ist'); i.innerHTML = STAR_SVG; b.append(i, s.slice(m[0].length)); } else b.textContent = s; return b; };
const face = (e, b) => { if (b && b.image) { e.style.backgroundImage = `url("${imgUrl(b.image)}")`; e.textContent = ''; } else { e.style.backgroundImage = ''; e.textContent = (b && b.name || '?').slice(0, 1).toUpperCase(); } };
const MODS = [['monologue', t('Monólogo interior'), t('pensamentos escondidos antes de cada resposta')], ['secret', t('Segredo oculto'), t('segredos com nível de acesso, liberados aos poucos')],
  ['style', t('Estilo de resposta'), t('tamanho, pessoa e formato fixos')], ['affinity', t('Afinidade / relacionamento'), t('medidor que sobe e desce com suas atitudes')],
  ['expr', t('Expressões'), t('o personagem escolhe uma imagem de expressão a cada resposta')], ['status', t('Painel de status'), t('variáveis de jogo (dia, vida, dinheiro…) que o personagem atualiza')],
  ['choices', t('Escolhas clicáveis'), t('opções numeradas no fim viram botões')], ['dice', t('Dados'), t('rolagens reais com /d20, /2d6+3 ou o botão 🎲')]];
const STAGES = [[-100, 'hostil'], [-40, 'distante'], [-10, 'neutro'], [20, 'próximo'], [50, 'íntimo'], [80, 'devoto']];
const stageOf = a => STAGES.reduce((n, [lo, s]) => a >= lo ? s : n, 'hostil');
const S = { bots: [], cat: '', tags: [], xtags: [], q: '', status: {}, chat: null, bot: null, busy: null, folders: [], folder: '', drag: null };

/* texto do bot: *ações* em itálico e "falas" destacadas, sem HTML do modelo */
function rich(text) {
  const frag = document.createDocumentFragment();
  const re = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|"[^"\n]+"|“[^”\n]+”)/g; let i = 0, m;   // **negrito**, *ação*, "fala"
  while ((m = re.exec(text))) { if (m.index > i) frag.append(text.slice(i, m.index)); const t = m[0];
    frag.append(t.startsWith('**') ? el('strong', '', t.slice(2, -2)) : t[0] === '*' ? el('em', '', t.slice(1, -1)) : el('q', '', t.slice(1, -1))); i = m.index + t.length; }
  if (i < text.length) frag.append(text.slice(i)); return frag;
}

/* ---------- status ---------- */
async function status() {
  try { S.status = await api('/api/status'); } catch { S.status = {}; }
  const st = S.status, s = $('#status');
  s.innerHTML = '';
  const mb = el('button', 'mbtn'); mb.title = (st.model ? st.model.replace(/\.gguf$/, '') + ' · ' : '') + t('Trocar o modelo');
  mb.append(el('b', st.llm ? 'good' : st.loading ? 'gold' : 'bad', st.llm || st.loading ? '●' : '○'), ' ', el('span', '', st.model ? st.model.replace(/\.gguf$/, '').replace(/[-.](Q\d|IQ\d).*$/i, '') : t('escolher modelo')), el('span', 'dim', ' ▾'));
  mb.onclick = e => { e.stopPropagation(); modelMenu(mb, 'model'); };
  const eb = el('button', 'mbtn'); eb.title = t('Memória longa');   // um botão por status, cada um com o seu menu
  eb.append(el('b', st.emb ? 'good' : 'dim', st.emb ? '●' : '○'), ' ', el('span', '', t('memória')), el('span', 'dim', ' ▾'));
  eb.onclick = e => { e.stopPropagation(); modelMenu(eb, 'emb'); };
  const ib = el('button', 'mbtn' + (st.nsfw ? ' nsfw' : '')); ib.title = st.nsfw ? t('Imagens (NSFW ligado)') : t('Imagens');
  ib.append(el('b', st.comfy ? 'good' : 'dim', st.comfy ? '●' : '○'), ' ', el('span', '', t('imagens')), el('span', 'dim', ' ▾'));
  ib.onclick = e => { e.stopPropagation(); modelMenu(ib, 'img'); };
  s.append(mb, eb, ib);
}
/* menu flutuante sempre dentro da tela: abaixo do botão (ou acima, se couber melhor), sem sair pelos lados; rola por dentro se for alto */
function placeMenu(m, anchor, at) {
  const r = at ? { left: at.x, right: at.x, top: at.y, bottom: at.y } : anchor.getBoundingClientRect(), pad = 8;
  Object.assign(m.style, { left: '', right: '', top: '', bottom: '', maxHeight: '' });
  const w = Math.min(m.offsetWidth, innerWidth - 2 * pad);
  m.style.maxWidth = (innerWidth - 2 * pad) + 'px';
  m.style.left = Math.max(pad, Math.min(r.left, innerWidth - w - pad)) + 'px';
  const below = innerHeight - r.bottom - 6 - pad, above = r.top - 6 - pad, h = m.scrollHeight;
  if (h <= below || below >= above) { m.style.top = (r.bottom + 6) + 'px'; m.style.maxHeight = below + 'px'; }
  else { m.style.bottom = (innerHeight - r.top + 6) + 'px'; m.style.maxHeight = above + 'px'; }
}
addEventListener('resize', () => document.querySelectorAll('.mmenu').forEach(x => x.remove()));
/* menus dos botões de status (modelo, memória, imagens): um bloco por modelo (qualidades, defeitos, exemplo) e '+' para escolher arquivo */
function infoBlock(name, inf, on, fn, meta, warn, sample) {
  const it = el('button', 'mi blk' + (on ? ' on' : '')), hd = el('div', 'bh');
  hd.append(el('span', 'ck', on ? '✓' : ''), el('b', 'nm', (inf && inf.name) || name)); if (meta) hd.append(el('span', 'bm', meta));
  if (warn) { hd.append(el('span', 'wr', '⚠')); it.title = warn; } it.append(hd);
  if (inf && inf.desc) it.append(el('div', 'bd', inf.desc));
  if (inf && inf.good) it.append(el('div', 'bgood', '+ ' + inf.good));
  if (inf && inf.bad) it.append(el('div', 'bbad', '− ' + inf.bad));
  if (inf && inf.ex) it.append(el('div', 'bx', inf.ex));
  if (sample) { const im = el('img', 'bsmp'); im.src = '/sample/' + encodeURIComponent(sample); im.alt = ''; it.append(im); }
  if (inf && inf.name && inf.name !== name) it.append(el('div', 'bf', name));
  it.onclick = fn; return it;
}
async function modelMenu(anchor, sec = 'model') {
  const old = $('#mmenu'); if (old) { old.remove(); if (old.dataset.sec === sec) return; }
  const m = el('div', 'mmenu wide'); m.id = 'mmenu'; m.dataset.sec = sec; document.body.append(m);
  m.append(el('div', 'dim', t('Carregando…'))); placeMenu(m, anchor);
  const L = await api('/api/models'); m.innerHTML = '';
  const item = (txt, on, fn, warn) => { const it = el('button', 'mi' + (on ? ' on' : '')); it.append(el('span', 'ck', on ? '✓' : ''), el('span', 'nm', txt)); if (warn) { it.append(el('span', 'wr', '⚠')); it.title = warn; } it.onclick = fn; m.append(it); return it; };
  const plus = (txt, fn) => { const it = el('button', 'mi plus'); const ck = el('span', 'ck'); ck.innerHTML = STAR_SVG; it.append(ck, el('span', 'nm', txt)); it.onclick = fn; m.append(it); };
  const close = () => m.remove();
  const meta = x => { const i = x.info || {}, p = []; if (x.gb) p.push(x.gb + ' GB'); if (i.speed) p.push('~' + i.speed + ' tok/s'); if (i.uncensored === true) p.push(t('sem filtro')); if (i.uncensored === false) p.push(t('com filtro')); return p.join(' · '); };
  if (sec === 'model') {
    m.append(el('div', 'mh', t('Modelo')));
    L.models.filter(x => x.kind === 'model').forEach(x => m.append(infoBlock(x.name.replace(/\.gguf$/, ''), x.info, x.cur, async () => { close(); if (x.cur && S.status.llm) return; const nm = x.name.replace(/\.gguf$/, '');
      if (S.status.llm && !(await ask(t('Trocar o modelo para {0}? A conversa pausa enquanto ele carrega.', nm), t('Trocar')))) return;
      await api('/api/model', { method: 'POST', body: { model: x.outside ? x.path : x.name } }); bootScreen(); },
      meta(x), x.outside ? (x.missing ? t('Arquivo não encontrado: ') : t('Fora da pasta de modelos: ')) + x.path : '')));
    plus(t('Escolher arquivo .gguf…'), () => { close(); pickFile('model'); });
  }
  if (sec === 'emb') {
    m.append(el('div', 'mh', t('Memória longa')));
    const embs = L.models.filter(x => x.kind === 'emb');
    embs.forEach(x => m.append(infoBlock(x.name.replace(/\.gguf$/, ''), x.info, x.cur, async () => { close(); await api('/api/model', { method: 'POST', body: { kind: 'emb', model: x.outside ? x.path : x.name } }); setTimeout(status, 1500); }, meta(x), x.outside ? t('Fora da pasta de modelos: ') + x.path : '')));
    item(t('Desligada'), !embs.some(x => x.cur), async () => { close(); await api('/api/model', { method: 'POST', body: { kind: 'emb', model: '' } }); setTimeout(status, 800); });
    plus(t('Escolher arquivo de embeddings…'), () => { close(); pickFile('emb'); });
  }
  if (sec === 'img') {
    m.append(el('div', 'mh', t('Imagens')));
    const sw = el('label', 'chk nsfw'), cb = el('input'); cb.type = 'checkbox'; cb.checked = !!L.nsfw;
    cb.onchange = async () => { await api('/api/config', { method: 'POST', body: { img_nsfw: cb.checked } }); toast(cb.checked ? t('Imagens NSFW liberadas') : t('Imagens NSFW bloqueadas')); status(); };
    sw.append(cb, el('span', '', t('Permitir imagens NSFW'))); sw.onclick = e => e.stopPropagation(); m.append(sw);
    const setBe = async (backend, extra) => { close(); try { await api('/api/imgbackend', { method: 'POST', body: Object.assign({ backend }, extra || {}) }); toast(t('Pronto')); } catch (e) { toast(e.message, 9000); } status(); };
    item(t('Nenhum (só enviar imagens)'), !L.img_backend, () => setBe(''));
    item('ComfyUI', L.img_backend === 'comfy', () => L.comfy_dir ? setBe('comfy') : (close(), pickFile('comfy_dir')));
    if (L.img_backend === 'comfy') {
      if (L.comfy_dir) { const d = el('div', 'mp', L.comfy_dir); d.title = L.comfy_dir; m.append(d);
        L.ckpts.forEach(c => m.append(infoBlock(c.replace(/\.(safetensors|ckpt)$/, ''), L.ckpt_info[c], c === L.ckpt || (!L.ckpt && c === L.ckpts[0]), async () => { close(); await api('/api/ckpt', { method: 'POST', body: { name: c } }); toast(t('Modelo de imagem: ') + c); }, '', '', L.samples[c])));
        if (!L.ckpts.length) m.append(el('div', 'mp', t('Nenhum modelo em models/checkpoints'))); }
      plus(L.comfy_dir ? t('Trocar pasta do ComfyUI…') : t('Escolher pasta do ComfyUI…'), () => { close(); pickFile('comfy_dir'); });
      if (L.comfy_dir) plus(t('Adicionar modelo de imagem (.safetensors)…'), () => { close(); pickFile('ckpt'); });
    }
  }
  if (sec !== 'img') m.append(el('div', 'mf', t('Pasta de modelos: ') + L.dir));
  placeMenu(m, anchor);
  setTimeout(() => document.addEventListener('click', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('click', off); } }), 0);
}

/* seletor de arquivos (lado do servidor: o navegador não passa caminhos). Começa em Downloads. */
const PICK = { model: ['.gguf', t('Escolher modelo (.gguf)')], emb: ['.gguf', t('Escolher modelo de embeddings (.gguf)')], ckpt: ['.safetensors,.ckpt', t('Escolher modelo de imagem')], comfy_dir: ['', t('Escolher a pasta do ComfyUI (a que tem main.py)')] };
async function pickFile(kind, start) {
  const [ext, title] = PICK[kind], folderMode = kind === 'comfy_dir';
  const bg = el('div', 'modal-bg'), m = el('div', 'modal picker'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  const go = async dir => {
    const L = await api('/api/files?ext=' + encodeURIComponent(folderMode ? '__none__' : ext) + '&dir=' + encodeURIComponent(dir || ''));
    m.innerHTML = ''; m.append(el('h2', '', title));
    const sc = el('div', 'pk-sc'); L.shortcuts.forEach(x => { const b = el('button', 'btn ghost sm', t(x.name)); b.onclick = () => go(x.path); sc.append(b); }); m.append(sc);
    const path = el('div', 'pk-path', L.dir); m.append(path);
    const list = el('div', 'pk-list');
    if (L.parent) { const up = el('button', 'pk-it dir', '⬑  ..'); up.onclick = () => go(L.parent); list.append(up); }
    L.dirs.forEach(d => { const b = el('button', 'pk-it dir', '📁  ' + d); b.onclick = () => go(L.dir + L.sep + d); list.append(b); });
    if (!folderMode) L.files.forEach(f => { const b = el('button', 'pk-it file'); b.append(el('span', '', '📄  ' + f.name), el('span', 'dim', (f.size / 1e9).toFixed(2) + ' GB')); b.onclick = () => { bg.remove(); chosen(kind, L.dir + L.sep + f.name); }; list.append(b); });
    if (!L.dirs.length && !L.files.length) list.append(el('div', 'dim', folderMode ? 'Sem subpastas.' : t('Nenhum arquivo {0} aqui.', ext)));
    m.append(list);
    const row = el('div', 'row'), no = el('button', 'btn ghost', t('Cancelar')); no.onclick = () => bg.remove(); row.append(no);
    if (folderMode) { const ok = el('button', 'btn', t('Usar esta pasta')); ok.onclick = async () => { try { await api('/api/use', { method: 'POST', body: { kind, path: L.dir } }); bg.remove(); toast('ComfyUI configurado'); status(); } catch (e) { toast(e.message, 5000); } }; row.append(ok); }
    m.append(row);
  };
  go(start || '');
}
async function chosen(kind, path) {
  const L = await api('/api/models'), folder = kind === 'ckpt' ? L.comfy_dir + '/models/checkpoints' : L.dir;
  const inside = path.replace(/\\/g, '/').startsWith(folder.replace(/\\/g, '/') + '/');
  const send = async move => { try { await api('/api/use', { method: 'POST', body: { kind, path, move } }); if (kind === 'model') bootScreen(); else { toast(t('Pronto')); setTimeout(status, 1500); } } catch (e) { toast(e.message, 6000); } };
  if (inside) return send(false);
  const bg = el('div', 'modal-bg'), m = el('div', 'modal'); bg.append(m); document.body.append(bg);
  m.append(el('h2', '', t('⚠ Fora da pasta esperada')));
  m.append(el('p', '', t('Este arquivo não está em {0}.', folder)));
  m.append(el('p', 'dim', kind === 'ckpt' ? t('O ComfyUI só enxerga modelos de imagem dentro da pasta models/checkpoints dele, então ele precisa ser movido para lá.')
    : t('Dá para usar de onde está, mas se o arquivo for movido, renomeado ou apagado (ex.: limpando os Downloads), o Oniria não acha mais e o modelo não carrega. Mover para a pasta de modelos evita isso.')));
  const row = el('div', 'row'), no = el('button', 'btn ghost', t('Cancelar')), mv = el('button', 'btn', t('Mover para a pasta'));
  no.onclick = () => bg.remove(); mv.onclick = () => { bg.remove(); send(true); }; row.append(no);
  if (kind !== 'ckpt') { const here = el('button', 'btn ghost', t('Usar daqui mesmo')); here.onclick = () => { bg.remove(); send(false); }; row.append(here); }
  row.append(mv); m.append(row);
}
setInterval(status, 10000);

/* ---------- rotas ---------- */
async function route() {
  const h = location.hash.slice(1) || '/', [, a, b, c] = h.split('/');
  try {
    document.body.classList.toggle('home', !['criar', 'criar-grupo', 'bot', 'chat'].includes(a));   // a barra de busca/criar só aparece na tela de cards
    $('#view').oncontextmenu = null;                                                                   // o menu do "ar" é só da tela de cards
    if (a === 'criar') return creator(b || null);
    if (a === 'criar-grupo') return creator(null, true);
    if (a === 'bot') return room(b, null);
    if (a === 'chat') return room(null, b, c != null ? +c : null);
    return explore();
  } catch (e) { toast(e.message); }
}
window.addEventListener('hashchange', route);
/* voltar ao topo: botão redondo e discreto na lista de personagens (e pastas) e no criador; tamanho ~10% da altura de um card */
{ const up = el('button', 'totop'); up.title = t('Voltar ao topo'); up.innerHTML = '<svg viewBox="0 0 24 24" width="55%" height="55%" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  document.body.append(up); const v = $('#view');
  up.onclick = () => v.scrollTo({ top: 0, behavior: 'smooth' });
  let sized = false;                                                // o tamanho (lê a altura de um card) só é medido quando o botão aparece
  const upd = () => { const on = (document.body.classList.contains('home') || !!v.querySelector('.creator')) && v.scrollTop > 300;
    if (on && !sized) { const c = v.querySelector('.card'); if (c) up.style.setProperty('--s', Math.max(34, Math.min(56, c.offsetHeight * 0.1)) + 'px'); sized = true; }
    up.classList.toggle('on', on); };
  v.addEventListener('scroll', upd, { passive: true }); window.addEventListener('hashchange', () => { sized = false; setTimeout(upd, 50); }); window.addEventListener('resize', () => { sized = false; }); }
/* atalhos da conversa: ↑ (caixa vazia) edita a última mensagem sua, Ctrl+R refaz a resposta, Esc para a geração */
document.addEventListener('keydown', e => {
  const box = $('#msgs'); if (!box || !S.chat || document.querySelector('.modal-bg')) return;
  if (e.key === 'Escape' && S.busy) { e.preventDefault(); S.busy.abort(); return; }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'r') {
    e.preventDefault(); if (!S.busy && (S.chat.msgs.at(-1) || {}).role === 'bot') act('regen', {}); return; }
  if (e.key === 'ArrowUp' && e.target.id === 'input' && !e.target.value && !S.busy) {
    const ms = S.chat.msgs; let i = ms.map(m => m.role).lastIndexOf('user'); if (i < 0) i = ms.length - 1;
    const tx = box.children[i] && box.children[i].querySelector('.txt'); if (!tx) return;
    e.preventDefault(); editMsg(i, tx); }
});
$('#b-new').onclick = () => newFromTemplate();
$('#b-off').onclick = async () => { if (!(await ask(t('Desligar o Oniria e liberar a placa?'), t('Desligar'), true))) return;
  try { await api('/api/shutdown', { method: 'POST' }); } catch {}
  if (document.body.classList.contains('app')) { location.href = 'oniria://fechar'; return; }   // janela própria: o app fecha junto
  window.close();                                                                               // navegador: fecha a aba quando ele permite
  setTimeout(() => { document.body.innerHTML = '<p style="padding:40px;text-align:center">' + t('Desligado. Pode fechar a aba.') + '</p>'; }, 300); };
$('#search').oninput = e => { S.q = e.target.value.toLowerCase(); if (!location.hash || location.hash === '#/') drawGrid(); else location.hash = '#/'; };
$('#b-import').onclick = importHelp;
const IMPORT_PT = `<h2>Importar personagem</h2>
  <p><b>O quê:</b> cartões de personagem no formato <b>Character Card</b> (V2/V3), o padrão usado pela comunidade. Vêm como <b>.png</b> (a imagem do personagem com a ficha escondida dentro) ou <b>.json</b>. Também serve para os cartões que você exporta daqui (botões Exportar no criador), com módulos, segredos e histórias.</p>
  <p><b>Onde achar:</b></p>
  <ul>
    <li><b>chub.ai</b> (Character Hub): abra o personagem → botão de <i>Download</i> → escolha <b>PNG</b> (ou JSON V2).</li>
    <li><b>SillyTavern</b>: os seus personagens ficam em <code>SillyTavern/data/default-user/characters/</code> (arquivos .png).</li>
    <li>Outros apps/sites que exportam "Character Card V2" ou "Tavern card" (RisuAI, Agnai, Backyard, etc.).</li>
    <li><b>RisuAI</b>: personagens em <b>.charx</b> ou <b>.png</b>. Históricos de conversa (.json do RisuAI, .jsonl do SillyTavern) também entram: o app pergunta em qual personagem colocar.</li>
  </ul>
  <p><b>Como:</b> baixe o arquivo → clique em <b>Escolher arquivo</b> abaixo → o personagem abre no criador para você revisar (traduzir, ligar módulos, escolher categoria) e salvar.</p>
  <p class="dim">Campos do cartão: nome, descrição → aparência, personalidade, cenário → texto introdutório, primeira mensagem e alternativas → frases iniciais, exemplos de fala, lorebook → histórias.</p>`;
function importHelp() {
  const bg = el('div', 'modal-bg'), m = el('div', 'modal'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  m.innerHTML = (I18N[LANG] || {}).__import || (LANG === 'pt' ? IMPORT_PT : I18N.en.__import);
  const row = el('div', 'row'), ok = el('button', 'btn', t('Escolher arquivo')), no = el('button', 'btn ghost', t('Fechar'));
  ok.onclick = () => { bg.remove(); $('#f-import').click(); }; no.onclick = () => bg.remove(); row.append(no, ok); m.append(row);
}
async function delBot(b) {
  const shared = (b.profiles || []).length > 1;
  if (!(await ask(shared ? t('Tirar "{0}" deste perfil? Os outros perfis continuam com ele; as conversas deste perfil vão para a lixeira.', b.name) : t('Mandar "{0}" e as conversas para a lixeira?', b.name), t('Apagar'), true))) return false;
  await api('/api/bots/' + b.id, { method: 'DELETE' }); toast(t('Na lixeira (botão direito para restaurar)')); return true;
}
$('#f-import').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  try {
    let r = await fetch('/api/import', { method: 'POST', headers: { 'X-Filename': encodeURIComponent(f.name) }, body: await f.arrayBuffer() }).then(r => r.json());
    if (r.error) throw new Error(r.error);
    if (r.dup) {                                                    // já existe um personagem com esse nome
      const keep = await ask(t('Já existe "{0}" na biblioteca. Importar mesmo assim (fica com os dois)?', r.dup.name), t('Importar mesmo assim'));
      r = await api('/api/import/confirm', { method: 'POST', body: { key: r.key, keep } });
      if (!keep) return toast(t('Importação cancelada'));
    }
    if (r.key) return chatsModal(r);                               // histórico de conversas: escolher o personagem
    toast(t('Importado: ') + r.name); location.hash = '#/criar/' + r.id;
    const w = r.warnings || [], idle = (w.find(x => x.startsWith('lore:')) || '').slice(5);
    if (w.includes('scripts') || idle) setTimeout(() => ask((w.includes('scripts') ? t('Este cartão foi feito para o RisuAI e usa recursos que só existem lá (scripts, variáveis de jogo, telas em HTML). O texto, o rosto e o lorebook foram importados; essas partes interativas foram removidas, então a história pode funcionar diferente.') + ' ' : '') + (idle ? t('{0} entradas do lorebook não têm palavra-chave (no app de origem, os scripts as ativavam) e ficaram inativas; dá para dar palavras-chave a elas em Histórias e mundo.', idle) : ''), 'OK'), 600);
  } catch (err) { toast(t('Não deu para importar: ') + err.message, 8000); }
};
/* histórico importado (RisuAI / SillyTavern): em qual personagem colocar as conversas */
async function chatsModal(r) {
  const bots = await api('/api/bots'); const bg = el('div', 'modal-bg'), m = el('div', 'modal'); bg.append(m); document.body.append(bg);
  m.append(el('h2', '', t('Histórico de conversas')), el('p', 'dim', t('Este arquivo traz {0} conversa(s) com {1} mensagens, mas não a ficha do personagem. Em qual personagem colocar?', r.chats, r.msgs)));
  const list = el('div', 'pk-list'); m.append(list);
  const send = async body => { try { const x = await api('/api/import/chats', { method: 'POST', body: Object.assign({ key: r.key }, body) }); bg.remove(); toast(t('Conversas importadas')); location.hash = '#/chat/' + x.chats[0]; } catch (e) { toast(e.message, 6000); } };
  const nb = el('button', 'pk-it file'); nb.append(el('span', '', '✦  ' + t('Criar personagem "{0}" (só com o nome)', r.name))); nb.onclick = () => send({ name: r.name }); list.append(nb);
  bots.forEach(b => { const it = el('button', 'pk-it'); it.append(el('span', '', b.name)); it.onclick = () => send({ bot: b.id }); list.append(it); });
  const row = el('div', 'row'), no = el('button', 'btn ghost', t('Cancelar')); no.onclick = () => bg.remove(); row.append(no); m.append(row);
}

/* ---------- explorar ---------- */
async function explore() {
  const [bots, fols, tr] = await Promise.all([api('/api/bots?lang=' + LANG), api('/api/folders').catch(() => []), api('/api/trash').catch(() => [])]); S.bots = bots; S.folders = fols; S.trash = tr;
  if (S.folder && S.folder !== 'fav' && S.folder !== 'trash' && !S.folders.some(f => f.id === S.folder)) S.folder = '';
  if (S.folder === 'trash' && !S.trash.length) S.folder = '';
  const v = $('#view'); v.innerHTML = ''; const w = el('div', 'explore'); v.append(w);
  const cats = el('div', 'chips'), tags = el('div', 'chips'), fb = el('div', 'folders'), grid = el('div', 'grid'); fb.id = 'folders'; grid.id = 'grid';
  w.append(cats, el('div', 'sep'), tags, el('div', 'sep'), fb, grid);   // categorias | tags | pastas | personagens
  cats.append(el('span', 'rowtitle', t('Categorias'))); tags.append(el('span', 'rowtitle', t('Tags')));
  const used = [...new Set(S.bots.map(b => b.category).filter(Boolean))], allTags = {};
  // a mesma tag escrita de jeitos diferentes ("tímida", "tímido(a)", "shy") conta uma vez, com o nome do catálogo
  const tagId = x => { const r = catItem(x); return r ? tagLabel(x) : x; };
  S.bots.forEach(b => [...new Set((b.tags || []).map(tagId))].forEach(t => allTags[t] = (allTags[t] || 0) + 1));
  [['', t('Todos')], ...CATS.filter(c => used.includes(c)).map(c => [c, c]), ...used.filter(c => !CATS.includes(c)).map(c => [c, c])].forEach(([k, t]) => {
    const c = el('span', 'chip' + (S.cat === k ? ' on' : ''), k ? catLabel(t) : t); c.title = catHint(t); c.onclick = () => { S.cat = k; explore(); }; cats.append(c); });
  // tags: clique deixa só quem tem (várias = precisa ter todas); botão direito esconde quem tem (vermelho); de novo desmarca
  const shown = Object.entries(allTags).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([t]) => t);
  [...shown, ...[...S.tags, ...S.xtags].filter(t => !shown.includes(t) && !shown.includes(tagId(t)))].forEach(tg => {
    const on = S.tags.includes(tg), off = S.xtags.includes(tg);
    const c = el('span', 'chip' + (on ? ' on' : off ? ' off' : ''), '#' + tagLabel(tg)); c.title = tagHint(tg) + (tagHint(tg) ? '\n' : '') + t('Clique: só quem tem · botão direito: esconder quem tem');
    const flip = (a, b) => { S[b] = S[b].filter(x => x !== tg); S[a] = S[a].includes(tg) ? S[a].filter(x => x !== tg) : [...S[a], tg]; explore(); };
    c.onclick = () => flip('tags', 'xtags');
    c.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); flip('xtags', 'tags'); };
    tags.append(c); });
  // botão direito no "ar" da área de cards: criar personagem, grupo ou pasta
  v.oncontextmenu = e => { if (e.target.closest('.card, .folder, .ftitle, .chip, input, textarea')) return; e.preventDefault();
    popMenu(e, '', [[t('Criar personagem'), () => newFromTemplate()], [t('Criar grupo'), () => location.hash = '#/criar-grupo'], [t('Criar pasta'), () => folderModal()]]); };
  drawFolders(); drawGrid();
}
const filtering = () => !!(S.q || S.cat || S.tags.length);
/* o card tem a tag? Todas as tags dele e a categoria contam (não só as 4 que aparecem), e a mesma tag em outra forma também
   ("tímida" = "tímido(a)", "elfa" = "elfo / elfa", tag traduzida = a original) */
const tagItem = s => { const r = catItem(s); return r ? r.it : null; };
const hasTag = (b, tg) => { const it = tagItem(tg);
  return [...(b.tags || []), b.category].filter(Boolean).some(x => { const r = tagItem(x); return it && r ? r === it : sameTag(x, tg); }); };
const FAV_COLOR = '#f5c542';
/* pastas: Favoritos (sempre) + as do usuário; dentro de uma, um botão de voltar que também recebe cards (tira da pasta) */
function drawFolders() {
  const box = $('#folders'); if (!box) return; box.innerHTML = '';
  if (S.folder === 'trash') {
    const back = el('button', 'folder back', '← ' + t('Todos')); back.type = 'button'; back.onclick = () => { S.folder = ''; explore(); };
    const ti = el('div', 'ftitle'); ti.style.setProperty('--fc', TRASH_COLOR); ti.append(el('span', 'fdot'), el('b', '', t('Lixeira')));
    const em = el('button', 'btn ghost sm', t('Esvaziar lixeira')); em.onclick = emptyTrash;
    box.append(back, ti, el('span', 'dim tnote', t('Esvazia sozinha quando o Oniria abre de novo.')), em); return;
  }
  if (S.folder) {
    const f = S.folder === 'fav' ? { name: t('Favoritos'), color: FAV_COLOR } : S.folders.find(x => x.id === S.folder) || {};
    const back = el('button', 'folder back', '← ' + t('Todos')); back.type = 'button'; back.onclick = () => { S.folder = ''; explore(); };
    if (S.folder !== 'fav') { back.title = t('Solte um card aqui para tirar da pasta'); dropTarget(back, id => setMeta(id, { remove: S.folder }, t('Todos'))); }
    const ti = el('div', 'ftitle'); ti.style.setProperty('--fc', f.color); ti.append(el('span', 'fdot'), el('b', '', f.name || ''));
    if (S.folder !== 'fav') {
      const mb = el('button', 'fburger', '☰'); mb.type = 'button'; mb.title = t('Opções da pasta'); mb.onclick = e => { e.stopPropagation(); folderMenu(e, f, true); }; ti.append(mb);
      ti.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); folderMenu(e, f, true); }; }
    box.append(back, ti, ...trashMini(), sortSel()); return;
  }
  if (filtering()) return box.append(...trashMini(), sortSel());                 // busca e filtros mostram tudo, sem pastas
  const tg = el('div', 'fview'), bc = el('button', 'fvb' + (folderView() === 'card' ? ' on' : ''), '▦'), bl = el('button', 'fvb' + (folderView() === 'list' ? ' on' : ''), '☰');
  bc.title = t('Pastas como cards'); bl.title = t('Pastas em lista');
  bc.onclick = () => setFolderView('card'); bl.onclick = () => setFolderView('list'); tg.append(el('span', 'dim', t('Pastas')), bc, bl, ...trashMini(), sortSel());
  box.append(tg);
  if (folderView() === 'list') folderTiles().forEach(f => box.append(folderNode(f, false)));
}
/* ordem dos cards (favoritos sempre primeiro); a escolha fica guardada neste navegador */
const SORTS = { recent: (a, b) => (b.updated || 0) - (a.updated || 0), name: (a, b) => a.name.localeCompare(b.name, LOCALES[LANG], { sensitivity: 'base' }),
  chat: (a, b) => ((b.stats || {}).last || 0) - ((a.stats || {}).last || 0) || SORTS.recent(a, b), created: (a, b) => (b.created || 0) - (a.created || 0) };
const sortBy = () => { try { const v = localStorage.getItem('oniria-sort'); return SORTS[v] ? v : 'recent'; } catch { return 'recent'; } };
function sortSel() {
  const s = el('select', 'sortsel'); s.title = t('Ordenar');
  [['recent', t('Editados recentemente')], ['name', t('Nome')], ['chat', t('Última conversa')], ['created', t('Criados recentemente')]].forEach(([v, l]) => s.append(Object.assign(el('option', '', l), { value: v })));
  s.value = sortBy(); s.onchange = () => { try { localStorage.setItem('oniria-sort', s.value); } catch {} drawGrid(); }; return s;
}
/* pastas como cards (padrão) ou em lista; a escolha fica guardada neste navegador */
const folderView = () => { try { return localStorage.getItem('oniria-fview') || 'card'; } catch { return 'card'; } };
function setFolderView(v) { try { localStorage.setItem('oniria-fview', v); } catch {} drawFolders(); drawGrid(); }
const folderTiles = () => [{ id: 'fav', name: t('Favoritos'), color: FAV_COLOR, list: S.bots.filter(b => b.fav) },
  ...S.folders.map(f => Object.assign({}, f, { list: S.bots.filter(b => inFolder(b, f.id)) }))];
/* lixeira: sempre em lista, pequena, logo à esquerda do seletor de ordem (só quando tem itens) */
const trashMini = () => { if (!(S.trash || []).length) return []; const n = folderNode({ id: 'trash', name: t('Lixeira'), color: TRASH_COLOR, list: S.trash }, false); n.classList.add('tmini'); return [n]; };
const TRASH_COLOR = '#8a8195';
const inFolder = (b, id) => (b.folders || []).includes(id);       // um card pode estar em várias pastas
const FOLDER_SVG = '<svg viewBox="0 0 64 52"><path d="M4 8a5 5 0 0 1 5-5h15l6 6h25a5 5 0 0 1 5 5v31a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/></svg>';
function folderNode(f, asCard) {
  const fav = f.id === 'fav', bin = f.id === 'trash', d = el('div', (asCard ? 'card fcard' : 'folder') + (fav || bin ? ' favf' : '') + (f.list.length ? ' hasf' : '')); d.style.setProperty('--fc', f.color);
  const count = bin ? (f.list.length === 1 ? t('1 item') : t('{0} itens', f.list.length)) : (f.list.length === 1 ? t('1 personagem') : t('{0} personagens', f.list.length));
  const eff = f.tags || [];
  d.title = eff.length ? t('Tags: {0}', eff.map(tagLabel).join(', ')) : '';
  const fs = el('div', 'ffaces'), nf = Math.min(f.list.length, 4);   // 4 rostos à vista; no card, até 12 para passar ao passar o mouse
  f.list.slice(0, asCard ? 12 : 4).forEach((b, i) => { const x = el('span', i < 4 ? '' : 'x'); face(x, b); x.style.setProperty('--i', Math.min(i, nf - 1)); x.style.setProperty('--n', nf); fs.append(x); });
  if (asCard) {
    const pic = el('div', 'pic'), ic = el('span', 'fbig'); ic.innerHTML = fav ? STAR_SVG : bin ? '🗑' : FOLDER_SVG; pic.append(ic, fs);
    const body = el('div', 'body'); body.append(el('h3', '', f.name), el('p', '', count));
    const tg = el('div', 'tags'); eff.slice(0, 4).forEach(x => tg.append(el('span', 'tag', tagLabel(x)))); body.append(tg);
    d.append(pic, body);
  } else {
    const ic = el('span', 'fic' + (fav ? ' fsv' : ''), bin ? '🗑' : ''), tx = el('div', 'ftx'); tx.append(el('b', '', f.name), el('span', 'dim', count));
    if (fav) ic.innerHTML = STAR_SVG;
    d.append(ic, tx, fs);
  }
  if (asCard && f.list.length) {                                  // passar o mouse: os rostos sobem até a pasta, viram um card e passam um a um
    let k = 0, tm = 0; const sp = [...fs.children], show = () => sp.forEach((x, i) => x.classList.toggle('cur', i === k));
    d.onmouseenter = () => { k = 0; show(); clearInterval(tm); if (sp.length > 1) tm = setInterval(() => { k = (k + 1) % sp.length; show(); }, 2800); };
    d.onmouseleave = () => { clearInterval(tm); sp.forEach(x => x.classList.remove('cur')); };
  }
  d.onclick = () => { S.folder = f.id; explore(); };
  d.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); if (bin) popMenu(e, f.name, [[t('Abrir'), () => { S.folder = 'trash'; explore(); }], [t('Esvaziar lixeira'), emptyTrash, 'danger']]); else if (!fav) folderMenu(e, f); };
  if (bin) d.title = t('Solte um card aqui para apagar');
  dropTarget(d, async id => { if (bin) { const b = S.bots.find(x => x.id === id); if (b && await delBot(b)) explore(); return; } fav ? setMeta(id, { fav: true }, f.name) : setMeta(id, { add: f.id }, f.name); });
  return d;
}
/* lixeira: cards apagados (personagens, grupos, conversas, pastas); clique ou botão direito = restaurar / apagar de vez */
function drawTrash(g) {
  [...(S.trash || [])].sort((a, b) => b.when - a.when).forEach(it => {
    const c = el('div', 'card trashc'), pic = el('div', 'pic');
    if (it.kind === 'folder') { c.classList.add('fcard'); c.style.setProperty('--fc', it.color || '#7f5bd6'); const ic = el('span', 'fbig'); ic.innerHTML = FOLDER_SVG; pic.append(ic); }
    else face(pic, { image: it.image, name: it.name });
    const kind = it.kind === 'chat' ? t('Conversa com {0}', it.botname || '?') : it.kind === 'folder' ? t('Pasta') : it.members ? t('Grupo · {0}', it.members) : t('Personagem');
    const body = el('div', 'body'); body.append(el('h3', '', it.name), el('div', 'stat', kind + ' · ' + ago(new Date(it.when * 1000))));
    if (it.shared) body.append(el('p', '', t('Só saiu deste perfil; os outros continuam com ele.')));
    else if (it.kind === 'bot' && it.chats.length) body.append(el('p', '', it.chats.length === 1 ? t('Com 1 conversa') : t('Com {0} conversas', it.chats.length)));
    c.append(pic, body);
    const menu = e => { e.preventDefault(); e.stopPropagation(); popMenu(e, it.name, [[t('Restaurar'), () => restoreItem(it)], [t('Apagar de vez'), async () => {
      if (!(await ask(t('Apagar "{0}" de vez? Não dá para desfazer.', it.name), t('Apagar'), true))) return; await api('/api/trash/' + it.id, { method: 'DELETE' }); explore(); }, 'danger']]); };
    c.onclick = menu; c.oncontextmenu = menu; c.title = t('Clique ou botão direito: restaurar ou apagar de vez'); g.append(c);
  });
}
async function restoreItem(it) { try { await api(`/api/trash/${it.id}/restore`, { method: 'POST' }); toast(t('Restaurado: {0}', it.name)); explore(); } catch (e) { toast(e.message, 6000); } }
async function emptyTrash() {
  if (!(await ask(t('Esvaziar a lixeira agora? Não dá para desfazer.'), t('Esvaziar'), true))) return false;
  await api('/api/trash', { method: 'DELETE' }); toast(t('Lixeira vazia')); if (S.folder === 'trash') S.folder = ''; if (!location.hash || location.hash === '#/') explore(); return true;
}
function dropTarget(node, fn) {
  node.ondragover = e => { if (!S.drag) return; e.preventDefault(); node.classList.add('dropon'); };
  node.ondragleave = () => node.classList.remove('dropon');
  node.ondrop = async e => { e.preventDefault(); node.classList.remove('dropon'); const id = S.drag; S.drag = null; if (id) await fn(id, e); };
}
async function setMeta(id, patch, where) {
  try { await api(`/api/bots/${id}/meta`, { method: 'POST', body: patch }); if (where) toast(t('Movido para {0}', where)); } catch (e) { toast(e.message, 5000); }
  explore();
}
function drawGrid() {
  const g = $('#grid'); if (!g) return; g.innerHTML = '';
  if (S.folder === 'trash') return drawTrash(g);
  const inView = b => S.folder === 'fav' ? b.fav : S.folder ? inFolder(b, S.folder) : filtering() || !(b.folders || []).length;
  const list = S.bots.filter(b => inView(b) && (!S.cat || b.category === S.cat) && S.tags.every(x => hasTag(b, x)) && !S.xtags.some(x => hasTag(b, x)) &&
    (!S.q || [b.name, b.short, b.category, ...(b.tags || [])].join(' ').toLowerCase().includes(S.q))).sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || SORTS[sortBy()](a, b));
  if (!S.folder && !filtering() && folderView() === 'card' && S.bots.length) folderTiles().forEach(f => g.append(folderNode(f, true)));   // pastas como cards, antes dos personagens
  if (!list.length && S.bots.length) { if (S.folder || filtering()) g.replaceWith(Object.assign(el('div', 'empty', S.folder ? t('Pasta vazia. Arraste cards para cá.') : t('Nada com esse filtro.')), { id: 'grid' })); return; }
  if (!S.bots.length) {                                         // biblioteca vazia: card de criar com a estrela do app
    const c = el('div', 'card new'), pic = el('div', 'pic'); pic.innerHTML = STAR_SVG;
    const body = el('div', 'body'); body.append(el('h3', '', t('Criar personagem')), el('p', '', t('Comece um personagem do zero')));
    c.append(pic, body); c.onclick = () => newFromTemplate(); g.append(c); return;
  }
  list.forEach(b => {
    const grp = (b.members || []).length > 0;
    const c = el('div', 'card' + (grp ? ' grp' : '') + (b.fav ? ' favd' : '')), pic = el('div', 'pic'), ph = el('span', 'ph'); face(ph, b); pic.append(ph); c.dataset.id = b.id;
    c.title = t('Botão direito: opções · arraste para uma pasta ou sobre outro card');
    const body = el('div', 'body'); body.append(el('h3', '', b.name));
    if (b.stats) { const d = new Date(b.stats.last * 1000), st = el('div', 'stat', '💬 ' + b.stats.chats + ' · ' + ago(d)); st.title = d.toLocaleString(LOCALES[LANG]); body.append(st); }
    if (grp) { const fs = el('div', 'gav'); b.members.slice(0, 5).forEach(m => { const f = el('span'); face(f, m); f.title = m.name; fs.append(f); }); body.append(fs);
      pic.append(el('span', 'gbadge', t('Grupo · {0}', b.members.length))); }
    if (b.fav) { const st = el('span', 'fstar'); st.innerHTML = STAR_SVG; st.title = t('Favorito'); pic.append(st); }
    body.append(el('p', '', b.short || b.personality || ''));
    const tg = el('div', 'tags'); [b.category && catLabel(b.category), ...(b.tags || []).slice(0, 4).map(tagLabel)].filter(Boolean).forEach(t => tg.append(el('span', 'tag', t))); body.append(tg);
    const x = el('button', 'del', '🗑'); x.title = t('Apagar personagem'); x.onclick = async e => { e.stopPropagation(); if (await delBot(b)) explore(); };
    const ed = el('button', 'del ed', '✎'); ed.title = t('Editar personagem'); ed.onclick = e => { e.stopPropagation(); location.hash = '#/criar/' + b.id; };
    c.append(pic, body, x, ed);
    c.onclick = () => { if (S.pick) { if (!grp) togglePick(b.id); return; } location.hash = '#/bot/' + b.id; };
    c.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); if (S.pick) { if (!grp) togglePick(b.id); return; } cardMenu(e, b, grp); };
    // arrastar: para uma pasta (move) ou sobre outro card (criar grupo ou pasta com os dois)
    c.draggable = true;
    c.ondragstart = e => { S.drag = b.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.id); document.body.classList.add('dragging'); };
    c.ondragend = () => { S.drag = null; document.body.classList.remove('dragging'); document.querySelectorAll('.dropon').forEach(x => x.classList.remove('dropon')); };
    dropTarget(c, (id, e) => { if (id !== b.id) dropMenu(e, S.bots.find(x => x.id === id), b); });
    g.append(c);
  });
  paintPick();
}
/* menu do botão direito: [texto, ação, classe] */
function popMenu(e, title, items) {
  const old = $('#cmenu'); if (old) old.remove();
  const m = el('div', 'mmenu cmenu'); m.id = 'cmenu';
  if (title) m.append(el('div', 'mh', title));
  items.filter(Boolean).forEach(([txt, fn, cls]) => { const i = el('button', 'mi' + (cls ? ' ' + cls : '')); if (typeof txt === 'string') i.textContent = txt; else i.append(txt);
    i.onclick = ev => { ev.stopPropagation(); m.remove(); fn(); }; m.append(i); });
  document.body.append(m); placeMenu(m, null, { x: e.clientX, y: e.clientY });
  const close = ev => { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('mousedown', close, true); } };
  setTimeout(() => document.addEventListener('mousedown', close, true));
}
const fItem = (f, on) => { const s = el('span', 'fmi'); s.style.setProperty('--fc', f.color); s.append(el('span', 'fdot'), f.name); if (on !== undefined) s.append(el('span', 'fchk', on ? '✓' : '')); return s; };
/* botão direito num card: favoritar, pastas, criar grupo, editar, apagar */
function cardMenu(e, b, grp) {
  popMenu(e, b.name, [
    [b.fav ? t('Tirar dos favoritos') : '★ ' + t('Favoritar'), () => setMeta(b.id, { fav: !b.fav })],
    [t('Pastas') + ' ›', () => folderPick(e, b)],
    S.folder && S.folder !== 'fav' && [t('Tirar desta pasta'), () => setMeta(b.id, { remove: S.folder }, t('Fora de {0}', (S.folders.find(x => x.id === S.folder) || {}).name || ''))],
    !grp && [t('Criar grupo'), () => togglePick(b.id)],
    (b.profiles || []).length > 1 && [t('Tornar independente neste perfil'), async () => {
      if (!(await ask(t('"{0}" está em {1} perfis. Fazer uma cópia só para este perfil? As conversas deste perfil vão para a cópia; editar a cópia não muda os outros perfis.', b.name, b.profiles.length), t('Tornar independente')))) return;
      await api(`/api/bots/${b.id}/independent`, { method: 'POST' }); toast(t('Agora "{0}" é só deste perfil', b.name)); explore(); }],
    [t('Editar'), () => { location.hash = '#/criar/' + b.id; }],
    [t('Apagar'), async () => { if (await delBot(b)) explore(); }, 'danger']]);
}
/* pastas do card: cada uma liga/desliga (✓ = está nela); o card pode estar em várias */
function folderPick(e, b) {
  popMenu(e, t('Pastas'), [
    ...S.folders.map(f => { const on = inFolder(b, f.id);
      return [fItem(f, on), () => on ? setMeta(b.id, { remove: f.id }, t('Fora de {0}', f.name)) : setMeta(b.id, { add: f.id }, f.name), on ? 'on' : '']; }),
    ['+ ' + t('Nova pasta…'), () => folderModal(null, [b.id])]]);
}
function folderMenu(e, f, inside) {
  popMenu(e, f.name, [
    !inside && [t('Abrir'), () => { S.folder = f.id; explore(); }],
    [t('Editar pasta'), () => folderModal(f)],
    [t('Apagar pasta'), async () => { if (!(await ask(t('Mandar a pasta "{0}" para a lixeira? Os personagens dela voltam para o início.', f.name), t('Apagar'), true))) return;
      await api('/api/folders/' + f.id, { method: 'DELETE' }); if (S.folder === f.id) S.folder = ''; explore(); }, 'danger']]);
}
/* card solto sobre outro card */
function dropMenu(e, a, b) {
  if (!a || !b) return; const grp = x => (x.members || []).length > 0;
  popMenu(e, a.name + ' + ' + b.name, [
    !grp(a) && !grp(b) && [t('Criar grupo com os dois'), async () => { try { const g = await api('/api/groups', { method: 'POST', body: { bots: [b.id, a.id] } }); location.hash = '#/criar/' + g.id; } catch (er) { toast(er.message, 6000); } }],
    [t('Criar pasta com os dois'), () => folderModal(null, [b.id, a.id])]]);
}
/* seletor de tags: a lista fica aberta ao clicar, filtra pelo que se escreve (o trecho depois da última vírgula), e escolher
   uma tag já põe a vírgula para a próxima. first: tags que aparecem primeiro (as dos personagens escolhidos) */
function tagPicker(value, first) {
  first = first || []; const w = el('div', 'tpick'), inp = el('input'), list = el('div', 'tpl'); w.append(inp, list); list.hidden = true;
  inp.placeholder = t('ex.: fantasia, yandere, romance lento'); inp.value = value.length ? value.join(', ') + ', ' : '';
  const all = [...new Set([...first, ...S.bots.flatMap(b => b.tags || [])])], low = x => String(x).toLowerCase();
  const parts = () => inp.value.split(',').map(x => x.trim());
  const draw = () => { const p = parts(), cur = low(p[p.length - 1] || ''), chosen = p.slice(0, -1).map(low); list.innerHTML = '';
    all.filter(x => !chosen.includes(low(x)) && (!cur || low(x).includes(cur) || low(tagLabel(x)).includes(cur))).slice(0, 60).forEach(x => {
      const o = el('button', 'tpo' + (first.includes(x) ? ' pri' : ''), tagLabel(x)); o.type = 'button';
      o.onmousedown = e => { e.preventDefault(); const q = parts(); q[q.length - 1] = x; inp.value = q.join(', ') + ', '; draw(); };
      list.append(o); });
    list.hidden = !list.children.length; };
  inp.onfocus = draw; inp.onclick = draw; inp.oninput = draw; inp.onblur = () => setTimeout(() => { list.hidden = true; }, 150);
  inp.onkeydown = e => { if (e.key === 'Escape') list.hidden = true; };
  return { node: w, get: () => [...new Set(parts().filter(Boolean))] };
}
/* criar ou editar pasta: nome, cor e tags (obrigatória; personagem com uma delas entra sozinho) */
const FOLDER_COLORS = ['#7f5bd6', '#b884ff', '#e0569b', '#ef7a8a', '#f08a4b', '#f5c542', '#57c785', '#3fb6c6', '#4a8fe7', '#8a93a6'];
function folderModal(f, bots) {
  const bg = el('div', 'modal-bg'), m = el('div', 'modal fmodal'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  m.append(el('h2', '', f ? t('Editar pasta') : t('Criar pasta')));
  const nm = el('input'); nm.value = f ? f.name : ''; nm.placeholder = t('Nome da pasta'); nm.maxLength = 60;
  let color = f ? f.color : FOLDER_COLORS[S.folders.length % FOLDER_COLORS.length];
  const sw = el('div', 'fswatch'), pick = el('input'); pick.type = 'color'; pick.title = t('Outra cor');
  const paint = () => { sw.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x.dataset.c === color)); pick.value = color; };
  FOLDER_COLORS.forEach(c => { const x = el('button', 'sw'); x.type = 'button'; x.dataset.c = c; x.style.background = c; x.onclick = () => { color = c; paint(); }; sw.append(x); });
  pick.oninput = () => { color = pick.value; paint(); }; sw.append(pick); paint();
  // tags: obrigatória ao menos uma; criando a partir de personagens, uma delas tem de ser de um deles (essas vêm primeiro na lista)
  const picked = (bots || []).map(id => S.bots.find(b => b.id === id)).filter(Boolean), own = [...new Set(picked.flatMap(b => b.tags || []))];
  const tp = tagPicker(f ? f.tags || [] : own.length === 1 ? own : [], own);
  m.append(field(t('Nome da pasta'), nm), field(t('Cor'), sw), field(t('Tags da pasta'), tp.node),
    el('div', 'dim fhint', t('Obrigatório: pelo menos uma tag. Personagens com uma destas tags entram aqui sozinhos (podem estar em outras pastas também).')));
  const row = el('div', 'row'), no = el('button', 'btn ghost', t('Cancelar')), ok = el('button', 'btn', t('Salvar')); row.append(el('span', 'grow'), no, ok); m.append(row);
  no.onclick = () => bg.remove();
  ok.onclick = async () => { const tags = tp.get(), k = x => x.toLowerCase();
    if (!nm.value.trim()) { toast(t('Dê um nome à pasta.')); nm.focus(); return; }
    if (!tags.length) { toast(t('Escolha pelo menos uma tag.')); return; }
    if (own.length && !tags.some(x => own.map(k).includes(k(x)))) { toast(t('Use pelo menos uma tag dos personagens escolhidos: {0}', own.map(tagLabel).join(', ')), 6000); return; }
    try {
      const r = await api('/api/folders', { method: 'POST', body: { id: f ? f.id : '', name: nm.value, color, tags, bots: bots || [] } });
      bg.remove(); if (bots && bots.length) toast(t('Movido para {0}', r.name)); explore(); } catch (e) { toast(e.message, 5000); } };
  nm.onkeydown = e => { if (e.key === 'Enter') ok.click(); };
  setTimeout(() => nm.focus(), 0);
}
/* montar grupo: botão direito num personagem começa a escolha; os outros entram com clique; confirma no botão embaixo à direita */
function togglePick(id) { S.pick = S.pick || []; const i = S.pick.indexOf(id); if (i >= 0) S.pick.splice(i, 1); else S.pick.push(id); if (!S.pick.length) S.pick = null; paintPick(); }
function paintPick() {
  document.querySelectorAll('#grid .card').forEach(c => { const n = S.pick ? S.pick.indexOf(c.dataset.id) : -1; c.classList.toggle('picked', n >= 0);
    let k = c.querySelector('.pickn'); if (n >= 0) { if (!k) { k = el('span', 'pickn'); c.append(k); } k.textContent = n + 1; } else if (k) k.remove(); });
  let bar = $('#pickbar');
  if (!S.pick) { if (bar) bar.remove(); document.body.classList.remove('picking'); return; }
  document.body.classList.add('picking');
  if (!bar) { bar = el('div', 'pickbar'); bar.id = 'pickbar'; document.body.append(bar); }
  bar.innerHTML = ''; const no = el('button', 'btn ghost', t('Cancelar')), ok = lbl(el('button', 'btn'), t('+ Criar grupo ({0})', S.pick.length)); ok.disabled = S.pick.length < 2;
  no.onclick = () => { S.pick = null; paintPick(); };
  ok.onclick = async () => { try { const g = await api('/api/groups', { method: 'POST', body: { bots: S.pick } }); S.pick = null; paintPick(); location.hash = '#/criar/' + g.id; } catch (e) { toast(e.message, 6000); } };
  bar.append(el('span', 'dim', S.pick.length < 2 ? t('Escolha mais personagens (clique nos cards)') : t('{0} escolhidos, nesta ordem', S.pick.length)), no, ok);
}

/* ---------- sala ---------- */
/* cartão de grupo como a sala usa (igual ao servidor): expressões "Nome: expressão" e cada membro no elenco */
function effBot(b) {
  if (!(b.members || []).length) return b; const names = new Set(b.members.map(m => m.name.toLowerCase()));
  return Object.assign({}, b, { assets: [...(b.assets || []), ...b.members.flatMap(m => (m.assets || []).map(a => Object.assign({}, a, { name: m.name + ': ' + a.name })))],
    cast: [...b.members.map(m => ({ name: m.name, desc: m.identity || m.short || '' })), ...(b.cast || []).filter(c => !names.has(c.name.toLowerCase()))] });
}
async function room(bid, cid, jump) {
  S.members = null;
  if (cid) { S.chat = await api('/api/chats/' + cid); bid = S.chat.bot; }
  const raw = await api('/api/bots/' + bid); S.bot = effBot(raw); S.members = (raw.members || []).length ? raw.members : null;
  const list = await api('/api/chats?bot=' + bid);
  if (!cid) { if (list.length) { location.replace('#/chat/' + list[0].id); return; } const g = await pickGreeting(S.bot); if (g === null) { location.replace('#/'); return; } S.chat = await api('/api/chats', { method: 'POST', body: { bot: bid, greeting: g } }); location.replace('#/chat/' + S.chat.id); return; }
  const v = $('#view'); v.innerHTML = '';
  const g = el('div', 'room'), left = el('aside', 'left'), mid = el('section', 'mid'), right = el('aside', 'right'); g.append(left, mid, right); v.append(g);
  // conversas
  left.append(Object.assign(el('a', 'btn ghost sm', t('← Explorar')), { href: '#/' }), (() => { const b = lbl(el('button', 'btn sm'), t('+ Nova conversa')); b.onclick = newChat; return b; })(), el('div', 'dim', t('Conversas')));
  const cl = el('div', 'clist'), sq = el('input', 'csearch'); sq.type = 'search'; sq.placeholder = t('Buscar em todas as conversas…'); left.insertBefore(sq, left.lastChild); left.append(cl);
  const res = el('div', 'clist sres'); res.hidden = true; left.append(res);
  sq.oninput = () => { clearTimeout(sq.tm); sq.tm = setTimeout(async () => { const q = sq.value.trim(); cl.hidden = q.length >= 2; res.hidden = !cl.hidden; if (!cl.hidden) return;
    let r; try { r = await api('/api/search?q=' + encodeURIComponent(q)); } catch { return; } if (sq.value.trim() !== q) return; res.innerHTML = '';
    if (!r.length) res.append(el('div', 'dim', t('Nada encontrado.')));
    r.forEach(x => { const it = el('div', 'ci sr'), sn = el('div', 'snip'); it.append(el('b', '', x.name));
      sn.append(x.snip.slice(0, x.at), el('mark', '', x.snip.slice(x.at, x.at + x.len)), x.snip.slice(x.at + x.len)); it.append(sn);
      it.title = new Date(x.updated * 1000).toLocaleString(LOCALES[LANG]); it.onclick = () => location.hash = `#/chat/${x.chat}/${x.i}`; res.append(it); }); }, 300); };
  list.forEach(c => { const i = el('div', 'ci' + (c.id === S.chat.id ? ' on' : '')); i.append(el('span', '', new Date(c.updated * 1000).toLocaleString(LOCALES[LANG], { dateStyle: 'short', timeStyle: 'short' }) + ' · ' + c.n + ' msgs'));
    const x = el('button', 'btn ghost sm', '×'); x.title = t('Apagar conversa'); x.onclick = async e => { e.stopPropagation(); if (!(await ask(t('Mandar esta conversa para a lixeira?'), t('Apagar'), true))) return; await api('/api/chats/' + c.id, { method: 'DELETE' }); location.hash = '#/bot/' + bid; };
    i.append(x); i.onclick = () => location.hash = '#/chat/' + c.id; cl.append(i); });
  // mensagens e campo
  const msgs = el('div', 'msgs'); msgs.id = 'msgs'; mid.append(msgs);
  const comp = el('div', 'composer'), ta = el('textarea'); ta.placeholder = t('Escreva… (Enter envia, Shift+Enter quebra linha)'); ta.id = 'input'; ta.title = t('↑ edita a última mensagem · Ctrl+R refaz a resposta · Esc para a geração');
  const send = el('button', 'btn', t('Enviar')); send.id = 'send';
  const dice = el('button', 'btn ghost dice', '🎲'); dice.title = t('Rolar dado');
  dice.onclick = e => { e.stopPropagation(); const old = $('#dmenu'); if (old) { old.remove(); return; } const dm = el('div', 'mmenu dmenu'); dm.id = 'dmenu';
    ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', '2d6', 'd100'].forEach(d => { const x = el('button', 'mi', '🎲 ' + d); x.onclick = () => { dm.remove(); const extra = ta.value.trim(); ta.value = ''; act('send', { text: '/' + d + (extra ? ' ' + extra : '') }); }; dm.append(x); });
    document.body.append(dm); placeMenu(dm, dice); setTimeout(() => document.addEventListener('click', function off() { dm.remove(); document.removeEventListener('click', off); }), 0); };
  const wr = el('button', 'btn ghost', '✍'); wr.title = t('Escrever por mim: o modelo escreve sua próxima mensagem na caixa (sem enviar). O que já estiver na caixa vira a ideia.');
  wr.onclick = async () => { if (S.busy || wr.disabled) return; wr.disabled = true; ta.classList.add('writing');
    try { const r = await api(`/api/chats/${S.chat.id}/write`, { method: 'POST', body: { hint: ta.value.trim() } }); ta.value = r.text; ta.oninput(); ta.focus(); }
    catch (e) { toast(e.message, 5000); } wr.disabled = false; ta.classList.remove('writing'); };
  const taw = el('div', 'tawrap'); taw.append(ta); comp.append(taw, wr, send);   // ✍ ao lado de Enviar; ⋯ e 🖼 ficam ao lado das mensagens
  const mods = S.bot.modules || {};
  if (mods.dice || mods.choices) { const tools = el('div', 'ctools'); tools.append(dice); comp.append(tools); }   // 🎲 só com dados ou escolhas, fora da caixa à direita
  if (S.members) {                                                 // grupo: escolher quem age/fala primeiro na próxima resposta
    const fb = el('div', 'focusbar'); fb.append(el('span', 'dim', t('Fazer falar:')));
    S.members.forEach(mb => { const x = el('button', 'fchip'), f = el('span', 'fav'); face(f, mb); x.append(f, mb.name); x.title = t('{0} age e fala primeiro', mb.name);
      x.onclick = () => { if (S.busy) return; const tx = ta.value.trim(); ta.value = ''; ta.oninput(); act('send', { text: tx, focus: mb.name }); }; fb.append(x); });
    mid.append(fb);
  }
  const cbar = el('div', 'ctxbar'); cbar.id = 'ctxbar'; cbar.append(el('i'), el('i', 'dr'), el('i', 'rs')); S.ctx = null;
  cbar.onclick = () => { const d = $('#ctxbody'); if (d) { d.parentNode.open = true; d.parentNode.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } };
  taw.append(cbar); mid.append(comp);
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send.click(); } };
  ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(220, ta.scrollHeight) + 'px'; drawCtx(); };
  send.onclick = () => { if (S.busy) { S.busy.abort(); return; } const t = ta.value.trim(); if (!t) return; ta.value = ''; ta.oninput(); act('send', { text: t }); };
  $('#view').oncontextmenu = msgMenu; longPress(msgs);
  drawMsgs(); drawPanel(right);
  if (jump != null) { const m = $('#msgs').children[jump]; if (m) { m.scrollIntoView({ block: 'center' }); m.classList.add('hit'); setTimeout(() => m.classList.remove('hit'), 2600); } }
  ta.focus();
}
/* botão direito (ou toque longo, no celular) dentro da conversa: sem o menu do navegador, menos nas caixas de texto (copiar/colar).
   Numa mensagem: Copiar (a seleção ou a mensagem inteira) + as ações da barra dela; fora delas, só Copiar quando há texto selecionado */
async function copyText(s) {
  try { await navigator.clipboard.writeText(s); }
  catch { const ta = el('textarea'); ta.value = s; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.append(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); if (!ok) { toast(t('Não deu para copiar')); return; } }
  toast(t('Copiado'));
}
function msgMenu(e, at) {
  if (e.target.closest('input, textarea, select, [contenteditable]')) return;   // caixas de texto: menu do navegador (colar, corretor)
  e.preventDefault(); if (S.busy) return;
  const sel = String(getSelection() || '').trim(), d = e.target.closest('#msgs > .msg');
  const items = [];
  if (sel) items.push(['⧉ ' + t('Copiar'), () => copyText(sel)]);
  else if (d && d.copy) items.push(['⧉ ' + t('Copiar'), () => copyText(d.copy())]);
  if (d && d.acts) d.acts.forEach(([ic, label, fn, cls]) => items.push([ic + ' ' + label, fn, cls]));
  if (items.length) popMenu(at || e, null, items);
}
function longPress(box) {                                         // celular: segurar o dedo ~0,5 s abre o mesmo menu
  let tm = null, x0 = 0, y0 = 0;
  box.addEventListener('touchstart', e => { if (e.touches.length !== 1) return; const tc = e.touches[0]; x0 = tc.clientX; y0 = tc.clientY; clearTimeout(tm);
    tm = setTimeout(() => { tm = null; if (!$('#cmenu')) msgMenu({ target: e.target, preventDefault() {} }, { clientX: x0, clientY: y0 }); }, 550); }, { passive: true });
  box.addEventListener('touchmove', e => { const tc = e.touches[0]; if (tm && Math.hypot(tc.clientX - x0, tc.clientY - y0) > 10) { clearTimeout(tm); tm = null; } }, { passive: true });
  ['touchend', 'touchcancel'].forEach(k => box.addEventListener(k, () => { clearTimeout(tm); tm = null; }));
}
/* várias aberturas: o usuário escolhe com qual começar (ou sorteia) */
function pickGreeting(b) {
  const gs = b.greetings || []; if (gs.length < 2) return Promise.resolve(0);
  return new Promise(res => {
    const bg = el('div', 'modal-bg'), m = el('div', 'modal'); bg.append(m); document.body.append(bg);
    m.append(el('h2', '', t('Como começar?')), el('p', 'dim', t('{0} tem {1} aberturas diferentes.', b.name, gs.length)));
    const list = el('div', 'pk-list'); m.append(list);
    gs.forEach((g, i) => { const it = el('button', 'pk-it gpick'); it.append(el('b', '', '#' + (i + 1)), el('span', '', g.replace(/[*"“”]/g, '').slice(0, 170) + (g.length > 170 ? '…' : ''))); it.onclick = () => { bg.remove(); res(i); }; list.append(it); });
    const row = el('div', 'row'), no = el('button', 'btn ghost', t('Cancelar')), rnd = el('button', 'btn', t('🎲 Sortear'));
    no.onclick = () => { bg.remove(); res(null); }; rnd.onclick = () => { bg.remove(); res(Math.floor(Math.random() * gs.length)); }; row.append(no, rnd); m.append(row);
  });
}
async function newChat() {
  const g = await pickGreeting(S.bot); if (g === null) return; S.chat = await api('/api/chats', { method: 'POST', body: { bot: S.bot.id, greeting: g } }); location.hash = '#/chat/' + S.chat.id; }

async function cutAt(i) {                                         // ✂ apagar a mensagem i e as seguintes
  if (!(await ask(t('Apagar esta mensagem e as seguintes?'), t('Apagar'), true))) return;
  S.chat = await api(`/api/chats/${S.chat.id}/cut`, { method: 'POST', body: { i } }); drawMsgs(); drawPanel($('.right'));
}
function groupFace(av) { av.classList.add('gav'); (S.members || []).slice(0, 3).forEach(mb => { const f = el('span'); face(f, mb); av.append(f); }); }
function msgEl(m, i) {
  const b = S.bot, per = S.chat.persona || {}, d = el('div', 'msg ' + m.role);
  if (m.role === 'intro') { d.append(el('div', 'txt', names(m.text))); d.firstChild.style.flex = '1'; d.copy = () => names(m.text); return d; }
  if (m.role === 'image') {                                       // imagem da cena, gerada no chat
    const fig = el('figure', 'scene'), im = el('img'); im.src = imgUrl(m.image); im.alt = ''; im.onclick = () => window.open(imgUrl(m.image), '_blank');
    fig.append(im); if ((m.who || []).length) fig.append(el('figcaption', 'dim', m.who.join(', ')));
    const tools = el('div', 'tools'), x = el('button', '', '✂'); x.title = t('Apagar daqui para baixo');
    x.onclick = () => cutAt(i);
    tools.append(x); fig.append(tools); d.append(fig);
    d.acts = [['↗', t('Abrir'), () => window.open(imgUrl(m.image), '_blank')], ['✂', t('Apagar daqui para baixo'), x.onclick, 'danger']]; return d;
  }
  const av = el('div', 'av'); if (m.role === 'bot') { if (S.members) groupFace(av); else face(av, b); } else face(av, { image: per.image, name: per.name || 'V' });
  const bub = el('div', 'bub'), who = el('div', 'who', m.role === 'bot' ? b.name : (per.name || t('Você')));
  if (m.aff) who.append(el('span', 'aff ' + (m.aff > 0 ? 'good' : 'bad'), (m.aff > 0 ? '♥ +' : '♥ ') + m.aff));
  bub.append(who);
  if (m.thought) { const th = el('details', 'thought'); th.append(el('summary', '', t('💭 pensamento')), el('div', '', m.thought)); bub.append(th); }
  const ex = m.role === 'bot' && m.expr && (b.assets || []).find(a => a.name === m.expr);
  if (ex) { const im = el('img', 'expr'); im.src = imgUrl(ex.image); im.alt = ex.name; im.title = ex.name; bub.append(im); }
  const tx = el('div', 'txt' + (m.roll ? ' roll' : '')); tx.append(rich(names(m.text))); bub.append(tx);
  if (m.role === 'bot' && i === S.chat.msgs.length - 1) {                    // escolhas: opções numeradas no fim viram botões
    const opts = choicesOf(m.text);
    if (opts.length >= 2) { const cb = el('div', 'choices'); opts.forEach((o, k) => { const x = el('button', 'btn ghost sm choice', (k + 1) + '. ' + o); x.onclick = () => !S.busy && act('send', { text: o }); cb.append(x); }); bub.append(cb); }
  }
  const tools = el('div', 'tools'), last = i === S.chat.msgs.length - 1;
  d.acts = [];                                                    // as mesmas ações vão para o menu do botão direito / toque longo (msgMenu)
  const side = el('span', 'tright');                              // canto inferior direito do balão: 🖼 em todas; ⋯ só na última resposta
  const tb = (ic, title, fn, short, cls, box = tools) => { const x = el('button', cls === 'more' ? 'more' : '', ic); x.title = title; x.onclick = fn; box.append(x); d.acts.push([ic, short || title, fn, cls === 'danger' ? cls : '']); };
  tb('✎', t('Editar'), () => editMsg(i, tx));
  if (last && m.role === 'bot') tb('⋯', t('Continuar a última resposta'), () => !S.busy && act('continue', {}), null, 'more', side);
  if (last && m.role === 'bot') tb('↻', t('Gerar outra resposta') + ' (Ctrl+R)', () => !S.busy && act('regen', {}));
  if (!last) tb('⑂', t('Ramificar daqui: conversa nova com tudo até esta mensagem (esta continua igual)'), async () => { if (S.busy) return; const n = await api(`/api/chats/${S.chat.id}/branch`, { method: 'POST', body: { i } }); toast(t('Conversa nova criada a partir daqui')); location.hash = '#/chat/' + n.id; }, t('Ramificar daqui'));
  tb('🖼', t('Gerar imagem da cena até esta mensagem'), () => !S.busy && sceneModal(i), null, '', side);
  tb('✂', t('Apagar daqui para baixo'), () => cutAt(i), null, 'danger');
  d.copy = () => names(S.chat.msgs[i].text); tools.append(side); bub.append(tools); d.append(av, bub); return d;
}
const names = s => String(s || '').replace(/\{\{user\}\}/gi, (S.chat && S.chat.persona && S.chat.persona.name) || t('Você')).replace(/\{\{char\}\}/gi, (S.bot && S.bot.name) || '');
function choicesOf(text) {
  let lines = String(text || '').trim().split('\n').map(l => l.trim()).filter(Boolean); const out = [];
  const last = lines[lines.length - 1] || '';                     // "1. … 2. … 3. …" numa linha só
  if (/(^|\s)1[.)]\s/.test(last) && /\s2[.)]\s/.test(last)) lines = lines.slice(0, -1).concat(last.split(/\s+(?=\d[.)]\s)/).map(x => x.trim()));
  for (let k = lines.length - 1; k >= 0; k--) { const m = lines[k].match(/^\(?\[?(\d)[.)\]:]\s*(.{2,160})$/); if (!m) break; out.unshift(m[2].replace(/[*_]/g, '').trim()); }
  return out.length <= 6 ? out : [];
}
function drawMsgs() { loadCtx(); const box = $('#msgs'); box.innerHTML = ''; S.chat.msgs.forEach((m, i) => box.append(msgEl(m, i))); box.scrollTop = box.scrollHeight; }
function editMsg(i, tx) {
  const ta = el('textarea'); ta.value = S.chat.msgs[i].text; ta.style.minHeight = Math.max(80, tx.offsetHeight + 20) + 'px'; tx.replaceWith(ta); ta.focus();
  const save = async () => { S.chat = await api(`/api/chats/${S.chat.id}/edit`, { method: 'POST', body: { i, text: ta.value } }); drawMsgs(); };
  ta.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(); if (e.key === 'Escape') drawMsgs(); };
  ta.onblur = save;
}

/* resposta em fluxo: o servidor manda pedaços (SSE) e no fim a conversa salva */
async function act(kind, body) {
  const box = $('#msgs'), send = $('#send'), ctl = new AbortController(); S.busy = ctl; send.textContent = t('Parar');
  if (kind === 'send' && body.text) { S.chat.msgs.push({ role: 'user', text: body.text }); box.append(msgEl(S.chat.msgs.at(-1), S.chat.msgs.length - 1)); }
  if (kind === 'regen') { S.chat.msgs.pop(); box.lastChild.remove(); }
  let live, raw = '';
  if (kind === 'continue' && S.chat.msgs.at(-1).role === 'bot') { live = box.lastChild.querySelector('.txt'); raw = S.chat.msgs.at(-1).text + ' '; }
  else { const m = { role: 'bot', text: '' }; const d = msgEl(m, S.chat.msgs.length); box.append(d); live = d.querySelector('.txt'); }
  live.classList.add('typing'); box.scrollTop = box.scrollHeight;
  try {
    const r = await fetch(`/api/chats/${S.chat.id}/${kind}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true });
      let k; while ((k = buf.indexOf('\n\n')) >= 0) {
        const line = buf.slice(0, k); buf = buf.slice(k + 2); if (!line.startsWith('data: ')) continue; const ev = JSON.parse(line.slice(6));
        if (ev.t) { raw += ev.t; const shown = raw.replace(/<(pensamento|thought|think|pensando)>[\s\S]*?(<\/\1>|$)/i, '').replace(/<(afinidade|affinity)>[^<]*(<\/(afinidade|affinity)>)?/gi, '').replace(/<\/?(afinidade|affinity|pensamento|thought|think|pensando)\b[^<\n]*>?/gi, '').replace(/<\/?[a-z]{1,12}>/gi, '').trimStart(); live.textContent = ''; live.append(rich(shown)); box.scrollTop = box.scrollHeight; }
        if (ev.error) throw new Error(ev.error);
        if (ev.chat) S.chat = ev.chat;
      }
    }
  } catch (e) { if (e.name !== 'AbortError') toast(e.message, 5000); }
  S.busy = null; send.textContent = t('Enviar');
  try { S.chat = await api('/api/chats/' + S.chat.id); } catch {}
  drawMsgs(); drawPanel($('.right'));
}

/* imagem da cena: o modelo de texto descreve o momento e o gerador desenha os personagens presentes (e você, se estiver na cena) */
async function sceneModal(upto) {
  const L = await imgOpts(), first = (S.members || [S.bot])[0] || {};
  const bg = el('div', 'modal-bg'), m = el('div', 'modal'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  m.append(el('h2', '', t('Imagem da cena')), el('p', 'dim', t('Desenha a conversa até esta mensagem, com os personagens que estão na cena. Se você estiver nela, usa a sua aparência (ou um visual genérico).')));
  const sty = el('select'); STYLES.forEach(v => sty.append(new Option(t(v), v))); sty.value = first.img_style || 'anime';
  const ck = ckptSelect(L); ck.onchange = () => { const i = (L.ckpt_info || {})[ck.value || L.ckpt] || {}; if (i.style === 'realista') sty.value = 'realista'; else if (i.style === 'anime' && sty.value === 'realista') sty.value = 'anime'; };
  const ns = el('label', 'chk'), nc = el('input'); nc.type = 'checkbox'; nc.checked = !!L.nsfw; ns.append(nc, t('Permitir NSFW nesta imagem'));
  const ex = el('input'); ex.placeholder = t('Tags extras (opcional, em inglês)');
  const two = el('div', 'two'); two.append(field(t('Modelo de imagem'), ck), field(t('Estilo da imagem'), sty));
  m.append(two, ns, field(t('Extras'), ex));
  const row = el('div', 'row'), no = el('button', 'btn ghost', t('Cancelar')), go = lbl(el('button', 'btn gen'), t('✨ Gerar'));
  no.onclick = () => bg.remove();
  go.onclick = async () => { bg.remove(); toast(S.status.comfy ? t('Gerando a cena… (~30 s)') : t('Gerando a cena… (~1–2 min; o chat pausa)'), 120000);
    try { S.chat = await api(`/api/chats/${S.chat.id}/scene`, { method: 'POST', body: { upto, style: sty.value, ckpt: ck.value, nsfw: nc.checked, extra: ex.value } }); $('#toast').hidden = true; drawMsgs(); }
    catch (e) { toast(t('Não deu para gerar: ') + e.message, 8000); } };
  row.append(no, go); m.append(row);
}
/* painel lateral: rosto, nome, descrição; modelo, memória, histórias, afinidade, você */
function sec(title, open) { const d = el('details', 'sec'); d.open = !!open; d.append(el('summary', '', title)); const body = el('div'); d.append(body); return [d, body]; }
/* rosto do "Você": enviar imagem ou gerar (mesmo gerador dos bots) */
function faceEditor(obj, onChange) {
  const w = el('div', 'faceed'), col = el('div', 'faceed-l'), f = el('div', 'face sm'); face(f, { image: obj.image, name: obj.name || 'V' });
  const fi = el('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.hidden = true;
  const set = img => { obj.image = img; face(f, obj); onChange(img); };
  const up = el('button', 'btn ghost sm', t('Carregar imagem')); up.type = 'button'; up.title = t('Enviar imagem'); up.onclick = () => fi.click();
  fi.onchange = async () => { const fl = fi.files[0]; if (!fl) return; const r = await fetch('/api/upload', { method: 'POST', body: await fl.arrayBuffer() }).then(r => r.json()); set(r.image); };
  const gen = lbl(el('button', 'btn gen'), t('✨ Gerar')); gen.type = 'button'; gen.onclick = () => genStudio(obj, set);
  const rm = el('button', 'btn ghost sm', '×'); rm.type = 'button'; rm.title = t('Tirar imagem'); rm.onclick = () => set('');
  const row = el('div', 'row'); row.append(up, rm); col.append(f, row, gen, fi); w.append(col); return w;
}
/* estúdio de imagem (card do personagem ou do "Você"): card à esquerda; prompt, enquadramento, estilo, modelo de imagem e NSFW no centro */
const STYLES = ['anime', 'semi-realista', 'realista', 'pintura', 'aquarela', 'sombrio', 'cyberpunk'];
const FRAMES = [['rosto', 'Rosto'], ['meio', 'Meio corpo'], ['corpo', 'Corpo inteiro']];
const GFRAMES = [['g_retrato', 'Retrato do grupo'], ['g_corpo', 'Lado a lado (corpo inteiro)'], ['g_abraco', 'Abraçados'], ['g_cena', 'Cena com todos']];
const GFRAMES_HOT = [['g_q_flerte', '🔥 Flerte'], ['g_q_beijo', '🔥 Beijo'], ['g_q_cama', '🔥 Na cama'], ['g_q_sexo', '🔥 Explícito']];   // só com NSFW ligado
async function imgOpts() { try { return await api('/api/models'); } catch { return { ckpts: [], ckpt_info: {}, nsfw: false }; } }
function ckptSelect(L) {
  const s = el('select'); s.append(new Option(t('Padrão ({0})', ((L.ckpt_info || {})[L.ckpt] || {}).name || L.ckpt || '—'), ''));
  (L.img_backend === 'comfy' ? L.ckpts : []).forEach(c => s.append(new Option(((L.ckpt_info || {})[c] || {}).name || c.replace(/\.(safetensors|ckpt)$/, ''), c)));
  if (L.img_backend !== 'comfy') s.disabled = true; return s;
}
async function genStudio(obj, onUse, members) {   // members (grupo): [{name, gender, img_prompt, appearance}] → abas Grupo / Um personagem
  const L = await imgOpts();
  const bg = el('div', 'modal-bg'), m = el('div', 'modal studio'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  const left = el('div', 'st-card'), pic = el('div', 'face'); face(pic, { image: obj.image, name: obj.name || 'V' });
  left.append(pic, el('b', '', obj.name || t('Você')), el('span', 'dim', obj.gender || ''));
  const mid = el('div', 'st-main');
  const sty = el('select'); STYLES.forEach(v => sty.append(new Option(t(v), v))); sty.value = obj.img_style || 'anime';
  const fr = el('select'); FRAMES.forEach(([v, n]) => fr.append(new Option(t(n), v))); fr.value = obj.img_frame || 'rosto';
  const ck = ckptSelect(L); ck.value = obj.img_ckpt && L.ckpts.includes(obj.img_ckpt) ? obj.img_ckpt : '';
  const ck_hint = el('div', 'dim st-ckh'); const showInfo = () => { const i = (L.ckpt_info || {})[ck.value || L.ckpt] || {}; ck_hint.textContent = i.desc ? i.desc + (i.good ? ' ' + i.good : '') : ''; if (i.style === 'realista' && sty.value === 'anime') sty.value = 'realista'; if (i.style === 'anime' && sty.value === 'realista') sty.value = 'anime'; };
  ck.onchange = showInfo; showInfo();
  const ns = el('label', 'chk'), nc = el('input'); nc.type = 'checkbox'; nc.checked = !!L.nsfw; ns.append(nc, t('Permitir NSFW nesta imagem'));
  const pr = el('textarea'); pr.rows = 5; pr.value = obj.img_prompt || ''; pr.placeholder = t('Tags da imagem (ex.: 1boy, short black hair, hoodie)');
  const hint = el('div', 'dim', t('Descreva em tags em inglês: corpo, cabelo, olhos, roupa, cenário. Vazio = usa a aparência.'));
  /* grupo: aba "Grupo" (quem aparece + enquadramentos para várias pessoas) e aba "Um personagem".
     O prompt do grupo é um texto só, editável: 1ª linha = contagem, cenário e ação; depois uma linha "Nome: visual" por personagem
     (cada linha dessas vira a faixa do personagem na imagem, da esquerda para a direita) */
  const isGroup = (members || []).length > 1; let mode = isGroup ? 'grupo' : 'um';
  const who = el('div', 'st-who'), whoCk = (members || []).map(mb => { const l = el('label', 'chk'), c = el('input'); c.type = 'checkbox'; c.checked = true; l.append(c, mb.name || '?'); who.append(l); c.onchange = rebuild; return c; });
  const one = el('select'); (members || []).forEach((mb, i) => one.append(new Option(mb.name || '?', i)));
  const gp = el('textarea'); gp.rows = 7; gp.placeholder = t('Cenário e ação, em tags (ex.: beach, sunset, holding hands)');
  const chosen = () => (members || []).filter((_, i) => whoCk[i].checked);
  const COUNT = /^\s*\d+\s*(girl|boy|other)s?\s*$/i;
  const parseG = () => { const lines = gp.value.split('\n').map(x => x.trim()).filter(Boolean), per = {}, gen = [];
    lines.forEach(l => { const mb = (members || []).find(x => x.name && l.toLowerCase().startsWith(x.name.toLowerCase() + ':')); if (mb) per[mb.name] = l.slice(mb.name.length + 1).trim(); else gen.push(l); });
    return { per, gen: gen.join(', ') }; };
  function rebuild() {   // marcar/desmarcar alguém: refaz a contagem e as linhas, sem perder o que foi editado
    const c = chosen(), { per, gen } = gp.value.trim() ? parseG() : { per: {}, gen: obj.img_scene || '' };
    const scene = gen.split(',').map(x => x.trim()).filter(x => x && !COUNT.test(x)).join(', ');
    gp.value = [[looksOf(c.map(mb => ({ gender: mb.gender }))), scene].filter(Boolean).join(', '), ...c.map(mb => mb.name + ': ' + (per[mb.name] ?? looksOf([mb])))].join('\n'); }
  const fillFrames = () => { const keep = fr.value; fr.innerHTML = '';
    const list = mode === 'grupo' ? [...GFRAMES, ...(nc.checked ? GFRAMES_HOT : [])] : FRAMES;
    list.forEach(([v, n]) => fr.append(new Option(t(n), v))); fr.value = list.some(([v]) => v === keep) ? keep : list[0][0]; };
  nc.addEventListener('change', fillFrames);
  const tabs = el('div', 'mtabs st-tabs'), tg = el('button', 'mtab', t('Grupo')), to = el('button', 'mtab', t('Um personagem')); tg.type = to.type = 'button'; tabs.append(tg, to);
  const gBox = el('div', 'st-mode'), oBox = el('div', 'st-mode');
  const setMode = m => { mode = m; tg.classList.toggle('on', m === 'grupo'); to.classList.toggle('on', m === 'um'); gBox.hidden = m !== 'grupo'; oBox.hidden = m !== 'um'; fillFrames(); };
  tg.onclick = () => setMode('grupo'); to.onclick = () => setMode('um');
  const promptNow = () => { if (mode === 'grupo') return chosen().length < 2 ? '' : parseG().gen;   // o visual de cada um vai na faixa dele (regions)
    if (isGroup) { const mb = members[+one.value] || {}; return [mb.img_prompt || mb.appearance || '', pr.value.trim()].filter(Boolean).join(', '); }
    return pr.value || obj.appearance || obj.about || ''; };
  const row = el('div', 'row st-act'), no = el('button', 'btn ghost', t('Fechar')), use = el('button', 'btn ghost', t('Usar esta')), go = lbl(el('button', 'btn gen'), t('✨ Gerar'));
  let got = ''; use.disabled = true;
  go.onclick = async () => { go.disabled = true; go.textContent = S.status.comfy ? t('Gerando… (~30 s)') : t('Gerando… (~1–2 min; o chat pausa)');
    const prompt = promptNow(); if (!prompt) { toast(mode === 'grupo' ? t('Escolha pelo menos 2 personagens.') : t('Preencha o prompt da imagem (ou a aparência) primeiro.')); go.disabled = false; lbl(go, t('✨ Gerar')); return; }
    let regions; if (mode === 'grupo') { const { per, gen } = parseG(), scene = gen.split(',').map(x => x.trim()).filter(x => x && !COUNT.test(x)).join(', ');
      regions = chosen().map(mb => [per[mb.name] ?? looksOf([mb]), scene].filter(Boolean).join(', ')); }   // cada um numa faixa da imagem, da esquerda para a direita
    try { const r = await api('/api/portrait', { method: 'POST', body: { style: sty.value, frame: fr.value, ckpt: ck.value, nsfw: nc.checked, prompt, regions } }); got = r.image; face(pic, { image: got }); use.disabled = false; }
    catch (e) { toast(t('Não deu para gerar: ') + e.message, 6000); } go.disabled = false; lbl(go, t('✨ Gerar de novo')); };
  use.onclick = () => { Object.assign(obj, { img_style: sty.value, img_ckpt: ck.value }, mode === 'grupo' ? { img_scene: gp.value.trim(), img_gframe: fr.value } : { img_prompt: pr.value, img_frame: fr.value }); onUse(got); bg.remove(); };
  no.onclick = () => bg.remove();
  row.append(el('span', 'grow'), no, use, go);
  const two = el('div', 'two'); two.append(field(t('Enquadramento'), fr), field(t('Estilo da imagem'), sty));
  const head = el('div', 'st-head'); ns.classList.add('st-nsfw');
  if (!isGroup) { head.append(el('h2', '', t('Gerar imagem')), ns); mid.append(head, field(t('Modelo de imagem'), ck), ck_hint, two, field(t('Prompt da imagem'), pr), hint, row); m.append(left, mid); return; }
  pr.value = ''; pr.placeholder = t('Extra para este personagem (opcional): roupa, pose, cenário');
  gBox.append(field(t('Quem aparece'), who), field(t('Prompt: base, cenário e ação'), gp));
  oBox.append(field(t('Personagem'), one), field(t('Extra'), pr));
  head.append(tabs, ns);
  mid.append(el('h2', '', t('Gerar imagem')), head, field(t('Modelo de imagem'), ck), ck_hint, two, gBox, oBox, row); m.append(left, mid);
  const saved = String(obj.img_scene || '');   // texto salvo da última vez (ou só o cenário, no formato antigo)
  if ((members || []).some(mb => mb.name && saved.toLowerCase().includes('\n' + mb.name.toLowerCase() + ':'))) gp.value = saved; else rebuild();
  setMode('grupo'); if (obj.img_gframe && [...fr.options].some(o => o.value === obj.img_gframe)) fr.value = obj.img_gframe;
}
/* círculos dos perfis ao lado da busca: o principal à esquerda, o último usado no centro, + à direita (perfil novo rápido).
   Cada um mostra a foto ou a inicial (Você → V, You → Y, senão a inicial do nome); o ativo tem o anel */
function pDot(u, on, main) {
  const b = el('button', 'ubtn' + (on ? ' on' : '')); b.type = 'button'; b.style.backgroundImage = u.image ? `url("${imgUrl(u.image)}")` : '';
  if (!u.image) { const n = (u.name || '').trim(); b.textContent = (!n || n === 'Você') ? t('Você').slice(0, 1) : n.slice(0, 1).toUpperCase(); }
  const g = [0, 1].find(i => G_ALIAS[i].test(String(u.gender || '').trim()));
  b.title = [(main ? '★ ' : '') + (u.name || t('Você')), u.age && t('{0} anos', u.age), g != null ? GENDERS()[g] : u.gender].filter(Boolean).join(' · ') + '\n' + (on ? t('Clique: editar · botão direito: trocar de perfil') : t('Clique: usar este perfil · botão direito: trocar de perfil'));
  b.onclick = () => on ? userModal() : useProfile(u); b.oncontextmenu = profileMenu; return b;
}
async function userBtn() {
  const box = $('#pdots'); if (!box) return; let d; try { d = await api('/api/profiles'); } catch { return; }
  const main = d.list.find(x => x.id === d.main), mid = d.list.filter(x => x.id !== d.main).sort((a, b) => (b.used || 0) - (a.used || 0))[0];
  const add = el('button', 'ubtn padd'); add.type = 'button'; add.textContent = '+'; add.title = t('Novo perfil'); add.onclick = quickProfile; add.oncontextmenu = profileMenu;
  box.replaceChildren(pDot(main, main.id === d.active, true), ...(mid ? [pDot(mid, mid.id === d.active)] : []), add);
}
/* + : perfil novo só com o nome (o resto depois, clicando no círculo); "Mais opções" abre a janela completa */
async function quickProfile() {
  const bg = el('div', 'modal-bg'), m = el('div', 'modal qprof'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  const nm = el('input'); nm.placeholder = t('Nome'); const lk = el('label', 'chk'), cb = el('input'); cb.type = 'checkbox'; lk.append(cb, t('Ver também os personagens do perfil principal'));
  const row = el('div', 'row'), more = el('button', 'btn ghost', t('Mais opções')), no = el('button', 'btn ghost', t('Cancelar')), ok = el('button', 'btn', t('Criar'));
  more.style.marginRight = 'auto'; more.onclick = () => { bg.remove(); userModal(true); }; no.onclick = () => bg.remove();
  ok.onclick = async () => { if (!nm.value.trim()) return toast(t('Dê um nome ao perfil')); const d = await api('/api/profiles');
    await api('/api/profiles', { method: 'POST', body: { name: nm.value.trim(), img_style: 'anime', inherit: cb.checked ? [d.main] : [] } }); bg.remove(); toast(t('Perfil: {0}', nm.value.trim())); userBtn();
    goHome(); };
  nm.onkeydown = e => { if (e.key === 'Enter') ok.click(); };
  row.append(more, no, ok); m.append(el('h2', '', t('Novo perfil')), field(t('Nome'), nm), lk, row); nm.focus();
}
/* perfis do "Você": botão direito no avatar troca na hora; o ativo é o padrão das conversas novas */
const pItem = (u, on, main) => { const s = el('span', 'fmi'), f = el('span', 'pface'); face(f, u); s.append(f, (u.name || '').trim() || t('Você'));
  if (main) { const st = el('span', 'pmain', '★'); st.title = t('Perfil principal'); s.append(st); } if (on !== undefined) s.append(el('span', 'fchk', on ? '✓' : '')); return s; };
/* trocar de perfil: cada um tem os seus personagens e conversas, então volta para a tela de cards */
async function useProfile(u) {
  await api(`/api/profiles/${u.id}/use`, { method: 'POST' }); toast(t('Perfil: {0}', u.name || t('Você'))); userBtn(); goHome();
}
/* volta para a tela de cards (início ou uma pasta), sem filtros de tag */
function goHome(folder = '') { S.folder = folder; S.tags = []; S.xtags = []; if (location.hash && location.hash !== '#/') location.hash = '#/'; else explore(); }
async function profileMenu(e) {
  e.preventDefault(); const d = await api('/api/profiles');
  popMenu(e, t('Perfis'), [...d.list.map(u => [pItem(u, u.id === d.active, u.id === d.main), () => u.id !== d.active && useProfile(u)]),
    ['+ ' + t('Novo perfil'), () => userModal(true)]]);
}
/* 👤 "Você" padrão: nome, gênero, idade, sobre e rosto com que as conversas novas começam. Em cima, os perfis (clique troca) */
async function userModal(isNew) {
  const d = await api('/api/profiles'), u = isNew ? { name: '', img_style: 'anime' } : d.list.find(x => x.id === d.active);
  const old = $('#umodal'); if (old) old.remove();
  const bg = el('div', 'modal-bg'), m = el('div', 'modal'); bg.id = 'umodal'; bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  const tabs = el('div', 'ptabs');
  d.list.forEach(x => { const b = el('button', 'ptab' + (!isNew && x.id === d.active ? ' on' : '')); b.append(pItem(x, undefined, x.id === d.main)); b.title = t('Usar este perfil');
    b.onclick = async () => { if (!isNew && x.id === d.active) return; if (x.id !== d.active) await useProfile(x); userModal(); }; tabs.append(b); });
  const nb = el('button', 'ptab' + (isNew ? ' on' : ''), '+ ' + t('Novo perfil')); nb.onclick = () => userModal(true); tabs.append(nb);
  m.append(tabs);
  m.append(el('h2', '', isNew ? t('Novo perfil') : (u.name || '').trim() ? t('Você ({0})', u.name.trim()) : t('Você (padrão)')), el('p', 'dim', t('Conversas novas começam com estes dados. Mudanças feitas dentro de uma conversa ficam só nela.')));
  if (!isNew) {                                                   // estrela: o principal abre com o app e não pode ser apagado
    const mr = el('div', 'pmainrow');
    if (u.id === d.main) mr.append(el('span', 'dim', '★ ' + t('Perfil principal: abre junto com o app e não pode ser apagado.')));
    else { const mb = el('button', 'btn ghost sm', '★ ' + t('Tornar principal')); mb.onclick = async () => { await api(`/api/profiles/${u.id}/main`, { method: 'POST' }); toast(t('Perfil principal: {0}', u.name || t('Você'))); userModal(); }; mr.append(mb); }
    m.append(mr);
  }
  let inherit = [];
  if (isNew) {                                                    // herdar: os mesmos personagens de outros perfis (as conversas não vêm)
    const box = el('div', 'pinherit');
    d.list.forEach(x => { const lb = el('label', 'chk pinh'), cb = el('input'); cb.type = 'checkbox'; cb.onchange = () => { inherit = cb.checked ? [...inherit, x.id] : inherit.filter(y => y !== x.id); }; lb.append(cb, pItem(x, undefined, x.id === d.main)); box.append(lb); });
    m.append(field(t('Herdar personagens de'), box), el('p', 'dim', t('Os personagens ficam compartilhados (editar num perfil muda nos dois); as conversas são de cada perfil. Para separar um, botão direito no card → Tornar independente neste perfil.')));
  }
  m.append(faceEditor(u, () => {}));
  const nm = el('input'); nm.value = u.name || ''; const ag = el('input'); ag.value = u.age || ''; const g = genderField(u.gender);
  const ap = el('textarea'); ap.value = u.appearance || ''; ap.rows = 3; ap.placeholder = t('Corpo, rosto, cabelo, olhos, roupas… (usada nas imagens de cena)');
  const ab = el('textarea'); ab.value = u.about || ''; ab.placeholder = t('História, personalidade, gostos…');
  const r3 = el('div', 'three'); r3.append(field(t('Nome'), nm), field(t('Idade'), ag), field(t('Gênero'), g.node)); m.append(r3, field(t('Aparência'), ap), field(t('Sobre você'), ab));
  const row = el('div', 'row'), no = el('button', 'btn ghost', t('Cancelar')), ok = el('button', 'btn', t('Salvar'));
  if (!isNew && d.list.length > 1 && u.id !== d.main) { const del = el('button', 'btn ghost', t('Apagar perfil')); del.style.marginRight = 'auto'; del.style.color = 'var(--bad)';
    del.onclick = async () => { if (!(await ask(t('Apagar o perfil "{0}"? Os personagens que só ele tem e as conversas dele vão para a lixeira do perfil principal.', u.name || t('Você')), t('Apagar'), true))) return;
      await api('/api/profiles/' + u.id, { method: 'DELETE' }); userBtn(); userModal(); goHome(); };
    row.append(del); }
  no.onclick = () => bg.remove();
  ok.onclick = async () => { const body = { name: nm.value, age: ag.value, gender: g.value, appearance: ap.value, about: ab.value, image: u.image || '', img_prompt: u.img_prompt || '', img_style: u.img_style || 'anime' };
    if (isNew && !nm.value.trim()) return toast(t('Dê um nome ao perfil'));
    if (isNew) body.inherit = inherit;
    await api(isNew ? '/api/profiles' : '/api/user', { method: 'POST', body }); bg.remove(); toast(t('Salvo')); userBtn();
    if (isNew) goHome(); };
  row.append(no, ok); m.append(row);
}
/* gênero: lista masculino / feminino / outro (outro abre um campo para especificar) */
const GENDERS = () => [t('Masculino'), t('Feminino'), t('Outro')];
const G_ALIAS = { 0: /^(masculino|male|homem|man|m)$/i, 1: /^(feminino|female|mulher|woman|f)$/i };
function genderField(value) {
  const box = el('div', 'gsel'), sel = el('select'), other = el('input'); other.placeholder = t('Especifique (opcional)');
  sel.append(new Option('—', '')); GENDERS().forEach(g => sel.append(new Option(g, g)));
  const v = String(value || '').trim(); let idx = [0, 1].find(i => G_ALIAS[i].test(v));
  if (idx != null) sel.value = GENDERS()[idx]; else if (v && v.toLowerCase() !== t('Outro').toLowerCase()) { sel.value = t('Outro'); other.value = v; } else sel.value = v ? t('Outro') : '';
  const sync = () => { other.hidden = sel.value !== t('Outro'); }; sel.onchange = sync; sync(); box.append(sel, other);
  // salvo em português ou em inglês (Male/Female), que o servidor reconhece para as imagens em qualquer idioma
  const canon = i => LANG === 'pt' ? ['Masculino', 'Feminino'][i] : ['Male', 'Female'][i];
  return { node: box, get value() { const i = GENDERS().indexOf(sel.value); return i === 0 || i === 1 ? canon(i) : sel.value === t('Outro') ? (other.value.trim() || t('Outro')) : sel.value; } };
}
function field(label, input) { const l = el('label', 'f'); l.append(el('span', '', label), input); return l; }
function drawPanel(right) {
  if (!right) return; const b = S.bot, c = S.chat, st = c.state || {}, keep = [...right.querySelectorAll('details.sec')].map(d => d.open); right.innerHTML = '';
  const lastEx = [...c.msgs].reverse().find(m => m.role === 'bot' && m.expr), exA = lastEx && (b.assets || []).find(a => a.name === lastEx.expr);
  const f = el('div', 'face'); face(f, exA ? { image: exA.image, name: b.name } : b); if (exA) f.title = exA.name; right.append(f, el('h2', '', b.name), el('p', 'short', b.short || ''));
  if (S.members) { f.classList.add('gface'); f.style.backgroundImage = ''; f.textContent = ''; groupFace(f);
    const ml = el('div', 'members'); S.members.forEach(mb => { const a = el('div', 'mem'), fa = el('span', 'fav'); face(fa, mb); a.title = [mb.identity, mb.short].filter(Boolean).join(' — '); a.append(fa, el('span', '', mb.name)); ml.append(a); });
    const ed = el('a', 'btn ghost sm', t('Editar grupo')); ed.href = '#/criar/' + b.id; right.append(ml, ed); }
  else { const ed = el('a', 'btn ghost sm', t('Editar personagem')); ed.href = '#/criar/' + b.id; right.append(ed); }
  let n = 0; const o = d => keep.length ? keep[n++] : d;
  // afinidade e segredos
  if ((b.modules || {}).affinity) {
    const [d, body] = sec(t('Afinidade'), o(true)); const a = st.affinity || 0, m = el('div', 'meter'), bar = el('i');
    bar.style.left = '50%'; bar.style.width = '0'; if (a >= 0) bar.style.width = (a / 2) + '%'; else { bar.style.left = (50 + a / 2) + '%'; bar.style.width = (-a / 2) + '%'; }
    m.append(bar); body.append(el('div', 'row', ''), m); body.firstChild.append(el('b', '', t(stageOf(a))), el('span', 'dim', a + ' / 100'));
    if ((b.modules || {}).secret && (b.secrets || []).length) { const lv = Math.max(0, Math.min(5, Math.floor((a + 20) / 20))); body.append(el('div', 'dim', t('Nível de acesso {0} · segredos liberados {1}/{2}', lv, (b.secrets || []).filter(s => s.level <= lv).length, b.secrets.length))); }
    const inp = el('input'); inp.type = 'number'; inp.min = -100; inp.max = 100; inp.value = a; inp.onchange = async () => { S.chat = await api(`/api/chats/${c.id}/state`, { method: 'POST', body: { affinity: +inp.value } }); drawPanel(right); };
    body.append(field(t('Ajustar à mão'), inp)); right.append(d);
  } else if ((b.modules || {}).secret && (b.secrets || []).length) {
    const [d, body] = sec(t('Segredos'), o(true)), inp = el('input'); inp.type = 'number'; inp.min = 0; inp.max = 5; inp.value = st.unlocked || 0;
    inp.onchange = async () => { S.chat = await api(`/api/chats/${c.id}/state`, { method: 'POST', body: { unlocked: +inp.value } }); drawPanel(right); };
    body.append(field(t('Nível de acesso (0–5)'), inp), el('div', 'dim', t('Liberados: {0}/{1}', (b.secrets || []).filter(s => s.level <= (st.unlocked || 0)).length, b.secrets.length))); right.append(d);
  }
  // painel de status: variáveis de jogo
  if ((b.modules || {}).status && (b.vars || []).length) {
    const [d, body] = sec(t('Status'), o(true)), cur = st.vars || {};
    b.vars.forEach(v => { const val = cur[v.key] ?? v.default, row = el('div', 'stat');
      row.append(el('span', 'dim', v.label), el('b', '', String(val)));
      body.append(row);
      if (v.min != null && v.max != null && !isNaN(+val)) { const m = el('div', 'meter'), bar = el('i'); bar.style.left = '0'; bar.style.width = Math.max(0, Math.min(100, (val - v.min) / ((v.max - v.min) || 1) * 100)) + '%'; m.append(bar); body.append(m); } });
    right.append(d);
  }
  // afinidade por personagem do elenco
  if ((b.modules || {}).affinity && (b.cast || []).length) {
    const [d, body] = sec(t('Elenco'), o(true)), ab = st.aff_by || {};
    b.cast.forEach(x => { const a = ab[x.name] || 0, row = el('div', 'row'); row.append(el('b', '', x.name), el('span', 'dim', t(stageOf(a)) + ' · ' + a)); body.append(row);
      const m = el('div', 'meter'), bar = el('i'); bar.style.left = '50%'; bar.style.width = '0'; if (a >= 0) bar.style.width = (a / 2) + '%'; else { bar.style.left = (50 + a / 2) + '%'; bar.style.width = (-a / 2) + '%'; } m.append(bar); body.append(m); });
    right.append(d);
  }
  // nota da conversa: entra em toda resposta, só nesta conversa
  { const [d, body] = sec(t('Nota da conversa') + (c.note ? ' ●' : ''), o(!!c.note)), ta = el('textarea');
    ta.value = c.note || ''; ta.rows = 3; ta.placeholder = t('Ex.: a cena é à noite; ela está desconfiada; ritmo lento.');
    body.append(el('div', 'dim', t('Entra em toda resposta, só nesta conversa. Use para guiar a cena: tom, ritmo, o que deve acontecer.')), ta);
    const sv = el('button', 'btn sm', t('Salvar')); sv.onclick = async () => { S.chat = await api(`/api/chats/${c.id}/note`, { method: 'POST', body: { note: ta.value } }); toast(t('Nota salva')); drawPanel(right); };
    body.append(sv); right.append(d); }
  // diário do personagem: entradas em 1ª pessoa escritas pelo modelo, guardadas na conversa
  { const di = c.diary || [], [d, body] = sec(t('Diário') + (di.length ? ' · ' + di.length : ''), o(false));
    body.append(el('div', 'dim', t('O personagem escreve o que pensa de verdade sobre o que aconteceu até aqui. Só você lê; não entra nas respostas.')));
    let who = null; if (S.members) { who = el('select'); S.members.forEach(mb => who.append(new Option(mb.name, mb.name))); const lw = di.at(-1); if (lw) who.value = lw.who; body.append(field(t('Quem escreve'), who)); }
    const wr = el('button', 'btn sm', t('Escrever no diário'));
    wr.onclick = async () => { wr.disabled = true; wr.textContent = t('Escrevendo…');
      try { S.chat = await api(`/api/chats/${c.id}/diary`, { method: 'POST', body: { who: who ? who.value : '' } }); drawPanel(right); }
      catch (e) { toast(e.message, 5000); wr.disabled = false; wr.textContent = t('Escrever no diário'); } };
    body.append(wr);
    [...di].reverse().forEach((x, i) => { const it = el('div', 'dentry' + (i ? '' : ' open')), hd = el('div', 'dhead');
      hd.append(el('b', '', new Date(x.at * 1000).toLocaleString(LOCALES[LANG], { dateStyle: 'medium', timeStyle: 'short' }) + (S.members && x.who ? ' · ' + x.who : '')));
      const del = el('button', 'btn ghost sm', '×'); del.title = t('Apagar entrada');
      del.onclick = async e => { e.stopPropagation(); if (!(await ask(t('Apagar esta entrada do diário?'), t('Apagar'), true))) return; S.chat = await api(`/api/chats/${c.id}/diary`, { method: 'POST', body: { delete: x.id } }); drawPanel(right); };
      hd.append(del); hd.onclick = () => it.classList.toggle('open');
      
      const tx = el('div', 'dtext'); tx.append(rich(x.text)); tx.onclick = hd.onclick; it.append(hd, tx); body.append(it); });
    right.append(d); }
  // você
  { const [d, body] = sec(t('Você'), o(false)), per = c.persona || {}, inputs = {};
    body.append(el('div', 'dim', t('Só nesta conversa. O padrão das conversas novas fica no botão 👤 do topo.')));
    const pf = faceEditor(per, img => { per.image = img; });
    body.append(pf);
    [['name', t('Nome')], ['gender', t('Gênero')], ['age', t('Idade')], ['relation', t('Relação com {0}', b.name)]].forEach(([k, lab]) => { if (k === 'gender') { const g = genderField(per.gender); inputs.gender = g; body.append(field(lab, g.node)); return; } const i = el('input'); i.value = per[k] || ''; inputs[k] = i; body.append(field(lab, i)); });
    const ap = el('textarea'); ap.value = per.appearance || ''; ap.rows = 3; ap.placeholder = t('Corpo, rosto, cabelo, olhos, roupas… (usada nas imagens de cena)'); inputs.appearance = ap; body.append(field(t('Aparência'), ap));
    const ab = el('textarea'); ab.value = per.about || ''; ab.placeholder = t('História, personalidade, gostos…'); inputs.about = ab; body.append(field(t('Sobre você'), ab));
    const sv = el('button', 'btn sm', t('Salvar')); sv.onclick = async () => { const p = { image: per.image || '', img_prompt: per.img_prompt || '' }; for (const k in inputs) p[k] = inputs[k].value; S.chat = await api(`/api/chats/${c.id}/persona`, { method: 'POST', body: p }); toast(t('Salvo')); drawMsgs(); };
    const rs = el('button', 'btn ghost sm', t('Usar um perfil')); const useP = async u => { S.chat = await api(`/api/chats/${c.id}/persona`, { method: 'POST', body: { name: u.name, gender: u.gender, age: u.age, appearance: u.appearance || '', about: u.about, image: u.image || '', img_prompt: u.img_prompt || '' } }); drawMsgs(); drawPanel(right); };
    rs.onclick = async e => { const d = await api('/api/profiles'); if (d.list.length < 2) return useP(d.list[0]); popMenu(e, t('Usar um perfil'), d.list.map(u => [pItem(u, u.id === d.active), () => useP(u)])); };
    const rw = el('div', 'row'); rw.append(rs, sv); body.append(rw); right.append(d); }
  // contexto: quanto do limite do modelo a próxima resposta usa (preenchido por drawCtx)
  { const [d, body] = sec(t('Contexto'), o(false)), ctxb = el('div'); ctxb.id = 'ctxbody'; ctxb.className = 'ctxin'; d.ontoggle = () => d.open && drawCtx();
    const vp = el('button', 'btn ghost sm', t('Ver o prompt')); vp.title = t('O texto exato que a próxima resposta manda ao modelo'); vp.onclick = promptModal;
    body.append(ctxb, vp); right.append(d); drawCtx(); loadCtx(); }
  // memória
  { const [d, body] = sec(t('Memória'), o(false));
    body.append(el('div', 'dim', t('Fatos fixos desta conversa (o personagem nunca esquece):')));
    const le = listEditor(c.facts || [], t('Ex.: prometeu voltar ao porto em três dias')); body.append(le.box);
    const sv = el('button', 'btn sm', t('Salvar fatos')); sv.onclick = async () => { S.chat = await api(`/api/chats/${c.id}/facts`, { method: 'POST', body: { facts: le.get() } }); toast('Fatos salvos'); }; body.append(sv);
    body.append(el('div', 'dim', t('Resumo automático:')), el('div', 'summary', c.summary || t('— ainda curto demais para resumir —')));
    body.append(el('div', 'dim', S.status.emb ? t('● Memória longa ligada (busca nas conversas antigas)') : t('○ Memória longa desligada')));
    right.append(d); }
  // histórias (lorebook)
  { const [d, body] = sec(t('Histórias'), o(false));
    if ((b.lore || []).length) b.lore.forEach(e => { const x = el('div'); x.append(el('b', '', e.keys.join(', ') + ': '), e.text.slice(0, 160) + (e.text.length > 160 ? '…' : '')); body.append(x); });
    else body.append(el('div', 'dim', t('Nenhuma entrada. Adicione no criador (Histórias e mundo).')));
    right.append(d); }
  // modelo
  { const [d, body] = sec(t('Modelo'), o(false)); modelBox(body); right.append(d); }
}
/* "Ver o prompt": o que a próxima resposta mandaria ao modelo (só leitura, com copiar) */
async function promptModal() {
  let r; try { r = await api(`/api/chats/${S.chat.id}/prompt`); } catch (e) { toast(e.message); return; }
  const bg = el('div', 'modal-bg'), m = el('div', 'modal wide pview'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  const R = { system: t('Sistema'), user: t('Usuário'), assistant: t('Modelo') };
  m.append(el('h2', '', t('Prompt da próxima resposta')), el('p', 'dim', t('Só leitura. É o que o modelo recebe se você enviar agora (sem a sua mensagem nova).')));
  const box = el('div', 'pmsgs'); r.messages.forEach(x => { const it = el('div', 'pm ' + x.role); it.append(el('b', '', R[x.role] || x.role), el('pre', '', x.content)); box.append(it); }); m.append(box);
  const row = el('div', 'row'), cp = el('button', 'btn ghost', t('Copiar')), cl = el('button', 'btn', t('Fechar'));
  cp.onclick = () => copyText(r.messages.map(x => `### ${x.role}\n${x.content}`).join('\n\n'));
  cl.onclick = () => bg.remove(); row.append(cp, cl); m.append(row);
}
/* medidor de contexto: o servidor monta o prompt da próxima resposta e diz quanto cada parte ocupa */
const CTX_PARTS = () => [['sheet', t('Ficha e regras'), '#8b6cff'], ['facts', t('Fatos fixos'), '#c78bff'], ['summary', t('Resumo'), '#5fb3ff'], ['recall', t('Lembranças'), '#4fd1c5'],
  ['lore', t('Histórias'), '#7fd39a'], ['history', t('Mensagens'), '#f2c86b'], ['extra', t('Instruções do turno'), '#f0957a']];
let ctxSeq = 0;
function loadCtx() {
  const id = S.chat && S.chat.id, n = ++ctxSeq; if (!id) return; clearTimeout(loadCtx.tm);
  loadCtx.tm = setTimeout(async () => { let x; try { x = await api(`/api/chats/${id}/context`); } catch { return; }
    if (n !== ctxSeq || !S.chat || S.chat.id !== id) return; S.ctx = x; drawCtx(); }, 300);
}
function drawCtx() {
  const x = S.ctx; if (!x) return;
  const k = x.real ? x.real / (x.total || 1) : 1, used = x.real || x.total, ta = $('#input');      // estimativa das partes ajustada à contagem real
  const draft = ta && ta.value.trim() ? Math.round((ta.value.length / 3.3 + 4) * k) : 0;
  const fmt = v => Math.round(v).toLocaleString(LOCALES[LANG]), pct = v => Math.max(0, Math.min(100, v / x.ctx * 100)), over = used + draft + x.reply > x.ctx;
  const head = t('Contexto: {0} de {1} tokens ({2}%)', fmt(used + draft), fmt(x.ctx), Math.round((used + draft) / x.ctx * 100));
  const bar = $('#ctxbar');
  if (bar) { const [u, d, r] = bar.children; bar.classList.toggle('over', over);
    u.style.width = pct(used) + '%'; d.style.left = pct(used) + '%'; d.style.width = pct(draft) + '%'; r.style.left = pct(used + draft) + '%'; r.style.width = pct(x.reply) + '%';
    bar.title = head + '\n' + t('Reserva para a resposta: {0}', fmt(x.reply)) + (x.exact ? '' : '\n' + t('(estimado: o modelo está desligado)')); }
  const body = $('#ctxbody'); if (!body || !body.closest('details').open) return; body.innerHTML = '';                 // seção fechada: só a barra
  body.append(el('div', over ? 'bad' : '', head), el('div', 'dim', x.exact ? t('Contado pelo modelo.') : t('Estimado: o modelo está desligado.')));
  const stack = el('div', 'ctxstack'), legend = el('div', 'ctxleg');
  const row = (label, v, color, cls) => { const sw = el('i', cls || ''); if (color) sw.style.background = color; const r = el('div'); r.append(sw, el('span', '', label), el('b', '', fmt(v))); legend.append(r); };
  CTX_PARTS().forEach(([key, label, color]) => { const v = x.parts[key] * k; if (!v) return;
    const seg = el('i'); seg.style.width = pct(v) + '%'; seg.style.background = color; seg.title = label + ': ' + fmt(v); stack.append(seg);
    row(key === 'history' ? t('Mensagens ({0} de {1})', x.in, x.msgs) : label, v, color); });
  if (draft) { const seg = el('i', 'dr'); seg.style.width = pct(draft) + '%'; stack.append(seg); row(t('Rascunho'), draft, '', 'dr'); }
  const rs = el('i', 'rs'); rs.style.width = pct(x.reply) + '%'; rs.title = t('Reserva para a resposta: {0}', fmt(x.reply)); stack.append(rs);
  row(t('Reserva para a resposta'), x.reply, '', 'rs'); row(t('Livre'), Math.max(0, x.ctx - used - draft - x.reply), '', 'free');
  body.append(stack, legend);
  if (x.summarized) body.append(el('div', 'dim', t('{0} mensagens antigas entram só pelo resumo.', x.summarized)));
  if (x.out) body.append(el('div', 'dim', t('{0} mensagens antigas ficaram fora: o modelo só as vê pela memória longa, até o próximo resumo.', x.out)));
  if (over) body.append(el('div', 'bad', t('Passou do limite do modelo. Aumente o contexto em ⚙ Configurações ou diminua a resposta máxima.')));
}
async function modelBox(body) {
  const cfg = await api('/api/config'), ch = el('button', 'btn ghost sm', (cfg.model ? cfg.model.split(/[\\/]/).pop().replace(/\.gguf$/, '') : t('nenhum')) + ' ▾');
  ch.onclick = e => { e.stopPropagation(); modelMenu(ch); }; const mf = field(t('Modelo'), ch); mf.title = t('Modelo de texto em uso. Clique para trocar; vale para todas as conversas.'); body.append(mf);
  const H = CFG_HINTS();                                          // as mesmas dicas das configurações
  const num = (k, label, min, max, step) => { const i = el('input'); i.type = 'number'; i.min = min; i.max = max; i.step = step; i.value = cfg[k]; i.onchange = async () => { const c = await api('/api/config', { method: 'POST', body: { [k]: i.value } }); cfg[k] = c[k]; i.value = c[k]; }; const f = field(label, i); f.title = H[k] || ''; body.append(f); };
  num('temperature', t('Temperatura (criatividade)'), 0.1, 2, 0.05); num('max_tokens', t('Tamanho máximo da resposta (tokens)'), 100, 2000, 50); num('min_p', 'min_p', 0, 0.5, 0.01);
  const lk = el('label', 'chk'), cb = el('input'); cb.type = 'checkbox'; cb.checked = cfg.lock; cb.onchange = () => api('/api/config', { method: 'POST', body: { lock: cb.checked } });
  lk.append(cb, t('Trava de RP (só se o modelo desviar)')); lk.title = H.lock; body.append(lk);
}
function listEditor(items, ph, multi) {
  const box = el('div', 'list-ed'), add = lbl(el('button', 'btn ghost sm'), t('+ adicionar'));
  const row = v => { const it = el('div', 'it'), i = el(multi ? 'textarea' : 'input'); i.value = v || ''; i.placeholder = ph; const x = el('button', 'btn ghost sm', '×'); x.type = 'button'; x.onclick = () => it.remove(); it.append(i, x); box.insertBefore(it, add); };
  add.type = 'button'; add.onclick = () => row(''); box.append(add); (items || []).forEach(row);
  return { box, get: () => [...box.querySelectorAll('.it')].map(it => it.firstChild.value.trim()).filter(Boolean),
    add: v => { const empty = [...box.querySelectorAll('.it')].find(it => !it.firstChild.value.trim()); if (empty) empty.firstChild.value = v; else row(v); } };
}

/* ---------- criador ---------- */
/* ---------- tela de loading: estrela que gira com rastro, solta estrelinhas, e o progresso real das etapas ---------- */
const STAR_SVG = '<svg viewBox="0 0 64 64"><path d="M32 4 C34.6 22 42 29.4 60 32 C42 34.6 34.6 42 32 60 C29.4 42 22 34.6 4 32 C22 29.4 29.4 22 32 4Z"/></svg>';
let bootT = 0, sparkT = 0, sparkI = 0;
function sparks() {
  const host = $('#boot-star'); if (!host || $('#boot').hidden) return;
  const n = 6 + (Math.random() * 3 | 0);
  for (let i = 0; i < n; i++) {
    const sp = el('span', 'spark'); sp.innerHTML = STAR_SVG; host.append(sp);
    const a = (i / n) * Math.PI * 2 + Math.random() * .6, d = 50 + Math.random() * 60, sz = .55 + Math.random() * .45, rot = (Math.random() - .5) * 540;
    sp.animate([{ transform: 'translate(0,0) scale(.1) rotate(0deg)', opacity: 0 }, { offset: .15, opacity: 1, transform: `translate(${Math.cos(a) * d * .25}px,${Math.sin(a) * d * .25}px) scale(${sz}) rotate(${rot * .2}deg)` },
      { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d + 10}px) scale(${sz * .4}) rotate(${rot}deg)`, opacity: 0 }],
      { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => sp.remove();
  }
}
/* primeira vez (ou faltando algo): baixar o motor e um modelo com um clique, ou escolher um .gguf que já tem */
function setupPanel(su) {
  $('#boot .prog').hidden = true; const box = $('#boot-setup'); box.hidden = false;
  const dl = su.downloads || {}, gb = x => x >= 1 ? x.toFixed(1) + ' GB' : Math.round(x * 1000) + ' MB';
  const prog = d => { const w = el('div', 'su-prog'); if (!d) return w; const pct = d.total ? d.done / d.total : 0; const bar = el('div', 'bar'), i = el('i'); i.style.width = (pct * 100).toFixed(1) + '%'; bar.append(i);
    w.append(bar, el('span', d.state === 'erro' ? 'bad' : 'dim', d.state === 'erro' ? t('Erro: ') + d.error : d.state === 'baixando' ? t('{0}% · {1} de {2} GB', Math.round(pct * 100), (d.done / 1e9).toFixed(2), (d.total / 1e9).toFixed(2)) : t(d.state))); return w; };
  const busy = id => dl[id] && ['baixando', 'procurando', 'extraindo'].includes(dl[id].state);
  const sig = JSON.stringify([su.llama, su.model, su.emb, Object.values(dl).map(d => [d.state, Math.round((d.done / (d.total || 1)) * 200)])]);
  if (box.dataset.sig === sig) return; box.dataset.sig = sig; box.innerHTML = '';
  box.append(el('h3', '', t('Antes de conversar')));
  // 1. motor
  const s1 = el('div', 'su-step' + (su.llama ? ' done' : '')); s1.append(el('div', 'su-h', (su.llama ? '✓ ' : '1. ') + t('Motor (llama.cpp)')));
  if (!su.llama) { const b = el('button', 'btn sm', busy('llama') ? t('Baixando…') : t('Baixar automaticamente')); b.disabled = busy('llama'); b.onclick = () => api('/api/download', { method: 'POST', body: { what: 'llama' } }); s1.append(el('div', 'dim', t('Versão para este sistema: ') + su.asset), b, prog(dl.llama)); }
  box.append(s1);
  // 2. modelo
  const s2 = el('div', 'su-step' + (su.model ? ' done' : '')); s2.append(el('div', 'su-h', (su.model ? '✓ ' : '2. ') + t('Modelo de conversa')));
  if (!su.model) {
    su.catalog.filter(c => c.kind === 'model').forEach(c => { const row = el('div', 'su-cat'), b = el('button', 'btn sm ghost', busy(c.id) ? '…' : t('Baixar')); b.disabled = busy(c.id) || Object.keys(dl).some(k => k !== 'llama' && k !== 'qwenemb' && k !== 'nomic' && busy(k));
      b.onclick = () => api('/api/download', { method: 'POST', body: { id: c.id } }); const tx = el('div'); tx.append(el('b', '', c.name), el('span', 'dim', t(' · {0} · placa de {1}', gb(c.size), t(c.vram)))); if (c.desc) tx.append(el('div', 'dim su-desc', c.desc)); row.append(tx, b); s2.append(row, prog(dl[c.id])); });
    const own = lbl(el('button', 'btn ghost sm'), t('+ Já tenho um arquivo .gguf')); own.onclick = () => pickFile('model'); s2.append(own);
  }
  box.append(s2);
  // 3. memória (opcional)
  const s3 = el('div', 'su-step' + (su.emb ? ' done' : '')); s3.append(el('div', 'su-h', (su.emb ? '✓ ' : '3. ') + t('Memória longa (opcional)')));
  if (!su.emb) { const n = su.catalog.find(c => c.kind === 'emb'), b = el('button', 'btn ghost sm', busy(n.id) ? '…' : t('Baixar ({0})', gb(n.size))); b.disabled = busy(n.id); b.onclick = () => api('/api/download', { method: 'POST', body: { id: n.id } }); s3.append(el('div', 'dim', t('Faz o personagem lembrar de conversas muito antigas. Roda no processador.')), b, prog(dl[n.id])); }
  box.append(s3);
  box.append(el('div', 'dim su-note', t('Imagens (rostos) são opcionais: configure depois no menu do modelo, no topo.')));
  const go = el('button', 'btn', t('Começar')); go.disabled = !(su.llama && su.model); go.onclick = async () => { await api('/api/start', { method: 'POST' }); box.dataset.sig = ''; }; box.append(go);
}
function fmtEta(s) { return s <= 1 ? t('quase lá') : s < 60 ? t('faltam ~{0} s', s) : t('faltam ~{0} min', Math.ceil(s / 60)); }
function bootSky(sel = '#boot .sky', n = 26) {               // estrelinhas que pulsam ao fundo do loading (e do app: #sky)
  const sky = $(sel); if (!sky || sky.dataset.done) return; sky.dataset.done = 1;
  for (let i = 0; i < n; i++) { const s = el('span', 'pstar'); s.innerHTML = STAR_SVG; const z = 6 + Math.random() * 14;
    Object.assign(s.style, { left: (Math.random() * 100).toFixed(1) + '%', top: (Math.random() * 100).toFixed(1) + '%', width: z + 'px', height: z + 'px', animationDelay: (Math.random() * 4).toFixed(2) + 's', animationDuration: (2.4 + Math.random() * 2.6).toFixed(2) + 's' });
    sky.append(s); }
}
async function bootScreen(first) {
  const b = $('#boot');
  let info; try { info = await api('/api/loading'); } catch { info = null; }
  if (first && info && info.ready) return;                        // já carregado: entra direto
  b.hidden = false; b.classList.remove('out'); bootSky();
  clearTimeout(sparkT); clearInterval(sparkI); sparkT = setTimeout(() => { sparks(); sparkI = setInterval(sparks, 2600); }, 900);   // no fim de cada giro
  clearInterval(bootT); let shown = 0;
  const tick = async () => {
    try { info = await api('/api/loading'); } catch { $('#boot-l').textContent = t('Ligando o servidor…'); return; }
    const su = info.setup;
    if (!info.ready && (!su.llama || !su.model) && info.steps.every(x => x.k !== 'llm' || !x.pct)) { setupPanel(su); return; }
    $('#boot-setup').hidden = true; $('#boot .prog').hidden = false;
    let sb = $('#boot-start');
    if (!info.ready && info.phase !== 'loading' && su.llama && su.model) {         // modelo parado (não está carregando): oferece ligar
      if (!sb) { sb = el('button', 'btn', t('Ligar o modelo')); sb.id = 'boot-start'; sb.onclick = async () => { sb.disabled = true; await api('/api/start', { method: 'POST' }); }; $('#boot .prog').append(sb); }
      sb.hidden = false; sb.disabled = false; $('#boot-e').textContent = ''; $('#boot-l').textContent = info.error ? t('Erro: ') + info.error : t('O modelo está desligado.'); $('#boot-l').classList.toggle('berr', !!info.error); return;
    } else if (sb) sb.hidden = true;
    shown = Math.max(shown, info.pct); $('#boot-bar').style.width = (shown * 100).toFixed(1) + '%';
    $('#boot-l').textContent = info.error ? t('Erro: ') + info.error : `${t(info.label)} · ${Math.round(shown * 100)}%`; $('#boot-l').classList.toggle('berr', !!info.error);
    $('#boot-e').textContent = info.ready ? '' : fmtEta(info.eta);
    const ul = $('#boot-steps'); ul.innerHTML = ''; let now = false;
    info.steps.forEach(st => { const li = el('li', st.done ? 'done' : now ? '' : 'now'); if (!st.done) now = true;
      li.append(el('span', 'ic', st.done ? '✓' : '✦'), el('span', '', (st.k === 'llm' ? t('Modelo na placa') + ' · ' + (st.detail || '') : t(st.name)) + (!st.done && st.pct != null && st.pct > 0 ? ` — ${Math.round(st.pct * 100)}%` : ''))); ul.append(li); });
    if (info.ready) {
      clearInterval(bootT); $('#boot-bar').style.width = '100%'; $('#boot-l').textContent = t('Pronto · 100%');
      setTimeout(() => { b.classList.add('out'); setTimeout(() => { b.hidden = true; clearTimeout(sparkT); clearInterval(sparkI); }, 650); status(); }, 700);
    }
  };
  tick(); bootT = setInterval(tick, 350);
}

(() => {   // textos fixos da página e botão de idioma
  document.documentElement.lang = LOCALES[LANG];
  if (new URLSearchParams(location.search).get('app') === '1') { document.body.classList.add('app'); document.documentElement.classList.add('app'); }   // dentro da janela própria: fundo translúcido
  bootSky('#sky', 22);
  api('/api/version').then(v => { if (v && v.version) document.body.append(el('div', 'verwm', 'Oniria ' + v.version)); }).catch(() => {});   // marca d'água discreta
  { const pd = el('div', 'pdots'); pd.id = 'pdots'; $('#bar .bl').append(pd); userBtn(); }
  $('#search').placeholder = t('Buscar personagens…'); $('#b-import').textContent = t('Importar'); lbl($('#b-new'), t('+ Criar personagem')); $('#b-off').title = t('Desligar tudo (libera a placa)');
  $('#boot-l').textContent = t('Preparando…');
  const lb = el('select', 'btn ghost lang'); lb.title = 'Language / Idioma'; Object.entries(LANGS).forEach(([k, n]) => lb.append(new Option(n, k))); lb.value = LANG;
  lb.onchange = async () => { const nl = lb.value; try { localStorage.setItem('oniria-lang', nl); } catch {} try { await api('/api/config', { method: 'POST', body: { lang: nl } }); } catch {} location.reload(); };
  $('#b-off').before(lb);
  const gear = el('button', 'btn ghost gear', '⚙'); gear.id = 'b-cfg'; gear.title = t('Configurações'); gear.onclick = () => settingsModal(); $('#b-off').before(gear);
  api('/api/config').then(c => { if (c.lang !== LANG) api('/api/config', { method: 'POST', body: { lang: LANG } }); }).catch(() => {});   // o personagem responde no idioma da interface
})();
/* ---------- ⚙ configurações do app: geração, memória e contexto, programas e pastas, dados ---------- */
const CFG_TABS = () => [
  [t('Geração'), [['temperature', t('Temperatura (criatividade)'), 0.1, 2, 0.05], ['max_tokens', t('Tamanho máximo da resposta (tokens)'), 100, 4000, 50],
    ['top_p', 'top_p', 0, 1, 0.01], ['top_k', 'top_k', 0, 200, 1], ['min_p', 'min_p', 0, 0.5, 0.01], ['repeat_penalty', t('Penalidade de repetição'), 1, 2, 0.01], ['lock', t('Trava de RP (só se o modelo desviar)')]]],
  [t('Memória e contexto'), [['ctx', t('Janela de contexto (tokens)'), 2048, 262144, 1024], ['gpu_layers', t('Camadas na placa de vídeo (99 = todas)'), 0, 999, 1],
    ['summary_every', t('Resumo automático: a cada N mensagens que saem da janela'), 2, 200, 1], ['note_every', t('Lembrete do personagem a cada N mensagens'), 0, 50, 1],
    ['rag_top_k', t('Memória longa: trechos lembrados por resposta'), 0, 20, 1], ['rag_threshold', t('Memória longa: semelhança mínima (0 a 1)'), 0, 1, 0.01], ['rag_protect', t('Memória longa: últimas N mensagens ficam fora da busca'), 0, 100, 1]]],
  [t('Programas e pastas'), [['llama_bin', t('llama-server (vazio = automático)')], ['models_dir', t('Pasta dos modelos (vazio = models/ do Oniria)')], ['comfy_dir', t('Pasta do ComfyUI')],
    ['comfy_args', t('Argumentos extras do ComfyUI')], ['llm_url', t('Endereço do modelo de texto')], ['emb_url', t('Endereço da memória')], ['comfy_url', t('Endereço do ComfyUI')]]],
  [t('Seus dados'), null], [t('Apagar'), 'reset']];
/* ⚙ → Apagar: em massa e de vez, sempre com aviso. what = o que o servidor apaga (server.reset) */
const RESETS = () => [
  [t('Perfis'), t('Apaga todos os perfis e as conversas deles. Fica um "Você" em branco, com todos os personagens.'),
    [[t('Apagar todos os perfis'), 'profiles', t('Apagar TODOS os perfis e TODAS as conversas? Fica um perfil "Você" em branco, com os personagens. Não dá para desfazer.')]]],
  [t('Personagens'), t('Apaga personagens e grupos de todos os perfis, com as conversas deles. Perfis e pastas ficam.'),
    [[t('Apagar os criados'), 'bots', t('Apagar todos os personagens e grupos criados ou importados, de todos os perfis, com as conversas deles? Os padrão do Oniria ficam. Não dá para desfazer.')],
     [t('Apagar criados e padrão'), 'bots_all', t('Apagar TODOS os personagens e grupos, inclusive os padrão do Oniria, com as conversas deles? Não dá para desfazer.')]]],
  [t('Reset total'), t('Volta ao começo: perfis, personagens (inclusive os padrão), conversas, pastas, imagens e memória. Modelos, programas e ajustes ficam.'),
    [[t('Reset total'), 'all', t('Apagar TUDO: perfis, personagens, conversas, pastas, imagens e memória? Não dá para desfazer.')]]]];
function drawReset(body) {
  let back = false;
  RESETS().forEach(([title, desc, acts]) => {
    const box = el('div', 'rbox'), row = el('div', 'row left'); box.append(el('h3', '', title), el('p', 'dim', desc));
    acts.forEach(([label, what, warn]) => { const b = el('button', 'btn ghost sm red', label); b.title = desc;
      b.onclick = async () => { const w = what === 'all' && back ? 'all_defaults' : what;
        if (!(await ask(warn + (w === 'all_defaults' ? ' ' + t('Os personagens padrão voltam em seguida.') : ''), label, true))) return;
        try { await api('/api/reset', { method: 'POST', body: { what: w } }); } catch (e) { return toast(e.message, 6000); }
        toast(t('Apagado')); setTimeout(() => { location.hash = '#/'; location.reload(); }, 600); };
      row.append(b); });
    if (acts[0][1] === 'all') { const lk = el('label', 'chk'), cb = el('input'); cb.type = 'checkbox'; cb.onchange = () => { back = cb.checked; }; lk.append(cb, t('Trazer os personagens padrão de volta')); box.append(lk); }
    box.append(row); body.append(box);
  });
  body.append(el('p', 'dim', t('A lixeira também é esvaziada.')));
}
/* dica de cada ajuste (ao passar o mouse) */
const CFG_HINTS = () => ({
  temperature: t('Mais alta = respostas mais variadas e criativas; mais baixa = mais previsíveis e coerentes. 0,7 a 1,0 é o comum.'),
  max_tokens: t('Limite de tamanho de cada resposta. Um token é mais ou menos ¾ de uma palavra.'),
  top_p: t('Só considera as palavras mais prováveis até somar esta probabilidade. 1 = desligado; 0,9 a 0,95 corta escolhas estranhas.'),
  top_k: t('Só considera as K palavras mais prováveis a cada passo. 0 = desligado.'),
  min_p: t('Descarta palavras muito menos prováveis que a melhor opção. 0,05 a 0,1 deixa o texto limpo sem perder criatividade.'),
  repeat_penalty: t('Evita repetir palavras e frases. 1 = desligado; acima de 1,15 o texto pode ficar estranho.'),
  lock: t('Reforça no prompt que o modelo deve ficar no personagem. Ligue só se ele sair do papel ou falar como assistente.'),
  ctx: t('Quanto da conversa o modelo enxerga de uma vez. Maior lembra mais, mas usa mais memória de vídeo.'),
  gpu_layers: t('Quantas camadas do modelo vão para a placa de vídeo. 99 = todas (mais rápido); diminua se faltar memória de vídeo.'),
  summary_every: t('Quando mensagens antigas saem da janela de contexto, o Oniria as resume. Este número diz quantas precisam sair para fazer um resumo novo.'),
  note_every: t('Repete o lembrete do personagem a cada N mensagens, para ele não perder o jeito dele. 0 = nunca.'),
  rag_top_k: t('Quantos trechos antigos da conversa a memória longa traz de volta a cada resposta. 0 = desligada.'),
  rag_threshold: t('Quão parecido um trecho antigo precisa ser com o momento atual para ser lembrado. Mais alto = lembra menos, mas com mais acerto.'),
  rag_protect: t('As mensagens mais recentes já estão na janela de contexto; estas ficam fora da busca da memória longa.'),
  llama_bin: t('Caminho do programa llama-server, que roda o modelo de texto. Vazio = o Oniria procura sozinho.'),
  models_dir: t('Pasta onde ficam os modelos .gguf.'),
  comfy_dir: t('Pasta onde o ComfyUI está instalado, para gerar imagens.'),
  comfy_args: t('Argumentos extras passados ao ComfyUI quando ele liga (ex.: --lowvram).'),
  llm_url: t('Endereço local do servidor do modelo de texto.'),
  emb_url: t('Endereço local do servidor da memória (embeddings).'),
  comfy_url: t('Endereço local do ComfyUI.') });
async function settingsModal(tab = 0) {
  const old = $('#cfgmodal'); if (old) old.remove();
  const cfg = await api('/api/config'), tr = await api('/api/trash').catch(() => []);
  const bg = el('div', 'modal-bg'), m = el('div', 'modal cfgm'); bg.id = 'cfgmodal'; bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  const tabs = el('div', 'ptabs'), body = el('div', 'cfgbody'), changed = {};
  CFG_TABS().forEach(([name], i) => { const b = el('button', 'ptab' + (i === tab ? ' on' : ''), name); b.onclick = () => { tabs.querySelectorAll('.ptab').forEach(x => x.classList.remove('on')); b.classList.add('on'); draw(i); }; tabs.append(b); });
  m.append(el('h2', '', '⚙ ' + t('Configurações')), tabs, body);
  const draw = i => {
    body.innerHTML = ''; const [, fields] = CFG_TABS()[i];
    if (fields === 'reset') return drawReset(body);
    if (!fields) {                                                // dados: pasta e lixeira
      const ob = el('button', 'btn ghost sm', t('Abrir a pasta de dados')); ob.onclick = async () => { try { const r = await api('/api/open-data', { method: 'POST' }); toast(r.path, 5000); } catch (e) { toast(e.message); } };
      body.append(field(t('Personagens, conversas, imagens e memória ficam na pasta data/ do Oniria.'), ob));
      const row = el('div', 'row left'), see = el('button', 'btn ghost sm', t('Ver lixeira')), em = el('button', 'btn ghost sm red', t('Esvaziar agora'));
      see.disabled = em.disabled = !tr.length;
      see.onclick = () => { bg.remove(); goHome('trash'); };
      em.onclick = async () => { if (await emptyTrash()) settingsModal(i); };
      ob.title = t('Abre a pasta data/ no gerenciador de arquivos.'); see.title = t('Mostra o que foi apagado; dá para restaurar até o Oniria abrir de novo.'); em.title = t('Apaga de vez o que está na lixeira.');
      row.append(see, em); body.append(field(tr.length === 1 ? t('Lixeira: 1 item') : t('Lixeira: {0} itens', tr.length), row), el('p', 'dim', t('A lixeira esvazia sozinha quando o Oniria abre de novo.')));
      return;
    }
    fields.forEach(([k, label, min, max, step]) => {
      if (typeof cfg[k] === 'boolean') { const lk = el('label', 'chk'), cb = el('input'); cb.type = 'checkbox'; cb.checked = changed[k] ?? cfg[k]; cb.onchange = () => { changed[k] = cb.checked; }; lk.append(cb, label); lk.title = CFG_HINTS()[k] || ''; body.append(lk); return; }
      const inp = el('input'); if (min !== undefined) { inp.type = 'number'; inp.min = min; inp.max = max; inp.step = step; }
      inp.value = changed[k] ?? cfg[k] ?? ''; inp.oninput = () => { if (min !== undefined && (inp.value.trim() === '' || isNaN(+inp.value))) { delete changed[k]; return; } changed[k] = min !== undefined ? Math.max(+min, Math.min(+(inp.max || Infinity), +inp.value)) : inp.value.trim(); }; const fl = field(label, inp); fl.title = CFG_HINTS()[k] || ''; body.append(fl);
    });
    if (i > 0) body.append(el('p', 'dim', t('Janela de contexto, camadas, programas e endereços valem na próxima vez que o modelo ligar.')));
  };
  draw(tab);
  const row = el('div', 'row'), no = el('button', 'btn ghost', t('Fechar')), ok = el('button', 'btn', t('Salvar'));
  no.onclick = () => bg.remove();
  ok.onclick = async () => { if (!Object.keys(changed).length) return bg.remove(); await api('/api/config', { method: 'POST', body: changed }); bg.remove(); toast(t('Salvo')); };
  row.append(no, ok); m.append(row);
}
/* ---------- atualização: confere a última versão publicada e oferece atualizar ---------- */
function notesFor(body) {                                       // as notas da Release têm "## English" e "## Português"
  const parts = {}; let cur = 'all';
  String(body || '').split('\n').forEach(l => { const m = l.match(/^##\s*(English|Português|Portugues)/i); if (m) { cur = /^eng/i.test(m[1]) ? 'en' : 'pt'; return; } (parts[cur] = parts[cur] || []).push(l); });
  return (parts[LANG] || parts.all || parts.en || parts.pt || []).join('\n').trim();
}
async function checkUpdate() {
  let u; try { u = await api('/api/update'); } catch { return; }
  $('#logo').title = 'Oniria ' + u.current;
  if (!u.newer || $('#updbtn')) return;
  const b = el('button', 'btn updbtn', t('✨ Versão {0}', u.latest)); b.id = 'updbtn'; b.title = t('Nova versão disponível'); b.onclick = () => updateModal(u);
  $('#b-new').before(b);
}
function updateModal(u) {
  const bg = el('div', 'modal-bg'), m = el('div', 'modal'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  m.append(el('h2', '', t('Nova versão: {0}', u.latest)), el('p', 'dim', t('Você está na versão {0}. Seus personagens, conversas e modelos não são tocados.', u.current)));
  const n = el('div', 'notes'); n.textContent = notesFor(u.notes) || '—'; m.append(n);
  const row = el('div', 'row'), later = el('button', 'btn ghost', t('Depois')), go = el('button', 'btn', t('Atualizar agora'));
  later.onclick = () => bg.remove();
  go.onclick = async () => {
    go.disabled = true; go.textContent = t('Atualizando…');
    try {
      const r = await api('/api/update', { method: 'POST' }); bg.remove();
      if (r.nothing) { toast(t('Já está na versão mais nova.')); return; }
      const b = $('#boot'); b.hidden = false; b.classList.remove('out'); bootSky(); $('#boot .prog').hidden = false; $('#boot-setup').hidden = true;
      $('#boot-l').textContent = t('Atualizando para a versão {0}…', u.latest); $('#boot-e').textContent = ''; $('#boot-steps').innerHTML = ''; $('#boot-bar').style.width = '60%';
      for (let i = 0; i < 120; i++) { await new Promise(res => setTimeout(res, 1000)); try { const v = await api('/api/version'); if (v.version === r.version) { location.reload(); return; } } catch {} }
      toast(t('O servidor não voltou; abra o Oniria de novo.'), 8000);
    } catch (e) { go.disabled = false; go.textContent = t('Atualizar agora'); toast(t('Não deu para atualizar: ') + e.message, 8000); }
  };
  row.append(later, go); m.append(row);
}

status(); route(); bootScreen(true); setTimeout(checkUpdate, 2500);
