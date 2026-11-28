#!/usr/bin/env python3
"""Oniria — servidor local (só biblioteca padrão). Página em http://127.0.0.1:8095
Fala com o llama-server (chat, porta 8090; embeddings, 8091) e com o ComfyUI (8188) para os rostos."""
import base64, json, math, os, random, re, sys, threading, time, urllib.request, urllib.error, urllib.parse, zlib, struct
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

import store, prompt

R = store.R
WEB = os.path.join(R, 'web')
PORT = int(os.environ.get('ONIRIA_PORT', '8095'))
MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
        '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json'}


# ---------- modelo, memória e imagens: o motor (engine.py) liga e desliga os processos ----------
import engine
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
    steps.append({'k': 'llm', 'name': f"Modelo na placa · {os.path.basename(cfg['model']).replace('.gguf', '')} ({gb:.1f} GB)", 'done': llm, 'pct': mp})
    pct = .05 + ((.10 if emb else 0) if has_emb else .10) + .85 * mp
    cur = next((x for x in steps if not x['done']), None)
    label = 'Pronto' if not cur else ('Carregando o modelo na placa' if cur['k'] == 'llm' else 'Ligando a memória longa')
    return {'ready': llm, 'pct': round(min(1, pct), 3), 'eta': eta, 'label': label, 'steps': steps, 'error': LOAD['error'] if LOAD['phase'] == 'error' else '',
            'setup': setup_info()}


def setup_info():
    cfg = store.config(); path = engine.model_path(cfg['model'])
    return {'llama': bool(engine.find_llama()), 'model': bool(path and os.path.isfile(path)), 'emb': bool(cfg.get('emb_model') and os.path.isfile(engine.model_path(cfg['emb_model']))),
            'comfy': bool(cfg.get('comfy_dir')), 'catalog': engine.CATALOG, 'downloads': engine.DL, 'asset': engine.llama_asset()}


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


def complete(messages, max_tokens=800):
    cfg = store.config()
    body = dict(sampling(cfg), messages=messages, max_tokens=max_tokens, stream=False, temperature=0.4)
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


def mem_index(c, b):
    """vetoriza as mensagens que já saíram da janela protegida (as últimas N nunca entram)"""
    cfg = store.config()
    if not llm_ok(cfg['emb_url']): return
    m = store.mem(c['id']); done = m.get('upto', 0); msgs = c['msgs']; upto = max(0, len(msgs) - cfg['rag_protect'])
    if upto <= done: return
    per = c.get('persona') or {}; chunk, chunks, start = [], [], done
    for i in range(done, upto):
        x = msgs[i]
        if x['role'] == 'intro': continue
        who = b['name'] if x['role'] == 'bot' else (per.get('name') or 'Você')
        chunk.append(f"{who}: {x['text']}")
        if sum(len(s) for s in chunk) >= 1500 or i == upto - 1:
            chunks.append((start, i + 1, '\n'.join(chunk))); chunk = []; start = i + 1
    if not chunks: return
    vecs = embed(['search_document: ' + t for _, _, t in chunks])
    for (a, z, t), v in zip(chunks, vecs):
        m['chunks'].append({'a': a, 'z': z, 'text': t, 'v': [round(x, 5) for x in norm(v)]})
    m['upto'] = upto; store.save_mem(c['id'], m)


def mem_recall(c):
    cfg = store.config(); m = store.mem(c['id'])
    if not m['chunks'] or not llm_ok(cfg['emb_url']): return []
    q = '\n'.join(x['text'] for x in c['msgs'][-5:] if x['role'] != 'intro')
    qv = norm(embed(['search_query: ' + q])[0])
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


def after_reply(cid):
    """trabalho de fundo depois de cada resposta: resumo e memória vetorial"""
    try:
        c = store.chat(cid); b = store.bot(c['bot'])
        if maybe_summarize(c, b): store.save_chat(c)
        mem_index(c, b)
    except Exception as e:
        print('pós-resposta:', e, file=sys.stderr)


# ---------- rostos (v0.3): ComfyUI ----------
STYLE_TAGS = {
    'anime': 'anime coloring, clean lineart',
    'semi-realista': 'semi-realistic, detailed shading, soft lighting',
    'pintura': 'painterly, oil painting, brush strokes',
    'aquarela': 'watercolor, traditional media',
    'sombrio': 'dark fantasy, dramatic lighting, gothic',
    'cyberpunk': 'cyberpunk, neon lights, futuristic',
}
NEG = ('lowres, bad anatomy, bad hands, extra digits, fewer digits, cropped, worst quality, low quality, signature, watermark, '
       'username, text, blurry, child, loli, shota, multiple views')


