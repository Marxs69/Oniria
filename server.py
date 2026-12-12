#!/usr/bin/env python3
"""Oniria — servidor local (só biblioteca padrão). Página em http://127.0.0.1:8095
Fala com o llama-server (chat, porta 8090; embeddings, 8091) e com o ComfyUI (8188) para os rostos."""
import base64, io, json, math, os, random, re, subprocess, sys, threading, time, urllib.request, urllib.error, urllib.parse, zlib, struct
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

import store, prompt, modelinfo

R = store.R
WEB = os.path.join(R, 'web')
PORT = int(os.environ.get('ONIRIA_PORT', '8095'))
MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
        '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.json': 'application/json'}


# ---------- modelo, memória e imagens: o motor (engine.py) liga e desliga os processos ----------
import engine, updater
LOAD = engine.LOAD


def loading_info():
    """etapas e progresso para a tela de loading: servidor → memória → modelo na placa → pronto"""
    cfg = store.config(); llm = llm_ok(cfg['llm_url']); emb = llm_ok(cfg['emb_url']); has_emb = bool(cfg.get('emb_model'))
    path = engine.model_path(cfg['model']); gb = os.path.getsize(path) / 1e9 if path and os.path.isfile(path) else 0
    exp = max(5.0, float(cfg.get('load_secs', 22))); el = time.time() - LOAD['t0'] if LOAD['t0'] else 0
    mp = 1.0 if llm else min(.97, el / exp) if LOAD['phase'] == 'loading' else 0.0
    eta = 0 if llm else max(1, round(exp - el)) if LOAD['phase'] == 'loading' else round(exp)
    steps = [{'k': 'srv', 'name': 'Servidor', 'done': True}]
    if has_emb: steps.append({'k': 'emb', 'name': 'Memória longa', 'done': emb})
    det = f"{os.path.basename(cfg['model']).replace('.gguf', '')} ({gb:.1f} GB)"
    steps.append({'k': 'llm', 'name': 'Modelo na placa · ' + det, 'detail': det, 'done': llm, 'pct': mp})
    pct = .05 + ((.10 if emb else 0) if has_emb else .10) + .85 * mp
    cur = next((x for x in steps if not x['done']), None)
    label = 'Pronto' if not cur else ('Carregando o modelo na placa' if cur['k'] == 'llm' else 'Ligando a memória longa')
    return {'ready': llm, 'phase': LOAD['phase'], 'pct': round(min(1, pct), 3), 'eta': eta, 'label': label, 'steps': steps, 'error': tr(LOAD['error']) if LOAD['phase'] == 'error' else '',
            'setup': setup_info()}


def setup_info():
    cfg = store.config(); path = engine.model_path(cfg['model'])
    return {'llama': bool(engine.find_llama()), 'model': bool(path and os.path.isfile(path)), 'emb': bool(cfg.get('emb_model') and os.path.isfile(engine.model_path(cfg['emb_model']))),
            'comfy': bool(cfg.get('comfy_dir')), 'catalog': modelinfo.catalog(store.lang()), 'downloads': engine.DL, 'asset': engine.llama_asset()}


def model_list():
    """modelos da pasta + o atual (mesmo fora dela), com aviso de onde está"""
    cfg = store.config(); d = engine.models_dir(); out = []
    names = sorted(f for f in os.listdir(d) if f.lower().endswith('.gguf') and 'mmproj' not in f.lower()) if os.path.isdir(d) else []
    for kind, cur in (('model', cfg['model']), ('emb', cfg.get('emb_model', ''))):
        for f in names:
            is_emb = 'embed' in f.lower()
            if (kind == 'emb') == is_emb: out.append({'kind': kind, 'name': f, 'path': os.path.join(d, f), 'cur': f == cur, 'outside': False})
        if cur and os.path.isabs(cur): out.append({'kind': kind, 'name': os.path.basename(cur), 'path': cur, 'cur': True, 'outside': True, 'missing': not os.path.isfile(cur)})
    return out


def llm_post(path, body, url=None, timeout=600):
    cfg = store.config()
    req = urllib.request.Request((url or cfg['llm_url']) + path, data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'})
    return urllib.request.urlopen(req, timeout=timeout)


def llm_ok(url):
    try:
        with urllib.request.urlopen(url + '/health', timeout=2) as r: return r.status == 200
    except Exception: return False


def sampling(cfg):
    # sem raciocínio escondido: com ele a Gemma gasta a resposta inteira "pensando" (o monólogo do RP é outra coisa, vem no texto)
    return dict({k: cfg[k] for k in ('temperature', 'top_p', 'top_k', 'min_p', 'repeat_penalty')}, chat_template_kwargs={'enable_thinking': False})


def complete(messages, max_tokens=800, temperature=0.4):
    cfg = store.config()
    body = dict(sampling(cfg), messages=messages, max_tokens=max_tokens, stream=False, temperature=temperature)
    with llm_post('/v1/chat/completions', body) as r:
        return json.load(r)['choices'][0]['message']['content']


# ---------- memória vetorial (v0.4): pedaços de conversa antiga, buscados por semelhança ----------
def embed(texts):
    cfg = store.config()
    with llm_post('/v1/embeddings', {'input': texts, 'model': 'emb'}, url=cfg['emb_url'], timeout=120) as r:
        return [d['embedding'] for d in json.load(r)['data']]


def norm(v):
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / n for x in v]


def emb_prefix(kind):
    """cada modelo de embeddings espera um prefixo: nomic (search_document/search_query), Qwen3 (instrução só na busca)"""
    n = os.path.basename(store.config().get('emb_model') or '').lower()
    if 'nomic' in n: return 'search_document: ' if kind == 'doc' else 'search_query: '
    if 'qwen' in n and kind == 'query':
        return 'Instruct: Given the latest messages of a roleplay, retrieve earlier passages of the same story that are relevant\nQuery: '
    return ''


def mem_for(cid):
    """memória da conversa; se foi feita com outro modelo de embeddings, os vetores não servem: recomeça (reindexa sozinha)"""
    m = store.mem(cid); cur = os.path.basename(store.config().get('emb_model') or '')
    if m.get('model', cur) != cur or ('model' not in m and m.get('chunks') and 'nomic' not in cur.lower()):
        m = {'chunks': [], 'upto': 0}
    m['model'] = cur
    return m


def mem_index(c, b):
    """vetoriza as mensagens que já saíram da janela protegida (as últimas N nunca entram)"""
    cfg = store.config()
    if not llm_ok(cfg['emb_url']): return
    m = mem_for(c['id']); done = m.get('upto', 0); msgs = c['msgs']; upto = max(0, len(msgs) - cfg['rag_protect'])
    if upto <= done: return
    per = c.get('persona') or {}; chunk, chunks, start = [], [], done
    for i in range(done, upto):
        x = msgs[i]
        if x['role'] in ('intro', 'image'): continue
        who = b['name'] if x['role'] == 'bot' else (per.get('name') or 'Você')
        chunk.append(f"{who}: {x['text']}")
        if sum(len(s) for s in chunk) >= 1500 or i == upto - 1:
            chunks.append((start, i + 1, '\n'.join(chunk))); chunk = []; start = i + 1
    if not chunks: return
    vecs = embed([emb_prefix('doc') + t for _, _, t in chunks])
    for (a, z, t), v in zip(chunks, vecs):
        m['chunks'].append({'a': a, 'z': z, 'text': t, 'v': [round(x, 5) for x in norm(v)]})
    m['upto'] = upto; store.save_mem(c['id'], m)


def mem_recall(c):
    cfg = store.config(); m = mem_for(c['id'])
    if not m['chunks'] or not llm_ok(cfg['emb_url']): return []
    q = '\n'.join(x['text'] for x in c['msgs'][-5:] if x['role'] not in ('intro', 'image'))
    qv = norm(embed([emb_prefix('query') + q])[0])
    scored = sorted(((sum(a * b for a, b in zip(qv, ch['v'])), ch) for ch in m['chunks']), key=lambda t: -t[0])
    return [ch['text'] for s, ch in scored[:cfg['rag_top_k']] if s >= cfg['rag_threshold']]


# ---------- resumo automático ----------
def maybe_summarize(c, b):
    """quando há mensagens demais fora da janela recente, resume o trecho antigo e avança o marco"""
    cfg = store.config(); keep = 12
    upto = len(c['msgs']) - keep
    if upto - c.get('summarized', 0) < cfg['summary_every']: return False
    try:
        c['summary'] = complete(prompt.summary_messages(b, c, upto), 900).strip()
        c['summarized'] = upto; return True
    except Exception as e:
        print('resumo falhou:', e, file=sys.stderr); return False


def as_chat_bot(b):
    """o personagem como o prompt usa. Num cartão de grupo: os membros vão em _members, as expressões de cada um
    viram "Nome: expressão" e cada membro entra no elenco (afinidade própria)"""
    if not b or not b.get('members'): return b
    mem = b['members']; x = dict(b)
    x['_members'] = mem
    x['assets'] = list(b.get('assets') or []) + [dict(a, name=f"{m['name']}: {a['name']}") for m in mem for a in m.get('assets') or []]
    names = {m['name'].lower() for m in mem}
    x['cast'] = [{'name': m['name'], 'desc': m.get('identity') or m.get('short') or ''} for m in mem] + [c for c in b.get('cast') or [] if c['name'].lower() not in names]
    x['facts'] = list(b.get('facts') or []) + [f"{m['name']}: {f}" for m in mem for f in m.get('facts') or []]
    return x


def chat_bot(c):
    return as_chat_bot(store.bot(c['bot']))


RATIO = {}                                                  # modelo → tokens reais / estimados (aprendido a cada contagem)


def tok_ratio(cfg):
    return RATIO.get(cfg.get('model'), 1.0)


def count_tokens(cfg, msgs):
    """tokens reais do prompt, contados pelo llama-server (modelo de chat + tokenizador); None se não deu"""
    if not llm_ok(cfg['llm_url']): return None
    try:
        with llm_post('/apply-template', {'messages': msgs}, timeout=10) as r: text = json.load(r)['prompt']
        with llm_post('/tokenize', {'content': text}, timeout=10) as r: return len(json.load(r)['tokens'])
    except Exception as e:
        print('contagem de tokens falhou:', e, file=sys.stderr); return None


def learn_ratio(cfg, real, ctx):
    if not real: RATIO.setdefault(cfg.get('model'), 1.0); return      # contagem falhou (llama antigo, sem /apply-template): não tenta de novo a cada resposta
    raw = ctx['total'] / (ctx.get('ratio') or 1.0)                 # estimativa sem ajuste
    if raw > 200: RATIO[cfg.get('model')] = max(0.5, min(1.6, real / raw + 0.04))   # +4%: a proporção varia um pouco de um prompt para outro


RECALL = {}                                                 # conversa → (estado, lembranças): o painel redesenha várias vezes sem mudar nada


def recall_for(c):
    """lembranças da memória longa para a próxima resposta (guardadas enquanto a conversa não muda)"""
    key = (len(c.get('msgs') or []), c.get('updated'))
    hit = RECALL.get(c['id'])
    if hit and hit[0] == key: return hit[1]
    rec = []
    try: rec = mem_recall(c)
    except Exception as e: print('lembrança falhou:', e, file=sys.stderr)
    RECALL[c['id']] = (key, rec); return rec


def next_prompt(c, b=None, focus=''):
    """o prompt da próxima resposta, como o envio monta (usado pelo envio, pelo medidor e por "Ver o prompt")"""
    cfg = store.config(); b = b or chat_bot(c); rec = recall_for(c)
    msgs, info = prompt.build(b, c, cfg, rec, focus, ratio=tok_ratio(cfg))
    return cfg, rec, msgs, info


def prompt_view(c):
    """o prompt que a próxima resposta mandaria ao modelo (para a janela "Ver o prompt")"""
    return {'messages': next_prompt(c)[2]}


def write_for_user(c, b, hint=''):
    """"escrever por mim": o modelo escreve a próxima fala de {{user}} (vai para a caixa, não é enviada)"""
    cfg = store.config(); per = c.get('persona') or {}
    msgs, _ = prompt.build(b, c, cfg, [], ratio=tok_ratio(cfg))
    mine = [m['text'] for m in c['msgs'] if m['role'] == 'user'][-3:]
    size = int(sum(len(x) for x in mine) / len(mine)) if mine else 200
    ask = prompt.L(f"[Pausa no roleplay. Escreva agora a próxima mensagem de {{{{user}}}} (não de {{{{char}}}}), em primeira pessoa, como {{{{user}}}} escreveria: "
                   f"ações em *itálico* e falas entre aspas, com cerca de {max(80, min(600, size))} caracteres. Siga a cena e o jeito de {{{{user}}}} nas mensagens anteriores. "
                   "Responda só com o texto da mensagem, sem comentários.]",
                   f"[Roleplay pause. Now write {{{{user}}}}'s next message (not {{{{char}}}}'s), in first person, the way {{{{user}}}} would write it: "
                   f"actions in *italics* and speech in quotes, about {max(80, min(600, size))} characters long. Follow the scene and {{{{user}}}}'s manner in earlier messages. "
                   "Reply with the message text only, no comments.]")
    if hint: ask += prompt.L(f"\n[Ideia de {{{{user}}}} para a mensagem: {hint}]", f"\n[{{{{user}}}}'s idea for the message: {hint}]")
    ask = prompt.subst(ask, b, per)
    if msgs[-1]['role'] == 'user': msgs[-1]['content'] += '\n\n' + ask
    else: msgs.append({'role': 'user', 'content': ask})
    text = complete(msgs, 400, temperature=0.9)
    text, *_ = prompt.parse_reply(text, b)
    name = per.get('name') or ''
    if name: text = re.sub(rf'^\**{re.escape(name)}\**\s*:\s*', '', text.strip())       # "Nome:" no começo
    return {'text': text.strip()}


