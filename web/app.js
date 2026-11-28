/* Oniria — página única: explorar, sala de conversa e criador de bot. */
'use strict';
const $ = s => document.querySelector(s);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const api = async (path, opt = {}) => {
  const r = await fetch(path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, opt, opt.body && typeof opt.body !== 'string' && !(opt.body instanceof Blob) && !(opt.body instanceof ArrayBuffer) ? { body: JSON.stringify(opt.body) } : {}));
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j;
};
let toastT = 0;
const toast = (m, ms = 3000) => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms); };
const imgUrl = n => n ? '/img/' + encodeURIComponent(n) : '';
const face = (e, b) => { if (b && b.image) { e.style.backgroundImage = `url("${imgUrl(b.image)}")`; e.textContent = ''; } else { e.style.backgroundImage = ''; e.textContent = (b && b.name || '?').slice(0, 1).toUpperCase(); } };
const CATS = ['RPG', 'Fantasia', 'Dark fantasy', 'Crush secreto', 'Romance', 'Anime', 'Mangá / Manhwa', 'Jogos', 'Terror', 'Suspense', 'Mistério', 'Ficção científica', 'Cyberpunk', 'Steampunk',
  'Pós-apocalíptico', 'Aventura', 'Ação', 'Drama', 'Comédia', 'Slice of life', 'Escolar / Faculdade', 'Trabalho / Escritório', 'Histórico', 'Medieval', 'Sobrenatural', 'Vampiros', 'Lobisomens',
  'Monstros', 'Mitologia', 'Super-heróis', 'Militar', 'Máfia / Crime', 'Realeza', 'Isekai', 'Sci-fi espacial', 'Vida real', 'Família', 'Amizade', 'Rival', 'Vilão', 'Yandere', 'Tsundere',
  'Mentor', 'Companheiro', 'Simulador', 'Narrador / Mestre de RPG', 'Multipersonagem', 'Original'];
/* tags sugeridas (clicáveis no criador), por grupo */
const TAGS = {
  'Personalidade': ['manipuladora', 'fria', 'doce', 'tímida', 'arrogante', 'sarcástica', 'protetora', 'possessiva', 'ciumenta', 'brincalhona', 'séria', 'misteriosa', 'carinhosa', 'rebelde', 'leal', 'cruel', 'ingênua', 'confiante', 'melancólica', 'excêntrica'],
  'Arquétipo': ['yandere', 'tsundere', 'kuudere', 'dandere', 'deredere', 'femme fatale', 'anti-herói', 'vilã', 'herói', 'mentor', 'rival', 'guarda-costas', 'chefe', 'servo', 'líder', 'outsider'],
  'Estética': ['gótico', 'steampunk', 'cyberpunk', 'vitoriano', 'medieval', 'futurista', 'punk', 'elegante', 'sombrio', 'colorido', 'oriental', 'tropical'],
  'Tema': ['intriga', 'mistério', 'romance lento', 'enemies to lovers', 'friends to lovers', 'proibido', 'segredo', 'vingança', 'poder', 'sobrevivência', 'magia', 'política', 'crime', 'guerra', 'redenção', 'obsessão', 'dominação', 'submissão', 'horror', 'comédia'],
  'Espécie': ['humana', 'elfa', 'demônio', 'anjo', 'vampira', 'lobisomem', 'android', 'IA', 'fada', 'dragão', 'kitsune', 'sereia', 'monstro', 'fantasma', 'deusa', 'alien'],
  'Formato': ['1ª pessoa', '3ª pessoa', 'respostas longas', 'respostas curtas', 'NSFW', 'SFW', 'multipersonagem', 'narrador', 'jogo de escolhas', 'níveis de acesso'],
};
const MODS = [['monologue', 'Monólogo interior', 'pensamentos escondidos antes de cada resposta'], ['secret', 'Segredo oculto', 'segredos com nível de acesso, liberados aos poucos'],
  ['style', 'Estilo de resposta', 'tamanho, pessoa e formato fixos'], ['affinity', 'Afinidade / relacionamento', 'medidor que sobe e desce com suas atitudes']];
const STAGES = [[-100, 'hostil'], [-40, 'distante'], [-10, 'neutro'], [20, 'próximo'], [50, 'íntimo'], [80, 'devoto']];
const stageOf = a => STAGES.reduce((n, [lo, s]) => a >= lo ? s : n, 'hostil');
const S = { bots: [], cat: '', tag: '', q: '', status: {}, chat: null, bot: null, busy: null };

/* texto do bot: *ações* em itálico e "falas" destacadas, sem HTML do modelo */
function rich(text) {
  const frag = document.createDocumentFragment();
  const re = /(\*[^*\n]+\*|"[^"\n]+"|“[^”\n]+”)/g; let i = 0, m;
  while ((m = re.exec(text))) { if (m.index > i) frag.append(text.slice(i, m.index)); const t = m[0]; frag.append(t[0] === '*' ? el('em', '', t.slice(1, -1)) : el('q', '', t.slice(1, -1))); i = m.index + t.length; }
  if (i < text.length) frag.append(text.slice(i)); return frag;
}

