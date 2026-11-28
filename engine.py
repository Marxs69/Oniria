"""Oniria — motor: acha/baixa o llama.cpp, liga e desliga os processos (Windows, Linux, macOS),
baixa modelos com progresso e lista pastas para o seletor de arquivos."""
import json, os, platform, shutil, signal, subprocess, sys, tarfile, threading, time, urllib.request, zipfile

import store

R = store.R
WIN = os.name == 'nt'
EXE = '.exe' if WIN else ''
UA = {'User-Agent': 'Oniria/1.0'}

# modelos recomendados (todos sem recusa: abliterated/heretic), do maior para o menor
CATALOG = [
    {'id': 'gemory26', 'name': 'Gemory 26B (roleplay)', 'vram': '16 GB', 'size': 13.3, 'kind': 'model',
     'url': 'https://huggingface.co/Abiray/Gemory-26B-A4B-GGUF/resolve/main/Gemory-26B-A4B-Q3_K_M.gguf'},
    {'id': 'gemma12', 'name': 'Gemma 4 12B Heretic', 'vram': '8–12 GB', 'size': 7.4, 'kind': 'model',
     'url': 'https://huggingface.co/culturerevolt/gemma-4-12b-heretic-abliterated-GGUF/resolve/main/gemma-4-12b-heretic-Q4_K_M.gguf'},
    {'id': 'qwen9', 'name': 'Qwen 3.5 9B abliterated', 'vram': '6–8 GB', 'size': 5.6, 'kind': 'model',
     'url': 'https://huggingface.co/mradermacher/Huihui-Qwen3.5-9B-abliterated-GGUF/resolve/main/Huihui-Qwen3.5-9B-abliterated.Q4_K_M.gguf'},
    {'id': 'nomic', 'name': 'Memória longa (nomic-embed)', 'vram': 'processador', 'size': 0.15, 'kind': 'emb',
     'url': 'https://huggingface.co/nomic-ai/nomic-embed-text-v1.5-GGUF/resolve/main/nomic-embed-text-v1.5.Q8_0.gguf'},
]


# ---------- caminhos ----------
def models_dir():
    d = store.config().get('models_dir') or os.path.join(R, 'models')
    os.makedirs(d, exist_ok=True); return d


def model_path(name):
    """nome simples = dentro da pasta de modelos; caminho absoluto = onde estiver"""
    if not name: return ''
    return name if os.path.isabs(name) else os.path.join(models_dir(), name)


def inside(path, folder):
    try: return os.path.commonpath([os.path.realpath(path), os.path.realpath(folder)]) == os.path.realpath(folder)
    except ValueError: return False


def find_llama():
    cfg = store.config(); c = cfg.get('llama_bin')
    if c and os.path.isfile(c): return c
    for base in (os.path.join(R, 'bin'),):
        for root, _, files in os.walk(base) if os.path.isdir(base) else []:
            if 'llama-server' + EXE in files: return os.path.join(root, 'llama-server' + EXE)
    return shutil.which('llama-server') or ''


def comfy_python(d):
    for p in (os.path.join(d, '.venv', 'bin', 'python'), os.path.join(d, '.venv', 'Scripts', 'python.exe'), os.path.join(d, 'venv', 'bin', 'python'),
              os.path.join(d, 'venv', 'Scripts', 'python.exe'), os.path.join(os.path.dirname(d), 'python_embeded', 'python.exe')):
        if os.path.isfile(p): return p
    return sys.executable


def comfy_ckpts():
    d = store.config().get('comfy_dir')
    if not d: return []
    cd = os.path.join(d, 'models', 'checkpoints')
    return sorted(f for f in os.listdir(cd) if f.endswith(('.safetensors', '.ckpt'))) if os.path.isdir(cd) else []


# ---------- processos ----------
PROCS = {}                                   # 'llm' | 'emb' | 'comfy' → Popen
LOAD = {'t0': None, 'error': '', 'phase': 'idle'}


def ok(url, path='/health'):
    try:
        with urllib.request.urlopen(url + path, timeout=2) as r: return r.status == 200
    except Exception: return False


