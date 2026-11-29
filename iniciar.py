#!/usr/bin/env python3
"""Oniria — abre no navegador (Windows, Linux, macOS). Uso: python iniciar.py
Liga o servidor (que liga a memória e o modelo) e abre http://127.0.0.1:8095. Ctrl+C ou o botão ⏻ desligam tudo."""
import os, signal, subprocess, sys, time, urllib.request, webbrowser

R = os.path.dirname(os.path.abspath(__file__))
PORT = os.environ.get('ONIRIA_PORT', '8095'); URL = f'http://127.0.0.1:{PORT}'


def up():
    try:
        with urllib.request.urlopen(URL + '/api/status', timeout=1) as r: return r.status == 200
    except Exception: return False


def main():
    if sys.version_info < (3, 9): sys.exit('O Oniria precisa do Python 3.9 ou mais novo.')
    os.makedirs(os.path.join(R, 'logs'), exist_ok=True)
    proc = None
    if not up():
        log = open(os.path.join(R, 'logs', 'server.log'), 'a', encoding='utf-8')
        proc = subprocess.Popen([sys.executable, os.path.join(R, 'server.py')], cwd=R, stdout=log, stderr=subprocess.STDOUT)
        for _ in range(100):
            if up(): break
            if proc.poll() is not None: sys.exit('O servidor não abriu: veja logs/server.log')
            time.sleep(0.1)
    def _stop(*_): raise KeyboardInterrupt
    for name in ('SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'):
        if hasattr(signal, name):
            try: signal.signal(getattr(signal, name), _stop)   # Ctrl+C, fechar o terminal ou kill: desliga tudo
            except (ValueError, OSError): pass
    print(f'Oniria aberto em {URL}  (Ctrl+C para desligar)')
    if not os.environ.get('ONIRIA_NOBROWSER'): webbrowser.open(URL)
    try:
        while (proc.poll() is None) if proc else up(): time.sleep(1)   # servidor já aberto antes: acompanha até ele desligar
    except KeyboardInterrupt:
        pass
    finally:
        try: urllib.request.urlopen(urllib.request.Request(URL + '/api/shutdown', method='POST'), timeout=5)
        except Exception: pass
        print('Desligado.')


if __name__ == '__main__':
    main()
