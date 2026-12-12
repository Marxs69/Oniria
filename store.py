"""Oniria — dados em JSON dentro de data/ (bots, conversas, você, ajustes)."""
import unicodedata, json, os, re, time, uuid, threading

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
    'img_backend': '',                       # programa das imagens: '' (só enviar imagem) ou 'comfy'
    'img_nsfw': False,                       # imagens NSFW (chave no menu de imagens; desligada = negativo tira nudez)
    'ctx': 16384,                            # janela do llama-server
    'max_tokens': 600,
    'temperature': 0.8, 'top_p': 0.92, 'top_k': 50, 'min_p': 0.08, 'repeat_penalty': 1.05,
    'lock': False,                           # trava de RP (opcional; o modelo abliterated não precisa)
    'summary_every': 20,                     # resumo automático a cada N mensagens fora da janela
    'note_every': 4,                         # lembrete do personagem (author's note) a cada N mensagens
    'rag_top_k': 4, 'rag_threshold': 0.35, 'rag_protect': 8,
    'lang': '',                              # idioma da interface (en, pt, es, fr, de, ru, ja, ko, zh); vazio = inglês. Fora do português, as instruções ao modelo vão em inglês
    'examples_done': False,                  # bots de exemplo já importados (uma vez só)
    'default_group_done': False,             # 1.3.0: grupo da Vex e da Marie já criado (hoje vale 'default_groups')
    'default_groups': [],                    # grupos padrão já criados (nomes dos grupo*.json), cada um uma vez só
    'load_secs': 22.0,                       # quanto o modelo leva para carregar (média das últimas vezes; a tela de loading usa)
    'defaults_marked': False,                # 1.5.0: personagens padrão antigos já marcados com default: True (uma vez só)
    'defaults_lang': '',                     # língua (pt/en) em que os padrão estão; a abertura só reescreve se mudou
    'migrated_15': False,                    # 1.5.0: personagens e conversas já ganharam perfil (uma vez só)
}
# faixas válidas dos números da config: valor vazio, inválido ou fora da faixa não é gravado (fica o anterior) ou é limitado
CFG_RANGE = {'ctx': (1024, 262144), 'max_tokens': (16, 8192), 'gpu_layers': (0, 999), 'temperature': (0, 3), 'top_p': (0, 1), 'top_k': (0, 500),
             'min_p': (0, 1), 'repeat_penalty': (0.5, 2), 'summary_every': (1, 500), 'note_every': (0, 100), 'rag_top_k': (0, 50),
             'rag_threshold': (0, 1), 'rag_protect': (0, 500), 'load_secs': (1, 3600)}
DEF_USER = {'name': 'Você', 'gender': '', 'age': '', 'appearance': '', 'about': '', 'image': '', 'img_style': 'anime', 'img_prompt': ''}   # "Você" padrão das conversas novas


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
        c = dict(DEF_CONFIG); c.update(_read(_p('config.json'), {}) or {})
        if c.get('img_backend') not in ('', 'comfy'): c['img_backend'] = ''   # o Stable Diffusion WebUI saiu na 1.3
        return c


def set_config(patch):
    with _lock:
        c = config()
        for k, v in patch.items():
            if k not in DEF_CONFIG: continue
            if k in CFG_RANGE:
                try: v = float(v)
                except (TypeError, ValueError): continue
                if v != v or (isinstance(patch[k], str) and not patch[k].strip()): continue        # NaN ou vazio: mantém
                lo, hi = CFG_RANGE[k]; v = max(lo, min(hi, v))
                if isinstance(DEF_CONFIG[k], int): v = int(round(v))
            c[k] = v
        _write(_p('config.json'), c); return c


def lang():
    return config().get('lang') or 'en'


def en():
    """instruções ao modelo em inglês: todo idioma menos o português"""
    return lang() != 'pt'


# perfis do "Você": data/profiles.json = {'active': id, 'list': [{id, ...DEF_USER}]}. O ativo é o padrão das conversas novas.
# Na primeira vez, o user.json antigo vira o primeiro perfil (o arquivo fica como estava).
def profiles():
    with _lock:
        d = _read(_p('profiles.json'), None)
        if not isinstance(d, dict) or not d.get('list'):
            u = dict(DEF_USER); u.update(_read(_p('user.json'), {}) or {}); u['id'] = new_id('p')
            d = {'active': u['id'], 'list': [u]}; _write(_p('profiles.json'), d)
        d['list'] = [dict(DEF_USER, **x) for x in d['list']]
        if not any(x['id'] == d.get('active') for x in d['list']): d['active'] = d['list'][0]['id']
        if not any(x['id'] == d.get('main') for x in d['list']): d['main'] = d['list'][0]['id']
        return d