def _spawn(key, cmd, log, cwd=None):
    os.makedirs(os.path.join(R, 'logs'), exist_ok=True)
    out = open(os.path.join(R, 'logs', log), 'a', encoding='utf-8', errors='replace')
    kw = {'creationflags': subprocess.CREATE_NEW_PROCESS_GROUP | getattr(subprocess, 'CREATE_NO_WINDOW', 0)} if WIN else {'start_new_session': True}
    PROCS[key] = subprocess.Popen(cmd, stdout=out, stderr=subprocess.STDOUT, cwd=cwd, **kw)
    return PROCS[key]


def stop(key):
    p = PROCS.pop(key, None)
    if not p or p.poll() is not None: return
    try:
        if WIN: p.terminate()
        else: os.killpg(p.pid, signal.SIGTERM)
        p.wait(15)
    except Exception:
        try: p.kill() if WIN else os.killpg(p.pid, signal.SIGKILL)
        except Exception: pass


def port(url):
    return url.rsplit(':', 1)[1].split('/')[0]


def start_llm(name=None):
    cfg = store.config()
    if name: cfg = store.set_config({'model': name})
    stop('llm'); _wait_down(cfg['llm_url'])
    if ok(cfg['llm_url']): raise RuntimeError(f"já existe outro modelo usando a porta {port(cfg['llm_url'])}; feche-o antes")
    llama, path = find_llama(), model_path(cfg['model'])
    if not llama: raise RuntimeError('falta o llama.cpp (configure ou baixe na tela inicial)')
    if not os.path.isfile(path): raise RuntimeError('modelo não encontrado: ' + path)
    LOAD.update(t0=time.time(), error='', phase='loading')
    p = _spawn('llm', [llama, '-m', path, '-ngl', str(cfg['gpu_layers']), '-c', str(cfg['ctx']), '-ctk', 'q8_0', '-ctv', 'q8_0', '-fa', 'on',
                       '--jinja', '--reasoning', 'off', '--cache-ram', '1024', '--host', '127.0.0.1', '--port', port(cfg['llm_url'])], 'llm.log')
    for _ in range(1200):
        if ok(cfg['llm_url']):
            took = time.time() - LOAD['t0']
            store.set_config({'load_secs': round(cfg.get('load_secs', took) * .6 + took * .4, 1)})
            LOAD.update(phase='ready'); return True
        if p.poll() is not None:
            LOAD.update(phase='error', error='o modelo fechou ao carregar (veja logs/llm.log; pouca memória de vídeo? tente um modelo menor)'); raise RuntimeError(LOAD['error'])
        time.sleep(0.25)
    LOAD.update(phase='error', error='o modelo demorou demais para carregar'); raise RuntimeError(LOAD['error'])


def start_emb():
    cfg = store.config(); path = model_path(cfg.get('emb_model'))
    stop('emb'); _wait_down(cfg['emb_url'])
    if not path or not os.path.isfile(path) or ok(cfg['emb_url']): return False
    llama = find_llama()
    if not llama: return False
    _spawn('emb', [llama, '-m', path, '-ngl', '0', '--embeddings', '-c', '8192', '-b', '8192', '-ub', '8192',
                   '--host', '127.0.0.1', '--port', port(cfg['emb_url'])], 'emb.log')
    return True


def _wait_down(url):
    for _ in range(40):
        if not ok(url): return
        time.sleep(0.25)


def start_comfy():
    cfg = store.config(); d = cfg.get('comfy_dir')
    if not d or not os.path.isfile(os.path.join(d, 'main.py')): raise RuntimeError('ComfyUI não configurado (menu do modelo → Imagens)')
    args = [comfy_python(d), 'main.py', '--listen', '127.0.0.1', '--port', port(cfg['comfy_url'])] + (cfg.get('comfy_args') or '').split()
    p = _spawn('comfy', args, 'comfy.log', cwd=d)
    for _ in range(720):
        if ok(cfg['comfy_url'], '/system_stats'): return p
        if p.poll() is not None: raise RuntimeError('o ComfyUI fechou ao abrir (veja logs/comfy.log)')
        time.sleep(0.5)
    raise RuntimeError('o ComfyUI demorou demais para abrir')