/* ---------- status ---------- */
async function status() {
  try { S.status = await api('/api/status'); } catch { S.status = {}; }
  const st = S.status, s = $('#status');
  s.innerHTML = '';
  const mb = el('button', 'mbtn'); mb.title = 'Trocar o modelo';
  mb.append(el('b', st.llm ? 'good' : st.loading ? 'gold' : 'bad', st.llm || st.loading ? '●' : '○'), ' ', el('span', '', st.model ? st.model.replace(/\.gguf$/, '').replace(/[-.](Q\d|IQ\d).*$/i, '') : 'escolher modelo'), el('span', 'dim', ' ▾'));
  mb.onclick = e => { e.stopPropagation(); modelMenu(mb); };
  s.append(mb, ' ', el('span', st.emb ? 'good' : 'dim', st.emb ? '● memória' : '○ memória'), ' ', el('span', st.comfy ? 'good' : 'dim', st.comfy ? '● imagens' : st.has_comfy ? '○ imagens' : ''));
}
/* menu do botão do modelo: Modelo, Memória e Imagens, cada um com '+' para escolher arquivo */
async function modelMenu(anchor) {
  const old = $('#mmenu'); if (old) { old.remove(); return; }
  const m = el('div', 'mmenu'); m.id = 'mmenu'; const r = anchor.getBoundingClientRect();
  m.style.top = (r.bottom + 6) + 'px'; m.style.right = Math.max(8, innerWidth - r.right) + 'px'; document.body.append(m);
  m.append(el('div', 'dim', 'Carregando…'));
  const L = await api('/api/models'); m.innerHTML = '';
  const item = (txt, on, fn, warn) => { const it = el('button', 'mi' + (on ? ' on' : '')); it.append(el('span', 'ck', on ? '✓' : ''), el('span', 'nm', txt)); if (warn) { it.append(el('span', 'wr', '⚠')); it.title = warn; } it.onclick = fn; m.append(it); return it; };
  const plus = (txt, fn) => { const it = el('button', 'mi plus'); it.append(el('span', 'ck', '+'), el('span', 'nm', txt)); it.onclick = fn; m.append(it); };
  const close = () => m.remove();
  m.append(el('div', 'mh', 'Modelo'));
  L.models.filter(x => x.kind === 'model').forEach(x => item(x.name.replace(/\.gguf$/, ''), x.cur, async () => { close(); if (x.cur && S.status.llm) return; await api('/api/model', { method: 'POST', body: { model: x.outside ? x.path : x.name } }); bootScreen(); },
    x.outside ? (x.missing ? 'Arquivo não encontrado: ' : 'Fora da pasta de modelos: ') + x.path : ''));
  plus('Escolher arquivo .gguf…', () => { close(); pickFile('model'); });
  m.append(el('div', 'mh', 'Memória longa'));
  const embs = L.models.filter(x => x.kind === 'emb');
  embs.forEach(x => item(x.name.replace(/\.gguf$/, ''), x.cur, async () => { close(); await api('/api/model', { method: 'POST', body: { kind: 'emb', model: x.outside ? x.path : x.name } }); setTimeout(status, 1500); }, x.outside ? 'Fora da pasta de modelos: ' + x.path : ''));
  item('Desligada', !embs.some(x => x.cur), async () => { close(); await api('/api/model', { method: 'POST', body: { kind: 'emb', model: '' } }); setTimeout(status, 800); });
  plus('Escolher arquivo de embeddings…', () => { close(); pickFile('emb'); });
  m.append(el('div', 'mh', 'Imagens (ComfyUI)'));
  if (L.comfy_dir) { const d = el('div', 'mp', L.comfy_dir); d.title = L.comfy_dir; m.append(d); L.ckpts.forEach(c => item(c.replace(/\.(safetensors|ckpt)$/, ''), c === L.ckpt || (!L.ckpt && c === L.ckpts[0]), async () => { close(); await api('/api/ckpt', { method: 'POST', body: { name: c } }); toast('Modelo de imagem: ' + c); })); if (!L.ckpts.length) m.append(el('div', 'mp', 'Nenhum modelo em models/checkpoints')); }
  plus(L.comfy_dir ? 'Trocar pasta do ComfyUI…' : 'Escolher pasta do ComfyUI…', () => { close(); pickFile('comfy_dir'); });
  if (L.comfy_dir) plus('Adicionar modelo de imagem (.safetensors)…', () => { close(); pickFile('ckpt'); });
  m.append(el('div', 'mf', 'Pasta de modelos: ' + L.dir));
  setTimeout(() => document.addEventListener('click', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('click', off); } }), 0);
}