def undo_effects(st, removed):
    """desfaz no estado da conversa o que as mensagens tiradas mudaram: afinidade, afinidade do elenco e variáveis
    (variável volta ao valor de antes da 1ª mudança tirada)"""
    for m in removed:
        if m.get('aff'): st['affinity'] = st.get('affinity', 0) - m['aff']
        for nm, v in (m.get('aff_by') or {}).items(): st.setdefault('aff_by', {})[nm] = st['aff_by'].get(nm, 0) - v
    for m in reversed(removed):
        for k, (old, _new) in (m.get('vars') or {}).items(): st.setdefault('vars', {})[k] = old


def truncate(c, m, n):
    """deixa só as n primeiras mensagens (par do insert_msg): desfaz afinidade/variáveis das tiradas e tira resumo, diário e
    memória longa que falavam delas. m = memória da conversa (quem chama grava)"""
    undo_effects(c.setdefault('state', {}), c['msgs'][n:])
    c['msgs'] = c['msgs'][:n]
    if c.get('summarized', 0) > n: c['summary'] = ''; c['summarized'] = 0
    c['diary'] = [x for x in c.get('diary') or [] if x.get('n', 0) <= n]
    m['chunks'] = [x for x in m.get('chunks') or [] if x['z'] <= n]; m['upto'] = min(m.get('upto', 0), n)


def branch_chat(c, i):
    """conversa nova com tudo até a mensagem i (afinidade, variáveis e elenco desfeitos das respostas que ficaram de fora)"""
    import copy
    if not 0 <= i < len(c['msgs']): raise ValueError('mensagem não existe')
    n = copy.deepcopy(c); n['id'] = store.new_id('c'); n['created'] = time.time(); n['title'] = c.get('title', ''); n.pop('alts', None)
    m = copy.deepcopy(store.mem(c['id'])); truncate(n, m, i + 1)
    store.save_chat(n); store.save_mem(n['id'], m)
    return n


def _fold(s):
    """minúsculas e sem acento, letra por letra (mesmo tamanho: as posições valem para o texto original)"""
    import unicodedata
    if s.isascii(): return s.lower()                                 # caso comum: sem acento, sem normalizar letra por letra
    def one(ch):
        if not ch.strip(): return ' '
        if ord(ch) < 0x0530: ch = unicodedata.normalize('NFD', ch)[0]     # só latim, grego e cirílico perdem o acento (kana e hangul ficam inteiros)
        lo = ch.lower(); return lo if len(lo) == 1 else ch
    return ''.join(one(ch) for ch in s)


def search_chats(q, limit=80):
    """busca nas conversas do perfil ativo: [{chat, bot, name, i, role, snip, updated}], as mais recentes primeiro"""
    q = _fold(q.strip())
    if len(q) < 2: return []
    names = {b['id']: b['name'] for b in store.bots()}; out = []
    for meta in store.chats(None, store.active()):
        c = store.chat(meta['id']) or {}
        for i, m in enumerate(c.get('msgs') or []):
            t = m.get('text') or ''; k = _fold(t).find(q)
            if k < 0: continue
            a = max(0, k - 70); z = min(len(t), k + len(q) + 90)
            out.append({'chat': c['id'], 'bot': c.get('bot'), 'name': names.get(c.get('bot'), '?'), 'i': i, 'role': m['role'], 'updated': c.get('updated', 0),
                        'snip': ('…' if a else '') + t[a:z].replace('\n', ' ') + ('…' if z < len(t) else ''), 'at': k - a + (1 if a else 0), 'len': len(q)})
            if len(out) >= limit: return out
    return out


def ctx_report(c):
    """medidor de contexto: monta o prompt da próxima resposta e diz quanto cada parte ocupa. Com o modelo ligado,
    o total é contado pelo próprio llama-server (modelo de chat + tokenizador); senão fica a estimativa"""
    cfg, _, msgs, info = next_prompt(c)
    x = dict(info['ctx'], exact=False); n = count_tokens(cfg, msgs)
    if n:
        x['real'] = n; x['exact'] = True; learn_ratio(cfg, n, x)
    return x


def member_bot(g, m, chat_facts=True):
    """um membro do grupo como personagem comum: a ficha dele, as expressões, os fatos que ele guarda (os dele e, com
    chat_facts, os fixados nas conversas do grupo que citam o nome), e o mundo, os módulos e o catálogo do grupo"""
    nm = m['name'].lower()
    facts = list(m.get('facts') or [])
    for c in store.chats(g['id']) if chat_facts else []:
        for f in (store.chat(c['id']) or {}).get('facts') or []:
            if nm in f.lower() and f not in facts: facts.append(f)
    b = {k: v for k, v in m.items() if k != 'mid'}
    b.update({'facts': facts[:40], 'modules': g.get('modules') or {}, 'style': g.get('style'), 'lore': g.get('lore') or [], 'category': g.get('category', ''),
              'tags': g.get('tags') or [], 'game': g.get('game', ''), 'vars': g.get('vars') or [], 'intro': '', 'greetings': [], 'members': []})
    if b.get('assets') and b['modules']: b['modules'] = dict(b['modules'], expr=True)
    return b


def member_out(g, mid):
    """copia um membro do grupo para fora, como personagem comum"""
    m = next((x for x in g.get('members') or [] if x['mid'] == mid), None)
    if not m: raise ValueError('não encontrado')
    return store.save_bot(member_bot(g, m))


# ---------- exportar .charx (zip com card.json V3 e as imagens em assets/, como o RisuAI) ----------
def _img(name):
    try:
        with open(os.path.join(store.D, 'images', os.path.basename(name or '')), 'rb') as f: return f.read()
    except OSError: return None


def _ext(name):
    return (os.path.splitext(name or '')[1].lstrip('.') or 'png').lower()


def charx_bytes(b):
    """o personagem (ou grupo) num .charx. Grupo: outros apps veem um narrador com as fichas na descrição; o Oniria lê
    os membros, com rosto e expressões, da extensão dreemy_like (as imagens deles ficam em assets/other/)"""
    import zipfile
    b = dict(store.blank_bot(), **b)
    card = to_card(b); card.update(spec='chara_card_v3', spec_version='3.0'); d = card['data']
    files, assets = {}, []
    face = _img(b.get('image'))
    if face:
        p = f"assets/icon/image/main.{_ext(b['image'])}"; files[p] = face
        assets.append({'type': 'icon', 'uri': 'embeded://' + p, 'name': 'main', 'ext': _ext(b['image'])})
    for i, a in enumerate(b.get('assets') or []):
        raw = _img(a.get('image'))
        if not raw: continue
        kind = 'emotion' if (a.get('kind') or 'emotion') == 'emotion' else 'other'
        p = f"assets/{kind}/image/{i}.{_ext(a['image'])}"; files[p] = raw
        assets.append({'type': 'emotion' if kind == 'emotion' else 'x-risu-asset', 'uri': 'embeded://' + p, 'name': a['name'], 'ext': _ext(a['image'])})
    if b.get('members'):
        out = []
        for i, m in enumerate(b['members']):
            mm = {k: v for k, v in m.items() if k not in ('image', 'assets')}
            raw = _img(m.get('image'))
            if raw:
                p = f"assets/other/image/m{i}.{_ext(m['image'])}"; files[p] = raw; mm['image'] = 'embeded://' + p
                assets.append({'type': 'x-risu-asset', 'uri': 'embeded://' + p, 'name': m['name'], 'ext': _ext(m['image']), 'x_oniria_member': i})
            mm['assets'] = []
            for j, a in enumerate(m.get('assets') or []):
                raw = _img(a.get('image'))
                if not raw: continue
                p = f"assets/other/image/m{i}_{j}.{_ext(a['image'])}"; files[p] = raw
                mm['assets'].append({'name': a['name'], 'kind': a.get('kind') or 'emotion', 'image': 'embeded://' + p})
                assets.append({'type': 'emotion', 'uri': 'embeded://' + p, 'name': f"{m['name']}_{a['name']}", 'ext': _ext(a['image']), 'x_oniria_member': i})
            out.append(mm)
        d['extensions']['dreemy_like']['members'] = out
    d['assets'] = assets
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('card.json', json.dumps(card, ensure_ascii=False, indent=1))
        for p, raw in files.items(): z.writestr(p, raw, compress_type=zipfile.ZIP_STORED)   # imagens já são comprimidas
    return buf.getvalue()


def group_zip(g):
    """grupo em .zip: o .charx do grupo + um .charx por membro (personagem comum, sem os fatos das suas conversas)"""
    import zipfile
    buf = io.BytesIO(); used = set()
    def fname(n):
        f = re.sub(r'[^\w.-]+', '_', n).strip('_') or 'personagem'; k = f; i = 2
        while k.lower() in used: k = f'{f}_{i}'; i += 1
        used.add(k.lower()); return k + '.charx'
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_STORED) as z:
        z.writestr(fname(g['name']), charx_bytes(g))
        for m in g.get('members') or []: z.writestr(fname(m['name']), charx_bytes(member_bot(g, m, chat_facts=False)))
    return buf.getvalue()


def group_from(ids):
    """cartão de grupo novo com cópias dos personagens escolhidos (os originais continuam na lista)"""
    mem = [store.bot(i) for i in dict.fromkeys(ids)]; mem = [m for m in mem if m and not m.get('members')]
    if len(mem) < 2: raise ValueError('escolha pelo menos 2 personagens')
    en = store.en()
    name = ', '.join(m['name'] for m in mem[:-1]) + (' and ' if en else ' e ') + mem[-1]['name']
    mods = {k: any((m.get('modules') or {}).get(k) for m in mem) for k in store.MODULES}
    tags = list(dict.fromkeys(t for m in mem for t in m.get('tags') or []))[:20]
    return store.save_bot({'name': name, 'members': [dict(m, mid='') for m in mem], 'modules': mods, 'tags': tags,
                           'category': 'Multi-character' if en else 'Multipersonagem', 'image': mem[0].get('image', ''),
                           'short': ' · '.join(m.get('short') or m['name'] for m in mem)[:300],
                           'lore': [e for m in mem for e in m.get('lore') or []], 'world': mem[0].get('world', '')})


# ---------- imagem da cena: o modelo de texto descreve o momento em tags, o gerador desenha os personagens presentes ----------
GEN_COUNT = {'f': ('1girl', '2girls', '3girls'), 'm': ('1boy', '2boys', '3boys'), 'o': ('1other', '2others', '3others')}


def gkind(g):
    g = str(g or '').strip().lower()
    if re.match(r'^(f|fem|feminino|female|mulher|woman)', g): return 'f'
    if re.match(r'^(m|masc|masculino|male|homem|man)', g): return 'm'
    return 'o'


def look_of(x, generic=True):
    """tags de aparência: o prompt de imagem, senão a aparência escrita, senão algo genérico pelo gênero"""
    t = (x.get('img_prompt') or '').strip() or (x.get('appearance') or '').strip()
    if t or not generic: return t
    return {'f': 'adult woman', 'm': 'adult man'}.get(gkind(x.get('gender')), 'adult person')


def scene_prompt(c, b, nsfw, upto=None):
    """(tags, presentes) da cena até a mensagem `upto` (padrão: a última). Pede ao modelo de texto; sem ele, usa só os personagens"""
    per = c.get('persona') or {}; mem = b.get('_members') or [b]
    people = [{'name': m['name'], 'gender': m.get('gender'), 'age': m.get('age'), 'look': look_of(m)} for m in mem]
    people.append({'name': per.get('name') or 'User', 'gender': per.get('gender'), 'age': per.get('age'), 'look': look_of(per), 'user': True})
    msgs = c.get('msgs') or []
    recent = [x for x in msgs[:len(msgs) if upto is None else upto + 1] if x['role'] not in ('image',)][-6:]
    who = lambda x: (L_('Cena', 'Scene') if x['role'] == 'intro' else (b['name'] if x['role'] == 'bot' else per.get('name') or 'User'))
    story = '\n'.join(f"{who(x)}: {x['text'][-900:]}" for x in recent)[-3500:]
    def count(ps):
        n = {'f': 0, 'm': 0, 'o': 0}
        for p in ps: n[gkind(p.get('gender'))] += 1
        return ', '.join(GEN_COUNT[k][min(v, 3) - 1] for k, v in n.items() if v)
    if llm_ok(store.config()['llm_url']) and story.strip():
        sysm = ('You turn the latest moment of a roleplay into an image prompt for a Stable Diffusion XL model: Danbooru-style tags in English. '
                'Reply with JSON only, no comments.')
        rule = 'Nudity and sex are allowed if the scene has them.' if nsfw else 'Keep it SFW: everyone stays clothed, no sexual content.'
        user = ('Characters (copy their look tags exactly when they are visible):\n' +
                '\n'.join(f"- {p['name']} ({p.get('gender') or '?'}{', ' + str(p['age']) if p.get('age') else ''}){' [the user]' if p.get('user') else ''}: {p['look']}" for p in people) +
                f"\n\nLatest messages:\n{story}\n\n{rule}\n"
                'Return: {"present": [names of the characters visible in this exact moment], '
                '"tags": "for each present character: their look tags followed by pose, action and expression; then setting, lighting and camera tags. '
                'At most 60 tags, comma separated, no names, no sentences."}')
        try:
            out = complete([{'role': 'system', 'content': sysm}, {'role': 'user', 'content': user}], 500)
            j = json.loads(re.search(r'\{[\s\S]*\}', out).group(0))
            pres = [p for p in people if any(str(n).strip().lower() == p['name'].lower() for n in j.get('present') or [])] or people[:-1]
            return f"{count(pres)}, {strip_count(str(j.get('tags') or ''))}", [p['name'] for p in pres]
        except Exception as e:
            print('cena: o modelo não descreveu a cena:', e, file=sys.stderr)
    pres = people[:-1]
    return f"{count(pres)}, " + strip_count(', '.join(p['look'] for p in pres)), [p['name'] for p in pres]


def strip_count(tags):
    """tira contagens (1girl, 2boys, solo…) e qualidade repetida: a contagem certa vem dos presentes"""
    out, seen = [], set()
    for x in (y.strip() for y in tags.split(',')):
        k = x.lower()
        if not x or re.fullmatch(r'(\d\+?|multiple)\s*(girls?|boys?|others?)|solo|masterpiece|best quality|high quality|absurdres', k) or k in seen: continue
        seen.add(k); out.append(x)
    return ', '.join(out)


