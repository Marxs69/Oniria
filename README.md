<p align="center"><img src="web/oniria.svg" width="88" alt=""></p>
<h1 align="center">Oniria</h1>
<p align="center">Chat de personagens com IA, 100% local: liberdade total e memória longa.<br><i>Local AI character chat — uncensored, with long-term memory.</i></p>

---

- **Seu PC, suas conversas.** Nada sai da máquina: modelo, bots e conversas ficam com você.
- **Sem filtros.** Usa modelos *abliterated* (sem recusa) e não põe censura por cima.
- **Profundidade.** Resumo automático, fatos fixos, busca nas conversas antigas e lorebook: o bot lembra de coisas de centenas de mensagens atrás.
- **Bots completos.** Criador com identidade, mundo, aparência, personalidade, passado, saudações, regras de jogo e módulos: monólogo interior, segredos por nível de acesso, afinidade e estilo de resposta.
- **Compatível.** Importa e exporta cartões *Character Card V2* (`.png`/`.json`) do chub.ai e do SillyTavern.
- **Rostos (opcional).** Gera o retrato do bot pelo ComfyUI.

## Instalar e abrir

Precisa de **Python 3.9+** ([python.org](https://www.python.org/downloads/); no Windows marque *Add Python to PATH*) e de uma placa de vídeo com Vulkan (AMD, NVIDIA ou Intel) ou um Mac com chip Apple.

```
git clone https://github.com/Marxs69/Oniria.git
cd Oniria
python iniciar.py
```

O navegador abre sozinho. Na primeira vez, a tela **Antes de conversar** baixa o motor (llama.cpp) e um modelo com um clique:

| Modelo | Arquivo | Placa de vídeo |
|---|---|---|
| Gemory 26B (feito para roleplay) | 13,3 GB | 16 GB |
| Gemma 4 12B Heretic | 7,4 GB | 8–12 GB |
| Qwen 3.5 9B abliterated | 5,6 GB | 6–8 GB |

Já tem um `.gguf`? Use **+ Já tenho um arquivo .gguf**. Para desligar, use o botão ⏻ ou Ctrl+C no terminal.

**Linux, em janela própria (sem navegador):** `python3 janela.py` (precisa de GTK4, libadwaita e WebKitGTK 6; no Arch `sudo pacman -S webkitgtk-6.0`, no Debian/Ubuntu `sudo apt install gir1.2-webkit-6.0 gir1.2-adw-1`).

## Dicas
- **Trocar de modelo, de memória ou de imagens:** no botão do modelo, no topo. O **+** escolhe um arquivo de qualquer pasta (começa em Downloads); se ele estiver fora da pasta `models/`, o app avisa e oferece mover.
- **Imagens:** aponte a pasta do seu [ComfyUI](https://github.com/comfyanonymous/ComfyUI) no mesmo menu. O app desliga o chat enquanto gera, porque os dois raramente cabem juntos na placa.
- **Importar bots:** botão *Importar* (explica onde achar e como).
- Seus dados ficam em `data/`; os modelos, em `models/`. Nenhum dos dois vai para o git.

## English (short)
Run `python iniciar.py`; on first launch the app downloads llama.cpp and a model of your choice. Everything runs locally. The UI is in Brazilian Portuguese.

## Licença
MIT. Os modelos têm licenças próprias: confira na página de cada um.
