"""Oniria — atualização pelo próprio app: compara a versão local (VERSION) com a última Release do GitHub e,
se houver novidade, troca só os arquivos do programa. data/, models/, bin/ e logs/ nunca são tocados.
Instalação via git (sem mudanças locais): git pull. Instalação via ZIP: baixa o zip da Release e copia por cima,
com cópia de segurança dos arquivos antigos (restaurada se algo der errado)."""
import io, json, os, shutil, subprocess, tempfile, time, urllib.request, zipfile

R = os.path.dirname(os.path.abspath(__file__))
REPO = os.environ.get('ONIRIA_REPO', 'Marxs69/Oniria')
KEEP = {'data', 'models', 'bin', 'logs', 'notas', '.git', '.update-backup', '__pycache__'}   # nunca sobrescrever nem apagar
UA = {'User-Agent': 'Oniria-updater', 'Accept': 'application/vnd.github+json'}
_cache = {'t': 0, 'v': None}


def current():
    try: return open(os.path.join(R, 'VERSION'), encoding='utf-8').read().strip()
    except OSError: return '0.0.0'


def vt(v):
    out = []
    for p in str(v).lstrip('vV').split('.')[:3]:
        n = ''.join(ch for ch in p if ch.isdigit()); out.append(int(n or 0))
    return tuple(out + [0] * (3 - len(out)))


def check(force=False):
    """última Release publicada (cache de 1 h para não consultar o GitHub toda hora)"""
    if not force and _cache['v'] and time.time() - _cache['t'] < 3600: rel = _cache['v']
    else:
        req = urllib.request.Request(f'https://api.github.com/repos/{REPO}/releases/latest', headers=UA)
        rel = json.load(urllib.request.urlopen(req, timeout=15)); _cache.update(t=time.time(), v=rel)
    cur, new = current(), rel.get('tag_name', '').lstrip('vV')
    return {'current': cur, 'latest': new, 'newer': vt(new) > vt(cur), 'notes': rel.get('body') or '', 'url': rel.get('html_url', ''),
            'git': is_git(), 'zip': rel.get('zipball_url', '')}


def is_git():
    return os.path.isdir(os.path.join(R, '.git'))


def _git(*a):
    return subprocess.run(['git', '-C', R, *a], capture_output=True, text=True, timeout=120)


def apply():
    """atualiza; devolve {'ok': True, 'version': nova} ou levanta erro (com tudo restaurado)"""
    info = check(force=True)
    if not info['newer']: return {'ok': True, 'version': info['current'], 'nothing': True}
    if is_git():
        if _git('status', '--porcelain', '--untracked-files=no').stdout.strip():
            raise RuntimeError('a pasta tem mudanças locais no código (pasta de desenvolvimento?); atualize com git')
        r = _git('pull', '--ff-only')
        if r.returncode: raise RuntimeError('git pull falhou: ' + (r.stderr or r.stdout).strip()[:300])
        return {'ok': True, 'version': current()}
    # ZIP: baixa, confere e copia por cima, com cópia de segurança
    data = urllib.request.urlopen(urllib.request.Request(info['zip'], headers=UA), timeout=120).read()
    z = zipfile.ZipFile(io.BytesIO(data)); names = z.namelist()
    root = names[0].split('/')[0] + '/'
    if root + 'server.py' not in names or root + 'VERSION' not in names: raise RuntimeError('o pacote baixado não parece ser o Oniria')
    bak = os.path.join(R, '.update-backup', current() + '-' + time.strftime('%Y%m%d-%H%M%S')); os.makedirs(bak, exist_ok=True)
    written = []
    try:
        for n in names:
            rel = n[len(root):]
            if not rel or n.endswith('/') or rel.split('/')[0] in KEEP: continue
            dest = os.path.join(R, rel)
            if os.path.isfile(dest):
                os.makedirs(os.path.dirname(os.path.join(bak, rel)), exist_ok=True); shutil.copy2(dest, os.path.join(bak, rel))
            else: written.append(dest)
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with z.open(n) as src, open(dest + '.new', 'wb') as out: shutil.copyfileobj(src, out)
            os.replace(dest + '.new', dest)
    except Exception:
        for root_, _, files in os.walk(bak):                       # desfaz: volta os arquivos antigos
            for f in files:
                b = os.path.join(root_, f); shutil.copy2(b, os.path.join(R, os.path.relpath(b, bak)))
        for f in written:
            try: os.remove(f)
            except OSError: pass
        raise
    return {'ok': True, 'version': current(), 'backup': bak}
