<p align="center"><img src="web/oniria.svg" width="88" alt=""></p>
<h1 align="center">Oniria</h1>
<p align="center">Local AI character chat: total freedom and long-term memory, running entirely on your computer.<br>
<b>Available in:</b> English, Português, Español, Français, Deutsch, Русский, 日本語, 한국어, 中文<br>
<i>English · <a href="#resumo-em-português">Português</a> · <a href="#resumen-en-español">Español</a> · <a href="#résumé-en-français">Français</a> · <a href="#kurzfassung-auf-deutsch">Deutsch</a> · <a href="#кратко-на-русском">Русский</a> · <a href="#日本語の概要">日本語</a> · <a href="#한국어-요약">한국어</a> · <a href="#中文简介">中文</a></i></p>

---

- **Private.** Everything stays on your computer: the model, your characters and your chats.
- **Unfiltered.** Recommends uncensored models (plus one regular model) and adds no censorship on top. Each model in the menu shows what it does well, what it does badly and a short sample.
- **Deep.** Automatic summaries, pinned facts, search through old messages and a lorebook: characters remember things from hundreds of messages ago.
- **Rich characters.** A creator with identity, world, appearance, personality, background, greetings, game rules and modules: inner monologue, secrets unlocked by access level, an affinity meter and a reply style. Hover any module or tag to see what it does. The ✨ star writes any field for you, and also suggests game variables, side characters, world entries, secrets, facts and the right category and tags.
- **Tags that matter.** Personality, archetype, relationship, theme and format tags (tsundere, yandere, slow burn, GL, BL, mafia, tomboy…) are fed to the model and reinforce how the character talks.
- **Ready to chat.** Comes with four characters, each showing off different features: Marie (manipulative industrial heiress, access-level secrets), Sora (shy neighbor with a secret crush, inner monologue and affinity), Vex (cyberpunk hacker-mercenary, mission-style scenes) and Elowen (elven druid, choice-driven fantasy RPG). Plus two ready-made groups: *Vex and Marie* (a childhood friend and a possessive suitor competing for you) and *Elowen and Sora* (an elf from your favorite game who crossed into the real world, and your lovestruck neighbor).
- **Groups.** A group is one card with several characters inside, each with their own sheet, image and expressions; game rules, modules and catalog belong to the group. Create one in *Create character → Group*, or right-click characters in the list, click the others and confirm at the bottom right. The model narrates and voices everyone in a single reply; *Make speak* buttons pick who acts first. Any member can be copied out of the group as a standalone character, with the facts they keep.
- **Organized library.** Folders with a name, color and tags (new characters with one of the tags go in by themselves; a character can be in several folders), favorites with their own folder, drag cards onto folders or onto each other to make a group or folder, folders shown as cards or as a list. Click tags to show only matching characters (several at once), right-click to hide them. Cards and expressions accept GIFs.
- **Game mechanics.** Expression images (the character shows the right face for each reply; generate a basic set in one click), a status panel with game variables the character updates (day, health, money…), clickable choices, real dice rolls (`/d20`, `/2d6+3` or the 🎲 button), per-character affinity for side characters, and a choice of opening scene.
- **Chat tools (1.5).** Profiles with their own library, a trash bin, a character diary, a per-chat note, a context meter (what fills the model's memory), branching, search across chats, "write for me", character templates, group export as `.charx`, and an Oniria menu on messages (right-click or long-press) with copy, edit, continue, regenerate, scene image up to that message, branch and delete.
- **Compatible.** Imports and exports *Character Card V2* files (`.png`/`.json`) from chub.ai, SillyTavern and similar apps.
- **Images (optional).** With ComfyUI: portraits (face, half or full body; anime, realistic and other styles; any installed image model) and **scene images** that draw any moment of the chat (up to the message you pick) with the characters in it, and you too, using your appearance. NSFW images are off until you switch them on in the *Images* menu. You can also upload any image.
- **Many languages.** The interface comes in English (default), Portuguese, Spanish, French, German, Russian, Japanese, Korean and Chinese (language menu at the top). Characters reply in the language you write in: tested with Gemory 26B in English, Portuguese, Spanish, French, German, Italian, Russian, Japanese, Korean and Chinese, all with natural roleplay. Smaller models do best in English, Portuguese and Spanish.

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
   | Dark-Craving 26B (uncensored, fast; best balance) | 14.8 GB | 16 GB |
   | Orion 26B (uncensored, fastest, most literary) | 14.3 GB | 16 GB |
   | Wicked-Stuff 31B (uncensored, best for adult roleplay, slow) | 14.7 GB | 16 GB |
   | Qwen3.8 27B RVN Heretic (uncensored, smartest, slow) | 15.1 GB | 16 GB |
   | Gemma 4 12B (regular, filtered) | 7.0 GB | 8–12 GB |

   Not sure about your VRAM? Start with Gemma 4 12B; you can switch later.
3. **Long-term memory (optional, 640 MB):** lets characters recall very old messages (Qwen3-Embedding, multilingual). It runs on the processor. Switching memory models re-indexes old chats by itself.

Then click **Start**. The next times, `python iniciar.py` opens straight into the app.

## Tips

- **Updates:** Oniria updates itself. When a new version is published on GitHub, a glowing **✨ Version x.y** button appears at the top: click it to read what changed and update in one click; Oniria restarts by itself. Your characters, chats and models are never touched. (A copy made with `git clone` updates with `git pull` instead.)
- **Already have a model?** Any chat model in `.gguf` format works (search Hugging Face for "GGUF"). On the first screen use **+ I already have a .gguf file**, or later the model button at the top → **Choose a .gguf file…**. The file picker starts in your Downloads folder. If the file is outside the app's `models` folder, Oniria warns you and offers to move it there, so cleaning up Downloads won't break anything.
- **Switching models:** click the model name at the top. A loading screen shows progress while the new model loads.
- **Closing:** use the ⏻ button at the top, or press Ctrl+C in the terminal where you ran `iniciar.py`. Both shut down the model and free your graphics card. Just closing the browser tab leaves the model running in the background.
- **Images:** in the *images* menu at the top, choose **ComfyUI** and point to your ComfyUI folder (Oniria opens it only while generating), or **None** to just upload images. The same menu has the **NSFW** switch (the word *images* turns red while it is on) and one block per image model with samples.

  While an image is generated, the chat pauses, because both rarely fit on the graphics card at once.
- **Importing characters:** the *Import* button explains where to find character cards and how to bring them in.
- **Your look:** the *You* panel has an *Appearance* field (used in scene images and by the characters) and an *About you* field for your story and personality.
- **Slow or crashing?** Use a smaller model or lower the reply length in the side panel → *Model*.
- **Linux, in its own window (no browser):** run `python3 janela.py` instead of `iniciar.py`. It needs GTK 4, libadwaita and WebKitGTK 6:
  - Arch: `sudo pacman -S webkitgtk-6.0 libadwaita`
  - Debian/Ubuntu: `sudo apt install gir1.2-webkit-6.0 gir1.2-adw-1`

  Closing the window shuts everything down.

## Resumo em português

**O que é:** um app para conversar com personagens de IA no seu próprio computador: privado, sem censura e com memória longa.

**Como usar:** instale o [Python 3.9+](https://www.python.org/downloads/), baixe o projeto e rode `python iniciar.py`. Na primeira vez, o app baixa o motor e um modelo adequado à sua placa de vídeo. O idioma se escolhe no menu do topo.

**Atualizações:** o Oniria se atualiza sozinho: quando sai uma versão nova aparece o botão **✨ Versão x.y** no topo e um clique a instala sem mexer nos seus personagens, conversas e modelos.

**Destaques:** grupos (um cartão com vários personagens, cada um com sua ficha e imagens), pastas com cor e tags, favoritos, filtro de tags, cards em GIF, imagens da cena atual, retratos, chave NSFW, ✨ que escreve qualquer campo, tags de personalidade que mudam o jeito de falar do personagem, expressões, painel de status, escolhas, dados, afinidade e cartões do chub.ai e do SillyTavern. Na 1.5: perfis com biblioteca própria, lixeira, diário do personagem, nota da conversa, medidor de contexto, ramificar, buscar nas conversas, "escrever por mim", modelos de personagem, exportar grupo como .charx e menu próprio nas mensagens (botão direito ou toque longo).

## Resumen en español

**Qué es:** una app para chatear con personajes de IA en tu propio ordenador: privada, sin censura y con memoria a largo plazo.

**Cómo usarla:** instala [Python 3.9+](https://www.python.org/downloads/), descarga el proyecto y ejecuta `python iniciar.py`. La primera vez, la app descarga el motor y un modelo adecuado a tu tarjeta gráfica. El idioma se elige en el menú superior.

**Actualizaciones:** Oniria se actualiza sola: cuando hay una versión nueva aparece el botón **✨ Version x.y** arriba y un clic la instala sin tocar tus personajes, chats ni modelos.

**Destacado:** grupos (una tarjeta con varios personajes, cada uno con su ficha e imágenes), carpetas con color y etiquetas, favoritos, filtro de etiquetas, tarjetas en GIF, imágenes de la escena actual, retratos, interruptor NSFW, ✨ que escribe cualquier campo, etiquetas de personalidad que cambian cómo habla el personaje, expresiones, panel de estado, opciones, dados, afinidad y tarjetas de chub.ai y SillyTavern. En la 1.5: perfiles con biblioteca propia, papelera, diario del personaje, nota del chat, medidor de contexto, ramificar, buscar en los chats, "escribir por mí", plantillas de personaje, exportar grupos como .charx y menú propio en los mensajes (clic derecho o toque largo).

## Résumé en français

**Ce que c'est :** une application pour discuter avec des personnages IA sur votre propre ordinateur : privée, sans censure et avec une mémoire à long terme.

**Utilisation :** installez [Python 3.9+](https://www.python.org/downloads/), téléchargez le projet et lancez `python iniciar.py`. Au premier lancement, l'application télécharge le moteur et un modèle adapté à votre carte graphique. La langue se choisit dans le menu en haut.

**Mises à jour :** Oniria se met à jour toute seule : quand une nouvelle version sort, le bouton **✨ Version x.y** apparaît en haut et un clic l'installe sans toucher à vos personnages, discussions et modèles.

**Points forts :** groupes (une carte avec plusieurs personnages, chacun avec sa fiche et ses images), dossiers avec couleur et tags, favoris, filtre de tags, cartes en GIF, images de la scène en cours, portraits, interrupteur NSFW, ✨ qui écrit n'importe quel champ, tags de personnalité qui changent la façon de parler, expressions, panneau d'état, choix, dés, affinité et cartes chub.ai et SillyTavern. Dans la 1.5 : profils avec leur propre bibliothèque, corbeille, journal du personnage, note de conversation, jauge de contexte, branches, recherche dans les conversations, « écrire pour moi », modèles de personnage, export des groupes en .charx et menu propre sur les messages (clic droit ou appui long).

## Kurzfassung auf Deutsch

**Was es ist:** eine App zum Chatten mit KI-Charakteren auf deinem eigenen Computer: privat, unzensiert und mit Langzeitgedächtnis.

**So geht's:** installiere [Python 3.9+](https://www.python.org/downloads/), lade das Projekt herunter und starte `python iniciar.py`. Beim ersten Start lädt die App die Engine und ein Modell passend zu deiner Grafikkarte. Die Sprache wählst du im Menü oben.

**Updates:** Oniria aktualisiert sich selbst: Bei einer neuen Version erscheint oben der Button **✨ Version x.y**, ein Klick installiert sie, ohne deine Charaktere, Chats und Modelle anzufassen.

**Highlights:** Gruppen (eine Karte mit mehreren Charakteren, jeder mit eigenem Profil und Bildern), Ordner mit Farbe und Tags, Favoriten, Tag-Filter, Karten als GIF, Bilder der aktuellen Szene, Porträts, NSFW-Schalter, ✨ schreibt jedes Feld, Persönlichkeits-Tags, die die Sprechweise ändern, Ausdrücke, Statusanzeige, Auswahlmöglichkeiten, Würfel, Zuneigung und Karten von chub.ai und SillyTavern. Neu in 1.5: Profile mit eigener Bibliothek, Papierkorb, Tagebuch des Charakters, Chat-Notiz, Kontextanzeige, Verzweigen, Suche in Chats, „Für mich schreiben", Charaktervorlagen, Gruppen als .charx exportieren und eigenes Menü an Nachrichten (Rechtsklick oder langes Tippen).

## Кратко на русском

**Что это:** приложение для общения с ИИ-персонажами на вашем компьютере: приватно, без цензуры и с долговременной памятью.

**Как начать:** установите [Python 3.9+](https://www.python.org/downloads/), скачайте проект и запустите `python iniciar.py`. При первом запуске приложение скачает движок и модель под вашу видеокарту. Язык выбирается в меню сверху.

**Обновления:** Oniria обновляется сама: когда выходит новая версия, сверху появляется кнопка **✨ Version x.y**, и один клик устанавливает её, не трогая ваших персонажей, чаты и модели.

**Возможности:** группы (одна карточка с несколькими персонажами, у каждого своя анкета и изображения), папки с цветом и тегами, избранное, фильтр по тегам, карточки в GIF, картинки текущей сцены, портреты, переключатель NSFW, ✨ заполняет любое поле, теги характера меняют манеру речи, эмоции, панель статуса, варианты ответа, кубики, симпатия и карточки chub.ai и SillyTavern. В 1.5: профили со своей библиотекой, корзина, дневник персонажа, заметка чата, индикатор контекста, ветвление, поиск по чатам, «написать за меня», шаблоны персонажей, экспорт групп в .charx и своё меню у сообщений (правый клик или долгое нажатие).

## 日本語の概要

**概要:** 自分のパソコンだけで動く AI キャラクターチャットアプリです。プライベートで、検閲なし、長期記憶つき。

**使い方:** [Python 3.9+](https://www.python.org/downloads/) をインストールし、プロジェクトをダウンロードして `python iniciar.py` を実行します。初回はエンジンとグラフィックカードに合ったモデルを自動でダウンロードします。言語は上部のメニューで選べます。

**アップデート:** Oniria は自動で更新できます。新しいバージョンが出ると上部に **✨ Version x.y** ボタンが表示され、クリックひとつで更新されます（キャラクター、チャット、モデルはそのまま）。

**主な機能:** グループ（1枚のカードに複数のキャラクター、それぞれ専用のシートと画像）、色とタグつきのフォルダ、お気に入り、タグ絞り込み、GIF カード、現在のシーンの画像、ポートレート、NSFW スイッチ、どの欄も書ける ✨、話し方を変える性格タグ、表情、ステータス、選択肢、ダイス、好感度、chub.ai と SillyTavern のカード対応。 1.5 の新機能：専用ライブラリつきプロフィール、ゴミ箱、キャラクターの日記、チャットメモ、コンテキストメーター、分岐、チャット検索、「代わりに書く」、キャラクターテンプレート、グループの .charx 書き出し、メッセージ専用メニュー（右クリックまたは長押し）。

## 한국어 요약

**소개:** 내 컴퓨터에서만 돌아가는 AI 캐릭터 채팅 앱입니다. 비공개, 검열 없음, 장기 기억 지원.

**사용법:** [Python 3.9+](https://www.python.org/downloads/)를 설치하고 프로젝트를 내려받아 `python iniciar.py`를 실행하세요. 처음 실행하면 엔진과 그래픽카드에 맞는 모델을 자동으로 내려받습니다. 언어는 상단 메뉴에서 고를 수 있어요.

**업데이트:** Oniria는 스스로 업데이트합니다. 새 버전이 나오면 상단에 **✨ Version x.y** 버튼이 나타나고, 클릭 한 번으로 캐릭터·채팅·모델은 그대로 둔 채 업데이트됩니다.

**주요 기능:** 그룹(카드 하나에 여러 캐릭터, 각자 시트와 이미지 보유), 색과 태그가 있는 폴더, 즐겨찾기, 태그 필터, GIF 카드, 현재 장면 이미지, 초상화, NSFW 스위치, 어떤 칸이든 써 주는 ✨, 말투를 바꾸는 성격 태그, 표정, 상태 패널, 선택지, 주사위, 호감도, chub.ai·SillyTavern 카드 지원. 1.5 신기능: 전용 라이브러리가 있는 프로필, 휴지통, 캐릭터 일기, 대화 메모, 컨텍스트 미터, 분기, 대화 검색, "대신 써 주기", 캐릭터 템플릿, 그룹 .charx 내보내기, 메시지 전용 메뉴(우클릭 또는 길게 누르기).

## 中文简介

**简介：** 一个完全在你自己电脑上运行的 AI 角色聊天应用：私密、无审查，并且拥有长期记忆。

**使用方法：** 安装 [Python 3.9+](https://www.python.org/downloads/)，下载项目并运行 `python iniciar.py`。首次运行时，应用会自动下载引擎和适合你显卡的模型。界面语言可在顶部菜单中选择。

**更新：** Oniria 可以自动更新。有新版本时，顶部会出现 **✨ Version x.y** 按钮，点一下即可更新，不会改动你的角色、聊天和模型。

**亮点：** 群组（一张卡片包含多个角色，每个角色都有自己的资料和图片）、带颜色和标签的文件夹、收藏、标签筛选、GIF 卡片、当前场景图片、肖像、NSFW 开关、可填写任何字段的 ✨、改变说话方式的性格标签、表情、状态面板、选项、骰子、好感度，以及 chub.ai 和 SillyTavern 角色卡支持。 1.5 新增：带独立角色库的个人资料、回收站、角色日记、对话备注、上下文计量、分支、搜索对话、“替我写”、角色模板、将群组导出为 .charx，以及消息专用菜单（右键或长按）。

## License
MIT. Models have their own licenses; check each model's page.
