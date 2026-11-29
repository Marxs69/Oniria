/* Oniria — página única: explorar, sala de conversa e criador de bot. */
'use strict';
const $ = s => document.querySelector(s);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const api = async (path, opt = {}) => {
  const r = await fetch(path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, opt, opt.body && typeof opt.body !== 'string' && !(opt.body instanceof Blob) && !(opt.body instanceof ArrayBuffer) ? { body: JSON.stringify(opt.body) } : {}));
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j;
};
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
const toast = (m, ms = 3000) => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms); };
const imgUrl = n => n ? '/img/' + encodeURIComponent(n) : '';
const face = (e, b) => { if (b && b.image) { e.style.backgroundImage = `url("${imgUrl(b.image)}")`; e.textContent = ''; } else { e.style.backgroundImage = ''; e.textContent = (b && b.name || '?').slice(0, 1).toUpperCase(); } };
const CATS = LANG === 'en' ? CATS_EN : CATS_PT, TAGS = LANG === 'en' ? TAGS_EN : TAGS_PT;
const MODS = [['monologue', t('Monólogo interior'), t('pensamentos escondidos antes de cada resposta')], ['secret', t('Segredo oculto'), t('segredos com nível de acesso, liberados aos poucos')],
  ['style', t('Estilo de resposta'), t('tamanho, pessoa e formato fixos')], ['affinity', t('Afinidade / relacionamento'), t('medidor que sobe e desce com suas atitudes')],
  ['expr', t('Expressões'), t('o bot escolhe uma imagem de expressão a cada resposta')], ['status', t('Painel de status'), t('variáveis de jogo (dia, vida, dinheiro…) que o bot atualiza')],
  ['choices', t('Escolhas clicáveis'), t('opções numeradas no fim viram botões')], ['dice', t('Dados'), t('rolagens reais com /d20, /2d6+3 ou o botão 🎲')]];
