"""Oniria — dados em JSON dentro de data/ (bots, conversas, você, ajustes)."""
import json, os, re, time, uuid, threading

R = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(R, 'data')
_lock = threading.RLock()

DEF_CONFIG = {
    'llm_url': 'http://127.0.0.1:8090',      # llama-server do chat
    'emb_url': 'http://127.0.0.1:8091',      # llama-server de embeddings (CPU)
    'comfy_url': 'http://127.0.0.1:8188',
    'llama_bin': '',                         # llama-server (vazio = acha em bin/ ou no PATH; a tela inicial baixa)
    'models_dir': '',                        # pasta dos .gguf (vazio = models/ do projeto)
    'model': '',                             # nome na pasta ou caminho absoluto
    'emb_model': '',                         # embeddings da memória longa (vazio = desligada)
    'gpu_layers': 99,
    'comfy_dir': '', 'comfy_ckpt': '', 'comfy_args': '',   # imagens (opcional): pasta do ComfyUI, modelo e argumentos extras
    'img_backend': '',                       # programa dos rostos: '' (só enviar imagem), 'comfy' ou 'sd' (Stable Diffusion WebUI: A1111, Forge, SD.Next…)
    'sd_url': 'http://127.0.0.1:7860', 'img_pause_chat': True,
    'ctx': 16384,                            # janela do llama-server
    'max_tokens': 600,
    'temperature': 0.8, 'top_p': 0.92, 'top_k': 50, 'min_p': 0.08, 'repeat_penalty': 1.05,
    'lock': False,                           # trava de RP (opcional; o modelo abliterated não precisa)
    'summary_every': 20,                     # resumo automático a cada N mensagens fora da janela
    'note_every': 4,                         # lembrete do personagem (author's note) a cada N mensagens
    'rag_top_k': 4, 'rag_threshold': 0.35, 'rag_protect': 8,
    'lang': '',                              # 'pt' ou 'en': idioma da interface e das respostas do bot
    'examples_done': False,                  # bots de exemplo já importados (uma vez só)
    'load_secs': 22.0,                       # quanto o modelo leva para carregar (média das últimas vezes; a tela de loading usa)
}
DEF_USER = {'name': 'Você', 'gender': '', 'age': '', 'about': '', 'image': '', 'img_style': 'anime', 'img_prompt': ''}   # "Você" padrão das conversas novas


def _p(*a):
    return os.path.join(D, *a)