def active():
    return profiles()['active']


def start_session():
    """o app abre sempre no perfil principal"""
    with _lock:
        d = profiles(); d['active'] = d['main']; _write(_p('profiles.json'), d)


def user():
    d = profiles(); return next(x for x in d['list'] if x['id'] == d['active'])


def _clean_user(patch):
    return {k: str(v)[:2000] for k, v in (patch or {}).items() if k in DEF_USER}


def set_user(patch):
    with _lock:
        d = profiles(); u = next(x for x in d['list'] if x['id'] == d['active'])
        u.update(_clean_user(patch)); _write(_p('profiles.json'), d); return u


def new_profile(patch, inherit=()):
    """perfil novo (já fica ativo). inherit = perfis cujos personagens ele também vê (os mesmos, compartilhados; as conversas não)"""
    with _lock:
        d = profiles(); u = dict(DEF_USER, **_clean_user(patch)); u['id'] = new_id('p'); u['used'] = time.time()
        d['list'].append(u); d['active'] = u['id']; _write(_p('profiles.json'), d)
        inh = {x for x in inherit or () if any(y['id'] == x for y in d['list'])}
        for b in bots() if inh else []:
            if inh & set(b.get('profiles') or []):
                b['profiles'] = b['profiles'] + [u['id']]; _write(_p('bots', b['id'] + '.json'), b)
        return d


def set_main(pid):
    """perfil principal (estrela): abre com o app e não pode ser apagado"""
    with _lock:
        d = profiles()
        if not any(x['id'] == pid for x in d['list']): raise ValueError('Perfil não existe')
        d['main'] = pid; _write(_p('profiles.json'), d); return d


def use_profile(pid):
    with _lock:
        d = profiles()
        if not any(x['id'] == pid for x in d['list']): raise ValueError('Perfil não existe')
        d['active'] = pid; next(x for x in d['list'] if x['id'] == pid)['used'] = time.time(); _write(_p('profiles.json'), d); return d


def delete_profile(pid):
    """apaga o perfil; os personagens só dele e as conversas dele vão para a lixeira (do perfil principal)"""
    with _lock:
        d = profiles()
        if len(d['list']) < 2: raise ValueError('Precisa ficar pelo menos um perfil')
        if pid == d['main']: raise ValueError('O perfil principal não pode ser apagado: passe a estrela para outro antes')
        if not any(x['id'] == pid for x in d['list']): raise ValueError('Perfil não existe')
        for b in bots():
            if pid not in (b.get('profiles') or []): continue
            if len(b['profiles']) < 2: trash_bot(b['id'], pid, owner=d['main'])
            else:
                for c in chats(b['id'], pid): trash_chat(c['id'], owner=d['main'])
                b['profiles'] = [x for x in b['profiles'] if x != pid]; _write(_p('bots', b['id'] + '.json'), b)
        for c in chats(None, pid): trash_chat(c['id'], owner=d['main'])     # sobras (personagem já sumido)
        its = trash()                                                    # o que já estava na lixeira dele passa para o principal
        if any(x.get('profile') == pid for x in its): _trash_save([dict(x, profile=d['main']) if x.get('profile') == pid else x for x in its])
        d = profiles(); d['list'] = [x for x in d['list'] if x['id'] != pid]
        if d['active'] == pid: d['active'] = d['main']
        _write(_p('profiles.json'), d); return d


def migrate_15():
    """1.5.0: personagens e conversas passam a ser de um perfil; o que já existe fica no principal (uma vez só)"""
    if config().get('migrated_15'): return
    with _lock:
        main = profiles()['main']
        for b in bots():
            if not b.get('profiles'): b['profiles'] = [main]; _write(_p('bots', b['id'] + '.json'), b)
        for f in os.listdir(_p('chats')) if os.path.isdir(_p('chats')) else []:
            c = _read(_p('chats', f)) if f.endswith('.json') else None
            if c and not c.get('profile'): c['profile'] = main; _write(_p('chats', f), c)
    set_config({'migrated_15': True})