def L_(pt, en): return en if store.en() else pt


def insert_msg(c, at, msg):
    """põe uma mensagem na posição `at` e anda com os índices guardados que ficam depois dela (resumo, diário, memória longa)"""
    c['msgs'].insert(at, msg)
    if c.get('summarized', 0) > at: c['summarized'] += 1
    for x in c.get('diary') or []:
        if x.get('n', 0) > at: x['n'] += 1
    m = store.mem(c['id'])
    if m.get('upto', 0) > at:
        m['upto'] += 1
        for ch in m.get('chunks') or []:
            if ch['a'] >= at: ch['a'] += 1
            if ch['z'] > at: ch['z'] += 1
        store.save_mem(c['id'], m)


def scene_image(c, b, d):
    """imagem da cena até a mensagem d['upto'] (padrão: a última); entra logo depois dela"""
    nsfw = nsfw_on(d.get('nsfw')); style = d.get('style') or 'anime'; n = len(c['msgs'])
    upto = d.get('upto'); upto = n - 1 if upto is None else max(0, min(n - 1, int(upto)))
    tags, present = scene_prompt(c, b, nsfw, upto)
    if d.get('extra'): tags += ', ' + str(d['extra'])[:300]
    pos = f"{QUALITY}, {'' if nsfw else 'sfw, '}{STYLE_TAGS.get(style, style)}, {tags}"
    img = render(pos, neg_for(nsfw), 'cena', d.get('ckpt') or None)
    insert_msg(c, upto + 1, {'role': 'image', 'text': '', 'image': img, 'who': present, 'prompt': pos})
    return store.save_chat(c)


def after_reply(cid):
    """trabalho de fundo depois de cada resposta: resumo e memória vetorial"""
    try:
        c = store.chat(cid); b = chat_bot(c)
        if maybe_summarize(c, b): store.save_chat(c)
        mem_index(c, b)
    except Exception as e:
        print('pós-resposta:', e, file=sys.stderr)


# ---------- imagens: rostos, corpo inteiro e cenas (ComfyUI) ----------
STYLE_TAGS = {
    'anime': 'anime coloring, clean lineart',
    'semi-realista': 'semi-realistic, detailed shading, soft lighting',
    'realista': 'photorealistic, photo, realistic skin texture, natural lighting',
    'pintura': 'painterly, oil painting, brush strokes',
    'aquarela': 'watercolor, traditional media',
    'sombrio': 'dark fantasy, dramatic lighting, gothic',
    'cyberpunk': 'cyberpunk, neon lights, futuristic',
}
NEG = ('lowres, bad anatomy, bad hands, extra digits, fewer digits, cropped, worst quality, low quality, signature, watermark, '
       'username, text, blurry, child, loli, shota, multiple views')
NEG_SFW = ', nsfw, nude, naked, nipples, areola, genitals, explicit, sex, underwear'
QUALITY = 'masterpiece, high score, great score, absurdres'
FRAMES = {                                   # enquadramento → (tags, largura, altura)
    'rosto': ('upper body, portrait, looking at viewer', 896, 1152),
    'meio': ('cowboy shot, looking at viewer', 896, 1152),
    'corpo': ('full body, standing', 832, 1216),
    'cena': ('scenery, dynamic angle', 1216, 832),
    # grupo: várias pessoas na mesma imagem (deitada, para caber todo mundo); g_q_* só com NSFW ligado
    'g_retrato': ('upper body, side by side, looking at viewer', 1216, 832),
    'g_corpo': ('full body, standing, side by side, looking at viewer', 1216, 832),
    'g_abraco': ('hug, close together, arm around shoulder, smiling, upper body', 1216, 832),
    'g_cena': ('interacting, wide shot, scenery, dynamic angle', 1216, 832),
    'g_q_flerte': ('flirting, seductive smile, close together, blush, intimate, suggestive', 1216, 832),
    'g_q_beijo': ('kiss, embrace, romantic, intimate, blush', 1216, 832),
    'g_q_cama': ('on bed, lying together, lingerie, seductive, bedroom, intimate', 1216, 832),
    'g_q_sexo': ('nsfw, sex, nude, explicit, bedroom, intimate', 1216, 832),
}
HOT_FRAMES = {k for k in FRAMES if k.startswith('g_q_')}


def nsfw_on(v=None):
    return bool(store.config().get('img_nsfw')) if v is None else bool(v)


def neg_for(nsfw):
    return NEG + ('' if nsfw else NEG_SFW)


def pos_for(style, desc, frame='rosto', nsfw=False):
    tags = FRAMES.get(frame, FRAMES['rosto'])[0]
    return f"{QUALITY}, {'' if nsfw else 'sfw, '}{tags}, {STYLE_TAGS.get(style, style)}, {desc}"