def _read(path, default=None):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def _write(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def new_id(prefix=''):
    return prefix + uuid.uuid4().hex[:10]


def safe_id(x):
    if not isinstance(x, str) or not re.fullmatch(r'[a-z0-9_-]{1,40}', x):
        raise ValueError('id inválido')
    return x


# ---------- ajustes e você ----------
def config():
    with _lock:
        c = dict(DEF_CONFIG); c.update(_read(_p('config.json'), {}) or {}); return c


def set_config(patch):
    with _lock:
        c = config(); c.update({k: v for k, v in patch.items() if k in DEF_CONFIG}); _write(_p('config.json'), c); return c


def user():
    with _lock:
        u = dict(DEF_USER); u.update(_read(_p('user.json'), {}) or {}); return u


def set_user(patch):
    with _lock:
        u = user(); u.update({k: str(v)[:2000] for k, v in patch.items() if k in DEF_USER}); _write(_p('user.json'), u); return u


# ---------- bots ----------
BOT_FIELDS = ['short', 'img_style', 'img_prompt', 'image', 'name', 'age', 'gender', 'identity', 'world', 'role', 'appearance',
              'personality', 'background', 'interaction', 'intro', 'greetings', 'game', 'modules', 'secrets', 'category', 'tags',
              'examples', 'system_extra', 'note', 'lore', 'facts', 'card_extensions', 'description', 'post', 'assets', 'vars', 'cast']
MODULES = ['monologue', 'secret', 'style', 'affinity', 'expr', 'status', 'choices', 'dice']


def blank_bot():
    return {'id': '', 'short': '', 'img_style': 'anime', 'img_prompt': '', 'image': '', 'name': '', 'age': '', 'gender': '',
            'identity': '', 'world': '', 'role': '', 'appearance': '', 'personality': '', 'background': '', 'interaction': '',
            'intro': '', 'greetings': [], 'game': '', 'modules': {m: False for m in MODULES},
            'style': {'length': 'médio', 'person': '3ª', 'format': 'ações em *itálico*, falas entre aspas'},
            'secrets': [], 'category': '', 'tags': [], 'examples': '', 'system_extra': '', 'note': '', 'lore': [], 'facts': [],
            'description': '',                      # texto livre do cartão (cartões de outros apps põem tudo aqui)
            'post': '',                             # instrução no fim de toda resposta (post-history instructions)
            'assets': [],                           # expressões/imagens: [{name, image, kind}]
            'vars': [],                             # variáveis de jogo: [{key, label, default, min, max}]
            'cast': [],                             # outros personagens da cena: [{name, desc}] (afinidade por personagem)
            'created': 0, 'updated': 0}


def clean_bot(b):
    out = blank_bot()
    for k in out:
        if k in b and k not in ('id', 'created', 'updated'):
            out[k] = b[k]
    out['greetings'] = [str(x)[:4000] for x in (out['greetings'] or []) if str(x).strip()][:6]
    out['tags'] = [str(x).strip().lower()[:30] for x in (out['tags'] or []) if str(x).strip()][:20]
    out['modules'] = {m: bool((out['modules'] or {}).get(m)) for m in MODULES}
    sec = []
    for s in out['secrets'] or []:
        if isinstance(s, dict) and str(s.get('text', '')).strip():
            sec.append({'text': str(s['text'])[:2000], 'level': int(s.get('level', 1) or 1)})
    out['secrets'] = sec[:20]
    lore = []
    for e in out['lore'] or []:
        if isinstance(e, dict) and str(e.get('text', '')).strip():
            keys = e.get('keys') or []
            if isinstance(keys, str): keys = [k.strip() for k in keys.split(',')]
            ks = [str(k).strip().lower() for k in keys if str(k).strip()][:10]
            k2 = e.get('keys2') or []
            if isinstance(k2, str): k2 = [k.strip() for k in k2.split(',')]
            # sem palavra-chave e sem "sempre": fica guardada, mas inativa (dá para pôr palavras-chave no criador)
            lore.append({'keys': ks, 'keys2': [str(k).strip().lower() for k in k2 if str(k).strip()][:10], 'text': str(e['text'])[:6000], 'always': bool(e.get('always')), 'name': str(e.get('name') or '')[:80]})
    out['lore'] = lore[:150]
    out['facts'] = [str(x)[:500] for x in (out['facts'] or []) if str(x).strip()][:40]
    out['assets'] = [{'name': str(a.get('name', '')).strip()[:60], 'image': str(a.get('image', '')), 'kind': str(a.get('kind') or 'emotion')[:20]}
                     for a in (out['assets'] or []) if isinstance(a, dict) and a.get('image') and str(a.get('name', '')).strip()][:800]
    vs = []
    for v in out['vars'] or []:
        if not isinstance(v, dict) or not str(v.get('key', '')).strip(): continue
        k = re.sub(r'[^a-z0-9_]', '_', str(v['key']).strip().lower())[:30]
        num = lambda x: (float(x) if str(x).strip() not in ('', 'None') else None)
        try: mn, mx, df = num(v.get('min')), num(v.get('max')), v.get('default', 0)
        except ValueError: mn = mx = None; df = v.get('default', 0)
        vs.append({'key': k, 'label': str(v.get('label') or k)[:40], 'default': df, 'min': mn, 'max': mx})
    out['vars'] = vs[:30]
    out['cast'] = [{'name': str(c.get('name', '')).strip()[:60], 'desc': str(c.get('desc', ''))[:800]} for c in (out['cast'] or []) if isinstance(c, dict) and str(c.get('name', '')).strip()][:12]
    if 'card_extensions' in b and isinstance(b['card_extensions'], dict):
        out['card_extensions'] = b['card_extensions']
    return out


def bots():
    with _lock:
        out = []
        for f in sorted(os.listdir(_p('bots'))) if os.path.isdir(_p('bots')) else []:
            if f.endswith('.json'):
                b = _read(_p('bots', f))
                if b: out.append(b)
        return sorted(out, key=lambda b: -b.get('updated', 0))


def bot(bid):
    return _read(_p('bots', safe_id(bid) + '.json'))


def save_bot(data, bid=None):
    with _lock:
        b = clean_bot(data)
        if not str(b['name']).strip():
            raise ValueError('O bot precisa de nome')
        old = bot(bid) if bid else None
        b['id'] = old['id'] if old else new_id('b')
        b['created'] = old['created'] if old else time.time()
        b['updated'] = time.time()
        _write(_p('bots', b['id'] + '.json'), b)
        return b


def delete_bot(bid):
    with _lock:
        bid = safe_id(bid)
        for c in chats(bid):
            delete_chat(c['id'])
        try: os.remove(_p('bots', bid + '.json'))
        except OSError: pass


# ---------- conversas ----------
def chats(bid=None):
    with _lock:
        out = []
        if os.path.isdir(_p('chats')):
            for f in os.listdir(_p('chats')):
                if f.endswith('.json'):
                    c = _read(_p('chats', f))
                    if c and (bid is None or c.get('bot') == bid):
                        out.append({'id': c['id'], 'bot': c['bot'], 'title': c.get('title', ''), 'updated': c.get('updated', 0), 'n': len(c.get('msgs', []))})
        return sorted(out, key=lambda c: -c['updated'])


def chat(cid):
    return _read(_p('chats', safe_id(cid) + '.json'))


def save_chat(c):
    with _lock:
        c['updated'] = time.time(); _write(_p('chats', safe_id(c['id']) + '.json'), c); return c


def delete_chat(cid):
    with _lock:
        cid = safe_id(cid)
        for f in (_p('chats', cid + '.json'), _p('mem', cid + '.json')):
            try: os.remove(f)
            except OSError: pass


def new_chat(bid, persona=None, greeting=None):
    b = bot(bid)
    if not b: raise ValueError('Bot não existe')
    u = user()
    per = {'name': u['name'], 'gender': u['gender'], 'age': u['age'], 'relation': '', 'about': u['about'], 'image': u.get('image', '')}
    per.update({k: str(v)[:2000] for k, v in (persona or {}).items() if k in per})
    vars0 = {v['key']: v.get('default', 0) for v in b.get('vars') or []}
    c = {'id': new_id('c'), 'bot': bid, 'title': b['name'], 'created': time.time(), 'persona': per,
         'msgs': [], 'facts': [], 'summary': '', 'summarized': 0, 'state': {'affinity': 0, 'unlocked': 0, 'vars': vars0, 'aff_by': {}}}
    if b.get('intro'):
        c['msgs'].append({'role': 'intro', 'text': b['intro']})
    gs = b.get('greetings') or []                               # uma abertura só: a escolhida (ou a primeira)
    if gs:
        i = greeting if isinstance(greeting, int) and 0 <= greeting < len(gs) else 0
        c['msgs'].append({'role': 'bot', 'text': gs[i]})
    return save_chat(c)


# memória vetorial por conversa (v0.4)
def mem(cid):
    return _read(_p('mem', safe_id(cid) + '.json'), {'chunks': []})


def save_mem(cid, m):
    _write(_p('mem', safe_id(cid) + '.json'), m)