def make_independent(bid):
    """personagem compartilhado vira uma cópia só do perfil atual (as conversas deste perfil vão junto); os outros perfis ficam com o original"""
    with _lock:
        pid = active(); b = bot(bid)
        if not b or pid not in (b.get('profiles') or []): raise ValueError('Personagem não existe')
        if len(b['profiles']) < 2: return b
        new = save_bot(dict({k: v for k, v in b.items() if k not in ('id', 'created', 'updated', 'default')}, profiles=[pid]))   # a cópia é do usuário: não conta como personagem padrão
        new['created'] = b.get('created') or new['created']; _write(_p('bots', new['id'] + '.json'), new)
        b['profiles'] = [x for x in b['profiles'] if x != pid]; _write(_p('bots', bid + '.json'), b)
        for c in chats(bid, pid):
            ch = chat(c['id']); ch['bot'] = new['id']; _write(_p('chats', c['id'] + '.json'), ch)
        return new


# ---------- bots ----------
BOT_FIELDS = ['short', 'img_style', 'img_prompt', 'image', 'name', 'age', 'gender', 'identity', 'world', 'role', 'appearance',
              'personality', 'background', 'interaction', 'intro', 'greetings', 'game', 'modules', 'secrets', 'category', 'tags',
              'examples', 'system_extra', 'note', 'lore', 'facts', 'card_extensions', 'description', 'post', 'assets', 'vars', 'cast', 'members']
# grupo: um cartão com vários personagens dentro. Cada um tem a própria ficha, rosto e expressões;
# estilo de jogo, módulos, catálogo, variáveis, histórias e avançado são do grupo
MEMBER_FIELDS = ['mid', 'name', 'age', 'gender', 'identity', 'world', 'role', 'appearance', 'personality', 'background', 'interaction',
                 'short', 'image', 'img_style', 'img_prompt', 'assets', 'examples', 'facts']
MODULES = ['monologue', 'secret', 'style', 'affinity', 'expr', 'status', 'choices', 'dice']


def blank_bot():
    return {'id': '', 'short': '', 'img_style': 'anime', 'img_prompt': '', 'img_scene': '', 'img_gframe': '', 'image': '', 'name': '', 'age': '', 'gender': '',
            'identity': '', 'world': '', 'role': '', 'appearance': '', 'personality': '', 'background': '', 'interaction': '',
            'intro': '', 'greetings': [], 'game': '', 'modules': {m: False for m in MODULES},
            'style': {'length': 'médio', 'person': '3ª', 'format': 'ações em *itálico*, falas entre aspas'},
            'secrets': [], 'category': '', 'tags': [], 'examples': '', 'system_extra': '', 'note': '', 'lore': [], 'facts': [],
            'description': '',                      # texto livre do cartão (cartões de outros apps põem tudo aqui)
            'post': '',                             # instrução no fim de toda resposta (post-history instructions)
            'assets': [],                           # expressões/imagens: [{name, image, kind}]
            'vars': [],                             # variáveis de jogo: [{key, label, default, min, max}]
            'cast': [],                             # outros personagens da cena: [{name, desc}] (afinidade por personagem)
            'members': [],                          # grupo: personagens dentro do cartão (MEMBER_FIELDS); vazio = personagem comum
            'fav': False, 'folders': [],            # favorito e pastas (ids de folders.json; um card pode estar em várias; vazio = no início)
            'profiles': [],                         # perfis do "Você" que veem o personagem (compartilhado = mais de um)
            'default': False,                       # personagem padrão do Oniria (exemplos/): o reset pode poupar
            'created': 0, 'updated': 0}


def _assets(lst):
    return [{'name': str(a.get('name', '')).strip()[:60], 'image': str(a.get('image', '')), 'kind': str(a.get('kind') or 'emotion')[:20]}
            for a in (lst or []) if isinstance(a, dict) and a.get('image') and str(a.get('name', '')).strip()][:800]


def clean_member(m):
    out = {k: '' for k in MEMBER_FIELDS}; out.update({'assets': [], 'facts': [], 'img_style': 'anime'})
    for k in MEMBER_FIELDS:
        if k in m and m[k] is not None: out[k] = m[k]
    for k in MEMBER_FIELDS:
        if k not in ('assets', 'facts'): out[k] = str(out[k] or '')[:6000]
    out['mid'] = re.sub(r'[^a-z0-9]', '', out['mid'].lower())[:16] or new_id('m')
    out['assets'] = _assets(out['assets']); out['facts'] = [str(x)[:500] for x in (out['facts'] or []) if str(x).strip()][:40]
    return out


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
    out['assets'] = _assets(out['assets'])
    out['fav'] = bool(out['fav']); out['folders'] = _fids(out['folders'] if out['folders'] else ([b['folder']] if b.get('folder') else []))
    out['profiles'] = [x for x in out['profiles'] if isinstance(x, str) and re.fullmatch(r'[a-z0-9_-]{1,40}', x)][:50] if isinstance(out['profiles'], list) else []
    out['members'] = [clean_member(m) for m in (out['members'] or []) if isinstance(m, dict) and str(m.get('name', '')).strip()][:8]
    mids = set()
    for m in out['members']:                                       # mids únicos (uma cópia do mesmo membro ganha outro)
        if m['mid'] in mids: m['mid'] = new_id('m')
        mids.add(m['mid'])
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