def comfy_portrait(style, desc, seed=None):
    cfg = store.config(); seed = seed if seed is not None else random.randint(1, 2 ** 31)
    ckpt = cfg.get('comfy_ckpt') or (engine.comfy_ckpts() or [''])[0]
    if not ckpt: raise RuntimeError('nenhum modelo de imagem na pasta checkpoints do ComfyUI (menu do modelo → Imagens)')
    pos = f"masterpiece, high score, great score, absurdres, upper body, portrait, looking at viewer, {STYLE_TAGS.get(style, style)}, {desc}"
    flow = {
        '1': {'class_type': 'CheckpointLoaderSimple', 'inputs': {'ckpt_name': ckpt}},
        '2': {'class_type': 'CLIPTextEncode', 'inputs': {'text': pos, 'clip': ['1', 1]}},
        '3': {'class_type': 'CLIPTextEncode', 'inputs': {'text': NEG, 'clip': ['1', 1]}},
        '4': {'class_type': 'EmptyLatentImage', 'inputs': {'width': 896, 'height': 1152, 'batch_size': 1}},
        '5': {'class_type': 'KSampler', 'inputs': {'model': ['1', 0], 'positive': ['2', 0], 'negative': ['3', 0], 'latent_image': ['4', 0],
              'seed': seed, 'steps': 28, 'cfg': 5.0, 'sampler_name': 'euler_ancestral', 'scheduler': 'normal', 'denoise': 1.0}},
        '6': {'class_type': 'VAEDecode', 'inputs': {'samples': ['5', 0], 'vae': ['1', 2]}},
        '7': {'class_type': 'SaveImage', 'inputs': {'images': ['6', 0], 'filename_prefix': 'dreemy'}},
    }
    req = urllib.request.Request(cfg['comfy_url'] + '/prompt', data=json.dumps({'prompt': flow}).encode(), headers={'Content-Type': 'application/json'})
    pid = json.load(urllib.request.urlopen(req, timeout=30))['prompt_id']
    for _ in range(600):
        time.sleep(1)
        h = json.load(urllib.request.urlopen(cfg['comfy_url'] + '/history/' + pid, timeout=10))
        if pid in h:
            for node in h[pid]['outputs'].values():
                for im in node.get('images', []):
                    q = f"/view?filename={urllib.parse.quote(im['filename'])}&subfolder={urllib.parse.quote(im['subfolder'])}&type={im['type']}"
                    data = urllib.request.urlopen(cfg['comfy_url'] + q, timeout=30).read()
                    return save_image(data, '.png')
            raise RuntimeError('o ComfyUI terminou sem imagem')
    raise RuntimeError('o ComfyUI demorou demais')


IMG_LOCK = threading.Lock()


def portrait_swap(style, desc):
    """o chat e o ComfyUI quase nunca cabem juntos na placa: desliga o modelo, gera, desliga o ComfyUI e volta o modelo"""
    with IMG_LOCK:
        if comfy_ok(): return comfy_portrait(style, desc)
        had_llm = llm_ok(store.config()['llm_url'])
        engine.stop('llm')
        try:
            engine.start_comfy(); return comfy_portrait(style, desc)
        finally:
            engine.stop('comfy')
            if had_llm: threading.Thread(target=lambda: engine._safe(engine.start_llm), daemon=True).start()


def save_image(data, ext):
    d = os.path.join(store.D, 'images'); os.makedirs(d, exist_ok=True)
    name = store.new_id('i') + ext
    with open(os.path.join(d, name), 'wb') as f: f.write(data)
    return name


