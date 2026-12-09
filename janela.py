#!/usr/bin/python3
"""Oniria em janela própria (GTK4 + WebKit), sem navegador: mesma página, mesmo visual.
Liga o servidor (que liga a memória e o modelo); fechar a janela desliga tudo e libera a placa.
Só Linux. Requer GTK4, libadwaita e WebKitGTK 6 (Arch: sudo pacman -S webkitgtk-6.0; Debian/Ubuntu: gir1.2-webkit-6.0).
Em outros sistemas (ou sem esses pacotes): python iniciar.py, que abre no navegador."""
import os, signal, subprocess, sys, urllib.request
# acentos (teclas mortas ´ ~ ^ `): no Wayland sem método de entrada (fcitx/ibus), o GTK4 usa o módulo 'wayland' e o WebKit perde a
# composição; o módulo 'simple' compõe sozinho. Quem usa fcitx/ibus já tem GTK_IM_MODULE definido e fica como está.
if not os.environ.get('GTK_IM_MODULE') or os.environ.get('GTK_IM_MODULE') == 'wayland': os.environ['GTK_IM_MODULE'] = 'simple'
import gi
gi.require_version('Gtk', '4.0'); gi.require_version('Adw', '1'); gi.require_version('WebKit', '6.0')
from gi.repository import Adw, Gdk, Gio, GLib, Gtk, WebKit

R = os.path.dirname(os.path.abspath(__file__))
URL = 'http://127.0.0.1:8095'
DOWN = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD) or os.path.expanduser('~')


def up(url):
    try:
        with urllib.request.urlopen(url, timeout=1) as r: return r.status == 200
    except Exception: return False


class App(Adw.Application):
    def __init__(self):
        super().__init__(application_id='local.oniria', flags=Gio.ApplicationFlags.DEFAULT_FLAGS)
        self.procs = []

    def do_activate(self):
        if self.get_active_window(): self.get_active_window().present(); return
        Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.FORCE_DARK)
        if not up(URL + '/api/status'):
            self.procs.append(subprocess.Popen([sys.executable, os.path.join(R, 'server.py')], cwd=R, start_new_session=True,
                                               stdout=open(os.path.join(R, 'logs', 'server.log'), 'a'), stderr=subprocess.STDOUT))
        self.win = Adw.ApplicationWindow(application=self, title='Oniria', default_width=1400, default_height=900); self.win.add_css_class('oni')
        self.view = WebKit.WebView(); bg = Gdk.RGBA(); bg.parse('rgba(0,0,0,0)'); self.view.set_background_color(bg)   # transparente: a página decide o fundo (translúcido)
        s = self.view.get_settings(); s.set_enable_developer_extras(False); s.set_javascript_can_access_clipboard(True)
        self.view.connect('context-menu', self.on_menu)
        self.view.get_network_session().connect('download-started', self.on_download)
        self.view.connect('decide-policy', self.on_policy)
        self.loading = Gtk.Box(); css = Gtk.CssProvider(); css.load_from_string('.oni-wait { background: rgba(10,9,16,.62); } window.oni { background: transparent; }')
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION); self.loading.add_css_class('oni-wait')
        self.stack = Gtk.Stack(); self.stack.add_named(self.loading, 'wait'); self.stack.add_named(self.view, 'web')
        self.win.set_content(self.stack); self.win.connect('close-request', self.on_close); self.win.present()
        GLib.timeout_add(250, self.wait_server)
        for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):   # morto de fora (logout, kill): desliga tudo do mesmo jeito
            GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, sig, self.on_signal)

    def wait_server(self):
        if up(URL + '/api/status'):
            self.view.load_uri(URL + '/?app=1'); self.stack.set_visible_child_name('web'); return False
        return True

    def on_menu(self, view, menu, hit):
        """botão direito: nada de Voltar/Recarregar/Inspecionar (cara de navegador); em texto, só copiar/colar/recortar"""
        if not (hit.context_is_editable() or hit.context_is_selection()): return True
        keep = {WebKit.ContextMenuAction.COPY, WebKit.ContextMenuAction.CUT, WebKit.ContextMenuAction.PASTE, WebKit.ContextMenuAction.DELETE,
                WebKit.ContextMenuAction.SELECT_ALL, WebKit.ContextMenuAction.SPELLING_GUESS, WebKit.ContextMenuAction.NO_GUESSES_FOUND,
                WebKit.ContextMenuAction.IGNORE_SPELLING, WebKit.ContextMenuAction.LEARN_SPELLING}
        for it in list(menu.get_items()):
            if it.get_stock_action() not in keep: menu.remove(it)
        return menu.get_n_items() == 0

    def on_policy(self, view, decision, kind):
        # links externos (chub.ai etc.) abrem no navegador do sistema; o app fica só com a página local
        if kind == WebKit.PolicyDecisionType.NEW_WINDOW_ACTION or kind == WebKit.PolicyDecisionType.NAVIGATION_ACTION:
            uri = decision.get_navigation_action().get_request().get_uri()
            if uri and uri.startswith('oniria://fechar'): decision.ignore(); GLib.idle_add(self.win.close); return True   # ⏻ na página: fecha o app
            if uri and not uri.startswith(URL) and not uri.startswith('about:') and uri.startswith('http'):
                Gtk.UriLauncher.new(uri).launch(self.win, None, None, None); decision.ignore(); return True
        return False

    def on_download(self, session, download):
        def dest(dl, suggested):
            path = os.path.join(DOWN, suggested or 'dreemy-like')
            base, ext = os.path.splitext(path); n = 1
            while os.path.exists(path): path = f'{base} ({n}){ext}'; n += 1
            dl.set_destination(path); return True
        download.connect('decide-destination', dest)
        download.connect('finished', lambda dl: self.toast('Salvo em ' + (dl.get_destination() or DOWN)))

    def toast(self, msg):
        self.view.evaluate_javascript(f'toast({msg!r})', -1, None, None, None, None, None)

    def on_signal(self):
        self.on_close(); self.quit(); return False

    def on_close(self, *_):
        try: urllib.request.urlopen(urllib.request.Request(URL + '/api/shutdown', method='POST'), timeout=3)   # modelo, memória e servidor
        except Exception: pass
        for p in self.procs:                                   # espera o servidor fechar sozinho; só então força
            try: p.wait(20)
            except Exception:
                try: os.killpg(p.pid, 15)
                except Exception: pass
        return False


if __name__ == '__main__':
    os.makedirs(os.path.join(R, 'logs'), exist_ok=True)
    App().run(sys.argv)