def put_bot(b):
    """grava o cartão como está (sem mexer em 'updated'): ajustes do próprio app, como a língua dos padrão"""
    with _lock: _write(_p('bots', safe_id(b['id']) + '.json'), b)


def bot(bid):
    return _read(_p('bots', safe_id(bid) + '.json'))


def save_bot(data, bid=None):
    with _lock:
        b = clean_bot(data)
        if not str(b['name']).strip():
            raise ValueError('O personagem precisa de nome')
        old = bot(bid) if bid else None
        if old and 'fav' not in data: b['fav'] = bool(old.get('fav'))   # o criador não manda: ficam como estavam
        if old and 'folders' not in data: b['folders'] = _fids(old.get('folders') or ([old['folder']] if old.get('folder') else []))
        if old and not b['profiles']: b['profiles'] = old.get('profiles') or []
        if old and 'default' not in data: b['default'] = bool(old.get('default'))
        if not b['profiles']: b['profiles'] = [active()]   # personagem novo: do perfil atual
        group_tags(b)
        if not old and not b['folders']: b['folders'] = folder_for(b)  # personagem novo: entra nas pastas que têm uma das tags dele
        b['id'] = old['id'] if old else new_id('b')
        b['created'] = old['created'] if old else time.time()
        b['updated'] = time.time()
        _write(_p('bots', b['id'] + '.json'), b)
        return b


MULTI = ('multipersonagem', 'multi-character')


def group_tags(b):
    """grupo sempre tem a tag multipersonagem (e a categoria, se não tiver outra). True se mudou"""
    if not b.get('members'): return False
    pt = lang() == 'pt'; ch = False; tags = list(b.get('tags') or [])
    if not any(_key(t) in MULTI for t in tags):
        tag = MULTI[0] if pt else MULTI[1]; tags = tags + [tag] if len(tags) < 20 else tags[:19] + [tag]; ch = True
    b['tags'] = tags
    if not str(b.get('category') or '').strip(): b['category'] = 'Multipersonagem' if pt else 'Multi-character'; ch = True
    return ch


def migrate_132():
    """dados de antes da 1.3.2 (sem mexer na data de atualização): grupos ganham a tag multipersonagem,
    a pasta única (folder) vira lista (folders) e as pastas perdem a opção de herdar tags, que saiu"""
    with _lock:
        for b in bots():
            ch = group_tags(b)
            if 'folder' in b or 'folders' not in b: b['folders'] = _folders_of(b); b.pop('folder', None); ch = True
            if ch: _write(_p('bots', b['id'] + '.json'), b)
        fs = folders()
        if any('inherit' in f for f in fs):
            for f in fs: f.pop('inherit', None)
            _write(_p('folders.json'), fs)


def _fids(x):
    return list(dict.fromkeys(re.sub(r'[^a-z0-9]', '', str(i).lower())[:20] for i in (x or []) if str(i).strip()))[:50]


def _folders_of(b):
    return _fids(b.get('folders') or ([b['folder']] if b.get('folder') else []))


def set_meta(bid, patch):
    """favorito e pastas (add / remove: id de uma pasta), sem mexer no resto (nem na data de atualização)"""
    with _lock:
        b = bot(bid)
        if not b: raise ValueError('Personagem não existe')
        b['fav'] = bool(patch['fav']) if 'fav' in patch else bool(b.get('fav'))
        fs = _folders_of(b); b.pop('folder', None)
        if patch.get('add'):
            f = str(patch['add'])
            if not any(x['id'] == f for x in folders()): raise ValueError('pasta não existe')
            if f not in fs: fs.append(f)
        if patch.get('remove'): fs = [x for x in fs if x != str(patch['remove'])]
        b['folders'] = fs
        _write(_p('bots', b['id'] + '.json'), b); return b