/* seletor de arquivos (lado do servidor: o navegador não passa caminhos). Começa em Downloads. */
const PICK = { model: ['.gguf', 'Escolher modelo (.gguf)'], emb: ['.gguf', 'Escolher modelo de embeddings (.gguf)'], ckpt: ['.safetensors,.ckpt', 'Escolher modelo de imagem'], comfy_dir: ['', 'Escolher a pasta do ComfyUI (a que tem main.py)'] };
async function pickFile(kind, start) {
  const [ext, title] = PICK[kind], folderMode = kind === 'comfy_dir';
  const bg = el('div', 'modal-bg'), m = el('div', 'modal picker'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  const go = async dir => {
    const L = await api('/api/files?ext=' + encodeURIComponent(folderMode ? '__none__' : ext) + '&dir=' + encodeURIComponent(dir || ''));
    m.innerHTML = ''; m.append(el('h2', '', title));
    const sc = el('div', 'pk-sc'); L.shortcuts.forEach(x => { const b = el('button', 'btn ghost sm', x.name); b.onclick = () => go(x.path); sc.append(b); }); m.append(sc);
    const path = el('div', 'pk-path', L.dir); m.append(path);
    const list = el('div', 'pk-list');
    if (L.parent) { const up = el('button', 'pk-it dir', '⬑  ..'); up.onclick = () => go(L.parent); list.append(up); }
    L.dirs.forEach(d => { const b = el('button', 'pk-it dir', '📁  ' + d); b.onclick = () => go(L.dir + L.sep + d); list.append(b); });
    if (!folderMode) L.files.forEach(f => { const b = el('button', 'pk-it file'); b.append(el('span', '', '📄  ' + f.name), el('span', 'dim', (f.size / 1e9).toFixed(2) + ' GB')); b.onclick = () => { bg.remove(); chosen(kind, L.dir + L.sep + f.name); }; list.append(b); });
    if (!L.dirs.length && !L.files.length) list.append(el('div', 'dim', folderMode ? 'Sem subpastas.' : `Nenhum arquivo ${ext} aqui.`));
    m.append(list);
    const row = el('div', 'row'), no = el('button', 'btn ghost', 'Cancelar'); no.onclick = () => bg.remove(); row.append(no);
    if (folderMode) { const ok = el('button', 'btn', 'Usar esta pasta'); ok.onclick = async () => { try { await api('/api/use', { method: 'POST', body: { kind, path: L.dir } }); bg.remove(); toast('ComfyUI configurado'); status(); } catch (e) { toast(e.message, 5000); } }; row.append(ok); }
    m.append(row);
  };
  go(start || '');
}
async function chosen(kind, path) {
  const L = await api('/api/models'), folder = kind === 'ckpt' ? L.comfy_dir + '/models/checkpoints' : L.dir;
  const inside = path.replace(/\\/g, '/').startsWith(folder.replace(/\\/g, '/') + '/');
  const send = async move => { try { await api('/api/use', { method: 'POST', body: { kind, path, move } }); if (kind === 'model') bootScreen(); else { toast('Pronto'); setTimeout(status, 1500); } } catch (e) { toast(e.message, 6000); } };
  if (inside) return send(false);
  const bg = el('div', 'modal-bg'), m = el('div', 'modal'); bg.append(m); document.body.append(bg);
  m.append(el('h2', '', '⚠ Fora da pasta esperada'));
  m.append(el('p', '', `Este arquivo não está em ${folder}.`));
  m.append(el('p', 'dim', kind === 'ckpt' ? 'O ComfyUI só enxerga modelos de imagem dentro da pasta models/checkpoints dele, então ele precisa ser movido para lá.'
    : 'Dá para usar de onde está, mas se o arquivo for movido, renomeado ou apagado (ex.: limpando os Downloads), o Oniria não acha mais e o modelo não carrega. Mover para a pasta de modelos evita isso.'));
  const row = el('div', 'row'), no = el('button', 'btn ghost', 'Cancelar'), mv = el('button', 'btn', 'Mover para a pasta');
  no.onclick = () => bg.remove(); mv.onclick = () => { bg.remove(); send(true); }; row.append(no);
  if (kind !== 'ckpt') { const here = el('button', 'btn ghost', 'Usar daqui mesmo'); here.onclick = () => { bg.remove(); send(false); }; row.append(here); }
  row.append(mv); m.append(row);
}
setInterval(status, 10000);

/* ---------- rotas ---------- */
async function route() {
  const h = location.hash.slice(1) || '/', [, a, b] = h.split('/');
  try {
    if (a === 'criar') return creator(b || null);
    if (a === 'bot') return room(b, null);
    if (a === 'chat') return room(null, b);
    return explore();
  } catch (e) { toast(e.message); }
}
window.addEventListener('hashchange', route);
$('#b-new').onclick = () => location.hash = '#/criar';
$('#b-off').onclick = async () => { if (!confirm('Desligar o Oniria e liberar a placa?')) return; try { await api('/api/shutdown', { method: 'POST' }); } catch {} document.body.innerHTML = '<p style="padding:40px;text-align:center">Desligado. Pode fechar a aba.</p>'; };
$('#search').oninput = e => { S.q = e.target.value.toLowerCase(); if (!location.hash || location.hash === '#/') drawGrid(); else location.hash = '#/'; };
$('#b-import').onclick = importHelp;
function importHelp() {
  const bg = el('div', 'modal-bg'), m = el('div', 'modal'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  m.innerHTML = `<h2>Importar bot</h2>
  <p><b>O quê:</b> cartões de personagem no formato <b>Character Card</b> (V2/V3), o padrão usado pela comunidade. Vêm como <b>.png</b> (a imagem do personagem com a ficha escondida dentro) ou <b>.json</b>. Também serve para os cartões que você exporta daqui (botões Exportar no criador), com módulos, segredos e histórias.</p>
  <p><b>Onde achar:</b></p>
  <ul>
    <li><b>chub.ai</b> (Character Hub): abra o personagem → botão de <i>Download</i> → escolha <b>PNG</b> (ou JSON V2).</li>
    <li><b>SillyTavern</b>: os seus personagens ficam em <code>SillyTavern/data/default-user/characters/</code> (arquivos .png).</li>
    <li>Outros apps/sites que exportam "Character Card V2" ou "Tavern card" (RisuAI, Agnai, Backyard, etc.).</li>
  </ul>
  <p><b>Como:</b> baixe o arquivo → clique em <b>Escolher arquivo</b> abaixo → o bot abre no criador para você revisar (traduzir, ligar módulos, escolher categoria) e salvar.</p>
  <p class="dim">Campos do cartão: nome, descrição → aparência, personalidade, cenário → texto introdutório, primeira mensagem e alternativas → frases iniciais, exemplos de fala, lorebook → histórias.</p>`;
  const row = el('div', 'row'), ok = el('button', 'btn', 'Escolher arquivo'), no = el('button', 'btn ghost', 'Fechar');
  ok.onclick = () => { bg.remove(); $('#f-import').click(); }; no.onclick = () => bg.remove(); row.append(no, ok); m.append(row);
}
async function delBot(b) { if (!confirm(`Apagar "${b.name}" e todas as conversas?`)) return false; await api('/api/bots/' + b.id, { method: 'DELETE' }); toast('Apagado'); return true; }
$('#f-import').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  try { const b = await fetch('/api/import', { method: 'POST', body: await f.arrayBuffer() }).then(r => r.json()); if (b.error) throw new Error(b.error); toast('Importado: ' + b.name); location.hash = '#/criar/' + b.id; }
  catch (err) { toast('Não deu para importar: ' + err.message); }
};

/* ---------- explorar ---------- */
async function explore() {
  S.bots = await api('/api/bots');
  const v = $('#view'); v.innerHTML = ''; const w = el('div', 'explore'); v.append(w);
  const cats = el('div', 'chips'), tags = el('div', 'chips'); w.append(cats, tags, el('div', 'grid')); w.lastChild.id = 'grid';
  const used = [...new Set(S.bots.map(b => b.category).filter(Boolean))], allTags = {};
  S.bots.forEach(b => (b.tags || []).forEach(t => allTags[t] = (allTags[t] || 0) + 1));
  [['', 'Todos'], ...CATS.filter(c => used.includes(c)).map(c => [c, c]), ...used.filter(c => !CATS.includes(c)).map(c => [c, c])].forEach(([k, t]) => {
    const c = el('span', 'chip' + (S.cat === k ? ' on' : ''), t); c.onclick = () => { S.cat = k; explore(); }; cats.append(c); });
  Object.entries(allTags).sort((a, b) => b[1] - a[1]).slice(0, 30).forEach(([t]) => {
    const c = el('span', 'chip' + (S.tag === t ? ' on' : ''), '#' + t); c.onclick = () => { S.tag = S.tag === t ? '' : t; explore(); }; tags.append(c); });
  drawGrid();
}
function drawGrid() {
  const g = $('#grid'); if (!g) return; g.innerHTML = '';
  const list = S.bots.filter(b => (!S.cat || b.category === S.cat) && (!S.tag || (b.tags || []).includes(S.tag)) &&
    (!S.q || [b.name, b.short, b.category, ...(b.tags || [])].join(' ').toLowerCase().includes(S.q)));
  if (!list.length) { g.replaceWith(Object.assign(el('div', 'empty'), { id: 'grid' })); $('#grid').append(S.bots.length ? 'Nada com esse filtro.' : 'Nenhum bot ainda. ', S.bots.length ? '' : Object.assign(el('a', '', 'Criar o primeiro'), { href: '#/criar' })); return; }
  list.forEach(b => {
    const c = el('div', 'card'), pic = el('div', 'pic'); face(pic, b);
    const body = el('div', 'body'); body.append(el('h3', '', b.name), el('p', '', b.short || b.personality || ''));
    const tg = el('div', 'tags'); [b.category, ...(b.tags || []).slice(0, 4)].filter(Boolean).forEach(t => tg.append(el('span', 'tag', t))); body.append(tg);
    const x = el('button', 'del', '🗑'); x.title = 'Apagar bot'; x.onclick = async e => { e.stopPropagation(); if (await delBot(b)) explore(); };
    const ed = el('button', 'del ed', '✎'); ed.title = 'Editar bot'; ed.onclick = e => { e.stopPropagation(); location.hash = '#/criar/' + b.id; };
    c.append(pic, body, x, ed); c.onclick = () => location.hash = '#/bot/' + b.id; g.append(c);
  });
}

/* ---------- sala ---------- */
async function room(bid, cid) {
  if (cid) { S.chat = await api('/api/chats/' + cid); bid = S.chat.bot; }
  S.bot = await api('/api/bots/' + bid);
  const list = await api('/api/chats?bot=' + bid);
  if (!cid) { if (list.length) { location.replace('#/chat/' + list[0].id); return; } S.chat = await api('/api/chats', { method: 'POST', body: { bot: bid } }); location.replace('#/chat/' + S.chat.id); return; }
  const v = $('#view'); v.innerHTML = '';
  const g = el('div', 'room'), left = el('aside', 'left'), mid = el('section', 'mid'), right = el('aside', 'right'); g.append(left, mid, right); v.append(g);
  // conversas
  left.append(Object.assign(el('a', 'btn ghost sm', '← Explorar'), { href: '#/' }), (() => { const b = el('button', 'btn sm', '+ Nova conversa'); b.onclick = newChat; return b; })(), el('div', 'dim', 'Conversas'));
  const cl = el('div', 'clist'); left.append(cl);
  list.forEach(c => { const i = el('div', 'ci' + (c.id === S.chat.id ? ' on' : '')); i.append(el('span', '', new Date(c.updated * 1000).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + ' · ' + c.n + ' msgs'));
    const x = el('button', 'btn ghost sm', '×'); x.title = 'Apagar conversa'; x.onclick = async e => { e.stopPropagation(); if (!confirm('Apagar esta conversa?')) return; await api('/api/chats/' + c.id, { method: 'DELETE' }); location.hash = '#/bot/' + bid; };
    i.append(x); i.onclick = () => location.hash = '#/chat/' + c.id; cl.append(i); });
  // mensagens e campo
  const msgs = el('div', 'msgs'); msgs.id = 'msgs'; mid.append(msgs);
  const comp = el('div', 'composer'), ta = el('textarea'); ta.placeholder = 'Escreva… (Enter envia, Shift+Enter quebra linha)'; ta.id = 'input';
  const send = el('button', 'btn', 'Enviar'); send.id = 'send';
  const more = el('button', 'btn ghost', '⋯'); more.title = 'Continuar a última resposta';
  comp.append(ta, more, send); mid.append(comp);
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send.click(); } };
  ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(220, ta.scrollHeight) + 'px'; };
  send.onclick = () => { if (S.busy) { S.busy.abort(); return; } const t = ta.value.trim(); if (!t) return; ta.value = ''; ta.oninput(); act('send', { text: t }); };
  more.onclick = () => !S.busy && act('continue', {});
  drawMsgs(); drawPanel(right);
  ta.focus();
}
async function newChat() { S.chat = await api('/api/chats', { method: 'POST', body: { bot: S.bot.id, persona: S.chat ? S.chat.persona : undefined } }); location.hash = '#/chat/' + S.chat.id; }

