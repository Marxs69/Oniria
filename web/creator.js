/* Oniria — criador de personagem e de grupo.
   Grupo = um cartão com vários personagens dentro: cada um tem ficha, rosto e expressões próprios;
   abertura, estilo de jogo, módulos, catálogo, variáveis, elenco, histórias e avançado são do grupo. */
'use strict';

/* dica longa de cada módulo (aparece ao passar o mouse): o que faz e o que muda na conversa */
const MOD_HELP = {
  monologue: t('O personagem escreve o que pensa de verdade antes de cada fala (aparece num quadro à parte). Dá profundidade e mostra intenções escondidas; cada resposta fica um pouco maior.'),
  secret: t('Segredos com nível de 1 a 5. O personagem esconde os trancados e só insinua que existem; com Afinidade ligada, o nível sobe junto com ela. Bom para mistério e romance lento.'),
  style: t('Fixa o tamanho, a pessoa (1ª, 2ª ou 3ª) e o formato das respostas. Use quando o modelo variar demais; desligado, ele escolhe sozinho.'),
  affinity: t('Medidor de −100 a 100 que sobe e desce com as suas atitudes; o personagem muda de estágio (hostil → devoto). Cada personagem do elenco ou do grupo tem o seu. Usa um pouco de texto em cada resposta.'),
  expr: t('A cada resposta o personagem escolhe uma imagem de expressão (veja Expressões e imagens). Precisa de imagens com nome; sem elas, não faz nada.'),
  status: t('Mostra as Variáveis de jogo no painel lateral, e o personagem as atualiza conforme a cena (vida, dinheiro, dia…). Bom para RPG e simuladores.'),
  choices: t('O personagem termina cada resposta com 2 a 4 opções numeradas, que viram botões. Você ainda pode escrever o que quiser. Deixa a história com cara de jogo.'),
  dice: t('Rolagens reais com /d20, /2d6+3 ou o botão 🎲. O personagem pede testes quando o resultado é incerto e respeita o número. Bom para RPG.'),
};
const MEMBER_KEYS = ['short', 'name', 'age', 'identity', 'world', 'role', 'appearance', 'personality', 'background', 'interaction', 'examples', 'img_style', 'img_prompt'];
const tagsOfAll = () => Object.values(TAGS).flat();

/* ✨ botão de inspiração: só a estrela roxa */
function sparkBtn(title, fn) { const x = el('button', 'insp'); x.type = 'button'; x.append(ICON()); x.title = title; x.onclick = async e => { e.preventDefault(); if (x.disabled) return; x.disabled = true; try { await fn(); } finally { x.disabled = false; } }; return x; }
async function inspireText(field, ctx) {
  try { return (await api('/api/inspire', { method: 'POST', body: { field, bot: ctx } })).text || ''; }
  catch (e) { toast(S.status.llm ? e.message : t('Ligue o modelo para usar a inspiração.'), 5000); return null; }
}
async function inspireList(field, ctx, options) {
  try { return await api('/api/inspire', { method: 'POST', body: { field, bot: ctx, options } }); }
  catch (e) { toast(S.status.llm ? e.message : t('Ligue o modelo para usar a inspiração.'), 5000); return null; }
}
const hintEl = txt => el('div', 'dim fhint', txt);