# ---------- pastas: nome, cor e tags (personagem novo com uma das tags entra sozinho) ----------
def _key(s):
    s = ''.join(ch for ch in unicodedata.normalize('NFD', str(s or '').lower()) if unicodedata.category(ch) != 'Mn')
    return re.sub(r'\s+', ' ', re.sub(r'\((a|o|as|os|ona)\)', '', s)).strip()


def _keys(s):
    """como tagKeys da tela: cada parte de "elfo / elfa" sem a/o no fim, para "elfa", "elfo" e "elfo / elfa" serem a mesma tag"""
    return {re.sub(r'[ao]$', '', k.strip()) for k in _key(s).split('/') if k.strip()}


def folders():
    return _read(_p('folders.json'), []) or []


def _bkeys(b):
    return set().union(*(_keys(x) for x in (b.get('tags') or []) + [b.get('category') or '']))


def folder_for(b):
    """pastas de um personagem novo: todas as que têm uma das tags dele (ou a categoria)"""
    keys = _bkeys(b)
    return [f['id'] for f in folders() if keys & set().union(*(_keys(t) for t in f.get('tags') or []))] if keys else []


def save_folder(d):
    with _lock:
        fs = folders(); fid = str(d.get('id') or '')
        f = next((x for x in fs if x['id'] == fid), None)
        name = str(d.get('name') or '').strip()[:60]
        if not name: raise ValueError('A pasta precisa de nome')
        if not [x for x in (d.get('tags') or []) if str(x).strip()]: raise ValueError('A pasta precisa de pelo menos uma tag')
        color = str(d.get('color') or '#7f5bd6')
        if not re.fullmatch(r'#[0-9a-fA-F]{6}', color): color = '#7f5bd6'
        tags = [str(x).strip().lower()[:30] for x in (d.get('tags') or []) if str(x).strip()][:20]
        if f: f.update(name=name, color=color, tags=tags); f.pop('inherit', None)
        else: f = {'id': new_id('f'), 'name': name, 'color': color, 'tags': tags}; fs.append(f)
        _write(_p('folders.json'), fs)
        add = set(_fids(d.get('bots')))                                # pasta criada a partir de cards
        eff = set().union(*(_keys(t) for t in tags))                                # e todo personagem com uma das tags da pasta (pode estar em outras também)
        for b in bots():
            if b['id'] in add or _bkeys(b) & eff:
                fl = _folders_of(b)
                if f['id'] not in fl: b['folders'] = fl + [f['id']]; b.pop('folder', None); _write(_p('bots', b['id'] + '.json'), b)
        return f


def delete_folder(fid):
    fid = safe_id(fid)
    with _lock:
        fs = folders(); _write(_p('folders.json'), [x for x in fs if x['id'] != fid])
        for b in bots():
            fl = _folders_of(b)
            if fid in fl or 'folder' in b: b['folders'] = [x for x in fl if x != fid]; b.pop('folder', None); _write(_p('bots', b['id'] + '.json'), b)


def delete_bot(bid):
    with _lock:
        bid = safe_id(bid)
        for c in chats(bid):
            delete_chat(c['id'])
        try: os.remove(_p('bots', bid + '.json'))
        except OSError: pass


# ---------- conversas ----------
_CHAT_META = {}                                              # arquivo → (mtime, tamanho, resumo): só relê a conversa que mudou


def chats(bid=None, profile=None):
    with _lock:
        out = []
        if os.path.isdir(_p('chats')):
            seen = set()
            for f in os.listdir(_p('chats')):
                if not f.endswith('.json'): continue
                path = _p('chats', f); seen.add(f)
                try: st = os.stat(path); sig = (st.st_mtime_ns, st.st_size)
                except OSError: continue
                hit = _CHAT_META.get(f)
                if not hit or hit[0] != sig:
                    c = _read(path)
                    hit = (sig, c and {'id': c['id'], 'bot': c['bot'], 'profile': c.get('profile'), 'title': c.get('title', ''), 'updated': c.get('updated', 0), 'n': len(c.get('msgs', []))})
                    _CHAT_META[f] = hit
                m = hit[1]
                if m and (bid is None or m['bot'] == bid) and (profile is None or m['profile'] == profile):
                    out.append({k: v for k, v in m.items() if k != 'profile'})
            for f in set(_CHAT_META) - seen: _CHAT_META.pop(f, None)
        return sorted(out, key=lambda c: -c['updated'])


