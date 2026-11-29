<p align="center"><img src="web/oniria.svg" width="88" alt=""></p>
<h1 align="center">Oniria</h1>
<p align="center">Local AI character chat: total freedom and long-term memory, running entirely on your computer.<br>
<i>English · <a href="#resumo-em-português">Português</a></i></p>

---

- **Private.** Everything stays on your computer: the model, your bots and your chats.
- **Unfiltered.** Uses *abliterated* models (no refusals) and adds no censorship on top.
- **Deep.** Automatic summaries, pinned facts, search through old messages and a lorebook: bots remember things from hundreds of messages ago.
- **Rich characters.** A creator with identity, world, appearance, personality, background, greetings, game rules and modules: inner monologue, secrets unlocked by access level, an affinity meter and a reply style.
- **Ready to chat.** Comes with four characters, each showing off different features: Marie (manipulative industrial heiress, access-level secrets), Sora (shy neighbor with a secret crush, inner monologue and affinity), Vex (cyberpunk hacker-mercenary, mission-style scenes) and Elowen (elven druid, choice-driven fantasy RPG).
- **Compatible.** Imports and exports *Character Card V2* files (`.png`/`.json`) from chub.ai, SillyTavern and similar apps.
- **Portraits (optional).** Generates the bot's face with ComfyUI or Stable Diffusion WebUI (A1111/Forge), or you can upload any image.
- **Many languages.** The interface is in English and Portuguese (EN/PT button at the top). Bots reply in the language you write in: tested with Gemory 26B in English, Portuguese, Spanish, French, German, Italian, Russian, Japanese, Korean and Chinese, all with natural roleplay. Smaller models do best in English, Portuguese and Spanish.

## Install and open

You need:
- **Python 3.9 or newer** ([python.org](https://www.python.org/downloads/)). On Windows, tick *Add Python to PATH* during installation.
- A graphics card with **Vulkan** support (most AMD, NVIDIA and Intel cards from the last ~8 years) or a Mac with an Apple chip.

Then, in a terminal:

```
git clone https://github.com/Marxs69/Oniria.git
cd Oniria
python iniciar.py
```

No git? Download the ZIP from the green **Code** button on GitHub, unzip it, open a terminal in that folder and run `python iniciar.py` (on Linux/macOS it may be `python3`).

Your browser opens on its own. The first time, the **Before you chat** screen guides you:

1. **Engine:** downloads llama.cpp, the program that runs the model, in the right version for your system.
2. **Chat model:** pick one based on your graphics card's memory (VRAM):

   | Model | Download | Graphics card |
   |---|---|---|
   | Gemory 26B (made for roleplay) | 13.3 GB | 16 GB |
   | Gemma 4 12B Heretic | 7.4 GB | 8–12 GB |
   | Qwen 3.5 9B abliterated | 5.6 GB | 6–8 GB |

   Not sure about your VRAM? Start with the smallest; you can switch later.
3. **Long-term memory (optional, 150 MB):** lets bots recall very old messages. It runs on the processor.

Then click **Start**. The next times, `python iniciar.py` opens straight into the app.

## Tips

- **Already have a model?** Any chat model in `.gguf` format works (search Hugging Face for "GGUF"). On the first screen use **+ I already have a .gguf file**, or later the model button at the top → **Choose a .gguf file…**. The file picker starts in your Downloads folder. If the file is outside the app's `models` folder, Oniria warns you and offers to move it there, so cleaning up Downloads won't break anything.
- **Switching models:** click the model name at the top. A loading screen shows progress while the new model loads.
- **Closing:** use the ⏻ button at the top, or press Ctrl+C in the terminal where you ran `iniciar.py`. Both shut down the model and free your graphics card. Just closing the browser tab leaves the model running in the background.
- **Portraits:** in the model menu → *Images*, choose:
  - **ComfyUI**: point to your ComfyUI folder; Oniria opens it only while generating;
  - **Stable Diffusion WebUI** (A1111, Forge, SD.Next…): open it yourself with the `--api` option and confirm the address (default `http://127.0.0.1:7860`);
  - **None**: just upload images in the bot creator.

  While a portrait is generated, the chat pauses, because both rarely fit on the graphics card at once.
- **Importing bots:** the *Import* button explains where to find character cards and how to bring them in.
- **Slow or crashing?** Use a smaller model or lower the reply length in the side panel → *Model*.
- **Linux, in its own window (no browser):** run `python3 janela.py` instead of `iniciar.py`. It needs GTK 4, libadwaita and WebKitGTK 6:
  - Arch: `sudo pacman -S webkitgtk-6.0 libadwaita`
  - Debian/Ubuntu: `sudo apt install gir1.2-webkit-6.0 gir1.2-adw-1`

  Closing the window shuts everything down.

## Resumo em português

O **Oniria** é um chat de personagens com IA que roda inteiro no seu computador: sem filtros (modelos *abliterated*), com memória longa (resumo automático, fatos fixos, busca nas conversas antigas e lorebook) e um criador de bots completo, com monólogo interior, segredos por nível de acesso e afinidade. Já vem com quatro personagens (Marie, Sora, Vex e Elowen), cada uma mostrando recursos diferentes. Importa e exporta cartões do chub.ai e do SillyTavern. A interface tem **português e inglês** (botão PT/EN no topo), e o bot responde na língua em que você escrever: testado em português, inglês, espanhol, francês, alemão, italiano, russo, japonês, coreano e chinês.

**Como usar:** instale o [Python 3.9+](https://www.python.org/downloads/) (no Windows marque *Add Python to PATH*), baixe o projeto (`git clone` ou o ZIP do botão verde *Code*) e rode `python iniciar.py`. O navegador abre sozinho e a tela **Antes de conversar** baixa o motor e um modelo do tamanho da sua placa de vídeo. Para desligar, use o botão ⏻ ou Ctrl+C no terminal. Já tem um `.gguf`? Use **+ Já tenho um arquivo .gguf**. Rostos dos bots: ComfyUI, Stable Diffusion WebUI ou enviar uma imagem, no menu do modelo → *Imagens*.

## License
MIT. Models have their own licenses; check each model's page.