function msgEl(m, i) {
  const b = S.bot, per = S.chat.persona || {}, d = el('div', 'msg ' + m.role);
  if (m.role === 'intro') { d.append(el('div', 'txt', m.text)); d.firstChild.style.flex = '1'; return d; }
  const av = el('div', 'av'); if (m.role === 'bot') face(av, b); else av.textContent = (per.name || 'V').slice(0, 1).toUpperCase();
  const bub = el('div', 'bub'), who = el('div', 'who', m.role === 'bot' ? b.name : (per.name || 'Você'));
  if (m.aff) who.append(el('span', 'aff ' + (m.aff > 0 ? 'good' : 'bad'), (m.aff > 0 ? '♥ +' : '♥ ') + m.aff));
  bub.append(who);
  if (m.thought) { const t = el('details', 'thought'); t.append(el('summary', '', '💭 pensamento'), el('div', '', m.thought)); bub.append(t); }
  const tx = el('div', 'txt'); tx.append(rich(m.text)); bub.append(tx);
  const tools = el('div', 'tools'), last = i === S.chat.msgs.length - 1;
  const tb = (t, title, fn) => { const x = el('button', '', t); x.title = title; x.onclick = fn; tools.append(x); };
  tb('✎', 'Editar', () => editMsg(i, tx));
  if (last && m.role === 'bot') tb('↻', 'Gerar outra resposta', () => !S.busy && act('regen', {}));
  tb('✂', 'Apagar daqui para baixo', async () => { if (!confirm('Apagar esta mensagem e as seguintes?')) return; S.chat = await api(`/api/chats/${S.chat.id}/cut`, { method: 'POST', body: { i } }); drawMsgs(); drawPanel($('.right')); });
  bub.append(tools); d.append(av, bub); return d;
}
function drawMsgs() { const box = $('#msgs'); box.innerHTML = ''; S.chat.msgs.forEach((m, i) => box.append(msgEl(m, i))); box.scrollTop = box.scrollHeight; }
function editMsg(i, tx) {
  const ta = el('textarea'); ta.value = S.chat.msgs[i].text; ta.style.minHeight = Math.max(80, tx.offsetHeight + 20) + 'px'; tx.replaceWith(ta); ta.focus();
  const save = async () => { S.chat = await api(`/api/chats/${S.chat.id}/edit`, { method: 'POST', body: { i, text: ta.value } }); drawMsgs(); };
  ta.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(); if (e.key === 'Escape') drawMsgs(); };
  ta.onblur = save;
}