def migrate_loose_groups():
    """conversas de grupo antigas (feitas só com a lista de personagens) viram um cartão de grupo, com cópias dos membros"""
    with _lock:
        files = [f for f in os.listdir(_p('chats')) if f.endswith('.json')] if os.path.isdir(_p('chats')) else []
    made = {}
    for f in files:
        c = _read(_p('chats', f))
        if not c or len(c.get('bots') or []) < 2: continue
        key = tuple(sorted(c['bots']))
        if key not in made:
            mem = [bot(x) for x in c['bots']]; mem = [m for m in mem if m]
            if len(mem) < 2: continue
            g = save_bot({'name': c.get('title') or ', '.join(m['name'] for m in mem), 'members': [dict(m, mid='') for m in mem], 'modules': {}, 'intro': c.get('scenario', ''),
                          'category': 'Multipersonagem', 'image': mem[0].get('image', '')})
            made[key] = g['id']
        c['bot'] = made[key]; c.pop('bots', None)
        with _lock: _write(_p('chats', f), c)
    return len(made)


def chat(cid):
    return _read(_p('chats', safe_id(cid) + '.json'))


def save_chat(c):
    with _lock:
        c['updated'] = time.time(); _write(_p('chats', safe_id(c['id']) + '.json'), c); return c


# ---------- lixeira: data/trash/ (index.json + arquivos movidos). Restaurar pelo botão direito; esvazia quando o app abre de novo ----------
def _tp(*a):
    return os.path.join(D, 'trash', *a)


def trash():
    with _lock:
        x = _read(_tp('index.json'), [])
        return x if isinstance(x, list) else []


def trash_of(pid):
    """itens da lixeira que o perfil vê: os dele e os de todos (pastas, marcadas com '*')"""
    return [x for x in trash() if x.get('profile') in (pid, '*')]


def _trash_save(items):
    os.makedirs(_tp(), exist_ok=True); _write(_tp('index.json'), items)


def _mv(src, dst):
    try: os.replace(src, dst); return True
    except OSError: return False


def _trash_add(item):
    item.update(id=new_id('t'), when=time.time()); _trash_save(trash() + [item]); return item


def _stash_chat(cid):
    os.makedirs(_tp(), exist_ok=True)
    _mv(_p('chats', cid + '.json'), _tp(cid + '.json')); _mv(_p('mem', cid + '.json'), _tp('mem-' + cid + '.json'))


def _unstash_chat(cid, owner=None):
    os.makedirs(_p('chats'), exist_ok=True); os.makedirs(_p('mem'), exist_ok=True)
    _mv(_tp(cid + '.json'), _p('chats', cid + '.json')); _mv(_tp('mem-' + cid + '.json'), _p('mem', cid + '.json'))
    c = chat(cid)                                                   # conversa de um perfil que foi apagado: fica com quem restaurou
    if c and owner and not any(x['id'] == c.get('profile') for x in profiles()['list']): c['profile'] = owner; _write(_p('chats', cid + '.json'), c)


def trash_chat(cid, owner=None):
    with _lock:
        cid = safe_id(cid); c = chat(cid)
        if not c: raise ValueError('conversa não existe')
        b = bot(c.get('bot') or 'x') or {}
        _stash_chat(cid)
        return _trash_add({'kind': 'chat', 'chat': cid, 'name': c.get('title') or b.get('name', ''), 'bot': c.get('bot'), 'botname': b.get('name', ''),
                           'image': b.get('image', ''), 'profile': owner or c.get('profile') or active()})


def trash_bot(bid, pid=None, owner=None):
    """compartilhado com outros perfis: só sai deste (com as conversas deste perfil). Senão o cartão e todas as conversas dele vão para a lixeira"""
    with _lock:
        bid = safe_id(bid); b = bot(bid); pid = pid or active()
        if not b: raise ValueError('Personagem não existe')
        shared = len(b.get('profiles') or []) > 1
        cs = [c['id'] for c in chats(bid, pid if shared else None)]
        for cid in cs: _stash_chat(cid)
        if shared: b['profiles'] = [x for x in b['profiles'] if x != pid]; _write(_p('bots', bid + '.json'), b)
        else: os.makedirs(_tp(), exist_ok=True); _mv(_p('bots', bid + '.json'), _tp(bid + '.json'))
        return _trash_add({'kind': 'bot', 'bot': bid, 'name': b['name'], 'image': b.get('image', ''), 'members': len(b.get('members') or []),
                           'chats': cs, 'shared': shared, 'from': pid, 'profile': owner or pid})