# ---------- cartões Character Card V2 (v0.3) ----------
def to_card(b):
    desc = '\n'.join(f"{k}: {v}" for k, v in [('Idade', b['age']), ('Gênero', b['gender']), ('Identidade', b['identity']), ('Mundo', b['world']),
                                              ('Papel', b['role']), ('Aparência', b['appearance']), ('Passado', b['background'])] if v)
    gs = b.get('greetings') or []
    return {'spec': 'chara_card_v2', 'spec_version': '2.0', 'data': {
        'name': b['name'], 'description': desc, 'personality': b['personality'], 'scenario': b['intro'],
        'first_mes': gs[0] if gs else '', 'alternate_greetings': gs[1:], 'mes_example': b['examples'],
        'creator_notes': b['short'], 'system_prompt': b['system_extra'], 'post_history_instructions': b['note'],
        'tags': ([b['category']] if b['category'] else []) + b['tags'], 'creator': '', 'character_version': '1',
        'character_book': {'entries': [{'keys': e['keys'], 'content': e['text'], 'enabled': True, 'insertion_order': i} for i, e in enumerate(b['lore'])]} if b['lore'] else None,
        'extensions': {'dreemy_like': {k: b[k] for k in ('short', 'img_style', 'img_prompt', 'age', 'gender', 'identity', 'world', 'role', 'appearance',
                                                         'background', 'interaction', 'intro', 'game', 'modules', 'style', 'secrets', 'category', 'tags', 'facts')}}}}


def from_card(card):
    d = card.get('data', card) if isinstance(card, dict) else {}
    ext = (d.get('extensions') or {}).get('dreemy_like')
    b = store.blank_bot()
    if ext:
        b.update(ext)
    else:
        b['appearance'] = d.get('description', '')
        b['intro'] = d.get('scenario', '')
        b['short'] = (d.get('creator_notes') or d.get('description') or '')[:160]
        b['tags'] = d.get('tags') or []
    b['name'] = d.get('name', '') or 'Sem nome'
    b['personality'] = d.get('personality', '') or b['personality']
    b['greetings'] = [x for x in [d.get('first_mes', '')] + list(d.get('alternate_greetings') or []) if x]
    b['examples'] = d.get('mes_example', '')
    b['system_extra'] = d.get('system_prompt', '')
    b['note'] = d.get('post_history_instructions', '')
    book = d.get('character_book') or {}
    b['lore'] = [{'keys': e.get('keys') or [], 'text': e.get('content', '')} for e in (book.get('entries') or []) if e.get('content')]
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


def png_with_card(png, card):
    raw = base64.b64encode(json.dumps(card, ensure_ascii=False).encode()).decode()
    body = b'chara\0' + raw.encode('latin-1')
    chunk = struct.pack('>I', len(body)) + b'tEXt' + body + struct.pack('>I', zlib.crc32(b'tEXt' + body) & 0xffffffff)
    end = png.rfind(b'IEND') - 4
    return png[:end] + chunk + png[end:]