def stop_all():
    for k in list(PROCS): stop(k)


def boot():
    """ao abrir: liga memória e modelo se já estiverem configurados"""
    cfg = store.config()
    threading.Thread(target=start_emb, daemon=True).start()
    if find_llama() and os.path.isfile(model_path(cfg['model'])) and not ok(cfg['llm_url']):
        threading.Thread(target=lambda: _safe(start_llm), daemon=True).start()


def _safe(fn, *a):
    try: fn(*a)
    except Exception as e: print('erro:', e, file=sys.stderr)


# ---------- downloads (com progresso) ----------
DL = {}                                      # id → {done, total, state, error, name}


def _download(did, url, dest, name):
    DL[did] = {'done': 0, 'total': 0, 'state': 'baixando', 'error': '', 'name': name}
    tmp = dest + '.part'
    try:
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        have = os.path.getsize(tmp) if os.path.exists(tmp) else 0
        req = urllib.request.Request(url, headers=dict(UA, **({'Range': f'bytes={have}-'} if have else {})))
        with urllib.request.urlopen(req, timeout=60) as r, open(tmp, 'ab' if have and r.status == 206 else 'wb') as f:
            if r.status != 206: have = 0
            DL[did]['total'] = have + int(r.headers.get('Content-Length') or 0); DL[did]['done'] = have
            while True:
                b = r.read(1 << 20)
                if not b: break
                f.write(b); DL[did]['done'] += len(b)
        os.replace(tmp, dest); DL[did]['state'] = 'pronto'; return dest
    except Exception as e:
        DL[did].update(state='erro', error=str(e)); raise


def download_model(cid):
    item = next(x for x in CATALOG if x['id'] == cid)
    def run():
        try:
            dest = os.path.join(models_dir(), item['url'].rsplit('/', 1)[1])
            if not os.path.isfile(dest): _download(cid, item['url'], dest, item['name'])
            else: DL[cid] = {'done': 1, 'total': 1, 'state': 'pronto', 'error': '', 'name': item['name']}
            if item['kind'] == 'emb': store.set_config({'emb_model': os.path.basename(dest)}); start_emb()
            else: store.set_config({'model': os.path.basename(dest)})
        except Exception as e: print('download falhou:', e, file=sys.stderr)
    threading.Thread(target=run, daemon=True).start()


def llama_asset():
    s, m = platform.system(), platform.machine().lower()
    arm = m in ('arm64', 'aarch64')
    if s == 'Windows': return 'bin-win-vulkan-arm64.zip' if arm else 'bin-win-vulkan-x64.zip'
    if s == 'Darwin': return 'bin-macos-arm64.tar.gz' if arm else 'bin-macos-x64.tar.gz'
    return 'bin-ubuntu-vulkan-arm64.tar.gz' if arm else 'bin-ubuntu-vulkan-x64.tar.gz'


def download_llama():
    def run():
        did = 'llama'
        try:
            DL[did] = {'done': 0, 'total': 0, 'state': 'procurando', 'error': '', 'name': 'llama.cpp'}
            rels = json.load(urllib.request.urlopen(urllib.request.Request('https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=8', headers=UA), timeout=30))
            want = llama_asset(); asset = None
            for rel in rels:
                asset = next((a for a in rel['assets'] if a['name'].endswith(want) and a['name'].startswith('llama-')), None)
                if asset: break
            if not asset: raise RuntimeError('não achei o llama.cpp para este sistema (' + want + ')')
            arc = _download(did, asset['browser_download_url'], os.path.join(R, 'bin', 'dl', asset['name']), 'llama.cpp')
            DL[did]['state'] = 'extraindo'; dest = os.path.join(R, 'bin', asset['name'].split('-bin-')[0])
            if arc.endswith('.zip'):
                with zipfile.ZipFile(arc) as z: z.extractall(dest)
            else:
                with tarfile.open(arc) as t: t.extractall(dest, filter='data') if hasattr(tarfile, 'data_filter') else t.extractall(dest)
            for root, _, files in os.walk(dest):
                if 'llama-server' + EXE in files:
                    exe = os.path.join(root, 'llama-server' + EXE)
                    if not WIN: os.chmod(exe, 0o755)
                    store.set_config({'llama_bin': exe}); break
            else: raise RuntimeError('o pacote não tem llama-server')
            os.remove(arc); DL[did]['state'] = 'pronto'
        except Exception as e:
            DL.setdefault(did, {}).update(state='erro', error=str(e))
    threading.Thread(target=run, daemon=True).start()