/* modelos de personagem: prontos (módulos + campos guia) e os do usuário ("Salvar como modelo" no criador) */
const catTag = (pt, en) => LANG === 'pt' ? pt : ((I18N_CAT[LANG] || {})[en] || [en])[0];      // tag do catálogo no idioma da interface
const TPL_BUILTIN = () => [
  { id: 'romance', icon: '♥', name: t('Romance'), desc: t('Afinidade, segredos e pensamentos: a relação muda com as suas atitudes.'),
    data: { modules: { affinity: true, secret: true, monologue: true, style: true } },
    guide: { role: t('Como vocês se conhecem e o que existe (ou não) entre vocês'), personality: t('O que atrai, o que afasta, o que esconde'), interaction: t('Como demonstra ou disfarça o que sente por você'),
      game: t('Ex.: no começo mantém distância; se abre aos poucos, quando você mostra que é de confiança. Ciúme e orgulho atrapalham.') } },
  { id: 'rpg', icon: '⚔', name: t('Aventura / RPG'), desc: t('Dados, painel de status e elenco: testes de verdade e uma aventura com riscos.'),
    data: { modules: { dice: true, status: true, style: true },
      vars: [{ label: t('Vida'), key: 'hp', default: 10, min: 0, max: 10 }, { label: t('Ouro'), key: 'gold', default: 20 }, { label: t('Dia'), key: 'day', default: 1 }],
      game: t('Ações arriscadas pedem um teste de d20 (10 ou mais passa). Ferimentos tiram Vida; com 0, {{user}} cai e precisa ser salvo. Ouro compra equipamento, abrigo e informação.') },
    guide: { role: t('Companheiro de viagem, guia, rival… o que faz na aventura'), world: t('O mundo da aventura: lugares, perigos, facções'), background: t('O que viveu antes; o que busca nesta jornada') } },
  { id: 'narrator', icon: '✦', name: t('Narrador de mundo'), desc: t('Em vez de um personagem, um narrador que conduz o mundo e dá voz a todos que aparecem.'),
    data: { modules: { choices: true, status: true, style: true }, identity: t('Narrador'), tags: [catTag('narrador', 'narrator')],
      role: t('Narra o mundo em volta de {{user}} e dá voz a todos os personagens que aparecem, sem nunca agir por {{user}}.'),
      game: t('O mundo reage às escolhas de {{user}}: consequências duram, pessoas lembram, portas se fecham. Apresente personagens novos com nome e jeito próprios.') },
    guide: { name: t('Nome do mundo ou da história'), world: t('Lugar, época, regras do mundo, o que está em jogo'), personality: t('Tom da narração: sombrio, leve, épico, de terror…'), appearance: t('Opcional: como é o lugar onde tudo começa') } },
  { id: 'group', icon: '⁂', name: t('Grupo'), group: true, desc: t('Vários personagens num cartão: cada um com ficha e imagens; o modelo dá voz a todos.'),
    data: { modules: { affinity: true, style: true } },
    guide: { world: t('Onde estão todos e o que os une (ou separa)'), game: t('Ex.: as duas disputam a sua atenção; cada uma reage ao que você faz com a outra.') } },
  { id: 'choices', icon: '☰', name: t('Jogo de escolhas'), desc: t('Respostas curtas que terminam em opções numeradas; capítulos e afinidade no painel.'),
    data: { modules: { choices: true, status: true, affinity: true, style: true }, style: { length: 'curto', person: '2ª', format: LANG === 'pt' ? 'ações em *itálico*, falas entre aspas' : 'actions in *italics*, speech in quotes' },
      tags: [catTag('jogo de escolhas', 'choice game')], vars: [{ label: t('Capítulo'), key: 'chapter', default: 1, min: 1, max: 10 }],
      game: t('A história é dividida em capítulos. Cada escolha de {{user}} muda o rumo; escolhas ruins têm consequência. Avance o capítulo quando um objetivo for cumprido.') },
    guide: { intro: t('A situação de partida, em poucas linhas'), role: t('Quem é na história e o que quer de você') } },
];
function newFromTemplate() {
  const bg = el('div', 'modal-bg'), m = el('div', 'modal wide tplpick'); bg.append(m); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
  const go = tp => { bg.remove(); S.tpl = tp; const h = tp && tp.group ? '#/criar-grupo' : '#/criar'; if (location.hash === h) route(); else location.hash = h; };
  m.append(el('h2', '', t('Criar personagem')));
  const grid = el('div', 'tplgrid'); m.append(grid);
  const card = (icon, name, desc, fn, del, into = grid) => { const c = el('button', 'tplc'); c.append(el('span', 'ti', icon), el('b', '', name), el('span', 'dim', desc)); c.onclick = fn;
    if (del) { const x = el('span', 'tx', '×'); x.title = t('Apagar modelo'); x.onclick = async e => { e.stopPropagation(); if (!(await ask(t('Apagar o modelo "{0}"?', name), t('Apagar'), true))) return; await api('/api/templates/' + del, { method: 'DELETE' }); c.remove(); }; c.append(x); }
    into.append(c); };
  card('＋', t('Em branco'), t('Começar do zero'), () => go(null));
  TPL_BUILTIN().forEach(tp => card(tp.icon, tp.name, tp.desc, () => go(tp)));
  api('/api/templates').then(list => { if (!list.length) return; const g2 = el('div', 'tplgrid'); m.append(el('div', 'dim tplsub', t('Seus modelos')), g2);
    list.forEach(x => card(x.group ? '⁂' : '☆', x.name, x.group ? t('Grupo · seu modelo') : t('Seu modelo'), () => go({ name: x.name, group: x.group, data: x.data }), x.id, g2)); }).catch(() => {});
}
async function saveAsTemplate(data) {
  const bg = el('div', 'modal-bg'), m = el('div', 'modal ask'); bg.append(m); document.body.append(bg);
  const inp = el('input'); inp.placeholder = t('Nome do modelo'); inp.value = data.name ? t('Como {0}', data.name) : '';
  m.append(el('p', '', t('Salvar como modelo: personagens novos podem começar daqui (sem nome, rosto e imagens).')), inp);
  const row = el('div', 'row'), no = el('button', 'btn ghost', t('Cancelar')), ok = el('button', 'btn', t('Salvar')); row.append(no, ok); m.append(row);
  no.onclick = () => bg.remove(); inp.onkeydown = e => { if (e.key === 'Enter') ok.click(); if (e.key === 'Escape') bg.remove(); };
  ok.onclick = async () => { if (!inp.value.trim()) { inp.focus(); return; } try { await api('/api/templates', { method: 'POST', body: { name: inp.value.trim(), data } }); toast(t('Modelo salvo')); bg.remove(); } catch (e) { toast(e.message); } };
  inp.focus(); inp.select();
}

/* campos de texto de uma ficha (personagem ou membro): F[k] = input; ctx() = ficha para a inspiração */
function textField(F, o, k, lab, opt, ctx) {
  const i = el(opt.area ? 'textarea' : 'input'); i.value = o[k] || ''; if (opt.ph) i.placeholder = opt.ph; if (opt.rows) i.rows = opt.rows; F[k] = i;
  const f = field(lab, i);
  if (opt.insp !== false) f.firstChild.append(sparkBtn(t('Inspiração: escreve este campo com base no resto da ficha'), async () => {
    const r = await inspireText(opt.field || k, ctx()); if (r) { i.value = r; i.dispatchEvent(new Event('input')); } }));
  if (opt.hint) f.append(hintEl(opt.hint));
  return f;
}