def comfy_image(pos, neg, w=896, h=1152, seed=None, ckpt=None, regions=None):
    """regions (grupo): um prompt por personagem, da esquerda para a direita; cada um vale numa faixa da imagem
    (ConditioningSetArea), para o visual de um não passar para o outro"""
    cfg = store.config(); seed = seed if seed is not None else random.randint(1, 2 ** 31)
    have = engine.comfy_ckpts()
    ckpt = ckpt if ckpt in have else (cfg.get('comfy_ckpt') if cfg.get('comfy_ckpt') in have else (have or [''])[0])
    if not ckpt: raise RuntimeError('nenhum modelo de imagem na pasta checkpoints do ComfyUI (menu do modelo → Imagens)')
    flow = {
        '1': {'class_type': 'CheckpointLoaderSimple', 'inputs': {'ckpt_name': ckpt}},
        '2': {'class_type': 'CLIPTextEncode', 'inputs': {'text': pos, 'clip': ['1', 1]}},
        '3': {'class_type': 'CLIPTextEncode', 'inputs': {'text': neg, 'clip': ['1', 1]}},
        '4': {'class_type': 'EmptyLatentImage', 'inputs': {'width': w, 'height': h, 'batch_size': 1}},
        '5': {'class_type': 'KSampler', 'inputs': {'model': ['1', 0], 'positive': ['2', 0], 'negative': ['3', 0], 'latent_image': ['4', 0],
              'seed': seed, 'steps': 28, 'cfg': 5.0, 'sampler_name': 'euler_ancestral', 'scheduler': 'normal', 'denoise': 1.0}},
        '6': {'class_type': 'VAEDecode', 'inputs': {'samples': ['5', 0], 'vae': ['1', 2]}},
        '7': {'class_type': 'SaveImage', 'inputs': {'images': ['6', 0], 'filename_prefix': 'oniria'}},
    }
    if regions:
        n = len(regions); cur = ['2', 0]; sw = (w // n + 32) // 8 * 8          # faixas um pouco sobrepostas, para não cortar no meio
        for i, rp in enumerate(regions):
            a, b, c = f'r{i}t', f'r{i}a', f'r{i}c'
            flow[a] = {'class_type': 'CLIPTextEncode', 'inputs': {'text': rp, 'clip': ['1', 1]}}
            x = min(w - sw, max(0, i * w // n - 16)) // 8 * 8
            flow[b] = {'class_type': 'ConditioningSetArea', 'inputs': {'conditioning': [a, 0], 'width': sw, 'height': h, 'x': x, 'y': 0, 'strength': 0.85}}
            flow[c] = {'class_type': 'ConditioningCombine', 'inputs': {'conditioning_1': cur, 'conditioning_2': [b, 0]}}
            cur = [c, 0]
        flow['5']['inputs']['positive'] = cur
    req = urllib.request.Request(cfg['comfy_url'] + '/prompt', data=json.dumps({'prompt': flow}).encode(), headers={'Content-Type': 'application/json'})
    pid = json.load(urllib.request.urlopen(req, timeout=30))['prompt_id']
    for _ in range(600):
        time.sleep(1)
        h_ = json.load(urllib.request.urlopen(cfg['comfy_url'] + '/history/' + pid, timeout=10))
        if pid in h_:
            for node in h_[pid]['outputs'].values():
                for im in node.get('images', []):
                    q = f"/view?filename={urllib.parse.quote(im['filename'])}&subfolder={urllib.parse.quote(im['subfolder'])}&type={im['type']}"
                    data = urllib.request.urlopen(cfg['comfy_url'] + q, timeout=30).read()
                    return save_image(data, '.png')
            raise RuntimeError('o ComfyUI terminou sem imagem')
    raise RuntimeError('o ComfyUI demorou demais')


def comfy_portrait(style, desc, seed=None):
    return comfy_image(pos_for(style, desc, 'rosto', nsfw_on()), neg_for(nsfw_on()), seed=seed)


IMG_LOCK = threading.Lock()


def render(pos, neg, frame='rosto', ckpt=None, regions=None):
    """uma imagem pelo programa escolhido. O chat e o gerador quase nunca cabem juntos na placa:
    desliga o modelo, gera, desliga o ComfyUI e volta o modelo"""
    cfg = store.config(); be = cfg.get('img_backend') or ''
    _, w, h = FRAMES.get(frame, FRAMES['rosto'])
    if be != 'comfy': raise RuntimeError('nenhum programa de imagens configurado (menu do modelo → Imagens); dá para enviar uma imagem pronta')
    with IMG_LOCK:
        if comfy_ok(): return comfy_image(pos, neg, w, h, ckpt=ckpt, regions=regions)
        had = llm_ok(cfg['llm_url'])
        if had: engine.stop('llm')
        started = False
        try:
            engine.start_comfy(); started = True
            return comfy_image(pos, neg, w, h, ckpt=ckpt, regions=regions)
        finally:
            if started: engine.stop('comfy')
            if had: threading.Thread(target=lambda: engine._safe(engine.start_llm), daemon=True).start()


def make_portrait(style, desc, frame='rosto', nsfw=None, ckpt=None, regions=None):
    """rosto / meio corpo / corpo inteiro de um personagem (ou do usuário)"""
    nsfw = nsfw_on(nsfw)
    if frame in HOT_FRAMES and not nsfw: raise ValueError('esse enquadramento só existe com NSFW ligado')
    neg = neg_for(nsfw) + (', crowd, extra people, clone, twins, duplicate' if frame.startswith('g_') else '')   # grupo: só quem foi escolhido
    ftags = FRAMES.get(frame, FRAMES['rosto'])[0]
    regs = [f"{QUALITY}, {STYLE_TAGS.get(style, style)}, {ftags}, {str(r)[:600]}" for r in (regions or [])[:6] if str(r).strip()] if frame.startswith('g_') else None
    return render(pos_for(style, desc, frame, nsfw), neg, frame, ckpt, regs if regs and len(regs) > 1 else None)


EXPR_SET = [('neutro', 'neutral', 'neutral expression, closed mouth'), ('alegria', 'happy', 'smile, happy, open mouth'), ('tristeza', 'sad', 'sad, teary eyes, frown'),
            ('raiva', 'angry', 'angry, furrowed brow, clenched teeth'), ('vergonha', 'embarrassed', 'blush, embarrassed, looking away'), ('surpresa', 'surprised', 'surprised, wide eyes, open mouth')]


def expression_set(style, desc):
    """gera o conjunto básico de expressões numa sessão só do gerador (o chat pausa uma vez)"""
    en = store.en(); cfg = store.config(); be = cfg.get('img_backend') or ''
    seed = random.randint(1, 2 ** 31); out = []
    def one(tags): return comfy_portrait(style, f"{desc}, {tags}", seed)   # segue a chave NSFW
    if be != 'comfy': raise RuntimeError('nenhum programa de imagens configurado (menu do modelo → Imagens); dá para enviar uma imagem pronta')
    with IMG_LOCK:
        had = llm_ok(cfg['llm_url']); proc = None
        if had: engine.stop('llm')
        try:
            if not comfy_ok(): engine.start_comfy(); proc = True
            for pt, en_, tags in EXPR_SET: out.append({'name': en_ if en else pt, 'image': one(tags), 'kind': 'emotion'})
        finally:
            if proc: engine.stop('comfy')
            if had: threading.Thread(target=lambda: engine._safe(engine.start_llm), daemon=True).start()
    return out


SAMPLES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'web', 'samples')


def sample_of(ckpt):
    """amostra de um modelo de imagem (web/samples/<nome>.jpg|png), para o menu"""
    base = os.path.splitext(ckpt)[0]
    for ext in ('.jpg', '.png', '.webp'):
        if os.path.isfile(os.path.join(SAMPLES, base + ext)): return base + ext
    return ''


def sniff_ext(raw):
    """extensão da imagem pelos primeiros bytes (o nome do arquivo de fora não é confiável)"""
    return '.png' if raw[:4] == b'\x89PNG' else '.webp' if raw[8:12] == b'WEBP' else '.gif' if raw[:4] == b'GIF8' else '.jpg'


def save_image(data, ext=None):
    ext = ext or sniff_ext(data)
    d = os.path.join(store.D, 'images'); os.makedirs(d, exist_ok=True)
    name = store.new_id('i') + ext
    with open(os.path.join(d, name), 'wb') as f: f.write(data)
    return name


# ---------- cartões Character Card V2 (v0.3) ----------
def to_card(b):
    desc = '\n'.join(f"{k}: {v}" for k, v in [('Idade', b['age']), ('Gênero', b['gender']), ('Identidade', b['identity']), ('Mundo', b['world']),
                                              ('Papel', b['role']), ('Aparência', b['appearance']), ('Passado', b['background'])] if v)
    if b.get('description'): desc = (desc + '\n\n' + b['description']).strip()
    gs = b.get('greetings') or []
    card = {'spec': 'chara_card_v2', 'spec_version': '2.0', 'data': {
        'name': b['name'], 'description': desc, 'personality': b['personality'], 'scenario': b['intro'],
        'first_mes': gs[0] if gs else '', 'alternate_greetings': gs[1:], 'mes_example': b['examples'],
        'creator_notes': b['short'], 'system_prompt': b['system_extra'], 'post_history_instructions': b.get('post') or b['note'],
        'tags': ([b['category']] if b['category'] else []) + b['tags'], 'creator': '', 'character_version': '1',
        'character_book': {'entries': [{'keys': e['keys'], 'content': e['text'], 'enabled': True, 'insertion_order': i} for i, e in enumerate(b['lore'])]} if b['lore'] else None,
        'extensions': {'dreemy_like': {k: b[k] for k in ('short', 'img_style', 'img_prompt', 'age', 'gender', 'identity', 'world', 'role', 'appearance',
                                                         'background', 'interaction', 'intro', 'game', 'modules', 'style', 'secrets', 'category', 'tags', 'facts',
                                                         'vars', 'cast', 'post', 'description') if k in b}}}}
    if b.get('members'):        # grupo: a ficha de cada membro vai junto (sem as imagens, que são arquivos daqui; o prompt da imagem fica)
        card['data']['extensions']['dreemy_like']['members'] = [{k: v for k, v in m.items() if k not in ('image', 'assets')} for m in b['members']]
        card['data']['description'] = '\n\n'.join(f"{m['name']}\n" + prompt.sheet(m) for m in b['members']) + ('\n\n' + desc if desc else '')
    return card


# ---------- importar: personagens (PNG, JSON V2/V3, .charx) e históricos de conversa (RisuAI, SillyTavern) ----------
class NotOniria(ValueError): pass
PENDING = {}                                  # históricos lidos, esperando a escolha do personagem
PENDING_CARDS = {}                            # cartões com nome repetido, esperando o sim/não da página


def parse_chats(raw, fname=''):
    """lista de conversas [{'title', 'msgs': [{'role','text'}]}] se o arquivo for um histórico; None se não for"""
    txt = raw.decode('utf-8', errors='replace').strip()
    # RisuAI: {"type": "risuAllChats" | "risuChat", "data": …}
    try: j = json.loads(txt)
    except ValueError: j = None
    if isinstance(j, dict) and str(j.get('type', '')).lower().startswith('risu') and 'chat' in str(j.get('type', '')).lower():
        chats = j['data'] if isinstance(j.get('data'), list) else [j.get('data')]
        out = []
        for c in chats:
            if not isinstance(c, dict): continue
            msgs = [{'role': 'bot' if m.get('role') in ('char', 'assistant', 'bot') else 'user', 'text': str(m.get('data') or m.get('content') or '')}
                    for m in c.get('message') or [] if isinstance(m, dict) and (m.get('data') or m.get('content'))]
            if msgs: out.append({'title': c.get('name') or 'Chat', 'msgs': msgs})
        return out
    # SillyTavern: .jsonl (1ª linha = cabeçalho com character_name; depois mensagens com "mes" e "is_user")
    lines = [l for l in txt.splitlines() if l.strip()]
    if len(lines) >= 1 and j is None:
        try: rows = [json.loads(l) for l in lines]
        except ValueError: rows = []
        msgs = [{'role': 'user' if m.get('is_user') else 'bot', 'text': str(m['mes'])} for m in rows if isinstance(m, dict) and 'mes' in m]
        if msgs:
            head = rows[0] if isinstance(rows[0], dict) else {}
            return [{'title': head.get('character_name') or 'Chat', 'msgs': msgs, 'char': head.get('character_name')}]
    return None


def chat_owner_name(fname, chats):
    n = (chats[0].get('char') if chats and chats[0].get('char') else '') or os.path.basename(fname or '')
    n = re.sub(r'(_all_chats|_chat|_chats)?[_ -]*\d{4}-\d{2}-\d{2}T.*$', '', n)
    n = re.sub(r'\.(json|jsonl)$', '', n, flags=re.I).strip(' _-')
    return n or 'Personagem'


def card_from_charx(raw):
    """RisuAI .charx: zip com card.json (V3) e as imagens em assets/"""
    import zipfile
    z = zipfile.ZipFile(io.BytesIO(raw)); names = z.namelist()
    if 'card.json' not in names: raise NotOniria('charx sem card.json')
    card = json.loads(z.read('card.json').decode('utf-8')); card['_zip'] = z
    img = None
    if (card.get('data') or {}).get('assets'): return card, img       # o cartão diz quais são as imagens (o rosto é o asset 'icon')
    for n in names:
        if n.lower().startswith('assets/') and n.lower().endswith(('.png', '.webp', '.jpg', '.jpeg')) and ('icon' in n.lower() or img is None):
            img = (n, z.read(n))
            if 'icon' in n.lower(): break
    return card, img


RISU_BLOCKS = re.compile(r'<(form|select|style|script|button|input|textarea)\b[^>]*>.*?</\1>|<(input|img)\b[^>]*>', re.S | re.I)


def clean_text(x):
    """tira o que só funciona em outros apps: macros/scripts {{…}} (menos {{user}}/{{char}}), HTML e formulários"""
    s = str(x or '')
    if '{{' in s:
        for _ in range(12):                                     # macros aninhadas: tira de dentro para fora
            n = re.sub(r'\{\{(?!user\}\}|char\}\})[^{}]*\}\}', '', s)
            if n == s: break
            s = n
    if '<' in s:
        s = RISU_BLOCKS.sub('', s)
        s = re.sub(r'<br\s*/?>|</(div|p|summary|li|h\d)>', '\n', s, flags=re.I)
        s = re.sub(r'<[^>]+>', '', s)
        import html as _h; s = _h.unescape(s)
    s = '\n'.join(l.strip() for l in s.splitlines())
    return re.sub(r'\n{3,}', '\n\n', s).strip()


def from_card(card, res=None):
    if not isinstance(card, dict) or not isinstance(card.get('data', card), dict) or not (card.get('data', card).get('name') or card.get('name')):
        raise NotOniria('não é um cartão de personagem')
    d = card.get('data', card)
    exts = d.get('extensions') or {}
    ext = exts.get('dreemy_like')
    b = store.blank_bot(); warn = []
    if ext:
        b.update(ext)
    else:
        b['description'] = clean_text(d.get('description', ''))
        b['intro'] = clean_text(d.get('scenario', ''))
        first = next((l.strip('#*` _-') for l in (clean_text(d.get('creator_notes')) + '\n' + b['description']).splitlines() if len(l.strip('#*` _-')) > 15), '')
        b['short'] = first[:160]
        b['tags'] = d.get('tags') or []
    b['name'] = d.get('name', '') or 'Sem nome'
    b['personality'] = clean_text(d.get('personality', '')) or b['personality']
    b['greetings'] = [g for g in (clean_text(x) for x in [d.get('first_mes', '')] + list(d.get('alternate_greetings') or [])) if g]
    b['examples'] = clean_text(d.get('mes_example', ''))
    b['system_extra'] = clean_text(d.get('system_prompt', ''))
    dp = (exts.get('depth_prompt') or {}).get('prompt') or ''
    b['post'] = clean_text(d.get('post_history_instructions', ''))      # instrução que vai no fim de toda resposta (contrato de formato, regras do turno)
    b['note'] = clean_text(dp)
    book = d.get('character_book') or {}
    lore = []
    for e in book.get('entries') or []:
        keys = [k for k in (e.get('keys') or []) if k and not str(k).startswith('')]     # folder:… = pasta do RisuAI
        text = clean_text(e.get('content', ''))
        if text and e.get('enabled', True) and not any(str(k).startswith('\uf000') for k in (e.get('keys') or [])):
            lore.append({'keys': keys, 'text': text, 'always': bool(e.get('constant')), 'name': e.get('name') or e.get('comment') or ''})
    b['lore'] = lore
    # rosto embutido (cartões V3 trazem em data.assets como data: URI)
    for a in d.get('assets') or []:
        uri = str(a.get('uri') or '')
        if a.get('type') == 'icon' and uri.startswith('data:') and ',' in uri:
            b['image'] = save_image(base64.b64decode(uri.split(',', 1)[1])); break
    # imagens de expressão / cenas que vêm no cartão (V3: data.assets; o arquivo está no .charx ou em blocos do PNG)
    n_assets = 0
    if res:
        for a in d.get('assets') or []:
            if a.get('type') == 'icon' or (ext and ext.get('members') and 'x_oniria_member' in a): continue   # expressões de membro: vão para o membro
            try: raw = res(str(a.get('uri') or ''), str(a.get('ext') or 'png'))
            except Exception: raw = None
            if not raw or len(b['assets']) >= 800: n_assets += bool(raw); continue
            b['assets'].append({'name': re.sub(r'\.(png|jpe?g|webp|gif|avif)$', '', str(a.get('name') or 'img'), flags=re.I)[:60],   # "Minette_shower.png" → "Minette_shower"
                                'image': save_image(raw), 'kind': 'emotion' if a.get('type') == 'emotion' else 'image'})
        if b['assets']: b['modules']['expr'] = True
        if n_assets: warn.append('assets:' + str(n_assets))
        if not b['image']:
            for a in d.get('assets') or []:
                if a.get('type') == 'icon':
                    try: raw = res(str(a.get('uri') or ''), str(a.get('ext') or 'png'))
                    except Exception: raw = None
                    if raw: b['image'] = save_image(raw); break
    if ext and ext.get('members'):                             # grupo do Oniria: rosto e expressões de cada membro vêm do .charx
        for m in b.get('members') or []:
            if not isinstance(m, dict): continue
            def get(uri):
                uri = str(uri or '')
                if not uri.startswith(('embeded://', 'embedded://', 'data:')) or not res: return ''
                try: raw = res(uri, _ext(uri))
                except Exception: raw = None
                if not raw: return ''
                return save_image(raw)
            m['image'] = get(m.get('image')) if m.get('image') else ''
            m['assets'] = [dict(a, image=img) for a in m.get('assets') or [] if isinstance(a, dict) for img in [get(a.get('image'))] if img]
    risu = exts.get('risuai') or {}
    if risu.get('customScripts') or risu.get('triggerscript') or risu.get('backgroundHTML') or '{{#' in str(d.get('first_mes', '')) or '<form' in str(d.get('first_mes', '')):
        warn.append('scripts')
    idle = sum(1 for e in lore if not e['keys'] and not e['always'])
    if idle: warn.append('lore:' + str(idle))
    b['_warn'] = warn
    return b


def png_text_chunks(data):
    """lê os blocos tEXt de um PNG (cartões do SillyTavern/Chub guardam o JSON em base64 no bloco 'chara')"""
    out, i = {}, 8
    while i + 8 <= len(data):
        n, t = struct.unpack('>I4s', data[i:i + 8]); body = data[i + 8:i + 8 + n]
        if t == b'tEXt' and b'\0' in body:
            k, v = body.split(b'\0', 1); out[k.decode('latin-1')] = v.decode('latin-1')
        if t == b'IEND': break
        i += 12 + n
    return out


def _chunk(key, data_b64):
    body = key.encode('latin-1') + b'\0' + data_b64.encode('latin-1')
    return struct.pack('>I', len(body)) + b'tEXt' + body + struct.pack('>I', zlib.crc32(b'tEXt' + body) & 0xffffffff)


def png_with_card(png, card, assets=None):
    """cartão no PNG (bloco chara, V2 e V3) e, se houver, as imagens de expressão em blocos chara-ext-asset_:N (padrão V3)"""
    card = json.loads(json.dumps(card)); extra = b''
    if assets:
        lst = [{'type': 'icon', 'uri': 'ccdefault:', 'name': 'main', 'ext': 'png'}]
        for i, (name, raw, ext, kind) in enumerate(assets):
            lst.append({'type': 'emotion' if kind == 'emotion' else 'x-risu-asset', 'uri': f'__asset:{i}', 'name': name, 'ext': ext})
            extra += _chunk(f'chara-ext-asset_:{i}', base64.b64encode(raw).decode())
        card['data']['assets'] = lst
    v3 = dict(card, spec='chara_card_v3', spec_version='3.0')
    chunks = _chunk('chara', base64.b64encode(json.dumps(card, ensure_ascii=False).encode()).decode()) + _chunk('ccv3', base64.b64encode(json.dumps(v3, ensure_ascii=False).encode()).decode()) + extra
    end = png.rfind(b'IEND') - 4
    return png[:end] + chunks + png[end:]


def bot_assets(b):
    out = []
    for a in b.get('assets') or []:
        raw = _img(a.get('image'))
        if raw: out.append((a['name'], raw, _ext(a['image']), a.get('kind') or 'emotion'))
    return out


def classify_expr(b, text):
    names = prompt.expr_names(b)
    if not names: return ''
    msgs = [{'role': 'system', 'content': 'You label the facial expression of a roleplay character. Answer with exactly one name from the list, nothing else.'},
            {'role': 'user', 'content': f"Character: {b.get('name')}\nReply:\n{text[-1500:]}\n\nNames: {', '.join(names)}\nWhich name fits the character's expression at the end of the reply?"}]
    try:
        cfg = store.config(); body = dict(sampling(cfg), messages=msgs, max_tokens=12, stream=False, temperature=0.1)
        with llm_post('/v1/chat/completions', body, timeout=30) as r:
            return prompt.match_expr(b, json.load(r)['choices'][0]['message']['content'].strip().strip('.').split('\n')[0])
    except Exception as e:
        print('expressão:', e, file=sys.stderr); return ''


# ---------- estado do jogo e dados ----------
def apply_vars(b, st, changes):
    """números = variação (+/-), dentro de min/max; textos = valor novo. Devolve {chave: (antes, depois)}"""
    defs = {v['key']: v for v in b.get('vars') or []}; cur = st.setdefault('vars', {}); done = {}
    for k, v in changes.items():
        if k not in defs: continue
        old = cur.get(k, defs[k].get('default'))
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            try: base = float(old)
            except (TypeError, ValueError): base = 0.0
            new = base + v
            if defs[k].get('min') is not None: new = max(defs[k]['min'], new)
            if defs[k].get('max') is not None: new = min(defs[k]['max'], new)
            new = int(new) if float(new).is_integer() else round(new, 2)
        else: new = str(v)[:80]
        cur[k] = new; done[k] = (old, new)
    return done


DICE_RE = re.compile(r'^/(?:roll\s+|r\s+|rolar\s+)?(\d{0,2})d(\d{1,3})\s*([+-]\s*\d{1,3})?\s*(.*)$', re.I)


def roll_text(text):
    """"/d20", "/2d6+3 atacar o guarda" → "🎲 2d6+3 = 11 (5 + 3 + 3) — atacar o guarda" """
    m = DICE_RE.match(text.strip())
    if not m: return ''
    n, sides = max(1, min(20, int(m.group(1) or 1))), max(2, min(1000, int(m.group(2))))
    mod = int(m.group(3).replace(' ', '')) if m.group(3) else 0
    rolls = [random.randint(1, sides) for _ in range(n)]
    expr = f"{n if n > 1 else ''}d{sides}" + (f"{mod:+d}" if mod else '')
    detail = ' + '.join(map(str, rolls)) + (f" {'+' if mod > 0 else '-'} {abs(mod)}" if mod else '')
    note = m.group(4).strip()
    return f"🎲 {expr} = {sum(rolls) + mod}" + (f" ({detail})" if n > 1 or mod else '') + (f" — {note}" if note else '')


# ---------- inspiração: o modelo completa um campo do criador usando o resto da ficha como contexto ----------
INSP_FIELDS = [('name', 'Nome', 'Name'), ('age', 'Idade', 'Age'), ('gender', 'Gênero', 'Gender'), ('identity', 'Identidade', 'Identity'), ('world', 'Mundo', 'World'),
               ('role', 'Papel na história com o usuário', 'Role in the story with the user'), ('appearance', 'Aparência', 'Appearance'), ('personality', 'Personalidade', 'Personality'),
               ('background', 'Passado', 'Background'), ('interaction', 'Estilo de interação', 'Interaction style'), ('intro', 'Texto introdutório', 'Intro text'),
               ('game', 'Regras especiais', 'Special rules'), ('short', 'Descrição curta', 'Short description'), ('category', 'Categoria', 'Category'), ('tags', 'Tags', 'Tags'),
               ('description', 'Descrição livre', 'Free description'), ('group_of', 'Faz parte do grupo', 'Part of the group'), ('others', 'Outros personagens do grupo', 'Other characters in the group'),
               ('members', 'Personagens do grupo', 'Characters in the group')]
INSP_ASK = {
    'name': ('só um nome próprio para o personagem (nome e, se fizer sentido, sobrenome)', 'only a proper name for the character (first name and, if it fits, a surname)'),
    'age': ('só a idade, um número (adulto)', 'only the age, a number (adult)'),
    'identity': ('quem é: profissão, título, espécie ou posição social, em 1 frase', 'who they are: job, title, species or social position, in 1 sentence'),
    'world': ('onde e quando vive: lugar, época e clima do mundo, em 1–2 frases', 'where and when they live: place, era and mood of the world, in 1–2 sentences'),
    'role': ('que papel tem na história com {{user}} (como se conheceram ou por que estão juntos), em 1 frase, usando {{user}}', 'their role in the story with {{user}} (how they met or why they are together), in 1 sentence, using {{user}}'),
    'appearance': ('aparência física: corpo, rosto, cabelo, olhos, roupas e detalhes marcantes, em 2–3 frases', 'physical appearance: body, face, hair, eyes, clothes and striking details, in 2–3 sentences'),
    'personality': ('personalidade: traços, temperamento, desejos, medos e manias, em 2–3 frases', 'personality: traits, temper, desires, fears and quirks, in 2–3 sentences'),
    'background': ('passado: história de vida e acontecimentos que moldaram quem é hoje, em 3–4 frases', 'background: life story and events that shaped who they are now, in 3–4 sentences'),
    'interaction': ('como trata {{user}}, como fala (tom, vocabulário) e reações típicas, em 1–2 frases', 'how they treat {{user}}, how they talk (tone, vocabulary) and typical reactions, in 1–2 sentences'),
    'intro': ('texto do narrador que abre a cena: onde estão, o que acontece e o clima, em 2–3 frases na 3ª pessoa', "narrator text that opens the scene: where they are, what is happening and the mood, in 2–3 sentences in third person"),
    'greeting': ('a primeira mensagem do personagem para {{user}}: uma ação entre *asteriscos* e uma fala entre aspas, no jeito dele', "the character's first message to {{user}}: an action between *asterisks* and a line in quotes, in their own voice"),
    'game': ('regras especiais da história: uma mecânica de RP que torna a conversa interessante (como o personagem reage às escolhas de {{user}}, segredos, níveis, provas), em 2–4 frases', "special story rules: a roleplay mechanic that makes the chat interesting (how the character reacts to {{user}}'s choices, secrets, levels, tests), in 2–4 sentences"),
    'short': ('uma descrição curta e chamativa para o card, em 1 frase', 'a short, catchy card description, in 1 sentence'),
    'examples': ('3 exemplos curtos de diálogo no formato "{{user}}: …" e "{{char}}: …", mostrando o jeito de falar', '3 short dialogue examples in the format "{{user}}: …" and "{{char}}: …", showing how they talk'),
    'group_name': ('só um nome curto e marcante para este grupo de personagens ou para a história deles (ex.: As irmãs Valcourt, Os Corvos de Aelvaran), sem explicação', 'only a short, striking name for this group of characters or their story (e.g. The Valcourt Sisters, The Ravens of Aelvaran), no explanation'),
    'description': ('uma descrição livre do personagem e da história, como num cartão de personagem: quem é, o que quer e em que situação {{user}} entra, em 1–2 parágrafos', "a free description of the character and the story, like a character card: who they are, what they want and the situation {{user}} walks into, in 1–2 paragraphs"),
    'post': ('uma instrução curta (1 frase, no imperativo) para valer no fim de toda resposta e manter o tom ou um formato fixo da história (ex.: termine sempre com uma linha de status)', "a short instruction (1 sentence, imperative) applied at the end of every reply to keep the tone or a fixed format of the story (e.g. always end with a status line)"),
    'note': ('um lembrete curto (1–2 frases) sobre o jeito do personagem, para o modelo não esquecer em conversas longas', "a short reminder (1–2 sentences) about the character's manner, so the model doesn't forget it in long chats"),
    'system_extra': ('instruções extras de narração para o modelo (ritmo, nível de detalhe, o que evitar), em 2–3 frases no imperativo', 'extra narration instructions for the model (pacing, level of detail, what to avoid), in 2–3 imperative sentences'),
    'img_prompt': ('tags de imagem em INGLÊS no estilo Danbooru/Stable Diffusion para um retrato do personagem, separadas por vírgula (ex.: 1girl, adult woman, long black hair, grey eyes, victorian dress); só tags, sem frases', 'image tags in ENGLISH, Danbooru/Stable Diffusion style, for a portrait of the character, comma separated (e.g.: 1girl, adult woman, long black hair, grey eyes, victorian dress); tags only, no sentences'),
}


def inspire(field, b):
    if field not in INSP_ASK: raise ValueError('campo inválido')
    en = store.en(); i = 1 if en else 0
    known = [f"- {(en_l if en else pt_l)}: {', '.join(b[k]) if isinstance(b.get(k), list) else b.get(k)}" for k, pt_l, en_l in INSP_FIELDS
             if k != field and b.get(k) and str(b.get(k)).strip()]
    gs = [g for g in (b.get('greetings') or []) if str(g).strip()]
    if gs and field != 'greeting': known.append(('- Frase inicial: ' if not en else '- Opening line: ') + gs[0][:300])
    cur = str(b.get(field) or '').strip() if field != 'greeting' else ''
    sysm = ('Você ajuda a criar personagens para roleplay de ficção (adultos, sem limites de tema). Responda só com o conteúdo pedido, sem título, sem rótulo, '
            'sem aspas em volta e sem comentários. Escreva em português do Brasil, a não ser que o pedido diga outra língua. Seja coerente com tudo o que já existe na ficha '
            'e criativo no que falta.') if not en else            ('You help create characters for fiction roleplay (adults, no topic limits). Reply only with the requested content: no title, no label, no surrounding quotes '
            f'and no comments. Write in {prompt.lang_name()} unless the request says otherwise. Stay consistent with everything already in the sheet and be creative with what is missing.')
    ask = INSP_ASK[field][i]
    head = 'Ficha até agora:' if not en else 'Sheet so far:'
    empty = '(vazia: invente um personagem original)' if not en else '(empty: invent an original character)'
    user = head + '\n' + ('\n'.join(known) if known else empty) + '\n\n' + ('Escreva ' if not en else 'Write ') + ask + '.'
    if cur: user += '\n' + ('Versão atual (melhore e complete, mantendo a ideia): ' if not en else 'Current version (improve and complete it, keeping the idea): ') + cur
    cfg = store.config()
    body = dict(sampling(cfg), messages=[{'role': 'system', 'content': sysm}, {'role': 'user', 'content': user}], max_tokens=400, stream=False, temperature=0.95)
    with llm_post('/v1/chat/completions', body) as r:
        out = json.load(r)['choices'][0]['message']['content'].strip()
    out = re.sub(r'^\s*(\*\*)?[^\n:]{1,30}:\s*(\*\*)?\s*(?=\S)', '', out) if field not in ('examples', 'greeting') else out   # tira "Passado:" se o modelo puser rótulo
    if field in ('name', 'age', 'short', 'identity', 'role') and len(out) > 2 and out[0] in '"“' and out[-1] in '"”': out = out[1:-1]
    if field == 'age': out = (re.findall(r'\d+', out) or [''])[0]
    if field in ('name', 'group_name'): out = out.split('\n')[0].strip(' .')
    if field == 'img_prompt':                                  # tags que o gerador conhece (o modelo às vezes escreve 1man / 1woman)
        out = re.sub(r'\b1\s*(man|male)\b', '1boy', re.sub(r'\b1\s*(woman|female)\b', '1girl', out, flags=re.I), flags=re.I)
    return out.strip()


# ---------- ✨ nas listas: variáveis, elenco, histórias, fatos, segredos e catálogo (o modelo responde em JSON) ----------
LIST_ASK = {
    'vars': ('3 a 5 variáveis de jogo que façam sentido para esta história (ex.: Vida, Dinheiro, Dia, Suspeita). JSON: {"items": [{"label": "Nome visível", "key": "chave_sem_espaco", "default": valor inicial, "min": número ou null, "max": número ou null}]}',
             '3 to 5 game variables that fit this story (e.g. Health, Money, Day, Suspicion). JSON: {"items": [{"label": "Visible name", "key": "key_without_spaces", "default": initial value, "min": number or null, "max": number or null}]}'),
    'cast': ('2 a 4 personagens secundários que aparecem na história. JSON: {"items": [{"name": "Nome", "desc": "quem é, em 1 frase"}]}',
             '2 to 4 side characters who appear in the story. JSON: {"items": [{"name": "Name", "desc": "who they are, in 1 sentence"}]}'),
    'lore': ('3 a 5 entradas de mundo (lugares, facções, objetos, pessoas) que o personagem conhece. JSON: {"items": [{"keys": ["palavra-chave", "outra"], "text": "o que o personagem sabe sobre isso, em 1–3 frases"}]}',
             '3 to 5 world entries (places, factions, objects, people) the character knows. JSON: {"items": [{"keys": ["keyword", "another"], "text": "what the character knows about it, in 1–3 sentences"}]}'),
    'facts': ('3 a 5 fatos curtos que o personagem nunca esquece (sobre si, sobre {{user}} ou sobre o mundo). JSON: {"items": ["fato", "fato"]}',
              '3 to 5 short facts the character never forgets (about themselves, {{user}} or the world). JSON: {"items": ["fact", "fact"]}'),
    'secrets': ('3 segredos do personagem, do mais leve (nível 1) ao mais pesado (nível 5). JSON: {"items": [{"text": "o segredo", "level": 1}]}',
                "3 of the character's secrets, from the lightest (level 1) to the heaviest (level 5). JSON: {\"items\": [{\"text\": \"the secret\", \"level\": 1}]}"),
    'catalog': ('a categoria e de 4 a 8 tags que descrevem este personagem, escolhidas SÓ das listas abaixo (copie o texto exato). JSON: {"category": "uma categoria", "tags": ["tag", "tag"]}',
                'the category and 4 to 8 tags that describe this character, picked ONLY from the lists below (copy the exact text). JSON: {"category": "one category", "tags": ["tag", "tag"]}'),
}


def inspire_list(field, b, options=None):
    if field not in LIST_ASK: raise ValueError('campo inválido')
    en = store.en(); i = 1 if en else 0
    known = [f"- {(en_l if en else pt_l)}: {', '.join(map(str, b[k])) if isinstance(b.get(k), list) else b.get(k)}" for k, pt_l, en_l in INSP_FIELDS if b.get(k) and str(b.get(k)).strip()]
    sysm = ('Você ajuda a criar personagens para roleplay de ficção (adultos, sem limites de tema). Responda só com JSON válido, sem comentários. '
            'Escreva os textos em português do Brasil. Seja coerente com a ficha e criativo.') if not en else \
           ('You help create characters for fiction roleplay (adults, no topic limits). Reply only with valid JSON, no comments. '
            f'Write the texts in {prompt.lang_name()}. Stay consistent with the sheet and be creative.')
    user = ('Ficha:\n' if not en else 'Sheet:\n') + ('\n'.join(known) or '-') + '\n\n' + ('Crie ' if not en else 'Create ') + LIST_ASK[field][i]
    if field == 'catalog' and options:
        user += ('\n\nCategorias: ' if not en else '\n\nCategories: ') + ', '.join(map(str, options.get('cats') or [])) + \
                '\nTags: ' + ', '.join(map(str, options.get('tags') or []))
    have = b.get(field) if isinstance(b.get(field), list) else []
    if have and field != 'catalog':
        user += ('\nJá existem (não repita): ' if not en else '\nAlready there (do not repeat): ') + json.dumps(have, ensure_ascii=False)[:1500]
    out = complete([{'role': 'system', 'content': sysm}, {'role': 'user', 'content': user}], 900, 0.5 if field == 'catalog' else 0.9)
    j = json.loads(re.search(r'\{[\s\S]*\}', out).group(0))
    if field == 'catalog':
        cats = [str(x) for x in (options or {}).get('cats') or []]; tags = [str(x) for x in (options or {}).get('tags') or []]
        low = {x.lower(): x for x in tags}
        cat = next((c for c in cats if c.lower() == str(j.get('category', '')).strip().lower()), '')
        return {'category': cat, 'tags': [low[t.strip().lower()] for t in j.get('tags') or [] if isinstance(t, str) and t.strip().lower() in low][:8]}
    return {'items': [x for x in j.get('items') or [] if x][:8]}


# ---------- bots de exemplo: na primeira vez, no idioma da interface ----------
def from_png_card(t):
    """personagem a partir dos blocos de texto de um cartão PNG, com as imagens embutidas (chara-ext-asset_, padrão V3)"""
    card = json.loads(base64.b64decode(t.get('ccv3') or t['chara']).decode('utf-8'))
    def res(uri, ext):
        if uri.startswith('__asset:'):
            n = uri.split(':', 1)[1]; v = t.get('chara-ext-asset_:' + n) or t.get('chara-ext-asset_' + n)
            return base64.b64decode(v) if v else None
        if uri.startswith('data:') and ',' in uri: return base64.b64decode(uri.split(',', 1)[1])
        return None
    return from_card(card, res)


def import_examples(lang):
    cfg = store.config()
    if cfg.get('examples_done') or store.bots(): return
    store.set_config({'examples_done': True})
    ex = os.path.join(R, 'exemplos', 'pt' if (lang or store.lang()) == 'pt' else 'en')
    for f in sorted(os.listdir(ex)) if os.path.isdir(ex) else []:
        if f.startswith('grupo'): continue                 # grupos e imagens deles: default_group
        try:
            raw = open(os.path.join(ex, f), 'rb').read()
            if f.endswith('.png'):
                b = from_png_card(png_text_chunks(raw)); b['image'] = save_image(raw, '.png')
            else: b = from_card(json.loads(raw))
            store.save_bot(dict(b, default=True))
        except Exception as e: print('exemplo', f, e, file=sys.stderr)
    default_group(lang)


def default_group(lang=None):
    """grupos padrão (exemplos/<língua>/grupo*.json): cópias de personagens padrão, cada um com o papel que tem no grupo,
    e a imagem do grupo. Cada grupo uma vez só (config 'default_groups'); quem já tinha os exemplos ganha os novos na abertura"""
    cfg = store.config(); done = list(cfg.get('default_groups') or [])
    if cfg.get('default_group_done') and 'grupo.json' not in done: done.append('grupo.json')   # 1.3.0: só havia o grupo da Vex e da Marie
    ex = os.path.join(R, 'exemplos', 'pt' if (lang or store.lang()) == 'pt' else 'en')
    for gf in sorted(f for f in os.listdir(ex) if f.startswith('grupo') and f.endswith('.json')) if os.path.isdir(ex) else []:
        if gf in done: continue
        done.append(gf); store.set_config({'default_groups': done})
        try:
            g = json.load(open(os.path.join(ex, gf), encoding='utf-8')); mem = []
            for f in g['files']:
                raw = open(os.path.join(ex, f), 'rb').read()
                m = from_png_card(png_text_chunks(raw)); m['image'] = save_image(raw, '.png')
                m.update(g['members'].get(m['name']) or {}); mem.append(dict(m, mid=''))
            img = mem[0]['image']
            if g.get('image'):
                img = save_image(open(os.path.join(ex, g['image']), 'rb').read(), os.path.splitext(g['image'])[1].lower())
            store.save_bot(dict(g['group'], members=mem, image=img, default=True))
        except Exception as e: print('grupo padrão', gf, e, file=sys.stderr)


def default_names():
    """{nome: textos} dos personagens e grupos padrão, nas duas línguas (para marcar os que vieram antes da marca 'default':
    precisa do mesmo nome E da mesma descrição curta, abertura ou personalidade, para não pegar um cartão do usuário com o mesmo nome)"""
    out = {}
    def add(b): out.setdefault(store._key(b.get('name')), set()).update(x for x in (b.get('short'), b.get('intro'), b.get('personality')) if x)
    for lg in ('pt', 'en'):
        for b in default_sources(lg).values(): add(b)
    return out


# os personagens padrão seguem a língua da interface: pt → exemplos/pt, as outras → exemplos/en (só os que não foram editados)
KEEP_ON_RELANG = {'id', 'created', 'updated', 'mid', 'image', 'assets', 'members', 'profiles', 'fav', 'folders', 'default', 'facts', 'card_extensions', 'img_style', 'img_prompt',
                  'tags', 'category', 'modules', 'img_scene', 'img_gframe'}            # tags/categoria aparecem traduzidas na tela; módulos são escolha do usuário
# campos de texto que a troca de língua reescreve: o padrão só troca de língua se TODOS estiverem iguais ao original (não editado)
RELANG_CHECK = ('short', 'intro', 'personality', 'greetings', 'world', 'role', 'game', 'appearance', 'background', 'examples', 'identity', 'interaction',
                'description', 'secrets', 'lore', 'vars', 'cast', 'style', 'post', 'note', 'system_extra', 'age', 'gender')


def _unedited(o, b):
    same = lambda x, y: json.dumps(x if x not in (None, '') else '', sort_keys=True, ensure_ascii=False) == json.dumps(y if y not in (None, '') else '', sort_keys=True, ensure_ascii=False)
    if not all(same(o.get(k), b.get(k)) for k in RELANG_CHECK): return False
    om, bm = o.get('members') or [], b.get('members') or []
    return len(om) == len(bm) and all(_unedited(x, y) for x, y in zip(om, bm))


def default_sources(lg):
    """{arquivo: cartão} dos padrão numa língua; os grupos já com os membros"""
    ex = os.path.join(R, 'exemplos', lg); out = {}
    files = sorted(os.listdir(ex)) if os.path.isdir(ex) else []
    for f in files:
        if f.endswith('.png') and not f.startswith('grupo'): out[f] = from_png_card(png_text_chunks(open(os.path.join(ex, f), 'rb').read()))
    for f in files:
        if f.startswith('grupo') and f.endswith('.json'):
            g = json.load(open(os.path.join(ex, f), encoding='utf-8'))
            out[f] = dict(g['group'], members=[dict(out[mf], **(g['members'].get(out[mf]['name']) or {})) for mf in g['files']])
    return out


def _relang(b, src):
    s = store.clean_member(src) if 'mid' in b and 'members' not in b else store.clean_bot(src); n = dict(b)
    n.update({k: v for k, v in s.items() if k not in KEEP_ON_RELANG})
    sa = s.get('assets') or []                                     # expressões: mesma ordem, nome na outra língua, mesma imagem
    n['assets'] = [dict(a, name=sa[i]['name']) if i < len(sa) else a for i, a in enumerate(b.get('assets') or [])]
    if b.get('members'): n['members'] = [_relang(m, s['members'][i]) if i < len(s['members']) else m for i, m in enumerate(b['members'])]
    return n


def sync_defaults(lang=None, boot=False):
    to = 'pt' if (lang or store.lang()) == 'pt' else 'en'; frm = 'en' if to == 'pt' else 'pt'
    if boot and store.config().get('defaults_lang') == to: return 0    # na abertura, só se a língua mudou desde a última vez
    src = {to: default_sources(to), frm: default_sources(frm)}; n = 0
    for b in store.bots():
        if not b.get('default'): continue
        for f, old in src[frm].items():
            if store._key(old['name']) != store._key(b['name']) or f not in src[to]: continue
            o = store.clean_bot(old)
            if _unedited(o, b):                                    # igual ao original em tudo o que a troca reescreve: não foi editado
                store.put_bot(_relang(b, src[to][f])); n += 1
            break
    store.set_config({'defaults_lang': to})
    return n


def reset(what):
    if what == 'profiles': store.reset_profiles()
    elif what == 'bots': store.reset_bots(False)
    elif what == 'bots_all': store.reset_bots(True)
    elif what in ('all', 'all_defaults'):
        store.reset_all(what == 'all')
        if what == 'all_defaults': import_examples(store.lang())   # os padrão voltam já
    else: raise ValueError('não existe')
    PENDING_CARDS.clear(); return {'ok': True}


# ---------- mensagens de erro em inglês (a interface traduz o resto) ----------
ERR_EN = sorted([('O modelo precisa de nome', 'The template needs a name'), ('modelo grande demais', 'template too large'), ('só para grupos', 'groups only'), ('mensagem não existe', 'message not found'), ('O modelo não escreveu nada. Tente de novo.', 'The model wrote nothing. Try again.'), ('A pasta precisa de nome', 'The folder needs a name'), ('A pasta precisa de pelo menos uma tag', 'The folder needs at least one tag'), ('pasta não existe', 'folder not found'), ('conversa não existe', 'chat not found'), ('não encontrado', 'not found'), ('não existe', 'does not exist'), ('o personagem precisa de um rosto PNG', 'the character needs a PNG portrait'),
          ('o modelo demorou demais para carregar', 'the model took too long to load'), ('O modelo está desligado', 'The model is off'), ('serviço desligado: ', 'service is off: '),
          ('o modelo fechou ao carregar (veja logs/llm.log; pouca memória de vídeo? tente um modelo menor)', 'the model crashed while loading (see logs/llm.log; not enough VRAM? try a smaller model)'),
          ('ComfyUI não configurado (menu do modelo → Imagens)', 'ComfyUI is not set up (model menu → Images)'), ('falta o llama.cpp (configure ou baixe na tela inicial)', 'llama.cpp is missing (set it up or download it on the start screen)'),
          ('já existe outro modelo usando a porta', 'another model is already using port'), ('; feche-o antes', '; close it first'), ('modelo não encontrado: ', 'model not found: '),
          ('não achei o llama.cpp para este sistema', 'could not find llama.cpp for this system'), ('nenhum modelo de imagem na pasta checkpoints do ComfyUI (menu do modelo → Imagens)', 'no image model in ComfyUI checkpoints (model menu → Images)'),
          ('o ComfyUI demorou demais para abrir', 'ComfyUI took too long to start'), ('o ComfyUI demorou demais', 'ComfyUI took too long'), ('o ComfyUI fechou ao abrir (veja logs/comfy.log)', 'ComfyUI crashed on start (see logs/comfy.log)'),
          ('o ComfyUI terminou sem imagem', 'ComfyUI finished without an image'), ('o pacote não tem llama-server', 'the package has no llama-server'), ('arquivo não encontrado', 'file not found'),
          ('Personagem não existe', 'Character not found'), ('escolha antes a pasta do ComfyUI', 'choose the ComfyUI folder first'), ('essa pasta não tem o main.py do ComfyUI', "this folder doesn't have ComfyUI's main.py"),
          ('id inválido', 'invalid id'), ('O perfil principal não pode ser apagado: passe a estrela para outro antes', 'The main profile cannot be deleted: give the star to another one first'), ('Perfil não existe', 'Profile not found'), ('Precisa ficar pelo menos um perfil', 'At least one profile must remain'), ('O personagem desta conversa está na lixeira: restaure ele primeiro', "This chat's character is in the trash: restore it first"), ('O personagem precisa de nome', 'The character needs a name'), ('o ComfyUI só enxerga imagens na pasta models/checkpoints dele: escolha "Mover"', 'ComfyUI only sees images in its models/checkpoints folder: choose "Move"'),
          ('o modelo precisa ser um arquivo .gguf', 'the model must be a .gguf file'), ('tipo inválido', 'invalid type'), ('campo inválido', 'invalid field'), ('escolha pelo menos 2 personagens', 'pick at least 2 characters'),
          ('a pasta tem mudanças locais no código (pasta de desenvolvimento?); atualize com git', 'the folder has local code changes (development copy?); update with git'),
          ('git pull falhou: ', 'git pull failed: '),
          ('Formato não reconhecido: o arquivo não é um personagem (cartão .png, .json V2/V3 ou .charx) nem um histórico de conversas (RisuAI ou SillyTavern).', 'Unrecognized format: the file is neither a character (.png card, V2/V3 .json or .charx) nor a chat history (RisuAI or SillyTavern).'),
          ('Essa imagem não tem ficha de personagem dentro (não é um cartão).', 'This image has no character sheet inside (it is not a card).'), ('Importação expirou; escolha o arquivo de novo.', 'Import expired; choose the file again.'), ('o pacote baixado não parece ser o Oniria', "the downloaded package doesn't look like Oniria"),
          ('nenhum programa de imagens configurado (menu do modelo → Imagens); dá para enviar uma imagem pronta', 'no image program set up (model menu → Images); you can upload a ready-made image instead')], key=lambda x: -len(x[0]))   # as mais longas primeiro


def tr(msg):
    if not store.en() or not isinstance(msg, str): return msg
    for pt, en in ERR_EN: msg = msg.replace(pt, en)
    return msg


# ---------- HTTP ----------
class H(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def send_download(self, data, ctype, name):
        """download com o nome do personagem (nome com acento ou outro alfabeto vai em filename*, UTF-8)"""
        safe = re.sub(r'[^A-Za-z0-9._-]+', '_', name).strip('_') or 'oniria'
        self.send_response(200); self.send_header('Content-Type', ctype)
        self.send_header('Content-Disposition', f"attachment; filename=\"{safe}\"; filename*=UTF-8''{urllib.parse.quote(name, safe='')}")
        self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)

    def log_message(self, *a): pass

    def send_json(self, obj, code=200):
        if isinstance(obj, dict) and obj.get('error'): obj = dict(obj, error=tr(obj['error']))
        data = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code); self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)

    def send_file(self, path, ctype=None, extra=None):
        try:
            with open(path, 'rb') as f: data = f.read()
        except OSError:
            return self.send_json({'error': 'não encontrado'}, 404)
        self.send_response(200); self.send_header('Content-Type', ctype or MIME.get(os.path.splitext(path)[1], 'application/octet-stream'))
        for k, v in (extra or {}).items(): self.send_header(k, v)
        self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(n) if n else b''
        return raw

    def jbody(self):
        raw = self.body()
        return json.loads(raw or b'{}')

    def foreign(self, write=False):
        """pedido de fora da própria página: Host que não é este servidor (DNS rebinding) ou, em POST/DELETE, Origin de outro site
        (um site aberto em outra aba poderia mudar a config e escolher o programa que roda). Recusa com 403"""
        ok = {f'127.0.0.1:{PORT}', f'localhost:{PORT}'}
        o = self.headers.get('Origin')
        bad = (self.headers.get('Host') or '') not in ok or (write and o is not None and o.split('://', 1)[-1] not in ok)
        if bad: self.close_connection = True                     # o corpo do pedido não é lido: a conexão não serve para o próximo
        return bad

    def do_GET(self):
        u = urlparse(self.path); p = u.path; q = parse_qs(u.query)
        if self.foreign(): return self.send_json({'error': 'origem não permitida'}, 403)
        try:
            NC = {'Cache-Control': 'no-cache'}                   # página e scripts sempre conferidos: depois de atualizar, nada velho fica no navegador
            if p == '/' or p == '/index.html': return self.send_file(os.path.join(WEB, 'index.html'), extra=NC)
            if p.startswith('/web/'):
                f = os.path.normpath(os.path.join(WEB, p[5:]))
                return self.send_file(f, extra=NC) if f.startswith(WEB) else self.send_json({'error': 'não'}, 403)
            if p.startswith('/sample/'):
                return self.send_file(os.path.join(SAMPLES, os.path.basename(urllib.parse.unquote(p[8:]))))
            if p.startswith('/img/'):
                name = os.path.basename(p[5:]); return self.send_file(os.path.join(store.D, 'images', name))
            if p == '/api/loading': return self.send_json(loading_info())
            if p == '/api/version': return self.send_json({'version': updater.current()})
            if p == '/api/update':
                try: return self.send_json(updater.check())
                except Exception as e: return self.send_json({'current': updater.current(), 'newer': False, 'offline': str(e)})
            if p == '/api/setup': return self.send_json(setup_info())
            if p == '/api/models':
                cfg = store.config(); lg = store.lang(); ms = model_list(); ck = engine.comfy_ckpts()
                for x in ms:
                    x['info'] = modelinfo.info(x['name'], x['kind'], lg)
                    try: x['gb'] = round(os.path.getsize(x['path']) / 1e9, 1)
                    except OSError: x['gb'] = 0
                return self.send_json({'models': ms, 'dir': engine.models_dir(), 'comfy_dir': cfg.get('comfy_dir', ''),
                                       'img_backend': cfg.get('img_backend', ''), 'nsfw': bool(cfg.get('img_nsfw')),
                                       'ckpts': ck, 'ckpt': cfg.get('comfy_ckpt', ''), 'ckpt_info': {c: modelinfo.info(c, 'img', lg) for c in ck},
                                       'samples': {c: s_ for c in ck for s_ in [sample_of(c)] if s_}})
            if p == '/api/files': return self.send_json(engine.list_dir(q.get('dir', [''])[0], [x for x in q.get('ext', [''])[0].split(',') if x]))
            if p == '/api/status':
                cfg = store.config()
                return self.send_json({'llm': llm_ok(cfg['llm_url']), 'emb': llm_ok(cfg['emb_url']), 'comfy': comfy_ok() if cfg.get('img_backend') == 'comfy' else False, 'img_backend': cfg.get('img_backend') or '', 'model': os.path.basename(cfg['model'] or ''),
                                       'loading': LOAD['phase'] == 'loading', 'has_comfy': bool(cfg.get('img_backend')), 'nsfw': nsfw_on()})
            if p == '/api/config': return self.send_json(store.config())
            if p == '/api/user': return self.send_json(store.user())
            if p == '/api/profiles': return self.send_json(store.profiles())
            if p == '/api/bots':
                import_examples(q.get('lang', [''])[0]); st = {}
                pid = store.active()                               # só os personagens e as conversas do perfil atual
                for c in store.chats(None, pid):                   # nº de conversas e a última, para o card
                    n, last = st.get(c['bot'], (0, 0)); st[c['bot']] = (n + 1, max(last, c['updated']))
                return self.send_json([dict(b, stats={'chats': st[b['id']][0], 'last': st[b['id']][1]}) if b['id'] in st else b
                                       for b in store.bots() if pid in (b.get('profiles') or [])])
            if p == '/api/trash': return self.send_json(store.trash_of(store.active()))
            if p == '/api/folders': return self.send_json(store.folders())
            if p == '/api/templates': return self.send_json(store.templates())
            if p.startswith('/api/bots/') and p.endswith('/card.json'):
                b = store.bot(p.split('/')[3])
                if not b: return self.send_json({'error': 'não existe'}, 404)
                return self.send_download(json.dumps(to_card(b), ensure_ascii=False, indent=1).encode(), 'application/json', b['name'] + '.json')
            m = re.fullmatch(r'/api/bots/([a-z0-9_-]+)/(card\.charx|cards\.zip)', p)
            if m:
                b = store.bot(m.group(1))
                if not b: return self.send_json({'error': 'não existe'}, 404)
                if m.group(2) == 'cards.zip':
                    if not b.get('members'): return self.send_json({'error': 'só para grupos'}, 400)
                    return self.send_download(group_zip(b), 'application/zip', b['name'] + '.zip')
                return self.send_download(charx_bytes(b), 'application/zip', b['name'] + '.charx')
            if p.startswith('/api/bots/') and p.endswith('/card.png'):
                b = store.bot(p.split('/')[3])
                if not b or not b.get('image', '').endswith('.png'): return self.send_json({'error': 'o personagem precisa de um rosto PNG'}, 400)
                with open(os.path.join(store.D, 'images', b['image']), 'rb') as f: png = f.read()
                return self.send_download(png_with_card(png, to_card(b), bot_assets(b)), 'image/png', b['name'] + '.png')
            if p.startswith('/api/bots/'):
                b = store.bot(p.split('/')[3]); return self.send_json(b) if b else self.send_json({'error': 'não existe'}, 404)
            if p == '/api/chats':
                return self.send_json(store.chats(q.get('bot', [None])[0], store.active()))
            m = re.fullmatch(r'/api/chats/([a-z0-9_-]+)/(context|prompt)', p)
            if m:
                c = store.chat(m.group(1))
                if not c: return self.send_json({'error': 'não existe'}, 404)
                return self.send_json(ctx_report(c) if m.group(2) == 'context' else prompt_view(c))
            if p == '/api/search': return self.send_json(search_chats(q.get('q', [''])[0]))
            if p.startswith('/api/chats/'):
                c = store.chat(p.split('/')[3]); return self.send_json(c) if c else self.send_json({'error': 'não existe'}, 404)
            return self.send_json({'error': 'não encontrado'}, 404)
        except ValueError as e:
            return self.send_json({'error': str(e)}, 400)

    def do_DELETE(self):
        p = urlparse(self.path).path
        if self.foreign(True): return self.send_json({'error': 'origem não permitida'}, 403)
        try:
            if p.startswith('/api/bots/'): return self.send_json(store.trash_bot(p.split('/')[3]))          # apagar = mandar para a lixeira
            if p.startswith('/api/chats/'): return self.send_json(store.trash_chat(p.split('/')[3]))
            if p.startswith('/api/templates/'): return self.send_json(store.delete_template(p.split('/')[3]))
            if p.startswith('/api/folders/'): return self.send_json(store.trash_folder(p.split('/')[3]))
            if p == '/api/trash': return self.send_json({'gone': store.purge(None, store.active())})           # esvaziar a lixeira deste perfil
            if p.startswith('/api/trash/'): return self.send_json({'gone': store.purge(p.split('/')[3], store.active())})
            if p.startswith('/api/profiles/'): return self.send_json(store.delete_profile(p.split('/')[3]))
        except ValueError as e:
            return self.send_json({'error': str(e)}, 400)
        return self.send_json({'error': 'não encontrado'}, 404)

    def do_POST(self):
        p = urlparse(self.path).path
        if self.foreign(True): return self.send_json({'error': 'origem não permitida'}, 403)
        try:
            if p == '/api/config':
                d = self.jbody(); old = store.lang(); out = store.set_config(d)
                if d.get('lang') and d['lang'] != old:
                    try: sync_defaults(d['lang'])
                    except Exception as e: print('língua dos padrão:', e, file=sys.stderr)
                return self.send_json(out)
            if p == '/api/model':                                # troca o modelo (a página mostra a tela de loading)
                d = self.jbody(); name = d.get('model')
                if d.get('kind') == 'emb':
                    store.set_config({'emb_model': name}); threading.Thread(target=engine.start_emb, daemon=True).start(); return self.send_json(store.config())
                engine.LOAD.update(t0=time.time(), error='', phase='loading')    # já conta como carregando enquanto o anterior desliga (senão a página oferece "Ligar o modelo")
                store.set_config({'model': name}); threading.Thread(target=lambda: engine._safe(engine.start_llm), daemon=True).start(); time.sleep(0.3)
                return self.send_json(store.config())
            if p == '/api/use':                                  # escolha pelo '+'
                d = self.jbody(); res = engine.use_file(d['kind'], d['path'], bool(d.get('move')))
                if d['kind'] == 'comfy_dir': store.set_config({'img_backend': 'comfy'})
                if d['kind'] == 'model': engine.LOAD.update(t0=time.time(), error='', phase='loading'); threading.Thread(target=lambda: engine._safe(engine.start_llm), daemon=True).start()
                if d['kind'] == 'emb': threading.Thread(target=engine.start_emb, daemon=True).start()
                return self.send_json(res)
            if p == '/api/inspire':
                d = self.jbody(); f = d.get('field', '')
                if f in LIST_ASK: return self.send_json(inspire_list(f, d.get('bot') or {}, d.get('options')))
                return self.send_json({'text': inspire(f, d.get('bot') or {})})
            if p == '/api/ckpt': store.set_config({'comfy_ckpt': self.jbody().get('name', '')}); return self.send_json({'ok': True})
            if p == '/api/imgbackend':
                d = self.jbody(); patch = {'img_backend': 'comfy' if d.get('backend') == 'comfy' else ''}
                return self.send_json(store.set_config(patch))
            if p == '/api/download':
                d = self.jbody()
                if d.get('what') == 'llama': engine.download_llama()
                else: engine.download_model(d['id'])
                return self.send_json({'ok': True})
            if p == '/api/start': threading.Thread(target=engine.boot, daemon=True).start(); return self.send_json({'ok': True})
            if p == '/api/update':                               # aplica a atualização e reinicia o servidor (mesmo processo)
                res = updater.apply()
                if res.get('nothing'): return self.send_json(res)
                engine.stop_all(); self.send_json(res)
                def _restart():
                    time.sleep(0.5); os.execv(sys.executable, [sys.executable, os.path.join(R, 'server.py')])
                threading.Thread(target=_restart, daemon=True).start(); return
            if p == '/api/shutdown':                               # botão ⏻: desliga modelo, memória e o próprio servidor
                engine.stop_all(); self.send_json({'ok': True})   # desliga antes de responder: quem chamou pode fechar em seguida
                threading.Timer(0.3, lambda: os._exit(0)).start(); return
            if p == '/api/user': return self.send_json(store.set_user(self.jbody()))
            if p == '/api/profiles': d = self.jbody(); return self.send_json(store.new_profile(d, d.get('inherit') or []))
            if re.fullmatch(r'/api/profiles/[a-z0-9_-]+/use', p): return self.send_json(store.use_profile(p.split('/')[3]))
            if re.fullmatch(r'/api/profiles/[a-z0-9_-]+/main', p): return self.send_json(store.set_main(p.split('/')[3]))
            if re.fullmatch(r'/api/bots/[a-z0-9_-]+/independent', p): return self.send_json(store.make_independent(p.split('/')[3]))
            if re.fullmatch(r'/api/trash/[a-z0-9_-]+/restore', p): return self.send_json(store.restore(p.split('/')[3]))
            if p == '/api/reset': return self.send_json(reset(str(self.jbody().get('what') or '')))
            if p == '/api/open-data': return self.send_json(open_folder(store.D))
            if p == '/api/bots': return self.send_json(store.save_bot(self.jbody()))
            if re.fullmatch(r'/api/bots/[a-z0-9_-]+', p): return self.send_json(store.save_bot(self.jbody(), p.split('/')[3]))
            if p == '/api/groups': return self.send_json(group_from(self.jbody().get('bots') or []))
            if p == '/api/folders': return self.send_json(store.save_folder(self.jbody()))
            if p == '/api/templates': return self.send_json(store.save_template(self.jbody()))
            m = re.fullmatch(r'/api/bots/([a-z0-9_-]+)/meta', p)
            if m: return self.send_json(store.set_meta(m.group(1), self.jbody()))
            m = re.fullmatch(r'/api/bots/([a-z0-9_-]+)/members/([a-z0-9]+)/copy', p)
            if m:
                g = store.bot(m.group(1))
                if not g: return self.send_json({'error': 'Personagem não existe'}, 404)
                return self.send_json(member_out(g, m.group(2)))
            if p == '/api/import':
                raw = self.body(); fname = urllib.parse.unquote(self.headers.get('X-Filename') or '')
                bad = 'Formato não reconhecido: o arquivo não é um personagem (cartão .png, .json V2/V3 ou .charx) nem um histórico de conversas (RisuAI ou SillyTavern).'
                try:
                    b = None
                    if raw[:8] == b'\x89PNG\r\n\x1a\n':
                        t = png_text_chunks(raw)
                        if not (t.get('ccv3') or t.get('chara')): return self.send_json({'error': 'Essa imagem não tem ficha de personagem dentro (não é um cartão).'}, 400)
                        b = from_png_card(t); b['image'] = save_image(raw, '.png')
                    elif b'PK\x03\x04' in raw[:4] or (raw[:2] == b'\xff\xd8' and b'PK\x03\x04' in raw):   # .charx (às vezes dentro de um JPEG, como no RisuAI Realm)
                        raw = raw[raw.find(b'PK\x03\x04'):]
                        card, img = card_from_charx(raw); z = card.pop('_zip')
                        def res(uri, ext, z=z):
                            if uri.startswith(('embeded://', 'embedded://')):
                                p = uri.split('://', 1)[1]; names = set(z.namelist())
                                for cand in (p, p + '.' + ext):
                                    if cand in names: return z.read(cand)
                            if uri.startswith('data:') and ',' in uri: return base64.b64decode(uri.split(',', 1)[1])
                            return None
                        b = from_card(card, res)
                        if img and not b.get('image'): b['image'] = save_image(img[1])   # cartão sem lista de assets: 1ª imagem do zip
                    else:
                        chats = parse_chats(raw, fname)
                        if chats is not None:                      # histórico: a página pergunta em qual personagem colocar
                            key = store.new_id('h'); PENDING[key] = chats
                            return self.send_json({'chats': len(chats), 'msgs': sum(len(c['msgs']) for c in chats), 'key': key, 'name': chat_owner_name(fname, chats)})
                        try: b = from_card(json.loads(raw))
                        except ValueError: return self.send_json({'error': bad}, 400)
                except NotOniria: return self.send_json({'error': bad}, 400)
                pid = store.active(); nk = store._key(b.get('name'))
                dup = next((x for x in store.bots() if pid in (x.get('profiles') or []) and store._key(x.get('name')) == nk), None)
                if dup:                                    # já tem um com esse nome: a página pergunta antes de salvar
                    key = store.new_id('c'); PENDING_CARDS[key] = b
                    return self.send_json({'dup': {'id': dup['id'], 'name': dup['name']}, 'key': key})
                warn = b.pop('_warn', []); saved = store.save_bot(b)
                return self.send_json(dict(saved, warnings=warn))
            if p == '/api/import/confirm':                       # resposta ao aviso de duplicado: salvar mesmo assim ou descartar
                d = self.jbody(); b = PENDING_CARDS.pop(d.get('key', ''), None)
                if b is None: return self.send_json({'error': 'Importação expirou; escolha o arquivo de novo.'}, 400)
                if not d.get('keep'):
                    mem = [m for m in b.get('members') or [] if isinstance(m, dict)]                 # grupo .charx: rostos e expressões dos membros também
                    for img in [b.get('image')] + [a.get('image') for a in b.get('assets') or []] + [m.get('image') for m in mem] + [a.get('image') for m in mem for a in m.get('assets') or []]:
                        if img and re.fullmatch(r'i[a-z0-9]+\.[a-z]+', img):
                            try: os.remove(os.path.join(store.D, 'images', img))
                            except OSError: pass
                    return self.send_json({'ok': True})
                warn = b.pop('_warn', []); saved = store.save_bot(b)
                return self.send_json(dict(saved, warnings=warn))
            if p == '/api/import/chats':                         # coloca o histórico lido num personagem (existente ou novo, só com o nome)
                d = self.jbody(); chats = PENDING.pop(d.get('key', ''), None)
                if chats is None: return self.send_json({'error': 'Importação expirou; escolha o arquivo de novo.'}, 400)
                bid = d.get('bot') or store.save_bot(dict(store.blank_bot(), name=str(d.get('name') or 'Personagem')[:80]))['id']
                ids = []
                for c in chats:
                    ch = store.new_chat(bid); ch['msgs'] = [m for m in ch['msgs'] if m['role'] == 'intro'] + c['msgs']; ch['title'] = c['title']
                    store.save_chat(ch); ids.append(ch['id'])
                return self.send_json({'bot': bid, 'chats': ids})
            if p == '/api/upload':
                return self.send_json({'image': save_image(self.body())})
            if p == '/api/expressions':
                d = self.jbody(); return self.send_json({'assets': expression_set(d.get('style', 'anime'), d.get('prompt', ''))})
            if p == '/api/portrait':
                d = self.jbody(); return self.send_json({'image': make_portrait(d.get('style', 'anime'), d.get('prompt', ''), d.get('frame') or 'rosto',
                                                                                 d.get('nsfw'), d.get('ckpt') or None, d.get('regions'))})
            if p == '/api/chats':
                d = self.jbody(); g = d.get('greeting')
                return self.send_json(store.new_chat(d['bot'], d.get('persona'), g if isinstance(g, int) else None))
            m = re.fullmatch(r'/api/chats/([a-z0-9_-]+)/(send|regen|continue|edit|cut|persona|facts|note|diary|write|branch|state|scene)', p)
            if m: return self.chat_action(m.group(1), m.group(2))
        except (ValueError, KeyError) as e:
            return self.send_json({'error': str(e)}, 400)
        except urllib.error.URLError as e:
            return self.send_json({'error': 'serviço desligado: ' + str(e.reason)}, 503)
        except Exception as e:
            return self.send_json({'error': str(e)}, 500)
        return self.send_json({'error': 'não encontrado'}, 404)

    def chat_action(self, cid, act):
        c = store.chat(cid)
        if not c: return self.send_json({'error': 'conversa não existe'}, 404)
        b = chat_bot(c); d = self.jbody()
        if not b: return self.send_json({'error': 'Personagem não existe'}, 404)
        if act == 'scene': return self.send_json(scene_image(c, b, d))
        if act == 'edit':
            i = int(d['i']); c['msgs'][i]['text'] = str(d['text']); return self.send_json(store.save_chat(c))
        if act == 'cut':                                          # apaga dali para baixo
            m = store.mem(cid); truncate(c, m, max(0, min(len(c['msgs']), int(d['i'])))); store.save_mem(cid, m)
            return self.send_json(store.save_chat(c))
        if act == 'persona':                                     # "Você" só desta conversa (o padrão fica em /api/user)
            keys = ('name', 'gender', 'age', 'relation', 'appearance', 'about', 'image', 'img_prompt')
            c['persona'].update({k: str(v)[:2000] for k, v in d.items() if k in keys}); return self.send_json(store.save_chat(c))
        if act == 'facts':
            c['facts'] = [str(x)[:500] for x in d.get('facts', []) if str(x).strip()][:40]; return self.send_json(store.save_chat(c))
        if act == 'note':                                        # nota só desta conversa: entra perto da resposta, em todo turno
            c['note'] = str(d.get('note') or '').strip()[:2000]; return self.send_json(store.save_chat(c))
        if act == 'write':                                       # "escrever por mim": texto para a caixa, sem enviar
            try: return self.send_json(write_for_user(c, b, str(d.get('hint') or '')[:500]))
            except urllib.error.URLError: return self.send_json({'error': tr('O modelo está desligado.')}, 503)
        if act == 'branch': return self.send_json(branch_chat(c, int(d.get('i', -1))))
        if act == 'diary':                                       # diário do personagem: escrever entrada nova ou apagar uma
            c.setdefault('diary', [])
            if d.get('delete'):
                c['diary'] = [x for x in c['diary'] if x['id'] != d['delete']]; return self.send_json(store.save_chat(c))
            who = str(d.get('who') or '')[:80] or None
            try: text = complete(prompt.diary_messages(b, c, who), 900, temperature=0.8).strip()
            except urllib.error.URLError: return self.send_json({'error': tr('O modelo está desligado.')}, 503)
            text, *_ = prompt.parse_reply(text, b)
            if not text: return self.send_json({'error': tr('O modelo não escreveu nada. Tente de novo.')}, 502)
            name = who if who and any(m['name'] == who for m in b.get('_members') or []) else ((b.get('_members') or [{}])[0].get('name') or b['name'])
            c['diary'].append({'id': store.new_id('d'), 'at': int(time.time()), 'n': len(c['msgs']), 'who': name, 'text': text[:8000]})
            return self.send_json(store.save_chat(c))
        if act == 'state':
            st = c.setdefault('state', {})
            if 'affinity' in d: st['affinity'] = max(-100, min(100, int(d['affinity'])))
            if 'unlocked' in d: st['unlocked'] = max(0, min(5, int(d['unlocked'])))
            return self.send_json(store.save_chat(c))
        if act == 'send':
            text = str(d.get('text', '')).strip()
            r = roll_text(text)
            if r: text = r                                        # /d20, /2d6+3 … vira a rolagem de verdade
            if text: c['msgs'].append({'role': 'user', 'text': text, **({'roll': True} if r else {})})
        elif act == 'regen':
            if c['msgs'] and c['msgs'][-1]['role'] == 'bot':
                last = c['msgs'].pop(); c.setdefault('alts', []).append(last['text']); undo_effects(c.setdefault('state', {}), [last])
        focus = str(d.get('focus') or '')[:60] if b.get('_members') else ''
        return self.stream_reply(c, b, cont=(act == 'continue'), focus=focus)

    def stream_reply(self, c, b, cont=False, focus=''):
        cfg, recalled, msgs, info = next_prompt(c, b, focus)
        if cfg.get('model') not in RATIO:                          # 1ª resposta com este modelo: mede o tokenizador e refaz o corte
            n = count_tokens(cfg, msgs); learn_ratio(cfg, n, info['ctx'])
            if n: msgs, info = prompt.build(b, c, cfg, recalled, focus, ratio=tok_ratio(cfg))
        if cont and msgs[-1]['role'] == 'assistant':
            msgs.append({'role': 'user', 'content': '(continue de onde parou, sem repetir)'})
        body = dict(sampling(cfg), messages=msgs, max_tokens=cfg['max_tokens'], stream=True)
        self.send_response(200); self.send_header('Content-Type', 'text/event-stream; charset=utf-8'); self.send_header('Cache-Control', 'no-cache')
        self.send_header('Connection', 'close'); self.end_headers()
        info['recalled'] = len(recalled)

        def ev(obj):
            self.wfile.write(('data: ' + json.dumps(obj, ensure_ascii=False) + '\n\n').encode()); self.wfile.flush()
        out = []
        try:
            ev({'info': info})
            with llm_post('/v1/chat/completions', body) as r:
                for line in r:
                    line = line.strip()
                    if not line.startswith(b'data:'): continue
                    payload = line[5:].strip()
                    if payload == b'[DONE]': break
                    try: delta = json.loads(payload)['choices'][0]['delta'].get('content') or ''
                    except (ValueError, KeyError, IndexError): continue
                    if delta: out.append(delta); ev({'t': delta})
        except (BrokenPipeError, ConnectionResetError):
            pass                                                   # a página parou a resposta: guarda o que veio
        except urllib.error.URLError as e:
            try: ev({'error': tr('O modelo está desligado (' + str(e.reason) + ').')})
            except Exception: pass
            store.save_chat(c); return
        text, thought, daff, extra = prompt.parse_reply(''.join(out), b)
        text = prompt.subst(text, b, c.get('persona') or {})
        if text:
            if cont and c['msgs'] and c['msgs'][-1]['role'] == 'bot':
                c['msgs'][-1]['text'] += ' ' + text
            else:
                msg = {'role': 'bot', 'text': text}; mods = b.get('modules') or {}; st = c.setdefault('state', {})
                if thought: msg['thought'] = thought
                if extra['expr']: msg['expr'] = extra['expr']
                elif mods.get('expr') and b.get('assets'):
                    ex = classify_expr(b, text)                         # o modelo esqueceu a marca: consulta curta escolhe a expressão
                    if ex: msg['expr'] = ex
                if mods.get('affinity') and daff:
                    st['affinity'] = max(-100, min(100, st.get('affinity', 0) + daff)); msg['aff'] = daff
                if mods.get('affinity') and extra['aff_by']:
                    ab = st.setdefault('aff_by', {}); names = {x['name'].lower(): x['name'] for x in b.get('cast') or []}
                    got = {}
                    for nm, v in extra['aff_by'].items():
                        key = names.get(nm.lower()) or next((n for k, n in names.items() if nm.lower() in k or k in nm.lower()), None)
                        if key: ab[key] = max(-100, min(100, ab.get(key, 0) + v)); got[key] = v
                    if got: msg['aff_by'] = got
                if mods.get('status') and extra['vars']:
                    msg['vars'] = apply_vars(b, st, extra['vars'])        # guarda o que mudou, para desfazer ao gerar de novo
                c['msgs'].append(msg)
        store.save_chat(c)
        try: ev({'done': True, 'chat': c})
        except Exception: pass
        threading.Thread(target=after_reply, args=(c['id'],), daemon=True).start()