# ---------- seletor de arquivos ----------
def shortcuts():
    home = os.path.expanduser('~'); out = []
    for name, p in (('Downloads', os.path.join(home, 'Downloads')), ('Transferências', os.path.join(home, 'Transferências')),
                    ('Pasta de modelos', models_dir()), ('Início', home)):
        if os.path.isdir(p) and p not in [x[1] for x in out]: out.append((name, p))
    if WIN:
        for L in 'CDEFG':
            if os.path.isdir(L + ':\\'): out.append((L + ':', L + ':\\'))
    return [{'name': n, 'path': p} for n, p in out]


def list_dir(d, exts):
    d = os.path.abspath(os.path.expanduser(d or os.path.join(os.path.expanduser('~'), 'Downloads')))
    if not os.path.isdir(d): d = os.path.expanduser('~')
    dirs, files = [], []
    try:
        for e in sorted(os.scandir(d), key=lambda e: e.name.lower()):
            if e.name.startswith('.'): continue
            try:
                if e.is_dir(): dirs.append(e.name)
                elif not exts or e.name.lower().endswith(tuple(exts)): files.append({'name': e.name, 'size': e.stat().st_size})
            except OSError: pass
    except OSError as e:
        return {'dir': d, 'parent': os.path.dirname(d), 'dirs': [], 'files': [], 'error': str(e), 'shortcuts': shortcuts()}
    return {'dir': d, 'parent': os.path.dirname(d) if os.path.dirname(d) != d else '', 'dirs': dirs, 'files': files, 'shortcuts': shortcuts(), 'sep': os.sep}


def use_file(kind, path, move=False):
    """escolha pelo '+': modelo, memória, checkpoint de imagem ou pasta do ComfyUI.
    move=True leva o arquivo para a pasta esperada; senão usa de onde está (com aviso na página)"""
    cfg = store.config()
    if kind == 'comfy_dir':
        if not os.path.isfile(os.path.join(path, 'main.py')): raise ValueError('essa pasta não tem o main.py do ComfyUI')
        store.set_config({'comfy_dir': path}); return {'ok': True}
    if not os.path.isfile(path): raise ValueError('arquivo não encontrado')
    if kind in ('model', 'emb'):
        if not path.lower().endswith('.gguf'): raise ValueError('o modelo precisa ser um arquivo .gguf')
        folder = models_dir()
    elif kind == 'ckpt':
        if not cfg.get('comfy_dir'): raise ValueError('escolha antes a pasta do ComfyUI')
        folder = os.path.join(cfg['comfy_dir'], 'models', 'checkpoints')
    else: raise ValueError('tipo inválido')
    if move and not inside(path, folder):
        os.makedirs(folder, exist_ok=True); dest = os.path.join(folder, os.path.basename(path)); shutil.move(path, dest); path = dest
    name = os.path.basename(path) if inside(path, folder) else path
    if kind == 'model': store.set_config({'model': name})
    elif kind == 'emb': store.set_config({'emb_model': name})
    elif kind == 'ckpt':
        if not inside(path, folder): raise ValueError('o ComfyUI só enxerga imagens na pasta models/checkpoints dele: escolha "Mover"')
        store.set_config({'comfy_ckpt': name})
    return {'ok': True, 'name': name}