/* resposta em fluxo: o servidor manda pedaços (SSE) e no fim a conversa salva */
async function act(kind, body) {
  const box = $('#msgs'), send = $('#send'), ctl = new AbortController(); S.busy = ctl; send.textContent = 'Parar';
  if (kind === 'send') { S.chat.msgs.push({ role: 'user', text: body.text }); box.append(msgEl(S.chat.msgs.at(-1), S.chat.msgs.length - 1)); }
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
        if (ev.t) { raw += ev.t; const shown = raw.replace(/<(pensamento|thought|think|pensando)>[\s\S]*?(<\/\1>|$)/i, '').replace(/<afinidade>[^<]*(<\/afinidade>)?/gi, '').replace(/<\/?(afinidade|pensamento|thought|think|pensando)\b[^<\n]*>?/gi, '').replace(/<\/?[a-z]{1,12}>/gi, '').trimStart(); live.textContent = ''; live.append(rich(shown)); box.scrollTop = box.scrollHeight; }
        if (ev.error) throw new Error(ev.error);
        if (ev.chat) S.chat = ev.chat;
      }
    }
  } catch (e) { if (e.name !== 'AbortError') toast(e.message, 5000); }
  S.busy = null; send.textContent = 'Enviar';
  try { S.chat = await api('/api/chats/' + S.chat.id); } catch {}
  drawMsgs(); drawPanel($('.right'));
}

/* painel lateral: rosto, nome, descrição; modelo, memória, histórias, afinidade, você */
function sec(title, open) { const d = el('details', 'sec'); d.open = !!open; d.append(el('summary', '', title)); const body = el('div'); d.append(body); return [d, body]; }
function field(label, input) { const l = el('label', 'f'); l.append(el('span', '', label), input); return l; }
function drawPanel(right) {
  if (!right) return; const b = S.bot, c = S.chat, st = c.state || {}, keep = [...right.querySelectorAll('details.sec')].map(d => d.open); right.innerHTML = '';
  const f = el('div', 'face'); face(f, b); right.append(f, el('h2', '', b.name), el('p', 'short', b.short || ''));
  const ed = el('a', 'btn ghost sm', 'Editar bot'); ed.href = '#/criar/' + b.id; right.append(ed);
  let n = 0; const o = d => keep.length ? keep[n++] : d;
  // afinidade e segredos
  if ((b.modules || {}).affinity) {
    const [d, body] = sec('Afinidade', o(true)); const a = st.affinity || 0, m = el('div', 'meter'), bar = el('i');
    bar.style.left = '50%'; bar.style.width = '0'; if (a >= 0) bar.style.width = (a / 2) + '%'; else { bar.style.left = (50 + a / 2) + '%'; bar.style.width = (-a / 2) + '%'; }
    m.append(bar); body.append(el('div', 'row', ''), m); body.firstChild.append(el('b', '', stageOf(a)), el('span', 'dim', a + ' / 100'));
    if ((b.modules || {}).secret && (b.secrets || []).length) { const lv = Math.max(0, Math.min(5, Math.floor((a + 20) / 20))); body.append(el('div', 'dim', `Nível de acesso ${lv} · segredos liberados ${(b.secrets || []).filter(s => s.level <= lv).length}/${b.secrets.length}`)); }
    const inp = el('input'); inp.type = 'number'; inp.min = -100; inp.max = 100; inp.value = a; inp.onchange = async () => { S.chat = await api(`/api/chats/${c.id}/state`, { method: 'POST', body: { affinity: +inp.value } }); drawPanel(right); };
    body.append(field('Ajustar à mão', inp)); right.append(d);
  } else if ((b.modules || {}).secret && (b.secrets || []).length) {
    const [d, body] = sec('Segredos', o(true)), inp = el('input'); inp.type = 'number'; inp.min = 0; inp.max = 5; inp.value = st.unlocked || 0;
    inp.onchange = async () => { S.chat = await api(`/api/chats/${c.id}/state`, { method: 'POST', body: { unlocked: +inp.value } }); drawPanel(right); };
    body.append(field('Nível de acesso (0–5)', inp), el('div', 'dim', `Liberados: ${(b.secrets || []).filter(s => s.level <= (st.unlocked || 0)).length}/${b.secrets.length}`)); right.append(d);
  }
  // você
  { const [d, body] = sec('Você', o(false)), per = c.persona || {}, inputs = {};
    [['name', 'Nome'], ['gender', 'Gênero'], ['age', 'Idade'], ['relation', 'Relação com ' + b.name]].forEach(([k, t]) => { const i = el('input'); i.value = per[k] || ''; inputs[k] = i; body.append(field(t, i)); });
    const ab = el('textarea'); ab.value = per.about || ''; ab.placeholder = 'Aparência, história, personalidade…'; inputs.about = ab; body.append(field('Sobre você', ab));
    const sv = el('button', 'btn sm', 'Salvar'); sv.onclick = async () => { const p = {}; for (const k in inputs) p[k] = inputs[k].value; S.chat = await api(`/api/chats/${c.id}/persona`, { method: 'POST', body: p }); await api('/api/user', { method: 'POST', body: { name: p.name, gender: p.gender, age: p.age, about: p.about } }); toast('Salvo'); drawMsgs(); };
    body.append(sv); right.append(d); }
  // memória
  { const [d, body] = sec('Memória', o(false));
    body.append(el('div', 'dim', 'Fatos fixos desta conversa (o bot nunca esquece):'));
    const le = listEditor(c.facts || [], 'Ex.: prometeu voltar ao porto em três dias'); body.append(le.box);
    const sv = el('button', 'btn sm', 'Salvar fatos'); sv.onclick = async () => { S.chat = await api(`/api/chats/${c.id}/facts`, { method: 'POST', body: { facts: le.get() } }); toast('Fatos salvos'); }; body.append(sv);
    body.append(el('div', 'dim', 'Resumo automático:'), el('div', 'summary', c.summary || '— ainda curto demais para resumir —'));
    body.append(el('div', 'dim', S.status.emb ? '● Memória longa ligada (busca nas conversas antigas)' : '○ Memória longa desligada'));
    right.append(d); }
  // histórias (lorebook)
  { const [d, body] = sec('Histórias', o(false));
    if ((b.lore || []).length) b.lore.forEach(e => { const x = el('div'); x.append(el('b', '', e.keys.join(', ') + ': '), e.text.slice(0, 160) + (e.text.length > 160 ? '…' : '')); body.append(x); });
    else body.append(el('div', 'dim', 'Nenhuma entrada. Adicione no criador (Histórias e mundo).'));
    right.append(d); }
  // modelo
  { const [d, body] = sec('Modelo', o(false)); modelBox(body); right.append(d); }
}
async function modelBox(body) {
  const cfg = await api('/api/config'), ch = el('button', 'btn ghost sm', (cfg.model ? cfg.model.split(/[\\/]/).pop().replace(/\.gguf$/, '') : 'nenhum') + ' ▾');
  ch.onclick = e => { e.stopPropagation(); modelMenu(ch); }; body.append(field('Modelo', ch));
  const num = (k, t, min, max, step) => { const i = el('input'); i.type = 'number'; i.min = min; i.max = max; i.step = step; i.value = cfg[k]; i.onchange = () => api('/api/config', { method: 'POST', body: { [k]: +i.value } }); body.append(field(t, i)); };
  num('temperature', 'Temperatura (criatividade)', 0.1, 2, 0.05); num('max_tokens', 'Tamanho máximo da resposta (tokens)', 100, 2000, 50); num('min_p', 'min_p', 0, 0.5, 0.01);
  const lk = el('label', 'chk'), cb = el('input'); cb.type = 'checkbox'; cb.checked = cfg.lock; cb.onchange = () => api('/api/config', { method: 'POST', body: { lock: cb.checked } });
  lk.append(cb, 'Trava de RP (só se o modelo desviar)'); body.append(lk);
}
function listEditor(items, ph, multi) {
  const box = el('div', 'list-ed'), add = el('button', 'btn ghost sm', '+ adicionar');
  const row = v => { const it = el('div', 'it'), i = el(multi ? 'textarea' : 'input'); i.value = v || ''; i.placeholder = ph; const x = el('button', 'btn ghost sm', '×'); x.type = 'button'; x.onclick = () => it.remove(); it.append(i, x); box.insertBefore(it, add); };
  add.type = 'button'; add.onclick = () => row(''); box.append(add); (items || []).forEach(row);
  return { box, get: () => [...box.querySelectorAll('.it')].map(it => it.firstChild.value.trim()).filter(Boolean) };
}