def open_folder(path):
    """abre a pasta no gerenciador de arquivos do sistema (só a pasta de dados; nada vindo do pedido)"""
    if sys.platform.startswith('win'): os.startfile(path)
    else: subprocess.Popen(['open' if sys.platform == 'darwin' else 'xdg-open', path], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    return {'ok': True, 'path': path}


def comfy_ok():
    try:
        with urllib.request.urlopen(store.config()['comfy_url'] + '/system_stats', timeout=2) as r: return r.status == 200
    except Exception: return False


if __name__ == '__main__':
    os.makedirs(store.D, exist_ok=True)
    try:
        n = store.migrate_loose_groups()
        if n: print(f'{n} grupo(s) antigo(s) virou(viraram) cartão de grupo')
    except Exception as e: print('migração de grupos:', e, file=sys.stderr)
    try: store.migrate_132()
    except Exception as e: print('conversão 1.3.2:', e, file=sys.stderr)
    store.start_session()                                           # abre no perfil principal
    try: store.migrate_15()
    except Exception as e: print('conversão 1.5.0:', e, file=sys.stderr)
    try:
        if not store.config().get('defaults_marked'): store.mark_defaults(default_names())     # uma vez só (lê todos os exemplos)
    except Exception as e: print('marcar padrão:', e, file=sys.stderr)
    try: sync_defaults(boot=True)
    except Exception as e: print('língua dos padrão:', e, file=sys.stderr)
    store.empty_trash()                                             # o que ficou na lixeira da última vez some de vez
    if store.config().get('examples_done'): default_group()      # quem já tinha os exemplos ganha os grupos novos (os novos usuários, junto com os exemplos)
    import signal as _sig, atexit
    atexit.register(engine.stop_all)
    def _bye(*_): engine.stop_all(); os._exit(0)
    for _s in ('SIGTERM', 'SIGINT', 'SIGHUP', 'SIGBREAK'):
        if hasattr(_sig, _s):
            try: _sig.signal(getattr(_sig, _s), _bye)          # fechado de fora: não deixa modelo nem memória órfãos
            except (ValueError, OSError): pass
    if not os.environ.get('ONIRIA_NOBOOT'): engine.boot()           # liga memória e modelo se já estiverem configurados
    srv = ThreadingHTTPServer(('127.0.0.1', PORT), H)
    print(f'Oniria em http://127.0.0.1:{PORT}')
    srv.serve_forever()