/* editor de imagens com nome (expressões, cenas): enviar, gerar o conjunto básico */
function assetsEditor(list, getLook, onGen) {
  const box = el('div'), grid = el('div', 'agrid'), cnt = el('div', 'dim'), items = (list || []).map(a => Object.assign({}, a));
  const draw = () => { grid.innerHTML = ''; items.forEach((a, i) => { const c = el('div', 'acard'), im = el('div', 'aimg'); im.style.backgroundImage = `url("${imgUrl(a.image)}")`;
      const nm = el('input'); nm.value = a.name; nm.oninput = () => a.name = nm.value; const x = el('button', 'btn ghost sm', '×'); x.type = 'button'; x.onclick = () => { items.splice(i, 1); draw(); };
      c.append(im, nm, x); grid.append(c); }); cnt.textContent = items.length ? t('{0} imagens', items.length) : t('Nenhuma imagem ainda.'); };
  const fi = el('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.multiple = true; fi.hidden = true;
  fi.onchange = async () => { for (const f of fi.files) { const r = await fetch('/api/upload', { method: 'POST', body: await f.arrayBuffer() }).then(r => r.json()); items.push({ name: f.name.replace(/\.[^.]+$/, ''), image: r.image, kind: 'emotion' }); } fi.value = ''; draw(); };
  const up = lbl(el('button', 'btn ghost sm'), t('+ Enviar imagens')); up.type = 'button'; up.onclick = () => fi.click();
  const row = el('div', 'row'); row.append(up);
  const gen = async () => { const [style, p] = getLook(); if (!p.trim()) { toast(t('Preencha o prompt da imagem (ou a aparência) primeiro.')); return false; }
    try { const r = await api('/api/expressions', { method: 'POST', body: { style, prompt: p } }); items.push(...r.assets); draw(); if (onGen) onGen(); return true; }
    catch (e) { toast(t('Não deu para gerar: ') + e.message, 6000); return false; } };
  if (getLook) { const g = lbl(el('button', 'btn gen'), t('✨ Gerar conjunto básico')); g.type = 'button'; g.title = t('6 expressões (neutro, alegria, tristeza, raiva, vergonha, surpresa) com o prompt da imagem');
    g.onclick = async () => { g.disabled = true; g.textContent = t('Gerando 6 imagens… (~3 min)'); await gen(); g.disabled = false; lbl(g, t('✨ Gerar conjunto básico')); }; row.append(g); }
  row.querySelectorAll('button').forEach(x => x.style.flex = 'none');
  box.append(grid, cnt, row, fi); draw();
  return { box, gen, get: () => items.filter(a => a.name.trim()) };
}

/* lista de linhas com colunas (variáveis, elenco) + ✨ que sugere linhas novas */
function rowsEditor(cols, list, addTxt) {
  const box = el('div', 'list-ed vrows'), add = lbl(el('button', 'btn ghost sm'), addTxt); add.type = 'button';
  const row = v => { const it = el('div', 'it'); cols.forEach(([k, ph, w]) => { const i = el('input'); i.value = v[k] ?? ''; i.placeholder = ph; i.dataset.k = k; if (w) i.style.maxWidth = w; it.append(i); });
    const x = el('button', 'btn ghost sm', '×'); x.type = 'button'; x.onclick = () => it.remove(); it.append(x); box.insertBefore(it, add); };
  add.onclick = () => row({}); box.append(add); (list || []).forEach(row);
  return { box, row, get: () => [...box.querySelectorAll('.it')].map(it => Object.fromEntries([...it.querySelectorAll('input')].map(i => [i.dataset.k, i.value]))).filter(v => Object.values(v).some(x => String(x).trim())) };
}

/* cabeçalho de seção com ✨ à direita */
function fsHead(form, title, spark) { const f = el('fieldset'), lg = el('legend', 'lg-row'); lg.append(el('span', '', title)); if (spark) lg.append(spark); f.append(lg); form.append(f); return f; }

/* ficha de um personagem (identidade, pessoa): usada pelo personagem comum e por cada membro do grupo */
function sheetFields(o, F, ctx, into, opts = {}) {
  const fs = (title, ...kids) => { const f = el('fieldset'); f.append(el('legend', '', title), ...kids); into.append(f); return f; };
  const tf = (k, lab, opt = {}) => textField(F, o, k, lab, opt, ctx);
  fs(t('Base'), tf('short', t('Descrição curta (aparece no card)'), { area: 1, rows: 2, ph: t('Uma frase que vende o personagem') }));
  const idt = fs(t('Identidade')), r3 = el('div', 'three'), gw = genderField(o.gender); F.gender = gw;
  r3.append(tf('name', t('Nome')), tf('age', t('Idade')), field(t('Gênero'), gw.node)); idt.append(r3);
  idt.append(tf('identity', t('Identidade'), { area: 1, rows: 2, ph: t('Quem é: profissão, título, raça…') }),
    tf('world', t('Mundo'), { area: 1, rows: 2, ph: opts.member ? t('Vazio = o mundo do grupo') : t('Onde e quando vive') }),
    tf('role', t('Papel'), { area: 1, rows: 2, ph: t('Que papel tem na história com você') }));
  fs(t('Pessoa'), tf('appearance', t('Aparência'), { area: 1, rows: 3 }), tf('personality', t('Personalidade'), { area: 1, rows: 3 }),
    tf('background', t('Passado'), { area: 1, rows: 3 }), tf('interaction', t('Estilo de interação'), { area: 1, rows: 2, ph: t('Como trata você, como fala, manias') }));
  if (opts.member) fs(t('Jeito de falar'), tf('examples', t('Exemplos de fala'), { area: 1, rows: 3, ph: '{{user}}: …\n{{char}}: …', hint: t('Mostram ao modelo como este personagem fala.') }));
  return tf;
}

/* rosto + estilo + prompt da imagem (lado esquerdo do criador, ou topo do membro) */
function faceBlock(o, F, ctx, getAppearance, title, getMembers) {   // getMembers: só no grupo (estúdio com aba Grupo)
  const box = el('div', 'faceblk'), fc = el('div', 'face'); face(fc, o); box.append(fc);
  const st = el('select'); STYLES.forEach(s => st.append(new Option(t(s), s))); st.value = o.img_style || 'anime'; F.img_style = st;
  const ip = el('textarea'); ip.value = o.img_prompt || ''; ip.placeholder = t('Tags em inglês: 1girl, long black hair, red eyes, gothic dress…'); ip.rows = 4; F.img_prompt = ip;
  const ipf = field(t('Prompt da imagem'), ip); ipf.firstChild.append(sparkBtn(t('Inspiração: tags de imagem a partir da aparência'), async () => { const r = await inspireText('img_prompt', ctx()); if (r) ip.value = r; }));
  const gen = lbl(el('button', 'btn gen wide'), '✨ ' + (title || t('Gerar imagem'))); gen.type = 'button';
  const up = el('button', 'btn ghost wide', t('Enviar imagem')); up.type = 'button'; const fi = el('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.hidden = true;
  gen.onclick = () => { const x = { name: (F.name && F.name.value) || o.name, gender: F.gender ? F.gender.value : '', image: o.image, img_style: st.value, img_prompt: ip.value, appearance: getAppearance(),
      img_scene: o.img_scene, img_gframe: o.img_gframe };
    genStudio(x, img => { o.image = img; face(fc, o); st.value = x.img_style; ip.value = x.img_prompt; o.img_scene = x.img_scene; o.img_gframe = x.img_gframe; }, getMembers && getMembers()); };
  up.onclick = () => fi.click(); fi.onchange = async () => { const f = fi.files[0]; if (!f) return; const r = await fetch('/api/upload', { method: 'POST', body: await f.arrayBuffer() }).then(r => r.json()); o.image = r.image; face(fc, o); };
  box.append(field(t('Estilo da imagem'), st), ipf, up, gen, fi);
  return { box, fc };
}

const looksOf = mem => {                                          // prompt de um retrato do grupo: contagem + visual de cada um
  const n = { f: 0, m: 0, o: 0 }; mem.forEach(m => { const g = String(m.gender || '').toLowerCase(); n[/^(f|fem|mulher|woman)/.test(g) ? 'f' : /^(m|masc|male|homem|man)/.test(g) ? 'm' : 'o']++; });
  const cnt = [['f', 'girl'], ['m', 'boy'], ['o', 'other']].filter(([k]) => n[k]).map(([k, w]) => n[k] + w + (n[k] > 1 ? 's' : ''));
  // de cada um, só o visual: sem contagem e sem o cenário/pose do retrato dele (senão as cenas se misturam)
  const SCENE = new RegExp('\\b(background|scenery|forest|woods|hallway|corridor|apartment|bedroom|kitchen|street|alley|city|cityscape|fireflies|lighting|sunlight|holding|depth of field|looking at viewer|looking away|expression)\\b' +   // em qualquer parte da tag
    '|^(solo|\\d\\+?\\s*(girl|boy|other)s?|room|mist|fog|rain|night|sunset|sky|indoors|outdoors|neon lights?|warm light|soft light|smile|smiling|shy smile|standing|sitting|portrait|upper body|cowboy shot|full body|cinematic|bokeh)$', 'i');   // só a tag inteira
  const look = m => (m.img_prompt || m.appearance || '').split(',').map(s => s.trim()).filter(s => s && !SCENE.test(s)).join(', ');
  return [...cnt, ...mem.map(look)].filter(Boolean).join(', ');
};

/* ---------- criador ---------- */
async function creator(id, newGroup) {
  const blank = { modules: {}, style: { length: 'médio', person: '3ª', format: LANG === 'pt' ? 'ações em *itálico*, falas entre aspas' : 'actions in *italics*, speech in quotes' },
    greetings: [''], secrets: [], tags: [], lore: [], facts: [], img_style: 'anime', members: [] };
  const tp = !id && S.tpl; S.tpl = null;                          // modelo escolhido em "Criar personagem" (ou o rascunho da outra aba)
  if (!tp || !tp.draft) S.kindDraft = null;
  const b = id ? await api('/api/bots/' + id) : Object.assign({}, blank, tp ? JSON.parse(JSON.stringify(tp.data || {})) : {});
  const group = (b.members || []).length > 0 || !!newGroup;
  if (group && !(b.members || []).length) b.members = [{ mid: '', name: '' }, { mid: '', name: '' }];
  const v = $('#view'); v.innerHTML = ''; const w = el('div', 'creator'), side = el('div', 'side'), form = el('form'); w.append(side, form); v.append(w);
  form.onsubmit = e => e.preventDefault();
  const F = {};
  const fs = (title, ...kids) => { const f = el('fieldset'); f.append(el('legend', '', title), ...kids); form.append(f); return f; };

  // personagem ou grupo (só ao criar)
  if (!id) { const sw = el('div', 'kindsw'), a = el('a', 'btn' + (group ? ' ghost' : ''), t('Personagem')), g = el('a', 'btn' + (group ? '' : ' ghost'), t('Grupo'));
    a.href = '#/criar'; g.href = '#/criar-grupo'; a.onclick = e => { e.preventDefault(); if (group) switchKind(false); }; g.onclick = e => { e.preventDefault(); if (!group) switchKind(true); }; g.title = t('Vários personagens num cartão só: cada um com a própria ficha e imagens; o modelo narra e dá voz a todos.'); sw.append(a, g); form.append(sw); }

  /* contexto para a inspiração: a ficha (ou o grupo inteiro) como está agora */
  let collect;
  const membersEd = [];
  const groupCtx = () => { const o = collect(); o.members = membersEd.map(m => m.get()).filter(m => m.name); o.description = o.description || '';
    o.others = ''; return Object.assign(o, { members: o.members.map(m => `${m.name}${m.identity ? ' (' + m.identity + ')' : ''}`).join('; ') }); };

  if (!group) {
    const fb = faceBlock(b, F, () => collect(), () => F.appearance.value); side.append(fb.box);
    sheetFields(b, F, () => collect(), form);
  } else {
    const fb = faceBlock(b, F, () => groupCtx(), () => looksOf(membersEd.map(m => m.get())), t('Gerar imagem do grupo'), () => membersEd.map(m => m.get())); side.append(fb.box);
    side.append(hintEl(t('Imagem do cartão do grupo. Vazio no prompt = junta a aparência de todos.')));
    const base = fs(t('Grupo'));
    base.append(textField(F, b, 'name', t('Nome do grupo'), { ph: t('Ex.: As irmãs Valcourt'), field: 'group_name' }, groupCtx),
      textField(F, b, 'short', t('Descrição curta (aparece no card)'), { area: 1, rows: 2, ph: t('Uma frase que vende o grupo') }, groupCtx),
      textField(F, b, 'world', t('Mundo'), { area: 1, rows: 2, ph: t('Onde e quando a história acontece (vale para todos)') }, groupCtx));
    // personagens do grupo: abas com rosto e nome; cada uma abre a ficha do membro
    const mf = el('fieldset', 'members-fs'); mf.append(el('legend', '', t('Personagens do grupo'))); form.append(mf);
    const tabs = el('div', 'mtabs'), panes = el('div'); mf.append(hintEl(t('Cada personagem tem a própria ficha, imagem e expressões. Copiar para fora cria um personagem separado, com os fatos que ele guarda.')), tabs, panes);
    const addN = lbl(el('button', 'btn ghost sm'), t('+ Novo personagem')), addE = lbl(el('button', 'btn ghost sm'), t('+ Trazer da lista')); addN.type = addE.type = 'button';
    const show = i => { membersEd.forEach((m, j) => { m.pane.hidden = i !== j; m.tab.classList.toggle('on', i === j); }); };
    const paintTab = m => { m.tab.innerHTML = ''; const f = el('span', 'fav'); face(f, { image: m.o.image, name: m.F.name.value || '?' }); m.tab.append(f, el('span', '', m.F.name.value || t('(sem nome)'))); };
    const addMember = (o, open) => {
      o = Object.assign({ mid: '', name: '', assets: [], facts: [] }, o); const mF = {}, pane = el('div', 'mpane'), tab = el('button', 'mtab'); tab.type = 'button';
      const m = { o, F: mF, pane, tab };
      const ctx = () => Object.assign(groupCtx(), m.get(), { group_of: F.name.value, others: membersEd.filter(x => x !== m).map(x => x.F.name.value).filter(Boolean).join(', '),
        world: mF.world.value || F.world.value, members: '' });
      const top = el('div', 'mtop'), fb2 = faceBlock(o, mF, ctx, () => mF.appearance.value, t('Gerar imagem'));
      const facts = listEditor(o.facts || [], t('Fato que este personagem sempre lembra'));
      const ass = assetsEditor(o.assets, () => [mF.img_style.value, mF.img_prompt.value || mF.appearance.value], () => { modIn.expr.checked = true; modIn.expr.onchange(); });
      const acts = el('div', 'row mact'), cp = el('button', 'btn ghost sm', t('Copiar para fora do grupo')), rm = el('button', 'btn ghost sm red', t('Tirar do grupo'));
      cp.type = rm.type = 'button'; cp.title = t('Cria um personagem separado com a ficha, as imagens e os fatos deste (o grupo não muda).');
      cp.onclick = async () => { if (!id || !o.mid) { toast(t('Salve o grupo primeiro.')); return; }
        if (!(await ask(t('Salvar o grupo e criar "{0}" como personagem separado?', mF.name.value), t('Copiar')))) return;
        const g = await doSave(); if (!g) return; const mm = (g.members || []).find(x => x.name === mF.name.value) || {};
        try { const nb = await api(`/api/bots/${g.id}/members/${mm.mid || o.mid}/copy`, { method: 'POST', body: {} }); toast(t('Criado: ') + nb.name); } catch (e) { toast(e.message, 6000); } };
      rm.onclick = async () => { if (membersEd.length <= 1) { toast(t('O grupo precisa de pelo menos um personagem.')); return; }
        if (!(await ask(t('Tirar "{0}" do grupo?', mF.name.value || '?'), t('Tirar'), true))) return;
        const i = membersEd.indexOf(m); membersEd.splice(i, 1); pane.remove(); tab.remove(); show(0); };
      acts.append(el('span', 'grow'), cp, rm);
      top.append(fb2.box); pane.append(top);
      sheetFields(o, mF, ctx, pane, { member: true });
      const ff = el('fieldset'), lg = el('legend', 'lg-row'); lg.append(el('span', '', t('Fatos que este personagem guarda')), sparkBtn(t('Sugerir fatos'), async () => { const r = await inspireList('facts', ctx()); (r && r.items || []).forEach(x => facts.add(String(x))); }));
      ff.append(lg, facts.box); pane.append(ff);
      const fe = el('fieldset'); fe.append(el('legend', '', t('Expressões e imagens')), hintEl(t('O nome de cada imagem é o que o personagem escreve para mostrá-la (ex.: alegria, raiva, beijo).')), ass.box); pane.append(fe);
      pane.append(acts);
      m.get = () => { const x = Object.assign({}, o); for (const k of MEMBER_KEYS) if (mF[k]) x[k] = mF[k].value; x.gender = mF.gender.value; x.facts = facts.get(); x.assets = ass.get(); return x; };
      m.gen = ass.gen;
      mF.name.addEventListener('input', () => paintTab(m)); tab.onclick = () => show(membersEd.indexOf(m));
      membersEd.push(m); tabs.insertBefore(tab, addN); panes.append(pane); paintTab(m); show(open ? membersEd.length - 1 : 0);
    };
    tabs.append(addN, addE);
    addN.onclick = () => addMember({}, true);
    addE.onclick = async () => { const list = (await api('/api/bots')).filter(x => !(x.members || []).length);
      const bg = el('div', 'modal-bg'), md = el('div', 'modal'); bg.append(md); document.body.append(bg); bg.onclick = e => { if (e.target === bg) bg.remove(); };
      md.append(el('h2', '', t('Trazer da lista')), el('p', 'dim', t('Uma cópia entra no grupo; o personagem original continua na lista.')));
      const gl = el('div', 'gpick'); list.forEach(x => { const it = el('button', 'gp'), f = el('span', 'fav'); face(f, x); it.type = 'button'; it.append(f, el('span', '', x.name));
        it.onclick = () => { const c = {}; MEMBER_KEYS.concat(['gender', 'image', 'assets', 'facts']).forEach(k => c[k] = x[k]); addMember(c, true); bg.remove(); }; gl.append(it); });
      md.append(gl); };
    (b.members || []).forEach(o => addMember(o, false)); show(0);
  }

  // abertura
  const gr = listEditor(b.greetings && b.greetings.length ? b.greetings : [''], group ? t('Primeira mensagem do grupo (narrada)') : t('Frase inicial do personagem'), true);
  const ctxAll = () => group ? groupCtx() : collect();
  const grh = el('div', 'dim insp-row'); grh.append(group ? t('Mensagens iniciais (uma ou mais; o chat começa com uma delas):') : t('Frases iniciais (uma ou mais mensagens do personagem antes de você falar):'),
    sparkBtn(t('Inspiração: escreve uma abertura'), async () => { const r = await inspireText('greeting', ctxAll()); if (r) gr.add(r); }));
  fs(t('Abertura'), textField(F, b, 'intro', t('Texto introdutório (narrador)'), { area: 1, rows: 4, hint: t('Aparece antes de tudo, como a primeira página da história.') }, ctxAll), grh, gr.box);
  fs(t('Estilo de jogo'), textField(F, b, 'game', t('Regras especiais'), { area: 1, rows: 5, ph: t('Ex.: Marie opera sob um sistema de "Níveis de Acesso"…'), hint: t('Mecânicas da história em texto livre: como o personagem reage às suas escolhas, provas, punições, recompensas.') }, ctxAll));

  // módulos (dica longa ao passar o mouse)
  const mods = el('div', 'mods'), modIn = {};
  MODS.forEach(([k, tt, d]) => { const l = el('label', 'mod' + ((b.modules || {})[k] ? ' on' : '')), c = el('input'); c.type = 'checkbox'; c.checked = !!(b.modules || {})[k]; modIn[k] = c; l.title = MOD_HELP[k] || '';
    const tx = el('div'); tx.append(el('b', '', tt), el('small', '', d)); l.append(c, tx); c.onchange = () => { l.classList.toggle('on', c.checked); extra(); }; mods.append(l); });
  const styleBox = el('div', 'three'), sty = b.style || {};
  const sel = (k, opts) => { const s = el('select'); opts.forEach(o => s.append(new Option(t(o), o))); s.value = sty[k] || opts[0]; return s; };
  const sLen = sel('length', ['curto', 'médio', 'longo']), sPer = sel('person', ['3ª', '1ª', '2ª']), sFmt = el('input'); sFmt.value = sty.format || blank.style.format;
  styleBox.append(field(t('Tamanho'), sLen), field(t('Pessoa'), sPer), field(t('Formato'), sFmt));
  const secBox = el('div', 'list-ed'), secAdd = lbl(el('button', 'btn ghost sm'), t('+ segredo')); secAdd.type = 'button';
  const secRow = s => { const it = el('div', 'it'), sx = el('textarea'), lv = el('select'); sx.value = s.text || ''; sx.placeholder = t('O segredo'); [1, 2, 3, 4, 5].forEach(n => lv.append(new Option(t('nível {0}', n), n))); lv.value = s.level || 1; lv.style.width = '100px'; const x = el('button', 'btn ghost sm', '×'); x.type = 'button'; x.onclick = () => it.remove(); it.append(sx, lv, x); secBox.insertBefore(it, secAdd); };
  secBox.append(secAdd); secAdd.onclick = () => secRow({}); (b.secrets || []).forEach(secRow);
  const secHead = el('div', 'dim insp-row'); secHead.append(t('Segredos (liberados pelo nível de acesso; com Afinidade ligada, o nível vem dela):'),
    sparkBtn(t('Sugerir segredos'), async () => { const r = await inspireList('secrets', ctxAll()); (r && r.items || []).forEach(x => secRow({ text: x.text || String(x), level: x.level || 1 })); }));
  fs(t('Módulos'), hintEl(t('Passe o mouse em cada módulo para ver o que ele faz e o que muda na conversa.')), mods, styleBox, secHead, secBox);
  function extra() { styleBox.hidden = !modIn.style.checked; secBox.hidden = secHead.hidden = !modIn.secret.checked; }
  extra();

  // catálogo: categoria + tags (dica ao passar o mouse; ◆ = muda o jeito de conversar)
  const cat = el('select'); cat.append(new Option('—', '')); CATS.forEach(c => { const o = new Option(c, c); o.title = catHint(c); cat.append(o); });
  if (b.category && !CATS.includes(b.category)) { const hit = CATS.find(c => sameTag(c, b.category)); if (!hit) cat.append(new Option(b.category, b.category)); cat.value = hit || b.category; } else cat.value = b.category || '';
  const catHintEl = hintEl(''); const syncCat = () => catHintEl.textContent = catHint(cat.value); cat.onchange = syncCat; syncCat();
  const tags = el('input'); tags.value = (b.tags || []).join(', '); tags.placeholder = t('manipuladora, gótico, intriga, mistério');
  const cr = el('div', 'two'); const cf = field(t('Categoria'), cat); cf.append(catHintEl); cr.append(cf, field(t('Tags (separadas por vírgula)'), tags));
  const tl = el('div', 'taglist'), cur = () => tags.value.split(',').map(s => s.trim()).filter(Boolean);
  const paint = () => { const have = cur(); tl.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', have.some(h => sameTag(h, c.dataset.t)))); };
  for (const [grp, list] of Object.entries(TAGS)) { const g = el('div', 'tg'); g.append(el('span', 'dim', grp));
    list.forEach(tg => { const c = el('span', 'chip' + (tagBehaves(tg) ? ' bh' : ''), tg); c.dataset.t = tg; c.title = tagHint(tg) + (tagBehaves(tg) ? '\n◆ ' + t('Muda o jeito de conversar.') : '');
      c.onclick = () => { const l = cur(), i = l.findIndex(x => sameTag(x, tg)); if (i >= 0) l.splice(i, 1); else l.push(tg); tags.value = l.join(', '); paint(); }; g.append(c); }); tl.append(g); }
  tags.oninput = paint; paint();
  fsHead(form, t('Catálogo'), sparkBtn(t('Escolher categoria e tags pelo que já está na ficha'), async () => {
    const r = await inspireList('catalog', ctxAll(), { cats: CATS, tags: tagsOfAll() }); if (!r) return;
    if (r.category) { cat.value = r.category; syncCat(); } if ((r.tags || []).length) { const l = cur(); r.tags.forEach(x => { if (!l.some(y => sameTag(y, x))) l.push(x); }); tags.value = l.join(', '); paint(); } }))
    .append(cr, el('div', 'dim', t('Clique para adicionar ou tirar. Passe o mouse para ver o que cada uma significa.')), el('div', 'dim bh-note', t('◆ Tags de personalidade, arquétipo, relação, tema e formato mudam o jeito de conversar: entram nas instruções do modelo e reforçam o que a ficha já diz (se algo contradiz, vale a ficha).')), tl);

  // expressões do personagem (no grupo, ficam em cada membro; aqui só as imagens do grupo)
  const assetsEd = assetsEditor(b.assets, group ? null : () => [F.img_style.value, F.img_prompt.value || F.appearance.value], () => { modIn.expr.checked = true; modIn.expr.onchange(); });
  const ae = fs(group ? t('Imagens do grupo') : t('Expressões e imagens'), hintEl(group ? t('Cenas e imagens do grupo inteiro. As expressões de cada personagem ficam na ficha dele.') : t('O nome de cada imagem é o que o personagem escreve para mostrá-la (ex.: alegria, raiva, beijo).')), assetsEd.box);
  if (group) { const all = lbl(el('button', 'btn gen'), t('✨ Gerar expressões de todos')); all.type = 'button'; all.title = t('O conjunto básico (6 imagens) para cada personagem que ainda não tem expressões');
    all.onclick = async () => { all.disabled = true; const todo = membersEd.filter(m => !m.get().assets.length);
      for (let i = 0; i < todo.length; i++) { all.textContent = t('Gerando {0}/{1}…', i + 1, todo.length); if (!(await todo[i].gen())) break; }
      all.disabled = false; lbl(all, t('✨ Gerar expressões de todos')); if (todo.length) { modIn.expr.checked = true; modIn.expr.onchange(); } }; ae.append(all); }

  // variáveis de jogo e elenco
  const varsEd = rowsEditor([['label', t('Nome (ex.: Vida)')], ['key', t('chave (ex.: vida)'), '140px'], ['default', t('inicial'), '80px'], ['min', t('mín.'), '70px'], ['max', t('máx.'), '70px']], b.vars, t('+ variável'));
  fsHead(form, t('Variáveis de jogo'), sparkBtn(t('Sugerir variáveis para esta história'), async () => { const r = await inspireList('vars', ctxAll()); (r && r.items || []).forEach(x => varsEd.row({ label: x.label, key: x.key, default: x.default ?? '', min: x.min ?? '', max: x.max ?? '' })); }))
    .append(hintEl(t('Números e estados que a história acompanha: Vida 10, Dinheiro 50, Dia 1, Suspeita 0… Ligue o módulo Painel de status: o personagem muda os valores conforme a cena e o painel ao lado mostra. Chave = nome curto sem espaço; mínimo e máximo são opcionais (com eles aparece uma barra).')), varsEd.box);
  const castEd = rowsEditor([['name', t('Nome'), '200px'], ['desc', t('Quem é (curto)')]], b.cast, t('+ personagem'));
  fsHead(form, t('Elenco'), sparkBtn(t('Sugerir personagens secundários'), async () => { const r = await inspireList('cast', ctxAll()); (r && r.items || []).forEach(x => castEd.row(x)); }))
    .append(hintEl(group ? t('Personagens secundários que aparecem de vez em quando (o narrador dá voz a eles). Os do grupo já entram sozinhos.') : t('Personagens secundários que aparecem na história; o personagem principal dá voz a eles. Com Afinidade ligada, cada um tem o próprio medidor.')), castEd.box);

  // histórias e mundo
  const loreBox = el('div', 'list-ed'), loreAdd = lbl(el('button', 'btn ghost sm'), t('+ entrada')); loreAdd.type = 'button';
  const loreRow = e => { const it = el('div', 'it' + (!(e.keys || []).length && !e.always ? ' idle' : '')); it.dataset.always = e.always ? '1' : ''; it.dataset.name = e.name || ''; if (e.always) it.title = t('Sempre ativa'); else if (!(e.keys || []).length && e.text) it.title = t('Inativa: sem palavra-chave'); const kc = el('div', 'kcol'), k = el('input'), k2 = el('input'), tx = el('textarea'); k.value = (e.keys || []).join(', '); k.placeholder = t('palavras-chave'); k2.value = (e.keys2 || []).join(', '); k2.placeholder = t('e também (opcional)'); kc.append(k, k2); tx.value = e.text || ''; tx.placeholder = t('O que o personagem sabe quando o assunto aparece'); const x = el('button', 'btn ghost sm', '×'); x.type = 'button'; x.onclick = () => it.remove(); it.append(kc, tx, x); loreBox.insertBefore(it, loreAdd); };
  loreBox.append(loreAdd); loreAdd.onclick = () => loreRow({}); (b.lore || []).forEach(loreRow);
  const facts = listEditor(b.facts || [], t('Fato que o personagem sempre lembra'));
  const factsHead = el('div', 'dim insp-row'); factsHead.append(t('Fatos fixos: o que nunca pode ser esquecido (vão sempre para o modelo; use poucos).'),
    sparkBtn(t('Sugerir fatos'), async () => { const r = await inspireList('facts', ctxAll()); (r && r.items || []).forEach(x => facts.add(String(x))); }));
  fsHead(form, t('Histórias e mundo'), sparkBtn(t('Sugerir entradas de mundo'), async () => { const r = await inspireList('lore', ctxAll()); (r && r.items || []).forEach(x => loreRow({ keys: x.keys || [], text: x.text || '' })); }))
    .append(hintEl(t('O que o personagem sabe sobre lugares, pessoas e coisas do mundo. Cada entrada só vai para o modelo quando uma das palavras-chave aparece na conversa: a ficha fica curta e o mundo pode ser enorme. "E também" exige uma segunda palavra junto.')), loreBox, factsHead, facts.box);

  // avançado
  const adv = fs(t('Avançado'), hintEl(t('Ajustes finos. Se não souber o que pôr, deixe vazio: tudo funciona sem eles.')));
  const tfa = (k, lab, opt) => textField(F, b, k, lab, opt, ctxAll);
  adv.append(tfa('description', t('Descrição livre'), { area: 1, rows: 5, hint: t('Texto livre sobre o personagem e a história. Cartões importados de outros apps costumam trazer tudo aqui.') }));
  if (!group) adv.append(tfa('examples', t('Exemplos de fala'), { area: 1, rows: 4, ph: '{{user}}: …\n{{char}}: …', hint: t('Mostram ao modelo o jeito de falar, com algumas trocas de mensagem.') }));
  adv.append(tfa('post', t('Instrução no fim de toda resposta'), { area: 1, rows: 3, ph: t('Ex.: termine sempre com uma linha de status [Dia | Hora | Local]'), hint: t('Vai junto de toda mensagem sua, bem perto da resposta: o modelo quase sempre obedece. Bom para formatos fixos.') }),
    tfa('note', t('Lembrete periódico (author\'s note)'), { area: 1, rows: 2, ph: t('Vazio = usa a personalidade'), hint: t('A cada algumas mensagens, lembra o modelo do jeito do personagem, para ele não mudar em conversas longas.') }),
    tfa('system_extra', t('Instruções extras'), { area: 1, rows: 3, hint: t('Regras de narração para o modelo: ritmo, nível de detalhe, o que evitar.') }));

  // barra de salvar
  const bar = el('div', 'savebar'), save = el('button', 'btn', t('Salvar')), go = el('button', 'btn ghost', t('Salvar e conversar'));
  if (id) { const del = el('button', 'btn red', group ? t('Apagar grupo') : t('Apagar personagem')); del.onclick = async () => { if (await delBot(b)) location.hash = '#/'; }; bar.append(del);
    const ex = el('a', 'btn ghost', t('Exportar JSON')); ex.href = `/api/bots/${id}/card.json`; ex.download = (b.name || 'bot') + '.json'; bar.append(ex);
    if ((b.image || '').endsWith('.png')) { const ep = el('a', 'btn ghost', t('Exportar PNG')); ep.href = `/api/bots/${id}/card.png`; bar.append(ep); }
    const ec = el('a', 'btn ghost', t('Exportar .charx')); ec.href = `/api/bots/${id}/card.charx`;
    ec.title = group ? t('Um arquivo com o grupo inteiro: fichas, rostos e expressões de cada membro. Em outros apps aparece como um narrador com as fichas na descrição.') : t('Ficha, rosto e expressões num arquivo só (formato do RisuAI).'); bar.append(ec);
    if (group) { const ez = el('a', 'btn ghost', t('Exportar .zip')); ez.href = `/api/bots/${id}/cards.zip`; ez.title = t('Um .charx por membro, como personagens separados, mais o .charx do grupo.'); bar.append(ez); } }
  const fill = lbl(el('button', 'btn ghost'), t('✨ Completar o que falta')); fill.type = 'button'; fill.title = t('Escreve os campos vazios, um por vez, usando o que já existe na ficha');
  fill.onclick = async () => {
    const jobs = [];
    const want = (Fx, keys, ctx) => keys.forEach(k => { if (Fx[k] && !String(Fx[k].value || '').trim()) jobs.push([Fx, k, ctx]); });
    if (group) { want(F, ['name', 'world'], groupCtx); membersEd.forEach(m => want(m.F, ['name', 'age', 'identity', 'role', 'appearance', 'personality', 'background', 'interaction', 'short', 'img_prompt'], () => Object.assign(groupCtx(), m.get(), { group_of: F.name.value, world: m.F.world.value || F.world.value, members: '' }))); want(F, ['intro', 'game', 'short'], groupCtx); }
    else want(F, ['name', 'age', 'identity', 'world', 'role', 'appearance', 'personality', 'background', 'interaction', 'intro', 'game', 'short', 'img_prompt'], collect);
    const needGreet = !gr.get().length;
    if (!jobs.length && !needGreet) { toast(t('Nada vazio para completar.')); return; }
    fill.disabled = true; const total = jobs.length + (needGreet ? 1 : 0);
    for (let n = 0; n < jobs.length; n++) { lbl(fill, t('✨ Escrevendo {0}/{1}…', n + 1, total)); const [Fx, k, ctx] = jobs[n]; const r = await inspireText(Fx === F && group && k === 'name' ? 'group_name' : k, ctx()); if (r === null) break; if (r) { Fx[k].value = r; Fx[k].dispatchEvent(new Event('input')); } }
    if (needGreet) { lbl(fill, t('✨ Escrevendo {0}/{1}…', total, total)); const r = await inspireText('greeting', ctxAll()); if (r) gr.add(r); }
    fill.disabled = false; lbl(fill, t('✨ Completar o que falta'));
  };
  const stp = el('button', 'btn ghost', t('Salvar como modelo')); stp.type = 'button'; stp.title = t('Guarda esta ficha (módulos, regras, variáveis, campos) como ponto de partida para personagens novos');
  stp.onclick = () => saveAsTemplate(collect());
  bar.append(el('span', 'grow'), stp, fill, el('span', 'vsep'), go, save); v.append(bar);
  /* trocar Personagem ↔ Grupo sem perder o que já foi escrito: cada aba guarda o seu rascunho; o que é comum
     (mundo, abertura, regras, módulos, catálogo…) passa para a outra; na 1ª troca, a ficha vira o 1º membro (e vice-versa) */
  function switchKind(toGroup) {
    const cur = collect(), D = S.kindDraft = S.kindDraft || {}; D[group ? 'g' : 'c'] = cur;
    const SHARED = ['world', 'intro', 'greetings', 'game', 'modules', 'style', 'tags', 'category', 'lore', 'vars', 'cast', 'post', 'note', 'system_extra', 'description', 'secrets', 'facts', 'short'];
    const ONE = [...MEMBER_KEYS.filter(k => k !== 'world' && k !== 'short'), 'gender', 'image', 'assets'];
    const pick = (o, ks) => Object.fromEntries(ks.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
    let next = D[toGroup ? 'g' : 'c'];
    if (next) next = Object.assign({}, next, pick(cur, SHARED));
    else if (toGroup) next = Object.assign(pick(cur, SHARED), { name: '', members: [Object.assign({ mid: '' }, pick(cur, ONE)), { mid: '', name: '' }] });
    else { const m0 = (cur.members || [])[0] || {}; next = Object.assign(pick(cur, SHARED), pick(m0, ONE), { members: [] }); if (!m0.name) next.name = ''; }
    S.tpl = { data: next, draft: true }; location.hash = toGroup ? '#/criar-grupo' : '#/criar';
  }
  if (tp && !tp.draft) { for (const k in tp.guide || {}) if (F[k]) F[k].placeholder = tp.guide[k];          // campos guia do modelo
    form.prepend(el('div', 'tplnote', t('Modelo: {0}', tp.name))); }

  collect = () => {
    const o = Object.assign({}, b); for (const k in F) o[k] = F[k].value;
    o.greetings = gr.get(); o.modules = {}; for (const k in modIn) o.modules[k] = modIn[k].checked;
    o.style = { length: sLen.value, person: sPer.value, format: sFmt.value };
    o.secrets = [...secBox.querySelectorAll('.it')].map(it => ({ text: it.children[0].value.trim(), level: +it.children[1].value })).filter(s => s.text);
    o.category = cat.value; o.tags = tags.value.split(',').map(s => s.trim()).filter(Boolean);
    const sp = x => x.split(',').map(s => s.trim()).filter(Boolean);
    o.lore = [...loreBox.querySelectorAll('.it')].map(it => ({ keys: sp(it.children[0].children[0].value), keys2: sp(it.children[0].children[1].value), text: it.children[1].value.trim(), always: it.dataset.always === '1', name: it.dataset.name || '' })).filter(e => e.text);
    o.assets = assetsEd.get(); o.vars = varsEd.get(); o.cast = castEd.get(); o.facts = facts.get();
    if (group) o.members = membersEd.map(m => m.get()).filter(m => String(m.name || '').trim());
    return o;
  };
  const doSave = async () => { const o = collect();
    if (!String(o.name || '').trim()) { toast(group ? t('Dê um nome ao grupo') : t('Dê um nome ao personagem')); F.name.focus(); return null; }
    if (group && !o.members.length) { toast(t('Dê nome a pelo menos um personagem do grupo.')); return null; }
    const r = await api(id ? '/api/bots/' + id : '/api/bots', { method: 'POST', body: o }); toast(t('Salvo'));
    if (group) membersEd.forEach(m => { const mm = (r.members || []).find(x => x.name === m.F.name.value); if (mm) m.o.mid = mm.mid; });
    return r; };
  save.onclick = async () => { const r = await doSave(); if (r && !id) location.hash = '#/criar/' + r.id; };
  go.onclick = async () => { const r = await doSave(); if (r) location.hash = '#/bot/' + r.id; };
}