/* ---------- criador ---------- */
async function creator(id) {
  const b = id ? await api('/api/bots/' + id) : { modules: {}, style: { length: 'médio', person: '3ª', format: 'ações em *itálico*, falas entre aspas' }, greetings: [''], secrets: [], tags: [], lore: [], facts: [], img_style: 'anime' };
  const v = $('#view'); v.innerHTML = ''; const w = el('div', 'creator'), side = el('div', 'side'), form = el('form'); w.append(side, form); v.append(w);
  const F = {}, inp = (k, t, opt = {}) => { const i = el(opt.area ? 'textarea' : 'input'); i.value = b[k] || ''; if (opt.ph) i.placeholder = opt.ph; if (opt.rows) i.rows = opt.rows; F[k] = i; return field(t, i); };
  const fs = (t, ...kids) => { const f = el('fieldset'); f.append(el('legend', '', t), ...kids); form.append(f); return f; };
  // lado: rosto
  const fc = el('div', 'face'); face(fc, b); side.append(fc);
  const st = el('select'); ['anime', 'semi-realista', 'pintura', 'aquarela', 'sombrio', 'cyberpunk'].forEach(s => st.append(new Option(s, s))); st.value = b.img_style || 'anime'; F.img_style = st;
  const ip = el('textarea'); ip.value = b.img_prompt || ''; ip.placeholder = 'Tags em inglês: 1girl, long black hair, red eyes, gothic dress…'; ip.rows = 4; F.img_prompt = ip;
  const gen = el('button', 'btn sm', 'Gerar rosto'); gen.type = 'button';
  const up = el('button', 'btn ghost sm', 'Enviar imagem'); up.type = 'button'; const fi = el('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.hidden = true;
  side.append(field('Estilo da imagem', st), field('Prompt da imagem', ip), el('div', 'row'), fi); side.lastChild.previousSibling.append(gen, up);
  gen.onclick = async () => { gen.disabled = true; gen.textContent = S.status.comfy ? 'Gerando… (~30 s)' : 'Gerando… (~1–2 min; o chat pausa)'; try { const r = await api('/api/portrait', { method: 'POST', body: { style: st.value, prompt: ip.value || F.appearance.value } }); b.image = r.image; face(fc, b); } catch (e) { toast('Não deu para gerar: ' + e.message, 6000); } gen.disabled = false; gen.textContent = 'Gerar rosto'; };
  up.onclick = () => fi.click(); fi.onchange = async () => { const f = fi.files[0]; if (!f) return; const r = await fetch('/api/upload', { method: 'POST', body: await f.arrayBuffer() }).then(r => r.json()); b.image = r.image; face(fc, b); };
  // formulário
  fs('Base', inp('short', 'Descrição curta (aparece no card)', { area: 1, rows: 2, ph: 'Uma frase que vende o personagem' }));
  const idt = fs('Identidade'); const r3 = el('div', 'three'); r3.append(inp('name', 'Nome'), inp('age', 'Idade'), inp('gender', 'Gênero')); idt.append(r3);
  idt.append(inp('identity', 'Identidade', { area: 1, rows: 2, ph: 'Quem é: profissão, título, raça…' }), inp('world', 'Mundo', { area: 1, rows: 2, ph: 'Onde e quando vive' }), inp('role', 'Papel', { area: 1, rows: 2, ph: 'Que papel tem na história com você' }));
  fs('Pessoa', inp('appearance', 'Aparência', { area: 1, rows: 3 }), inp('personality', 'Personalidade', { area: 1, rows: 3 }), inp('background', 'Passado', { area: 1, rows: 3 }), inp('interaction', 'Estilo de interação', { area: 1, rows: 2, ph: 'Como trata você, como fala, manias' }));
  const gr = listEditor(b.greetings && b.greetings.length ? b.greetings : [''], 'Frase inicial do bot', true);
  fs('Abertura', inp('intro', 'Texto introdutório (narrador)', { area: 1, rows: 4 }), el('div', 'dim', 'Frases iniciais (uma ou mais mensagens do bot antes de você falar):'), gr.box);
  fs('Estilo de jogo', inp('game', 'Regras especiais', { area: 1, rows: 5, ph: 'Ex.: Marie opera sob um sistema de "Níveis de Acesso"…' }));
  // módulos
  const mods = el('div', 'mods'), modIn = {};
  MODS.forEach(([k, t, d]) => { const l = el('label', 'mod' + ((b.modules || {})[k] ? ' on' : '')), c = el('input'); c.type = 'checkbox'; c.checked = !!(b.modules || {})[k]; modIn[k] = c;
    const tx = el('div'); tx.append(el('b', '', t), el('small', '', d)); l.append(c, tx); c.onchange = () => { l.classList.toggle('on', c.checked); extra(); }; mods.append(l); });
  const styleBox = el('div', 'three'), sty = b.style || {};
  const sel = (k, opts) => { const s = el('select'); opts.forEach(o => s.append(new Option(o, o))); s.value = sty[k] || opts[0]; return s; };
  const sLen = sel('length', ['curto', 'médio', 'longo']), sPer = sel('person', ['3ª', '1ª', '2ª']), sFmt = el('input'); sFmt.value = sty.format || 'ações em *itálico*, falas entre aspas';
  styleBox.append(field('Tamanho', sLen), field('Pessoa', sPer), field('Formato', sFmt));
  const secBox = el('div', 'list-ed'), secAdd = el('button', 'btn ghost sm', '+ segredo'); secAdd.type = 'button';
  const secRow = s => { const it = el('div', 'it'), t = el('textarea'), lv = el('select'); t.value = s.text || ''; t.placeholder = 'O segredo'; [1, 2, 3, 4, 5].forEach(n => lv.append(new Option('nível ' + n, n))); lv.value = s.level || 1; lv.style.width = '100px'; const x = el('button', 'btn ghost sm', '×'); x.type = 'button'; x.onclick = () => it.remove(); it.append(t, lv, x); secBox.insertBefore(it, secAdd); };
  secBox.append(secAdd); secAdd.onclick = () => secRow({}); (b.secrets || []).forEach(secRow);
  const modF = fs('Módulos', mods, styleBox, el('div', 'dim', 'Segredos (liberados pelo nível de acesso; com Afinidade ligada, o nível vem dela):'), secBox);
  function extra() { styleBox.hidden = !modIn.style.checked; secBox.hidden = !modIn.secret.checked; secBox.previousSibling.hidden = !modIn.secret.checked; }
  extra();
  // catálogo
  const cat = el('select'); cat.append(new Option('—', '')); CATS.forEach(c => cat.append(new Option(c, c))); if (b.category && !CATS.includes(b.category)) cat.append(new Option(b.category, b.category)); cat.value = b.category || '';
  const tags = el('input'); tags.value = (b.tags || []).join(', '); tags.placeholder = 'manipuladora, gótico, intriga, mistério';
  const cr = el('div', 'two'); cr.append(field('Categoria', cat), field('Tags (separadas por vírgula)', tags));
  const tl = el('div', 'taglist'), cur = () => tags.value.split(',').map(s => s.trim()).filter(Boolean);
  const paint = () => { const have = new Set(cur().map(t => t.toLowerCase())); tl.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', have.has(c.dataset.t))); };
  for (const [grp, list] of Object.entries(TAGS)) { const g = el('div', 'tg'); g.append(el('span', 'dim', grp)); list.forEach(t => { const c = el('span', 'chip', t); c.dataset.t = t.toLowerCase();
    c.onclick = () => { const l = cur(), i = l.findIndex(x => x.toLowerCase() === c.dataset.t); if (i >= 0) l.splice(i, 1); else l.push(t); tags.value = l.join(', '); paint(); }; g.append(c); }); tl.append(g); }
  tags.oninput = paint; paint();
  fs('Catálogo', cr, el('div', 'dim', 'Clique para adicionar ou tirar:'), tl);
  // mundo e avançado
  const loreBox = el('div', 'list-ed'), loreAdd = el('button', 'btn ghost sm', '+ entrada'); loreAdd.type = 'button';
  const loreRow = e => { const it = el('div', 'it'), k = el('input'), t = el('textarea'); k.value = (e.keys || []).join(', '); k.placeholder = 'palavras-chave'; k.style.maxWidth = '200px'; t.value = e.text || ''; t.placeholder = 'O que o bot sabe quando o assunto aparece'; const x = el('button', 'btn ghost sm', '×'); x.type = 'button'; x.onclick = () => it.remove(); it.append(k, t, x); loreBox.insertBefore(it, loreAdd); };
  loreBox.append(loreAdd); loreAdd.onclick = () => loreRow({}); (b.lore || []).forEach(loreRow);
  const facts = listEditor(b.facts || [], 'Fato que o bot sempre lembra');
  fs('Histórias e mundo', el('div', 'dim', 'Entram no prompt só quando a palavra-chave aparece na conversa:'), loreBox, el('div', 'dim', 'Fatos fixos (sempre no prompt):'), facts.box);
  const adv = fs('Avançado', inp('examples', 'Exemplos de fala', { area: 1, rows: 4, ph: '{{user}}: …\n{{char}}: …' }), inp('note', 'Lembrete periódico (author\'s note)', { area: 1, rows: 2, ph: 'Vazio = usa a personalidade' }), inp('system_extra', 'Instruções extras', { area: 1, rows: 3 }));
  // barra de salvar
  const bar = el('div', 'savebar'), save = el('button', 'btn', 'Salvar'), go = el('button', 'btn ghost', 'Salvar e conversar');
  if (id) { const del = el('button', 'btn red', 'Apagar bot'); del.onclick = async () => { if (await delBot(b)) location.hash = '#/'; }; bar.append(del);
    const ex = el('a', 'btn ghost', 'Exportar JSON'); ex.href = `/api/bots/${id}/card.json`; ex.download = (b.name || 'bot') + '.json'; bar.append(ex);
    if ((b.image || '').endsWith('.png')) { const ep = el('a', 'btn ghost', 'Exportar PNG'); ep.href = `/api/bots/${id}/card.png`; bar.append(ep); } }
  bar.append(el('span', 'grow'), go, save); v.append(bar);
  const collect = () => {
    const o = Object.assign({}, b); for (const k in F) o[k] = F[k].value;
    o.greetings = gr.get(); o.modules = {}; for (const k in modIn) o.modules[k] = modIn[k].checked;
    o.style = { length: sLen.value, person: sPer.value, format: sFmt.value };
    o.secrets = [...secBox.querySelectorAll('.it')].map(it => ({ text: it.children[0].value.trim(), level: +it.children[1].value })).filter(s => s.text);
    o.category = cat.value; o.tags = tags.value.split(',').map(s => s.trim()).filter(Boolean);
    o.lore = [...loreBox.querySelectorAll('.it')].map(it => ({ keys: it.children[0].value.split(',').map(s => s.trim()).filter(Boolean), text: it.children[1].value.trim() })).filter(e => e.text && e.keys.length);
    o.facts = facts.get(); return o;
  };
  const doSave = async () => { const o = collect(); if (!o.name.trim()) { toast('Dê um nome ao bot'); F.name.focus(); return null; } const r = await api(id ? '/api/bots/' + id : '/api/bots', { method: 'POST', body: o }); toast('Salvo'); return r; };
  save.onclick = async () => { const r = await doSave(); if (r && !id) location.hash = '#/criar/' + r.id; };
  go.onclick = async () => { const r = await doSave(); if (r) location.hash = '#/bot/' + r.id; };
}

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
    w.append(bar, el('span', d.state === 'erro' ? 'bad' : 'dim', d.state === 'erro' ? 'Erro: ' + d.error : d.state === 'baixando' ? `${Math.round(pct * 100)}% · ${(d.done / 1e9).toFixed(2)} de ${(d.total / 1e9).toFixed(2)} GB` : d.state)); return w; };
  const busy = id => dl[id] && ['baixando', 'procurando', 'extraindo'].includes(dl[id].state);
  const sig = JSON.stringify([su.llama, su.model, su.emb, Object.values(dl).map(d => [d.state, Math.round((d.done / (d.total || 1)) * 200)])]);
  if (box.dataset.sig === sig) return; box.dataset.sig = sig; box.innerHTML = '';
  box.append(el('h3', '', 'Antes de conversar'));
  // 1. motor
  const s1 = el('div', 'su-step' + (su.llama ? ' done' : '')); s1.append(el('div', 'su-h', (su.llama ? '✓ ' : '1. ') + 'Motor (llama.cpp)'));
  if (!su.llama) { const b = el('button', 'btn sm', busy('llama') ? 'Baixando…' : 'Baixar automaticamente'); b.disabled = busy('llama'); b.onclick = () => api('/api/download', { method: 'POST', body: { what: 'llama' } }); s1.append(el('div', 'dim', 'Versão para este sistema: ' + su.asset), b, prog(dl.llama)); }
  box.append(s1);
  // 2. modelo
  const s2 = el('div', 'su-step' + (su.model ? ' done' : '')); s2.append(el('div', 'su-h', (su.model ? '✓ ' : '2. ') + 'Modelo de conversa'));
  if (!su.model) {
    su.catalog.filter(c => c.kind === 'model').forEach(c => { const row = el('div', 'su-cat'), b = el('button', 'btn sm ghost', busy(c.id) ? '…' : 'Baixar'); b.disabled = busy(c.id) || Object.keys(dl).some(k => k !== 'llama' && k !== 'nomic' && busy(k));
      b.onclick = () => api('/api/download', { method: 'POST', body: { id: c.id } }); const t = el('div'); t.append(el('b', '', c.name), el('span', 'dim', ` · ${gb(c.size)} · placa de ${c.vram}`)); row.append(t, b); s2.append(row, prog(dl[c.id])); });
    const own = el('button', 'btn ghost sm', '+ Já tenho um arquivo .gguf'); own.onclick = () => pickFile('model'); s2.append(own);
  }
  box.append(s2);
  // 3. memória (opcional)
  const s3 = el('div', 'su-step' + (su.emb ? ' done' : '')); s3.append(el('div', 'su-h', (su.emb ? '✓ ' : '3. ') + 'Memória longa (opcional)'));
  if (!su.emb) { const n = su.catalog.find(c => c.id === 'nomic'), b = el('button', 'btn ghost sm', busy('nomic') ? '…' : `Baixar (${gb(n.size)})`); b.disabled = busy('nomic'); b.onclick = () => api('/api/download', { method: 'POST', body: { id: 'nomic' } }); s3.append(el('div', 'dim', 'Faz o bot lembrar de conversas muito antigas. Roda no processador.'), b, prog(dl.nomic)); }
  box.append(s3);
  box.append(el('div', 'dim su-note', 'Imagens (rostos) são opcionais: configure depois no menu do modelo, no topo.'));
  const go = el('button', 'btn', 'Começar'); go.disabled = !(su.llama && su.model); go.onclick = async () => { await api('/api/start', { method: 'POST' }); box.dataset.sig = ''; }; box.append(go);
}
function fmtEta(s) { return s <= 1 ? 'quase lá' : s < 60 ? `faltam ~${s} s` : `faltam ~${Math.ceil(s / 60)} min`; }
async function bootScreen(first) {
  const b = $('#boot');
  let info; try { info = await api('/api/loading'); } catch { info = null; }
  if (first && info && info.ready) return;                        // já carregado: entra direto
  b.hidden = false; b.classList.remove('out');
  clearTimeout(sparkT); clearInterval(sparkI); sparkT = setTimeout(() => { sparks(); sparkI = setInterval(sparks, 2600); }, 900);   // no fim de cada giro
  clearInterval(bootT); let shown = 0;
  const tick = async () => {
    try { info = await api('/api/loading'); } catch { $('#boot-l').textContent = 'Ligando o servidor…'; return; }
    const su = info.setup;
    if (!info.ready && (!su.llama || !su.model) && info.steps.every(x => x.k !== 'llm' || !x.pct)) { setupPanel(su); return; }
    $('#boot-setup').hidden = true; $('#boot .prog').hidden = false;
    shown = Math.max(shown, info.pct); $('#boot-bar').style.width = (shown * 100).toFixed(1) + '%';
    $('#boot-l').textContent = info.error ? 'Erro: ' + info.error : `${info.label} · ${Math.round(shown * 100)}%`;
    $('#boot-e').textContent = info.ready ? '' : fmtEta(info.eta);
    const ul = $('#boot-steps'); ul.innerHTML = ''; let now = false;
    info.steps.forEach(st => { const li = el('li', st.done ? 'done' : now ? '' : 'now'); if (!st.done) now = true;
      li.append(el('span', 'ic', st.done ? '✓' : '✦'), el('span', '', st.name + (!st.done && st.pct != null && st.pct > 0 ? ` — ${Math.round(st.pct * 100)}%` : ''))); ul.append(li); });
    if (info.ready) {
      clearInterval(bootT); $('#boot-bar').style.width = '100%'; $('#boot-l').textContent = 'Pronto · 100%';
      setTimeout(() => { b.classList.add('out'); setTimeout(() => { b.hidden = true; clearTimeout(sparkT); clearInterval(sparkI); }, 650); status(); }, 700);
    }
  };
  tick(); bootT = setInterval(tick, 350);
}

status(); route(); bootScreen(true);