const STAGES = [[-100, 'hostil'], [-40, 'distante'], [-10, 'neutro'], [20, 'próximo'], [50, 'íntimo'], [80, 'devoto']];
const stageOf = a => STAGES.reduce((n, [lo, s]) => a >= lo ? s : n, 'hostil');
const S = { bots: [], cat: '', tag: '', q: '', status: {}, chat: null, bot: null, busy: null };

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
  const mb = el('button', 'mbtn'); mb.title = t('Trocar o modelo');
  mb.append(el('b', st.llm ? 'good' : st.loading ? 'gold' : 'bad', st.llm || st.loading ? '●' : '○'), ' ', el('span', '', st.model ? st.model.replace(/\.gguf$/, '').replace(/[-.](Q\d|IQ\d).*$/i, '') : t('escolher modelo')), el('span', 'dim', ' ▾'));
  mb.onclick = e => { e.stopPropagation(); modelMenu(mb, 'model'); };
  const eb = el('button', 'mbtn'); eb.title = t('Memória longa');   // um botão por status, cada um com o seu menu
  eb.append(el('b', st.emb ? 'good' : 'dim', st.emb ? '●' : '○'), ' ', el('span', '', t('memória')), el('span', 'dim', ' ▾'));
  eb.onclick = e => { e.stopPropagation(); modelMenu(eb, 'emb'); };
  const ib = el('button', 'mbtn'); ib.title = t('Imagens (rostos)');
  ib.append(el('b', st.comfy ? 'good' : 'dim', st.comfy ? '●' : '○'), ' ', el('span', '', t('imagens')), el('span', 'dim', ' ▾'));
  ib.onclick = e => { e.stopPropagation(); modelMenu(ib, 'img'); };
  s.append(mb, eb, ib);
}
/* menus dos botões de status (modelo, memória, imagens), cada um com '+' para escolher arquivo */
async function modelMenu(anchor, sec = 'model') {
  const old = $('#mmenu'); if (old) { old.remove(); if (old.dataset.sec === sec) return; }
  const m = el('div', 'mmenu'); m.id = 'mmenu'; m.dataset.sec = sec; const r = anchor.getBoundingClientRect();
  m.style.top = (r.bottom + 6) + 'px'; m.style.right = Math.max(8, innerWidth - r.right) + 'px'; document.body.append(m);
  m.append(el('div', 'dim', t('Carregando…')));
  const L = await api('/api/models'); m.innerHTML = '';
  const item = (txt, on, fn, warn) => { const it = el('button', 'mi' + (on ? ' on' : '')); it.append(el('span', 'ck', on ? '✓' : ''), el('span', 'nm', txt)); if (warn) { it.append(el('span', 'wr', '⚠')); it.title = warn; } it.onclick = fn; m.append(it); return it; };
  const plus = (txt, fn) => { const it = el('button', 'mi plus'); it.append(el('span', 'ck', '+'), el('span', 'nm', txt)); it.onclick = fn; m.append(it); };
  const close = () => m.remove();
  if (sec === 'model') {
  m.append(el('div', 'mh', t('Modelo')));
  L.models.filter(x => x.kind === 'model').forEach(x => item(x.name.replace(/\.gguf$/, ''), x.cur, async () => { close(); if (x.cur && S.status.llm) return; await api('/api/model', { method: 'POST', body: { model: x.outside ? x.path : x.name } }); bootScreen(); },
    x.outside ? (x.missing ? t('Arquivo não encontrado: ') : t('Fora da pasta de modelos: ')) + x.path : ''));
  plus(t('Escolher arquivo .gguf…'), () => { close(); pickFile('model'); });
  }
  if (sec === 'emb') {
  m.append(el('div', 'mh', t('Memória longa')));
  const embs = L.models.filter(x => x.kind === 'emb');
  embs.forEach(x => item(x.name.replace(/\.gguf$/, ''), x.cur, async () => { close(); await api('/api/model', { method: 'POST', body: { kind: 'emb', model: x.outside ? x.path : x.name } }); setTimeout(status, 1500); }, x.outside ? t('Fora da pasta de modelos: ') + x.path : ''));
  item(t('Desligada'), !embs.some(x => x.cur), async () => { close(); await api('/api/model', { method: 'POST', body: { kind: 'emb', model: '' } }); setTimeout(status, 800); });
  plus(t('Escolher arquivo de embeddings…'), () => { close(); pickFile('emb'); });
  }
  if (sec === 'img') {
  m.append(el('div', 'mh', t('Imagens (rostos)')));
  const setBe = async (backend, extra) => { close(); await api('/api/imgbackend', { method: 'POST', body: Object.assign({ backend }, extra || {}) }); toast(t('Pronto')); status(); };
  item(t('Nenhum (só enviar imagens)'), !L.img_backend, () => setBe(''));
  item('ComfyUI', L.img_backend === 'comfy', () => L.comfy_dir ? setBe('comfy') : (close(), pickFile('comfy_dir')));
  if (L.img_backend === 'comfy') {
    if (L.comfy_dir) { const d = el('div', 'mp', L.comfy_dir); d.title = L.comfy_dir; m.append(d); L.ckpts.forEach(c => item('· ' + c.replace(/\.(safetensors|ckpt)$/, ''), c === L.ckpt || (!L.ckpt && c === L.ckpts[0]), async () => { close(); await api('/api/ckpt', { method: 'POST', body: { name: c } }); toast(t('Modelo de imagem: ') + c); })); if (!L.ckpts.length) m.append(el('div', 'mp', t('Nenhum modelo em models/checkpoints'))); }
    plus(L.comfy_dir ? t('Trocar pasta do ComfyUI…') : t('Escolher pasta do ComfyUI…'), () => { close(); pickFile('comfy_dir'); });
    if (L.comfy_dir) plus(t('Adicionar modelo de imagem (.safetensors)…'), () => { close(); pickFile('ckpt'); });
  }
  item(t('Stable Diffusion WebUI (A1111 / Forge)'), L.img_backend === 'sd', () => setBe('sd'));
  if (L.img_backend === 'sd') { const d = el('div', 'mp', L.sd_url); m.append(d); plus(t('Mudar endereço…'), () => { const u = prompt(t('Endereço do Stable Diffusion WebUI (aberto com --api):'), L.sd_url); if (u) setBe('sd', { sd_url: u }); }); }
  }
  if (sec !== 'img') m.append(el('div', 'mf', t('Pasta de modelos: ') + L.dir));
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
$('#b-off').onclick = async () => { if (!(await ask(t('Desligar o Oniria e liberar a placa?'), t('Desligar'), true))) return;
  try { await api('/api/shutdown', { method: 'POST' }); } catch {}
  if (document.body.classList.contains('app')) { location.href = 'oniria://fechar'; return; }   // janela própria: o app fecha junto
  window.close();                                                                               // navegador: fecha a aba quando ele permite
  setTimeout(() => { document.body.innerHTML = '<p style="padding:40px;text-align:center">' + t('Desligado. Pode fechar a aba.') + '</p>'; }, 300); };
$('#search').oninput = e => { S.q = e.target.value.toLowerCase(); if (!location.hash || location.hash === '#/') drawGrid(); else location.hash = '#/'; };
$('#b-import').onclick = importHelp;
function importHelp() {
  const bg = el('div', 'modal-bg'), m = el('div', 'modal'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  m.innerHTML = LANG === 'en' ? `<h2>Import a bot</h2>
  <p><b>What:</b> character cards in the <b>Character Card</b> format (V2/V3), the community standard. They come as <b>.png</b> (the character image with the sheet hidden inside) or <b>.json</b>. Cards you export from here (Export buttons in the creator) work too, with modules, secrets and lore.</p>
  <p><b>Where to find them:</b></p>
  <ul>
    <li><b>chub.ai</b> (Character Hub): open the character → <i>Download</i> → choose <b>PNG</b> (or JSON V2).</li>
    <li><b>SillyTavern</b>: your characters live in <code>SillyTavern/data/default-user/characters/</code> (.png files).</li>
    <li>Other apps and sites that export "Character Card V2" or "Tavern card" (RisuAI, Agnai, Backyard, etc.).</li>
    <li><b>RisuAI</b>: characters as <b>.charx</b> or <b>.png</b>. Chat histories (RisuAI .json, SillyTavern .jsonl) work too: the app asks which character they belong to.</li>
  </ul>
  <p><b>How:</b> download the file → click <b>Choose file</b> below → the bot opens in the creator so you can review it (translate, turn on modules, pick a category) and save.</p>
  <p class="dim">Card fields: name, description → appearance, personality, scenario → intro text, first message and alternates → opening lines, example dialogue, lorebook → lore.</p>` : `<h2>Importar bot</h2>
  <p><b>O quê:</b> cartões de personagem no formato <b>Character Card</b> (V2/V3), o padrão usado pela comunidade. Vêm como <b>.png</b> (a imagem do personagem com a ficha escondida dentro) ou <b>.json</b>. Também serve para os cartões que você exporta daqui (botões Exportar no criador), com módulos, segredos e histórias.</p>
  <p><b>Onde achar:</b></p>
  <ul>
    <li><b>chub.ai</b> (Character Hub): abra o personagem → botão de <i>Download</i> → escolha <b>PNG</b> (ou JSON V2).</li>
    <li><b>SillyTavern</b>: os seus personagens ficam em <code>SillyTavern/data/default-user/characters/</code> (arquivos .png).</li>
    <li>Outros apps/sites que exportam "Character Card V2" ou "Tavern card" (RisuAI, Agnai, Backyard, etc.).</li>
    <li><b>RisuAI</b>: personagens em <b>.charx</b> ou <b>.png</b>. Históricos de conversa (.json do RisuAI, .jsonl do SillyTavern) também entram: o app pergunta em qual personagem colocar.</li>
  </ul>
  <p><b>Como:</b> baixe o arquivo → clique em <b>Escolher arquivo</b> abaixo → o bot abre no criador para você revisar (traduzir, ligar módulos, escolher categoria) e salvar.</p>
  <p class="dim">Campos do cartão: nome, descrição → aparência, personalidade, cenário → texto introdutório, primeira mensagem e alternativas → frases iniciais, exemplos de fala, lorebook → histórias.</p>`;
  const row = el('div', 'row'), ok = el('button', 'btn', t('Escolher arquivo')), no = el('button', 'btn ghost', t('Fechar'));
  ok.onclick = () => { bg.remove(); $('#f-import').click(); }; no.onclick = () => bg.remove(); row.append(no, ok); m.append(row);
}
async function delBot(b) { if (!(await ask(t('Apagar "{0}" e todas as conversas?', b.name), t('Apagar'), true))) return false; await api('/api/bots/' + b.id, { method: 'DELETE' }); toast('Apagado'); return true; }
$('#f-import').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  try {
    const r = await fetch('/api/import', { method: 'POST', headers: { 'X-Filename': encodeURIComponent(f.name) }, body: await f.arrayBuffer() }).then(r => r.json());
    if (r.error) throw new Error(r.error);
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
  S.bots = await api('/api/bots?lang=' + LANG);
  const v = $('#view'); v.innerHTML = ''; const w = el('div', 'explore'); v.append(w);
  const cats = el('div', 'chips'), tags = el('div', 'chips'); w.append(cats, el('div', 'sep'), tags, el('div', 'sep'), el('div', 'grid'));   w.lastChild.id = 'grid';   // categorias | tags | personagens
  const used = [...new Set(S.bots.map(b => b.category).filter(Boolean))], allTags = {};
  S.bots.forEach(b => (b.tags || []).forEach(t => allTags[t] = (allTags[t] || 0) + 1));
  [['', t('Todos')], ...CATS.filter(c => used.includes(c)).map(c => [c, c]), ...used.filter(c => !CATS.includes(c)).map(c => [c, c])].forEach(([k, t]) => {
    const c = el('span', 'chip' + (S.cat === k ? ' on' : ''), t); c.onclick = () => { S.cat = k; explore(); }; cats.append(c); });
  Object.entries(allTags).sort((a, b) => b[1] - a[1]).slice(0, 30).forEach(([t]) => {
    const c = el('span', 'chip' + (S.tag === t ? ' on' : ''), '#' + t); c.onclick = () => { S.tag = S.tag === t ? '' : t; explore(); }; tags.append(c); });
  drawGrid();
}
function drawGrid() {
  const g = $('#grid'); if (!g) return; g.innerHTML = '';
  const list = S.bots.filter(b => (!S.cat || b.category === S.cat) && (!S.tag || (b.tags || []).includes(S.tag)) &&
    (!S.q || [b.name, b.short, b.category, ...(b.tags || [])].join(' ').toLowerCase().includes(S.q)));
  if (!list.length && S.bots.length) { g.replaceWith(Object.assign(el('div', 'empty', t('Nada com esse filtro.')), { id: 'grid' })); return; }
  if (!S.bots.length) {                                         // biblioteca vazia: card de criar com a estrela do app
    const c = el('div', 'card new'), pic = el('div', 'pic'); pic.innerHTML = STAR_SVG;
    const body = el('div', 'body'); body.append(el('h3', '', t('Criar bot')), el('p', '', t('Comece um personagem do zero')));
    c.append(pic, body); c.onclick = () => location.hash = '#/criar'; g.append(c); return;
  }
  list.forEach(b => {
    const c = el('div', 'card'), pic = el('div', 'pic'); face(pic, b);
    const body = el('div', 'body'); body.append(el('h3', '', b.name), el('p', '', b.short || b.personality || ''));
    const tg = el('div', 'tags'); [b.category, ...(b.tags || []).slice(0, 4)].filter(Boolean).forEach(t => tg.append(el('span', 'tag', t))); body.append(tg);
    const x = el('button', 'del', '🗑'); x.title = t('Apagar bot'); x.onclick = async e => { e.stopPropagation(); if (await delBot(b)) explore(); };
    const ed = el('button', 'del ed', '✎'); ed.title = t('Editar bot'); ed.onclick = e => { e.stopPropagation(); location.hash = '#/criar/' + b.id; };
    c.append(pic, body, x, ed); c.onclick = () => location.hash = '#/bot/' + b.id; g.append(c);
  });
}

/* ---------- sala ---------- */
async function room(bid, cid) {
  if (cid) { S.chat = await api('/api/chats/' + cid); bid = S.chat.bot; }
  S.bot = await api('/api/bots/' + bid);
  const list = await api('/api/chats?bot=' + bid);
  if (!cid) { if (list.length) { location.replace('#/chat/' + list[0].id); return; } const g = await pickGreeting(S.bot); if (g === null) { location.replace('#/'); return; } S.chat = await api('/api/chats', { method: 'POST', body: { bot: bid, greeting: g } }); location.replace('#/chat/' + S.chat.id); return; }
  const v = $('#view'); v.innerHTML = '';
  const g = el('div', 'room'), left = el('aside', 'left'), mid = el('section', 'mid'), right = el('aside', 'right'); g.append(left, mid, right); v.append(g);
  // conversas
  left.append(Object.assign(el('a', 'btn ghost sm', t('← Explorar')), { href: '#/' }), (() => { const b = el('button', 'btn sm', t('+ Nova conversa')); b.onclick = newChat; return b; })(), el('div', 'dim', t('Conversas')));
  const cl = el('div', 'clist'); left.append(cl);
  list.forEach(c => { const i = el('div', 'ci' + (c.id === S.chat.id ? ' on' : '')); i.append(el('span', '', new Date(c.updated * 1000).toLocaleString(LANG === 'en' ? 'en-US' : 'pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + ' · ' + c.n + ' msgs'));
    const x = el('button', 'btn ghost sm', '×'); x.title = t('Apagar conversa'); x.onclick = async e => { e.stopPropagation(); if (!(await ask(t('Apagar esta conversa?'), t('Apagar'), true))) return; await api('/api/chats/' + c.id, { method: 'DELETE' }); location.hash = '#/bot/' + bid; };
    i.append(x); i.onclick = () => location.hash = '#/chat/' + c.id; cl.append(i); });
  // mensagens e campo
  const msgs = el('div', 'msgs'); msgs.id = 'msgs'; mid.append(msgs);
  const comp = el('div', 'composer'), ta = el('textarea'); ta.placeholder = t('Escreva… (Enter envia, Shift+Enter quebra linha)'); ta.id = 'input';
  const send = el('button', 'btn', t('Enviar')); send.id = 'send';
  const more = el('button', 'btn ghost', '⋯'); more.title = t('Continuar a última resposta');
  const dice = el('button', 'btn ghost', '🎲'); dice.title = t('Rolar dado');
  dice.onclick = e => { e.stopPropagation(); const old = $('#dmenu'); if (old) { old.remove(); return; } const dm = el('div', 'mmenu dmenu'); dm.id = 'dmenu'; const r = dice.getBoundingClientRect(); dm.style.bottom = (innerHeight - r.top + 6) + 'px'; dm.style.left = r.left + 'px';
    ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', '2d6', 'd100'].forEach(d => { const x = el('button', 'mi', '🎲 ' + d); x.onclick = () => { dm.remove(); const extra = ta.value.trim(); ta.value = ''; act('send', { text: '/' + d + (extra ? ' ' + extra : '') }); }; dm.append(x); });
    document.body.append(dm); setTimeout(() => document.addEventListener('click', function off() { dm.remove(); document.removeEventListener('click', off); }), 0); };
  comp.append(ta, dice, more, send); mid.append(comp);
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send.click(); } };
  ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(220, ta.scrollHeight) + 'px'; };
  send.onclick = () => { if (S.busy) { S.busy.abort(); return; } const t = ta.value.trim(); if (!t) return; ta.value = ''; ta.oninput(); act('send', { text: t }); };
  more.onclick = () => !S.busy && act('continue', {});
  drawMsgs(); drawPanel(right);
  ta.focus();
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
async function newChat() { const g = await pickGreeting(S.bot); if (g === null) return; S.chat = await api('/api/chats', { method: 'POST', body: { bot: S.bot.id, greeting: g } }); location.hash = '#/chat/' + S.chat.id; }

function msgEl(m, i) {
  const b = S.bot, per = S.chat.persona || {}, d = el('div', 'msg ' + m.role);
  if (m.role === 'intro') { d.append(el('div', 'txt', names(m.text))); d.firstChild.style.flex = '1'; return d; }
  const av = el('div', 'av'); if (m.role === 'bot') face(av, b); else face(av, { image: per.image, name: per.name || 'V' });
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
  const tb = (t, title, fn) => { const x = el('button', '', t); x.title = title; x.onclick = fn; tools.append(x); };
  tb('✎', t('Editar'), () => editMsg(i, tx));
  if (last && m.role === 'bot') tb('↻', t('Gerar outra resposta'), () => !S.busy && act('regen', {}));
  tb('✂', t('Apagar daqui para baixo'), async () => { if (!(await ask(t('Apagar esta mensagem e as seguintes?'), t('Apagar'), true))) return; S.chat = await api(`/api/chats/${S.chat.id}/cut`, { method: 'POST', body: { i } }); drawMsgs(); drawPanel($('.right')); });
  bub.append(tools); d.append(av, bub); return d;
}
const names = s => String(s || '').replace(/\{\{user\}\}/gi, (S.chat && S.chat.persona && S.chat.persona.name) || t('Você')).replace(/\{\{char\}\}/gi, (S.bot && S.bot.name) || '');
function choicesOf(text) {
  let lines = String(text || '').trim().split('\n').map(l => l.trim()).filter(Boolean); const out = [];
  const last = lines[lines.length - 1] || '';                     // "1. … 2. … 3. …" numa linha só
  if (/(^|\s)1[.)]\s/.test(last) && /\s2[.)]\s/.test(last)) lines = lines.slice(0, -1).concat(last.split(/\s+(?=\d[.)]\s)/).map(x => x.trim()));
  for (let k = lines.length - 1; k >= 0; k--) { const m = lines[k].match(/^\(?\[?(\d)[.)\]:]\s*(.{2,160})$/); if (!m) break; out.unshift(m[2].replace(/[*_]/g, '').trim()); }
  return out.length <= 6 ? out : [];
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
  const box = $('#msgs'), send = $('#send'), ctl = new AbortController(); S.busy = ctl; send.textContent = t('Parar');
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

/* painel lateral: rosto, nome, descrição; modelo, memória, histórias, afinidade, você */
function sec(title, open) { const d = el('details', 'sec'); d.open = !!open; d.append(el('summary', '', title)); const body = el('div'); d.append(body); return [d, body]; }
/* rosto do "Você": enviar imagem ou gerar (mesmo gerador dos bots) */
function faceEditor(obj, onChange) {
  const w = el('div', 'faceed'), col = el('div', 'faceed-l'), f = el('div', 'face sm'); face(f, { image: obj.image, name: obj.name || 'V' });
  const fi = el('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.hidden = true;
  const set = img => { obj.image = img; face(f, obj); onChange(img); };
  const up = el('button', 'btn ghost sm', t('Enviar')); up.type = 'button'; up.title = t('Enviar imagem'); up.onclick = () => fi.click();
  fi.onchange = async () => { const fl = fi.files[0]; if (!fl) return; const r = await fetch('/api/upload', { method: 'POST', body: await fl.arrayBuffer() }).then(r => r.json()); set(r.image); };
  const gen = el('button', 'btn sm', t('✨ Gerar')); gen.type = 'button'; gen.onclick = () => genStudio(obj, set);
  const rm = el('button', 'btn ghost sm', '×'); rm.type = 'button'; rm.title = t('Tirar imagem'); rm.onclick = () => set('');
  const row = el('div', 'row'); row.append(up, rm); col.append(f, row, gen, fi); w.append(col); return w;
}
/* tela de geração de rosto: card à esquerda, prompt no centro, Gerar embaixo à direita */
function genStudio(obj, onUse) {
  const bg = el('div', 'modal-bg'), m = el('div', 'modal studio'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  const left = el('div', 'st-card'), pic = el('div', 'face'); face(pic, { image: obj.image, name: obj.name || 'V' });
  left.append(pic, el('b', '', obj.name || t('Você')), el('span', 'dim', obj.gender || ''));
  const mid = el('div', 'st-main');
  const sty = el('select'); ['anime', 'semi-realista', 'pintura', 'aquarela', 'sombrio', 'cyberpunk'].forEach(v => sty.append(new Option(t(v), v))); sty.value = obj.img_style || 'anime';
  const pr = el('textarea'); pr.rows = 6; pr.value = obj.img_prompt || ''; pr.placeholder = t('Tags da imagem (ex.: 1boy, short black hair, hoodie)');
  const hint = el('div', 'dim', t('Descreva em tags em inglês: corpo, cabelo, olhos, roupa, cenário. Vazio = usa o "Sobre você".'));
  const row = el('div', 'row st-act'), no = el('button', 'btn ghost', t('Fechar')), use = el('button', 'btn ghost', t('Usar esta')), go = el('button', 'btn', t('✨ Gerar'));
  let got = ''; use.disabled = true;
  go.onclick = async () => { go.disabled = true; go.textContent = t('Gerando…'); try { const r = await api('/api/portrait', { method: 'POST', body: { style: sty.value, prompt: pr.value || obj.about || '' } }); got = r.image; face(pic, { image: got }); use.disabled = false; } catch (e) { toast(t('Não deu para gerar: ') + e.message, 6000); } go.disabled = false; go.textContent = t('✨ Gerar de novo'); };
  use.onclick = () => { obj.img_style = sty.value; obj.img_prompt = pr.value; onUse(got); bg.remove(); };
  no.onclick = () => bg.remove();
  row.append(el('span', 'grow'), no, use, go);
  mid.append(el('h2', '', t('Gerar rosto')), field(t('Estilo da imagem'), sty), field(t('Prompt da imagem'), pr), hint, row);
  m.append(left, mid);
}
/* botão do "Você": a foto atual ou a inicial (Você → V, You → Y, senão a inicial do nome) */
async function userBtn() {
  const b = $('#ubtn'); if (!b) return; let u = {}; try { u = await api('/api/user'); } catch {}
  b.innerHTML = ''; b.style.backgroundImage = u.image ? `url("${imgUrl(u.image)}")` : '';
  if (!u.image) { const n = (u.name || '').trim(); b.textContent = (!n || n === 'Você') ? t('Você').slice(0, 1) : n.slice(0, 1).toUpperCase(); }
}
/* 👤 "Você" padrão: nome, gênero, idade, sobre e rosto com que as conversas novas começam */
async function userModal() {
  const u = await api('/api/user'); const bg = el('div', 'modal-bg'), m = el('div', 'modal'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  m.append(el('h2', '', t('Você (padrão)')), el('p', 'dim', t('Conversas novas começam com estes dados. Mudanças feitas dentro de uma conversa ficam só nela.')));
  m.append(faceEditor(u, () => {}));
  const nm = el('input'); nm.value = u.name || ''; const ag = el('input'); ag.value = u.age || ''; const g = genderField(u.gender);
  const ab = el('textarea'); ab.value = u.about || ''; ab.placeholder = t('Aparência, história, personalidade…');
  const r3 = el('div', 'three'); r3.append(field(t('Nome'), nm), field(t('Idade'), ag), field(t('Gênero'), g.node)); m.append(r3, field(t('Sobre você'), ab));
  const row = el('div', 'row'), no = el('button', 'btn ghost', t('Cancelar')), ok = el('button', 'btn', t('Salvar'));
  no.onclick = () => bg.remove();
  ok.onclick = async () => { await api('/api/user', { method: 'POST', body: { name: nm.value, age: ag.value, gender: g.value, about: ab.value, image: u.image || '', img_prompt: u.img_prompt || '', img_style: u.img_style || 'anime' } }); bg.remove(); toast(t('Salvo')); userBtn(); };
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
  return { node: box, get value() { return sel.value === t('Outro') ? (other.value.trim() || t('Outro')) : sel.value; } };
}
function field(label, input) { const l = el('label', 'f'); l.append(el('span', '', label), input); return l; }
function drawPanel(right) {
  if (!right) return; const b = S.bot, c = S.chat, st = c.state || {}, keep = [...right.querySelectorAll('details.sec')].map(d => d.open); right.innerHTML = '';
  const lastEx = [...c.msgs].reverse().find(m => m.role === 'bot' && m.expr), exA = lastEx && (b.assets || []).find(a => a.name === lastEx.expr);
  const f = el('div', 'face'); face(f, exA ? { image: exA.image, name: b.name } : b); if (exA) f.title = exA.name; right.append(f, el('h2', '', b.name), el('p', 'short', b.short || ''));
  const ed = el('a', 'btn ghost sm', t('Editar bot')); ed.href = '#/criar/' + b.id; right.append(ed);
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
  // você
  { const [d, body] = sec(t('Você'), o(false)), per = c.persona || {}, inputs = {};
    body.append(el('div', 'dim', t('Só nesta conversa. O padrão das conversas novas fica no botão 👤 do topo.')));
    const pf = faceEditor(per, img => { per.image = img; });
    body.append(pf);
    [['name', t('Nome')], ['gender', t('Gênero')], ['age', t('Idade')], ['relation', t('Relação com {0}', b.name)]].forEach(([k, lab]) => { if (k === 'gender') { const g = genderField(per.gender); inputs.gender = g; body.append(field(lab, g.node)); return; } const i = el('input'); i.value = per[k] || ''; inputs[k] = i; body.append(field(lab, i)); });
    const ab = el('textarea'); ab.value = per.about || ''; ab.placeholder = t('Aparência, história, personalidade…'); inputs.about = ab; body.append(field(t('Sobre você'), ab));
    const sv = el('button', 'btn sm', t('Salvar')); sv.onclick = async () => { const p = { image: per.image || '' }; for (const k in inputs) p[k] = inputs[k].value; S.chat = await api(`/api/chats/${c.id}/persona`, { method: 'POST', body: p }); toast(t('Salvo')); drawMsgs(); };
    const rs = el('button', 'btn ghost sm', t('Usar o padrão')); rs.onclick = async () => { const u = await api('/api/user'); S.chat = await api(`/api/chats/${c.id}/persona`, { method: 'POST', body: { name: u.name, gender: u.gender, age: u.age, about: u.about, image: u.image || '' } }); drawMsgs(); drawPanel(right); };
    const rw = el('div', 'row'); rw.append(rs, sv); body.append(rw); right.append(d); }
  // memória
  { const [d, body] = sec(t('Memória'), o(false));
    body.append(el('div', 'dim', t('Fatos fixos desta conversa (o bot nunca esquece):')));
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
async function modelBox(body) {
  const cfg = await api('/api/config'), ch = el('button', 'btn ghost sm', (cfg.model ? cfg.model.split(/[\\/]/).pop().replace(/\.gguf$/, '') : t('nenhum')) + ' ▾');
  ch.onclick = e => { e.stopPropagation(); modelMenu(ch); }; body.append(field(t('Modelo'), ch));
  const num = (k, t, min, max, step) => { const i = el('input'); i.type = 'number'; i.min = min; i.max = max; i.step = step; i.value = cfg[k]; i.onchange = () => api('/api/config', { method: 'POST', body: { [k]: +i.value } }); body.append(field(t, i)); };
  num('temperature', t('Temperatura (criatividade)'), 0.1, 2, 0.05); num('max_tokens', t('Tamanho máximo da resposta (tokens)'), 100, 2000, 50); num('min_p', 'min_p', 0, 0.5, 0.01);
  const lk = el('label', 'chk'), cb = el('input'); cb.type = 'checkbox'; cb.checked = cfg.lock; cb.onchange = () => api('/api/config', { method: 'POST', body: { lock: cb.checked } });
  lk.append(cb, t('Trava de RP (só se o modelo desviar)')); body.append(lk);
}
function listEditor(items, ph, multi) {
  const box = el('div', 'list-ed'), add = el('button', 'btn ghost sm', t('+ adicionar'));
  const row = v => { const it = el('div', 'it'), i = el(multi ? 'textarea' : 'input'); i.value = v || ''; i.placeholder = ph; const x = el('button', 'btn ghost sm', '×'); x.type = 'button'; x.onclick = () => it.remove(); it.append(i, x); box.insertBefore(it, add); };
  add.type = 'button'; add.onclick = () => row(''); box.append(add); (items || []).forEach(row);
  return { box, get: () => [...box.querySelectorAll('.it')].map(it => it.firstChild.value.trim()).filter(Boolean),
    add: v => { const empty = [...box.querySelectorAll('.it')].find(it => !it.firstChild.value.trim()); if (empty) empty.firstChild.value = v; else row(v); } };
}

/* ---------- criador ---------- */
async function creator(id) {
  const b = id ? await api('/api/bots/' + id) : { modules: {}, style: { length: 'médio', person: '3ª', format: LANG === 'en' ? 'actions in *italics*, speech in quotes' : 'ações em *itálico*, falas entre aspas' }, greetings: [''], secrets: [], tags: [], lore: [], facts: [], img_style: 'anime' };
  const v = $('#view'); v.innerHTML = ''; const w = el('div', 'creator'), side = el('div', 'side'), form = el('form'); w.append(side, form); v.append(w);
  const F = {}, inp = (k, lab, opt = {}) => { const i = el(opt.area ? 'textarea' : 'input'); i.value = b[k] || ''; if (opt.ph) i.placeholder = opt.ph; if (opt.rows) i.rows = opt.rows; F[k] = i;
    const f = field(lab, i); if (opt.insp !== false) f.firstChild.append(inspBtn(k)); return f; };
  /* ✨ inspiração: o modelo escreve o campo usando o resto da ficha (o que já existe) como contexto */
  const inspire = async (k, btn) => {
    const o = collect(); if (btn) { btn.disabled = true; btn.textContent = '…'; }
    try { const r = await api('/api/inspire', { method: 'POST', body: { field: k, bot: o } });
      if (k === 'greeting') { gr.add(r.text); } else if (r.text) { F[k].value = r.text; F[k].dispatchEvent(new Event('input')); }
      return true;
    } catch (e) { toast(S.status.llm ? e.message : t('Ligue o modelo para usar a inspiração.'), 5000); return false; }
    finally { if (btn) { btn.disabled = false; btn.textContent = '✨'; } }
  };
  function inspBtn(k) { const x = el('button', 'insp', '✨'); x.type = 'button'; x.title = t('Inspiração: completa este campo com base no resto da ficha'); x.onclick = e => { e.preventDefault(); inspire(k, x); }; return x; }
  const fs = (t, ...kids) => { const f = el('fieldset'); f.append(el('legend', '', t), ...kids); form.append(f); return f; };
  // lado: rosto
  const fc = el('div', 'face'); face(fc, b); side.append(fc);
  const st = el('select'); ['anime', 'semi-realista', 'pintura', 'aquarela', 'sombrio', 'cyberpunk'].forEach(s => st.append(new Option(t(s), s))); st.value = b.img_style || 'anime'; F.img_style = st;
  const ip = el('textarea'); ip.value = b.img_prompt || ''; ip.placeholder = t('Tags em inglês: 1girl, long black hair, red eyes, gothic dress…'); ip.rows = 4; F.img_prompt = ip;
  const gen = el('button', 'btn sm', t('Gerar rosto')); gen.type = 'button';
  const up = el('button', 'btn ghost sm', t('Enviar imagem')); up.type = 'button'; const fi = el('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.hidden = true;
  F.img_prompt = ip; const ipf = field(t('Prompt da imagem'), ip); ipf.firstChild.append(inspBtn('img_prompt'));
  const fill = el('button', 'btn ghost sm fillall', t('✨ Completar o que falta')); fill.type = 'button'; fill.title = t('Escreve os campos vazios, um por vez, usando o que já existe na ficha');
  fill.onclick = async () => {
    const order = ['name', 'age', 'identity', 'world', 'role', 'appearance', 'personality', 'background', 'interaction', 'intro', 'greeting', 'game', 'short', 'img_prompt'];
    const todo = order.filter(k => k === 'greeting' ? !gr.get().length : !String(F[k].value || '').trim());
    if (!todo.length) { toast(t('Nada vazio para completar.')); return; }
    fill.disabled = true;
    for (let n = 0; n < todo.length; n++) { fill.textContent = t('✨ Escrevendo {0}/{1}…', n + 1, todo.length); if (!(await inspire(todo[n]))) break; }
    fill.disabled = false; fill.textContent = t('✨ Completar o que falta');
  };
  side.append(field(t('Estilo da imagem'), st), ipf, el('div', 'row'), fill, fi); side.querySelector('.row').append(gen, up);
  gen.onclick = async () => { gen.disabled = true; gen.textContent = S.status.comfy ? t('Gerando… (~30 s)') : t('Gerando… (~1–2 min; o chat pausa)'); try { const r = await api('/api/portrait', { method: 'POST', body: { style: st.value, prompt: ip.value || F.appearance.value } }); b.image = r.image; face(fc, b); } catch (e) { toast('Não deu para gerar: ' + e.message, 6000); } gen.disabled = false; gen.textContent = t('Gerar rosto'); };
  up.onclick = () => fi.click(); fi.onchange = async () => { const f = fi.files[0]; if (!f) return; const r = await fetch('/api/upload', { method: 'POST', body: await f.arrayBuffer() }).then(r => r.json()); b.image = r.image; face(fc, b); };
  // formulário
  fs(t('Base'), inp('short', t('Descrição curta (aparece no card)'), { area: 1, rows: 2, ph: t('Uma frase que vende o personagem') }));
  const idt = fs(t('Identidade')); const r3 = el('div', 'three'); const gw = genderField(b.gender); F.gender = gw; r3.append(inp('name', t('Nome')), inp('age', t('Idade')), field(t('Gênero'), gw.node)); idt.append(r3);
  idt.append(inp('identity', t('Identidade'), { area: 1, rows: 2, ph: t('Quem é: profissão, título, raça…') }), inp('world', t('Mundo'), { area: 1, rows: 2, ph: t('Onde e quando vive') }), inp('role', t('Papel'), { area: 1, rows: 2, ph: t('Que papel tem na história com você') }));
  fs(t('Pessoa'), inp('appearance', t('Aparência'), { area: 1, rows: 3 }), inp('personality', t('Personalidade'), { area: 1, rows: 3 }), inp('background', t('Passado'), { area: 1, rows: 3 }), inp('interaction', t('Estilo de interação'), { area: 1, rows: 2, ph: t('Como trata você, como fala, manias') }));
  const gr = listEditor(b.greetings && b.greetings.length ? b.greetings : [''], t('Frase inicial do bot'), true);
  const grh = el('div', 'dim insp-row'); grh.append(t('Frases iniciais (uma ou mais mensagens do bot antes de você falar):'), inspBtn('greeting'));
  fs(t('Abertura'), inp('intro', t('Texto introdutório (narrador)'), { area: 1, rows: 4 }), grh, gr.box);
  fs(t('Estilo de jogo'), inp('game', t('Regras especiais'), { area: 1, rows: 5, ph: t('Ex.: Marie opera sob um sistema de "Níveis de Acesso"…') }));
  // módulos
  const mods = el('div', 'mods'), modIn = {};
  MODS.forEach(([k, t, d]) => { const l = el('label', 'mod' + ((b.modules || {})[k] ? ' on' : '')), c = el('input'); c.type = 'checkbox'; c.checked = !!(b.modules || {})[k]; modIn[k] = c;
    const tx = el('div'); tx.append(el('b', '', t), el('small', '', d)); l.append(c, tx); c.onchange = () => { l.classList.toggle('on', c.checked); extra(); }; mods.append(l); });
  const styleBox = el('div', 'three'), sty = b.style || {};
  const sel = (k, opts) => { const s = el('select'); opts.forEach(o => s.append(new Option(t(o), o))); s.value = sty[k] || opts[0]; return s; };
  const sLen = sel('length', ['curto', 'médio', 'longo']), sPer = sel('person', ['3ª', '1ª', '2ª']), sFmt = el('input'); sFmt.value = sty.format || 'ações em *itálico*, falas entre aspas';
  styleBox.append(field(t('Tamanho'), sLen), field(t('Pessoa'), sPer), field(t('Formato'), sFmt));
  const secBox = el('div', 'list-ed'), secAdd = el('button', 'btn ghost sm', t('+ segredo')); secAdd.type = 'button';
  const secRow = s => { const it = el('div', 'it'), sx = el('textarea'), lv = el('select'); sx.value = s.text || ''; sx.placeholder = t('O segredo'); [1, 2, 3, 4, 5].forEach(n => lv.append(new Option(t('nível {0}', n), n))); lv.value = s.level || 1; lv.style.width = '100px'; const x = el('button', 'btn ghost sm', '×'); x.type = 'button'; x.onclick = () => it.remove(); it.append(sx, lv, x); secBox.insertBefore(it, secAdd); };
  secBox.append(secAdd); secAdd.onclick = () => secRow({}); (b.secrets || []).forEach(secRow);
  const modF = fs(t('Módulos'), mods, styleBox, el('div', 'dim', t('Segredos (liberados pelo nível de acesso; com Afinidade ligada, o nível vem dela):')), secBox);
  function extra() { styleBox.hidden = !modIn.style.checked; secBox.hidden = !modIn.secret.checked; secBox.previousSibling.hidden = !modIn.secret.checked; }
  extra();
  // catálogo
  const cat = el('select'); cat.append(new Option('—', '')); CATS.forEach(c => cat.append(new Option(c, c))); if (b.category && !CATS.includes(b.category)) cat.append(new Option(b.category, b.category)); cat.value = b.category || '';
  const tags = el('input'); tags.value = (b.tags || []).join(', '); tags.placeholder = t('manipuladora, gótico, intriga, mistério');
  const cr = el('div', 'two'); cr.append(field(t('Categoria'), cat), field(t('Tags (separadas por vírgula)'), tags));
  const tl = el('div', 'taglist'), cur = () => tags.value.split(',').map(s => s.trim()).filter(Boolean);
  const paint = () => { const have = new Set(cur().map(t => t.toLowerCase())); tl.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', have.has(c.dataset.t))); };
  for (const [grp, list] of Object.entries(TAGS)) { const g = el('div', 'tg'); g.append(el('span', 'dim', grp)); list.forEach(t => { const c = el('span', 'chip', t); c.dataset.t = t.toLowerCase();
    c.onclick = () => { const l = cur(), i = l.findIndex(x => x.toLowerCase() === c.dataset.t); if (i >= 0) l.splice(i, 1); else l.push(t); tags.value = l.join(', '); paint(); }; g.append(c); }); tl.append(g); }
  tags.oninput = paint; paint();
  fs(t('Catálogo'), cr, el('div', 'dim', t('Clique para adicionar ou tirar:')), tl);
  // mundo e avançado
  const loreBox = el('div', 'list-ed'), loreAdd = el('button', 'btn ghost sm', t('+ entrada')); loreAdd.type = 'button';
  const loreRow = e => { const it = el('div', 'it' + (!(e.keys || []).length && !e.always ? ' idle' : '')); it.dataset.always = e.always ? '1' : ''; it.dataset.name = e.name || ''; if (e.always) it.title = t('Sempre ativa'); else if (!(e.keys || []).length && e.text) it.title = t('Inativa: sem palavra-chave'); const kc = el('div', 'kcol'), k = el('input'), k2 = el('input'), tx = el('textarea'); k.value = (e.keys || []).join(', '); k.placeholder = t('palavras-chave'); k2.value = (e.keys2 || []).join(', '); k2.placeholder = t('e também (opcional)'); kc.append(k, k2); tx.value = e.text || ''; tx.placeholder = t('O que o bot sabe quando o assunto aparece'); const x = el('button', 'btn ghost sm', '×'); x.type = 'button'; x.onclick = () => it.remove(); it.append(kc, tx, x); loreBox.insertBefore(it, loreAdd); };
  loreBox.append(loreAdd); loreAdd.onclick = () => loreRow({}); (b.lore || []).forEach(loreRow);
  const facts = listEditor(b.facts || [], t('Fato que o bot sempre lembra'));
  // expressões e imagens
  const assetsEd = (() => {
    const grid = el('div', 'agrid'), items = (b.assets || []).map(a => Object.assign({}, a));
    const draw = () => { grid.innerHTML = ''; items.forEach((a, i) => { const c = el('div', 'acard'), im = el('div', 'aimg'); im.style.backgroundImage = `url("${imgUrl(a.image)}")`;
        const nm = el('input'); nm.value = a.name; nm.oninput = () => a.name = nm.value; const x = el('button', 'btn ghost sm', '×'); x.type = 'button'; x.onclick = () => { items.splice(i, 1); draw(); };
        c.append(im, nm, x); grid.append(c); }); cnt.textContent = items.length ? t('{0} imagens', items.length) : t('Nenhuma imagem ainda.'); };
    const cnt = el('div', 'dim'), fi = el('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.multiple = true; fi.hidden = true;
    fi.onchange = async () => { for (const f of fi.files) { const r = await fetch('/api/upload', { method: 'POST', body: await f.arrayBuffer() }).then(r => r.json()); items.push({ name: f.name.replace(/\.[^.]+$/, ''), image: r.image, kind: 'emotion' }); } fi.value = ''; draw(); };
    const up = el('button', 'btn ghost sm', t('+ Enviar imagens')); up.type = 'button'; up.onclick = () => fi.click();
    const gen = el('button', 'btn ghost sm', t('✨ Gerar conjunto básico')); gen.type = 'button'; gen.title = t('6 expressões (neutro, alegria, tristeza, raiva, vergonha, surpresa) com o prompt da imagem');
    gen.onclick = async () => { const p = F.img_prompt.value || F.appearance.value; if (!p.trim()) { toast(t('Preencha o prompt da imagem (ou a aparência) primeiro.')); return; }
      gen.disabled = true; gen.textContent = t('Gerando 6 imagens… (~3 min)'); try { const r = await api('/api/expressions', { method: 'POST', body: { style: F.img_style.value, prompt: p } }); items.push(...r.assets); draw(); modIn.expr.checked = true; modIn.expr.onchange(); } catch (e) { toast(t('Não deu para gerar: ') + e.message, 6000); } gen.disabled = false; gen.textContent = t('✨ Gerar conjunto básico'); };
    const row = el('div', 'row'); row.append(up, gen); row.querySelectorAll('button').forEach(x => x.style.flex = 'none');
    fs(t('Expressões e imagens'), el('div', 'dim', t('O nome de cada imagem é o que o bot escreve para mostrá-la (ex.: alegria, raiva, beijo).')), grid, cnt, row, fi); draw();
    return { get: () => items.filter(a => a.name.trim()) };
  })();
  // variáveis de jogo e elenco
  const rowsEd = (title, hint, cols, list, addTxt) => {
    const box = el('div', 'list-ed vrows'), add = el('button', 'btn ghost sm', addTxt); add.type = 'button';
    const row = v => { const it = el('div', 'it'); cols.forEach(([k, ph, w]) => { const i = el('input'); i.value = v[k] ?? ''; i.placeholder = ph; i.dataset.k = k; if (w) i.style.maxWidth = w; it.append(i); }); const x = el('button', 'btn ghost sm', '×'); x.type = 'button'; x.onclick = () => it.remove(); it.append(x); box.insertBefore(it, add); };
    add.onclick = () => row({}); box.append(add); (list || []).forEach(row); fs(title, el('div', 'dim', hint), box);
    return { get: () => [...box.querySelectorAll('.it')].map(it => Object.fromEntries([...it.querySelectorAll('input')].map(i => [i.dataset.k, i.value]))).filter(v => Object.values(v).some(x => String(x).trim())) };
  };
  const varsEd = rowsEd(t('Variáveis de jogo'), t('Com o módulo Painel de status, o bot atualiza esses valores e o painel lateral mostra. Números mudam por +/−; mínimo e máximo são opcionais.'),
    [['label', t('Nome (ex.: Vida)')], ['key', t('chave (ex.: vida)'), '140px'], ['default', t('inicial'), '80px'], ['min', t('mín.'), '70px'], ['max', t('máx.'), '70px']], b.vars, t('+ variável'));
  const castEd = rowsEd(t('Elenco'), t('Outros personagens da cena. Com Afinidade ligada, cada um tem o próprio medidor.'), [['name', t('Nome'), '200px'], ['desc', t('Quem é (curto)')]], b.cast, t('+ personagem'));
  fs(t('Histórias e mundo'), el('div', 'dim', t('Entram no prompt só quando a palavra-chave aparece na conversa:')), loreBox, el('div', 'dim', t('Fatos fixos (sempre no prompt):')), facts.box);
  const adv = fs(t('Avançado'), inp('description', t('Descrição livre (cartões importados)'), { insp: false, area: 1, rows: 5 }), inp('examples', t('Exemplos de fala'), { area: 1, rows: 4, ph: '{{user}}: …\n{{char}}: …' }), inp('post', t('Instrução no fim de toda resposta'), { insp: false, area: 1, rows: 3, ph: t('Ex.: termine sempre com uma linha de status [Dia | Hora | Local]') }), inp('note', t('Lembrete periódico (author\'s note)'), { insp: false, area: 1, rows: 2, ph: t('Vazio = usa a personalidade') }), inp('system_extra', t('Instruções extras'), { insp: false, area: 1, rows: 3 }));
  // barra de salvar
  const bar = el('div', 'savebar'), save = el('button', 'btn', t('Salvar')), go = el('button', 'btn ghost', t('Salvar e conversar'));
  if (id) { const del = el('button', 'btn red', t('Apagar bot')); del.onclick = async () => { if (await delBot(b)) location.hash = '#/'; }; bar.append(del);
    const ex = el('a', 'btn ghost', t('Exportar JSON')); ex.href = `/api/bots/${id}/card.json`; ex.download = (b.name || 'bot') + '.json'; bar.append(ex);
    if ((b.image || '').endsWith('.png')) { const ep = el('a', 'btn ghost', t('Exportar PNG')); ep.href = `/api/bots/${id}/card.png`; bar.append(ep); } }
  bar.append(el('span', 'grow'), go, save); v.append(bar);
  const collect = () => {
    const o = Object.assign({}, b); for (const k in F) o[k] = F[k].value;
    o.greetings = gr.get(); o.modules = {}; for (const k in modIn) o.modules[k] = modIn[k].checked;
    o.style = { length: sLen.value, person: sPer.value, format: sFmt.value };
    o.secrets = [...secBox.querySelectorAll('.it')].map(it => ({ text: it.children[0].value.trim(), level: +it.children[1].value })).filter(s => s.text);
    o.category = cat.value; o.tags = tags.value.split(',').map(s => s.trim()).filter(Boolean);
    const sp = v => v.split(',').map(s => s.trim()).filter(Boolean);
    o.lore = [...loreBox.querySelectorAll('.it')].map(it => ({ keys: sp(it.children[0].children[0].value), keys2: sp(it.children[0].children[1].value), text: it.children[1].value.trim(), always: it.dataset.always === '1', name: it.dataset.name || '' })).filter(e => e.text);
    o.assets = assetsEd.get(); o.vars = varsEd.get(); o.cast = castEd.get();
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
    su.catalog.filter(c => c.kind === 'model').forEach(c => { const row = el('div', 'su-cat'), b = el('button', 'btn sm ghost', busy(c.id) ? '…' : t('Baixar')); b.disabled = busy(c.id) || Object.keys(dl).some(k => k !== 'llama' && k !== 'nomic' && busy(k));
      b.onclick = () => api('/api/download', { method: 'POST', body: { id: c.id } }); const tx = el('div'); tx.append(el('b', '', c.name), el('span', 'dim', t(' · {0} · placa de {1}', gb(c.size), t(c.vram)))); row.append(tx, b); s2.append(row, prog(dl[c.id])); });
    const own = el('button', 'btn ghost sm', t('+ Já tenho um arquivo .gguf')); own.onclick = () => pickFile('model'); s2.append(own);
  }
  box.append(s2);
  // 3. memória (opcional)
  const s3 = el('div', 'su-step' + (su.emb ? ' done' : '')); s3.append(el('div', 'su-h', (su.emb ? '✓ ' : '3. ') + t('Memória longa (opcional)')));
  if (!su.emb) { const n = su.catalog.find(c => c.id === 'nomic'), b = el('button', 'btn ghost sm', busy('nomic') ? '…' : t('Baixar ({0})', gb(n.size))); b.disabled = busy('nomic'); b.onclick = () => api('/api/download', { method: 'POST', body: { id: 'nomic' } }); s3.append(el('div', 'dim', t('Faz o bot lembrar de conversas muito antigas. Roda no processador.')), b, prog(dl.nomic)); }
  box.append(s3);
  box.append(el('div', 'dim su-note', t('Imagens (rostos) são opcionais: configure depois no menu do modelo, no topo.')));
  const go = el('button', 'btn', t('Começar')); go.disabled = !(su.llama && su.model); go.onclick = async () => { await api('/api/start', { method: 'POST' }); box.dataset.sig = ''; }; box.append(go);
}
function fmtEta(s) { return s <= 1 ? t('quase lá') : s < 60 ? t('faltam ~{0} s', s) : t('faltam ~{0} min', Math.ceil(s / 60)); }
function bootSky() {                                           // estrelinhas que pulsam ao fundo do loading
  const sky = $('#boot .sky'); if (!sky || sky.dataset.done) return; sky.dataset.done = 1;
  for (let i = 0; i < 26; i++) { const s = el('span', 'pstar'); s.innerHTML = STAR_SVG; const z = 6 + Math.random() * 14;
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
      sb.hidden = false; sb.disabled = false; $('#boot-e').textContent = ''; $('#boot-l').textContent = info.error ? t('Erro: ') + info.error : t('O modelo está desligado.'); return;
    } else if (sb) sb.hidden = true;
    shown = Math.max(shown, info.pct); $('#boot-bar').style.width = (shown * 100).toFixed(1) + '%';
    $('#boot-l').textContent = info.error ? t('Erro: ') + info.error : `${t(info.label)} · ${Math.round(shown * 100)}%`;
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
  document.documentElement.lang = LANG === 'en' ? 'en' : 'pt-BR';
  if (new URLSearchParams(location.search).get('app') === '1') document.body.classList.add('app');   // dentro da janela própria: fundo translúcido
  { const ub = el('button', 'ubtn'); ub.id = 'ubtn'; ub.title = t('Você (padrão das conversas novas)'); ub.onclick = userModal; $('#search').after(ub); userBtn(); }
  $('#search').placeholder = t('Buscar bots…'); $('#b-import').textContent = t('Importar'); $('#b-new').textContent = t('+ Criar bot'); $('#b-off').title = t('Desligar tudo (libera a placa)');
  $('#boot-l').textContent = t('Preparando…');
  const lb = el('button', 'btn ghost lang', LANG === 'en' ? 'PT' : 'EN'); lb.title = LANG === 'en' ? 'Mudar para português' : 'Switch to English';
  lb.onclick = async () => { const nl = LANG === 'en' ? 'pt' : 'en'; try { localStorage.setItem('oniria-lang', nl); } catch {} try { await api('/api/config', { method: 'POST', body: { lang: nl } }); } catch {} location.reload(); };
  $('#b-off').before(lb);
  api('/api/config').then(c => { if (c.lang !== LANG) api('/api/config', { method: 'POST', body: { lang: LANG } }); }).catch(() => {});   // o bot responde no idioma da interface
})();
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
  $('#status').before(b);
}
function updateModal(u) {
  const bg = el('div', 'modal-bg'), m = el('div', 'modal'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  m.append(el('h2', '', t('Nova versão: {0}', u.latest)), el('p', 'dim', t('Você está na versão {0}. Seus bots, conversas e modelos não são tocados.', u.current)));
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