def trash_folder(fid):
    with _lock:
        fid = safe_id(fid); f = next((x for x in folders() if x['id'] == fid), None)
        if not f: raise ValueError('pasta não existe')
        inside = [b['id'] for b in bots() if fid in _folders_of(b)]
        delete_folder(fid)
        return _trash_add({'kind': 'folder', 'folder': f, 'name': f['name'], 'color': f.get('color', ''), 'inside': inside, 'profile': '*'})   # pastas são de todos os perfis


def restore(tid):
    with _lock:
        items = trash(); it = next((x for x in items if x['id'] == tid), None)
        if not it: raise ValueError('não encontrado')
        if it['kind'] == 'chat':
            b = bot(it.get('bot') or 'x'); owner = it.get('profile')
            if not b or owner not in (b.get('profiles') or []):        # o personagem saiu deste perfil
                if any(x['kind'] == 'bot' and x['bot'] == it.get('bot') for x in items):
                    raise ValueError('O personagem desta conversa está na lixeira: restaure ele primeiro')
                if not b: raise ValueError('Personagem não existe')
                b['profiles'] = (b.get('profiles') or []) + [owner]; _write(_p('bots', b['id'] + '.json'), b)
            _unstash_chat(it['chat'], owner)
        elif it['kind'] == 'bot':
            if not bot(it['bot']):                             # o cartão está guardado: neste item ou no de outro perfil (que volta junto)
                if not os.path.exists(_tp(it['bot'] + '.json')): raise ValueError('não encontrado')
                _mv(_tp(it['bot'] + '.json'), _p('bots', it['bot'] + '.json'))
                holder = next((o for o in items if o is not it and o['kind'] == 'bot' and o['bot'] == it['bot'] and not o.get('shared')), None)
                if holder:
                    for cid in holder['chats']: _unstash_chat(cid, it.get('profile'))
                    items = [x for x in items if x is not holder]
            b = bot(it['bot']); alive = {x['id'] for x in profiles()['list']}
            pf = [x for x in b.get('profiles') or [] if x in alive]
            if it.get('from') in alive and it['from'] not in pf: pf.append(it['from'])
            b['profiles'] = pf or [profiles()['main']]
            _write(_p('bots', it['bot'] + '.json'), b)
            for cid in it['chats']: _unstash_chat(cid, it.get('profile'))
        elif it['kind'] == 'folder':
            fs = folders()
            if not any(x['id'] == it['folder']['id'] for x in fs): _write(_p('folders.json'), fs + [it['folder']])
            for bid in it.get('inside') or []:
                b = bot(bid)
                if b and it['folder']['id'] not in _folders_of(b): b['folders'] = _folders_of(b) + [it['folder']['id']]; _write(_p('bots', bid + '.json'), b)
        _trash_save([x for x in items if x['id'] != tid]); return it


def _purge_files(it):
    for cid in it.get('chats') or ([it['chat']] if it['kind'] == 'chat' else []):
        for f in (_tp(cid + '.json'), _tp('mem-' + cid + '.json')):
            try: os.remove(f)
            except OSError: pass
    if it['kind'] == 'bot' and not it.get('shared'):
        try: os.remove(_tp(it['bot'] + '.json'))
        except OSError: pass


def purge(tid=None, profile=None):
    """apaga de vez: um item, os itens de um perfil, ou tudo (tid e profile vazios)"""
    with _lock:
        items = trash(); mine = {x['id'] for x in trash_of(profile)} if profile else None
        gone = [x for x in items if (tid is None or x['id'] == tid) and (mine is None or x['id'] in mine)]
        for it in gone: _purge_files(it)
        _trash_save([x for x in items if x not in gone]); return len(gone)


def empty_trash():
    """na abertura do app: tudo o que ficou na lixeira some de vez"""
    import shutil
    with _lock: shutil.rmtree(_tp(), ignore_errors=True)


def mark_defaults(names):
    """uma vez: marca como padrão os personagens iguais a um dos exemplos (os de antes da marca). names = {nome: textos do exemplo}"""
    if config().get('defaults_marked'): return
    with _lock:
        for b in bots():
            texts = names.get(_key(b.get('name')))
            if 'default' not in b and texts and any(b.get(k) in texts for k in ('short', 'intro', 'personality') if b.get(k)):
                b['default'] = True; _write(_p('bots', b['id'] + '.json'), b)
    set_config({'defaults_marked': True})