# ---------- HTTP ----------
class H(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a): pass

    def send_json(self, obj, code=200):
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

    def do_GET(self):
        u = urlparse(self.path); p = u.path; q = parse_qs(u.query)
        try:
            if p == '/' or p == '/index.html': return self.send_file(os.path.join(WEB, 'index.html'))
            if p.startswith('/web/'):
                f = os.path.normpath(os.path.join(WEB, p[5:]))
                return self.send_file(f) if f.startswith(WEB) else self.send_json({'error': 'não'}, 403)
            if p.startswith('/img/'):
                name = os.path.basename(p[5:]); return self.send_file(os.path.join(store.D, 'images', name))
            if p == '/api/loading': return self.send_json(loading_info())
            if p == '/api/setup': return self.send_json(setup_info())
            if p == '/api/models': return self.send_json({'models': model_list(), 'dir': engine.models_dir(), 'comfy_dir': store.config().get('comfy_dir', ''),
                                                          'ckpts': engine.comfy_ckpts(), 'ckpt': store.config().get('comfy_ckpt', '')})
            if p == '/api/files': return self.send_json(engine.list_dir(q.get('dir', [''])[0], [x for x in q.get('ext', [''])[0].split(',') if x]))
            if p == '/api/status':
                cfg = store.config()
                return self.send_json({'llm': llm_ok(cfg['llm_url']), 'emb': llm_ok(cfg['emb_url']), 'comfy': comfy_ok(), 'model': os.path.basename(cfg['model'] or ''),
                                       'loading': LOAD['phase'] == 'loading', 'has_comfy': bool(cfg.get('comfy_dir'))})
            if p == '/api/config': return self.send_json(store.config())
            if p == '/api/user': return self.send_json(store.user())
            if p == '/api/bots': return self.send_json(store.bots())
            if p.startswith('/api/bots/') and p.endswith('/card.json'):
                b = store.bot(p.split('/')[3])
                if not b: return self.send_json({'error': 'não existe'}, 404)
                data = json.dumps(to_card(b), ensure_ascii=False, indent=1).encode(); fn = re.sub(r'[^\w.-]+', '_', b['name']) + '.json'
                self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Disposition', f'attachment; filename="{fn}"')
                self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data); return
            if p.startswith('/api/bots/') and p.endswith('/card.png'):
                b = store.bot(p.split('/')[3])
                if not b or not b.get('image', '').endswith('.png'): return self.send_json({'error': 'o bot precisa de um rosto PNG'}, 400)
                with open(os.path.join(store.D, 'images', b['image']), 'rb') as f: png = f.read()
                data = png_with_card(png, to_card(b)); fn = re.sub(r'[^\w.-]+', '_', b['name']) + '.png'
                self.send_response(200); self.send_header('Content-Type', 'image/png'); self.send_header('Content-Disposition', f'attachment; filename="{fn}"')
                self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data); return
            if p.startswith('/api/bots/'):
                b = store.bot(p.split('/')[3]); return self.send_json(b) if b else self.send_json({'error': 'não existe'}, 404)
            if p == '/api/chats': return self.send_json(store.chats(q.get('bot', [None])[0]))
            if p.startswith('/api/chats/'):
                c = store.chat(p.split('/')[3]); return self.send_json(c) if c else self.send_json({'error': 'não existe'}, 404)
            return self.send_json({'error': 'não encontrado'}, 404)
        except ValueError as e:
            return self.send_json({'error': str(e)}, 400)

    def do_DELETE(self):
        p = urlparse(self.path).path
        try:
            if p.startswith('/api/bots/'): store.delete_bot(p.split('/')[3]); return self.send_json({'ok': True})
            if p.startswith('/api/chats/'): store.delete_chat(p.split('/')[3]); return self.send_json({'ok': True})
        except ValueError as e:
            return self.send_json({'error': str(e)}, 400)
        return self.send_json({'error': 'não encontrado'}, 404)

    def do_POST(self):
        p = urlparse(self.path).path
        try:
            if p == '/api/config': return self.send_json(store.set_config(self.jbody()))
            if p == '/api/model':                                # troca o modelo (a página mostra a tela de loading)
                d = self.jbody(); name = d.get('model')
                if d.get('kind') == 'emb':
                    store.set_config({'emb_model': name}); threading.Thread(target=engine.start_emb, daemon=True).start(); return self.send_json(store.config())
                store.set_config({'model': name}); threading.Thread(target=lambda: engine._safe(engine.start_llm), daemon=True).start(); time.sleep(0.3)
                return self.send_json(store.config())
            if p == '/api/use':                                  # escolha pelo '+'
                d = self.jbody(); res = engine.use_file(d['kind'], d['path'], bool(d.get('move')))
                if d['kind'] == 'model': threading.Thread(target=lambda: engine._safe(engine.start_llm), daemon=True).start()
                if d['kind'] == 'emb': threading.Thread(target=engine.start_emb, daemon=True).start()
                return self.send_json(res)
            if p == '/api/ckpt': store.set_config({'comfy_ckpt': self.jbody().get('name', '')}); return self.send_json({'ok': True})
            if p == '/api/download':
                d = self.jbody()
                if d.get('what') == 'llama': engine.download_llama()
                else: engine.download_model(d['id'])
                return self.send_json({'ok': True})
            if p == '/api/start': threading.Thread(target=engine.boot, daemon=True).start(); return self.send_json({'ok': True})
            if p == '/api/shutdown':                               # botão ⏻: desliga modelo, memória e o próprio servidor
                engine.stop_all(); self.send_json({'ok': True})   # desliga antes de responder: quem chamou pode fechar em seguida
                threading.Timer(0.3, lambda: os._exit(0)).start(); return
            if p == '/api/user': return self.send_json(store.set_user(self.jbody()))
            if p == '/api/bots': return self.send_json(store.save_bot(self.jbody()))
            if re.fullmatch(r'/api/bots/[a-z0-9_-]+', p): return self.send_json(store.save_bot(self.jbody(), p.split('/')[3]))
            if p == '/api/import':
                raw = self.body()
                if raw[:8] == b'\x89PNG\r\n\x1a\n':
                    t = png_text_chunks(raw); card = json.loads(base64.b64decode(t.get('ccv3') or t['chara']).decode('utf-8'))
                    b = from_card(card); b['image'] = save_image(raw, '.png')
                else:
                    b = from_card(json.loads(raw))
                return self.send_json(store.save_bot(b))
            if p == '/api/upload':
                raw = self.body(); ext = '.png' if raw[:4] == b'\x89PNG' else '.webp' if raw[8:12] == b'WEBP' else '.jpg'
                return self.send_json({'image': save_image(raw, ext)})
            if p == '/api/portrait':
                d = self.jbody(); return self.send_json({'image': portrait_swap(d.get('style', 'anime'), d.get('prompt', ''))})
            if p == '/api/chats':
                d = self.jbody(); return self.send_json(store.new_chat(d['bot'], d.get('persona')))
            m = re.fullmatch(r'/api/chats/([a-z0-9_-]+)/(send|regen|continue|edit|cut|persona|facts|state)', p)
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
        b = store.bot(c['bot']); d = self.jbody()
        if act == 'edit':
            i = int(d['i']); c['msgs'][i]['text'] = str(d['text']); return self.send_json(store.save_chat(c))
        if act == 'cut':                                          # apaga dali para baixo
            c['msgs'] = c['msgs'][:int(d['i'])]; c['summarized'] = min(c.get('summarized', 0), len(c['msgs']))
            m = store.mem(cid); m['chunks'] = [x for x in m['chunks'] if x['z'] <= len(c['msgs'])]; m['upto'] = min(m.get('upto', 0), len(c['msgs'])); store.save_mem(cid, m)
            return self.send_json(store.save_chat(c))
        if act == 'persona':
            c['persona'].update({k: str(v)[:2000] for k, v in d.items() if k in c['persona']}); return self.send_json(store.save_chat(c))
        if act == 'facts':
            c['facts'] = [str(x)[:500] for x in d.get('facts', []) if str(x).strip()][:40]; return self.send_json(store.save_chat(c))
        if act == 'state':
            st = c.setdefault('state', {})
            if 'affinity' in d: st['affinity'] = max(-100, min(100, int(d['affinity'])))
            if 'unlocked' in d: st['unlocked'] = max(0, min(5, int(d['unlocked'])))
            return self.send_json(store.save_chat(c))
        if act == 'send':
            text = str(d.get('text', '')).strip()
            if text: c['msgs'].append({'role': 'user', 'text': text})
        elif act == 'regen':
            if c['msgs'] and c['msgs'][-1]['role'] == 'bot':
                last = c['msgs'].pop(); c.setdefault('alts', []).append(last['text'])
                if last.get('aff'): c['state']['affinity'] = c['state'].get('affinity', 0) - last['aff']
        return self.stream_reply(c, b, cont=(act == 'continue'))

    def stream_reply(self, c, b, cont=False):
        cfg = store.config()
        recalled = []
        try: recalled = mem_recall(c)
        except Exception as e: print('lembrança falhou:', e, file=sys.stderr)
        msgs, info = prompt.build(b, c, cfg, recalled)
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
            try: ev({'error': 'O modelo está desligado (' + str(e.reason) + ').'})
            except Exception: pass
            store.save_chat(c); return
        text, thought, daff = prompt.parse_reply(''.join(out))
        if text:
            if cont and c['msgs'] and c['msgs'][-1]['role'] == 'bot':
                c['msgs'][-1]['text'] += ' ' + text
            else:
                msg = {'role': 'bot', 'text': text}
                if thought: msg['thought'] = thought
                if (b.get('modules') or {}).get('affinity') and daff:
                    st = c.setdefault('state', {}); st['affinity'] = max(-100, min(100, st.get('affinity', 0) + daff)); msg['aff'] = daff
                c['msgs'].append(msg)
        store.save_chat(c)
        try: ev({'done': True, 'chat': c})
        except Exception: pass
        threading.Thread(target=after_reply, args=(c['id'],), daemon=True).start()


def comfy_ok():
    try:
        with urllib.request.urlopen(store.config()['comfy_url'] + '/system_stats', timeout=2) as r: return r.status == 200
    except Exception: return False


if __name__ == '__main__':
    os.makedirs(store.D, exist_ok=True)
    if not store.bots():                                         # primeira vez: bots de exemplo
        ex = os.path.join(R, 'exemplos')
        for f in sorted(os.listdir(ex)) if os.path.isdir(ex) else []:
            try:
                raw = open(os.path.join(ex, f), 'rb').read()
                if f.endswith('.png'):
                    t = png_text_chunks(raw); b = from_card(json.loads(base64.b64decode(t['chara']).decode('utf-8'))); b['image'] = save_image(raw, '.png')
                else: b = from_card(json.loads(raw))
                store.save_bot(b)
            except Exception as e: print('exemplo', f, e, file=sys.stderr)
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