# ---------- apagar em massa (⚙ → Apagar). Apaga de vez, sem lixeira ----------
def _wipe(*names):
    import shutil
    for n in names:
        p = _p(n)
        if os.path.isdir(p): shutil.rmtree(p, ignore_errors=True)
        else:
            try: os.remove(p)
            except OSError: pass


def _fresh_profile():
    u = dict(DEF_USER); u['id'] = new_id('p'); u['used'] = time.time()
    _write(_p('profiles.json'), {'active': u['id'], 'main': u['id'], 'list': [u]}); return u


def reset_profiles():
    """todos os perfis e as conversas (e memórias) deles somem; fica um "Você" em branco, dono de todos os personagens"""
    with _lock:
        _wipe('chats', 'mem'); u = _fresh_profile()
        for b in bots(): b['profiles'] = [u['id']]; _write(_p('bots', b['id'] + '.json'), b)
        empty_trash()


def reset_bots(with_defaults=False):
    """apaga os personagens (de todos os perfis) e as conversas deles; os padrão ficam, a menos que with_defaults"""
    with _lock:
        n = 0
        for b in bots():
            if with_defaults or not b.get('default'): delete_bot(b['id']); n += 1
        empty_trash(); return n


def reset_all(keep_defaults_off=True):
    """tudo volta ao começo: perfis, personagens (inclusive os padrão), conversas, pastas, imagens, memória e lixeira.
    Modelos, programas e ajustes ficam. keep_defaults_off = os padrão não voltam na próxima abertura"""
    with _lock:
        _wipe('bots', 'chats', 'mem', 'images', 'trash', 'folders.json', 'profiles.json', 'user.json'); _fresh_profile()
        set_config({'examples_done': keep_defaults_off, 'default_group_done': keep_defaults_off,
                    'default_groups': list(config().get('default_groups') or []) if keep_defaults_off else []})


def delete_chat(cid):
    with _lock:
        cid = safe_id(cid)
        for f in (_p('chats', cid + '.json'), _p('mem', cid + '.json')):
            try: os.remove(f)
            except OSError: pass


def _persona(persona):
    u = user()
    per = {'name': u['name'], 'gender': u['gender'], 'age': u['age'], 'relation': '', 'appearance': u.get('appearance', ''), 'about': u['about'], 'image': u.get('image', ''),
           'img_prompt': u.get('img_prompt', '')}
    per.update({k: str(v)[:2000] for k, v in (persona or {}).items() if k in per})
    return per


def new_chat(bid, persona=None, greeting=None):
    b = bot(bid)
    if not b: raise ValueError('Personagem não existe')
    u = user()
    per = {'name': u['name'], 'gender': u['gender'], 'age': u['age'], 'relation': '', 'appearance': u.get('appearance', ''), 'about': u['about'], 'image': u.get('image', ''),
           'img_prompt': u.get('img_prompt', '')}
    per.update({k: str(v)[:2000] for k, v in (persona or {}).items() if k in per})
    vars0 = {v['key']: v.get('default', 0) for v in b.get('vars') or []}
    c = {'id': new_id('c'), 'bot': bid, 'profile': active(), 'title': b['name'], 'created': time.time(), 'persona': per,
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


# ---------- modelos de personagem do usuário (data/templates.json): ponto de partida para o criador ----------
TPL_DROP = ('id', 'image', 'assets', 'fav', 'folders', 'profiles', 'default', 'created', 'updated', 'stats', 'name', '_warn')


def templates():
    return _read(_p('templates.json'), []) or []


def save_template(d):
    with _lock:
        name = str(d.get('name') or '').strip()[:60]
        if not name: raise ValueError('O modelo precisa de nome')
        src = d.get('data') if isinstance(d.get('data'), dict) else {}
        data = {k: v for k, v in src.items() if k not in TPL_DROP}
        if isinstance(data.get('members'), list):                # grupo: as fichas dos membros, sem rosto nem expressões
            data['members'] = [{k: v for k, v in m.items() if k not in ('mid', 'image', 'assets')} for m in data['members'] if isinstance(m, dict)]
        if len(json.dumps(data)) > 400_000: raise ValueError('modelo grande demais')
        ts = templates(); t = {'id': new_id('t'), 'name': name, 'group': bool(data.get('members')), 'data': data, 'at': time.time()}
        ts.append(t); _write(_p('templates.json'), ts); return t


def delete_template(tid):
    with _lock:
        ts = templates(); _write(_p('templates.json'), [t for t in ts if t['id'] != tid]); return {'ok': True}
