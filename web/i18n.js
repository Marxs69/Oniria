/* Oniria — idiomas da interface. O texto-fonte é o português; EN traduz. t('texto {0}', x) troca {0}, {1}… */
'use strict';
const LANG = (() => { const u = new URLSearchParams(location.search).get('lang'); if (u === 'en' || u === 'pt') { try { localStorage.setItem('oniria-lang', u); } catch {} return u; }
  try { const v = localStorage.getItem('oniria-lang'); if (v) return v; } catch {} return (navigator.language || 'en').toLowerCase().startsWith('pt') ? 'pt' : 'en'; })();
const EN = {
  // topo e geral
  'Buscar bots…': 'Search bots…', 'Importar': 'Import', '+ Criar bot': '+ Create bot', 'Desligar tudo (libera a placa)': 'Shut everything down (frees the GPU)',
  'Trocar o modelo': 'Change model', 'escolher modelo': 'choose model', '● memória': '● memory', '○ memória': '○ memory', '● imagens': '● images', '○ imagens': '○ images',
  'Desligar o Oniria e liberar a placa?': 'Shut Oniria down and free the GPU?', 'Desligado. Pode fechar a aba.': 'Shut down. You can close this tab.',
  'Salvo': 'Saved', 'Apagado': 'Deleted', 'Pronto': 'Done', 'Cancelar': 'Cancel', 'Fechar': 'Close', 'Salvar': 'Save', 'Editar': 'Edit', 'Enviar': 'Send', 'Parar': 'Stop',
  'Carregando…': 'Loading…', 'Erro: ': 'Error: ', 'Todos': 'All',
  // explorar
  'Nada com esse filtro.': 'Nothing matches this filter.', 'Nenhum bot ainda. ': 'No bots yet. ', 'Criar o primeiro': 'Create the first one',
  'Apagar bot': 'Delete bot', 'Editar bot': 'Edit bot', 'Apagar "{0}" e todas as conversas?': 'Delete "{0}" and all its chats?',
  'Importado: ': 'Imported: ', 'Não deu para importar: ': 'Could not import: ',
  // importar
  'Importar bot': 'Import a bot', 'Escolher arquivo': 'Choose file',
  // sala
  '← Explorar': '← Explore', '+ Nova conversa': '+ New chat', 'Conversas': 'Chats', 'Apagar conversa': 'Delete chat', 'Apagar esta conversa?': 'Delete this chat?',
  'Escreva… (Enter envia, Shift+Enter quebra linha)': 'Write… (Enter sends, Shift+Enter for a new line)', 'Continuar a última resposta': 'Continue the last reply',
  'Gerar outra resposta': 'Regenerate', 'Apagar daqui para baixo': 'Delete from here down', 'Apagar esta mensagem e as seguintes?': 'Delete this message and everything after it?',
  '💭 pensamento': '💭 thought', 'Você': 'You', '{0} msgs': '{0} msgs',
  // painel
  'Afinidade': 'Affinity', 'Ajustar à mão': 'Adjust manually', 'Nível de acesso {0} · segredos liberados {1}/{2}': 'Access level {0} · secrets unlocked {1}/{2}',
  'Segredos': 'Secrets', 'Nível de acesso (0–5)': 'Access level (0–5)', 'Liberados: {0}/{1}': 'Unlocked: {0}/{1}',
  'Nome': 'Name', 'Gênero': 'Gender', 'Idade': 'Age', 'Relação com {0}': 'Relationship with {0}', 'Sobre você': 'About you', 'Aparência, história, personalidade…': 'Looks, story, personality…',
  'Memória': 'Memory', 'Fatos fixos desta conversa (o bot nunca esquece):': 'Pinned facts for this chat (the bot never forgets):', 'Ex.: prometeu voltar ao porto em três dias': 'E.g.: promised to return to the harbor in three days',
  'Salvar fatos': 'Save facts', 'Fatos salvos': 'Facts saved', 'Resumo automático:': 'Automatic summary:', '— ainda curto demais para resumir —': '— still too short to summarize —',
  '● Memória longa ligada (busca nas conversas antigas)': '● Long-term memory on (searches old messages)', '○ Memória longa desligada': '○ Long-term memory off',
  'Histórias': 'Lore', 'Nenhuma entrada. Adicione no criador (Histórias e mundo).': 'No entries. Add them in the creator (Lore and world).',
  'Modelo': 'Model', 'nenhum': 'none', 'Temperatura (criatividade)': 'Temperature (creativity)', 'Tamanho máximo da resposta (tokens)': 'Max reply length (tokens)',
  'Trava de RP (só se o modelo desviar)': 'RP lock (only if the model drifts)', '+ adicionar': '+ add',
  // estágios da afinidade
  'hostil': 'hostile', 'distante': 'distant', 'neutro': 'neutral', 'próximo': 'close', 'íntimo': 'intimate', 'devoto': 'devoted',
  // menu do modelo e seletor
  'Memória longa': 'Long-term memory', 'Desligada': 'Off', 'Imagens (ComfyUI)': 'Images (ComfyUI)', 'Escolher arquivo .gguf…': 'Choose a .gguf file…',
  'Escolher arquivo de embeddings…': 'Choose an embeddings file…', 'Trocar pasta do ComfyUI…': 'Change ComfyUI folder…', 'Escolher pasta do ComfyUI…': 'Choose ComfyUI folder…',
  'Adicionar modelo de imagem (.safetensors)…': 'Add an image model (.safetensors)…', 'Nenhum modelo em models/checkpoints': 'No models in models/checkpoints',
  'anime': 'anime', 'semi-realista': 'semi-realistic', 'pintura': 'painting', 'aquarela': 'watercolor', 'sombrio': 'dark', 'cyberpunk': 'cyberpunk',
  'manipuladora, gótico, intriga, mistério': 'manipulative, gothic, intrigue, mystery',
  'memória': 'memory', 'imagens': 'images',
  'Masculino': 'Male', 'Feminino': 'Female', 'Outro': 'Other', 'Especifique (opcional)': 'Specify (optional)',
  'Ligue o modelo para usar a inspiração.': 'Turn the model on to use inspiration.', 'Inspiração: completa este campo com base no resto da ficha': 'Inspiration: fills this field based on the rest of the sheet',
  '✨ Completar o que falta': '✨ Fill in the blanks', 'Escreve os campos vazios, um por vez, usando o que já existe na ficha': 'Writes the empty fields one by one, using what is already in the sheet',
  'Nada vazio para completar.': 'Nothing empty to fill in.', '✨ Escrevendo {0}/{1}…': '✨ Writing {0}/{1}…',
  'Só nesta conversa. O padrão das conversas novas fica no botão 👤 do topo.': 'This chat only. The default for new chats is under the 👤 button at the top.',
  'Usar o padrão': 'Use default', 'Tags da imagem (ex.: 1boy, short black hair, hoodie)': 'Image tags (e.g. 1boy, short black hair, hoodie)', 'Gerando…': 'Generating…', 'Tirar imagem': 'Remove image',
  'Você (padrão)': 'You (default)', 'Conversas novas começam com estes dados. Mudanças feitas dentro de uma conversa ficam só nela.': 'New chats start with these details. Changes made inside a chat stay in that chat.',
  'Você (padrão das conversas novas)': 'You (default for new chats)',
  'Ligar o modelo': 'Turn the model on', 'O modelo está desligado.': 'The model is off.',
  'Criar bot': 'Create bot', 'Comece um personagem do zero': 'Start a character from scratch',
  'Desligar': 'Shut down', 'Apagar': 'Delete',
  'Enviar': 'Upload', '✨ Gerar': '✨ Generate', '✨ Gerar de novo': '✨ Generate again', 'Usar esta': 'Use this one',
  'Descreva em tags em inglês: corpo, cabelo, olhos, roupa, cenário. Vazio = usa o "Sobre você".': 'Describe it with tags: body, hair, eyes, clothes, setting. Empty = uses "About you".',
  '✨ Versão {0}': '✨ Version {0}', 'Nova versão disponível': 'New version available', 'Nova versão: {0}': 'New version: {0}',
  'Você está na versão {0}. Seus bots, conversas e modelos não são tocados.': 'You are on version {0}. Your bots, chats and models are not touched.',
  'Depois': 'Later', 'Atualizar agora': 'Update now', 'Atualizando…': 'Updating…', 'Já está na versão mais nova.': 'Already on the latest version.',
  'Atualizando para a versão {0}…': 'Updating to version {0}…', 'O servidor não voltou; abra o Oniria de novo.': 'The server did not come back; open Oniria again.', 'Não deu para atualizar: ': 'Could not update: ',
  'Histórico de conversas': 'Chat history', 'Este arquivo traz {0} conversa(s) com {1} mensagens, mas não a ficha do personagem. Em qual personagem colocar?': 'This file has {0} chat(s) with {1} messages, but not the character sheet. Which character should they go to?',
  'Criar personagem "{0}" (só com o nome)': 'Create character "{0}" (name only)', 'Conversas importadas': 'Chats imported',
  'Este cartão foi feito para o RisuAI e usa recursos que só existem lá (scripts, variáveis de jogo, telas em HTML). O texto, o rosto e o lorebook foram importados; essas partes interativas foram removidas, então a história pode funcionar diferente.': 'This card was made for RisuAI and uses features that only exist there (scripts, game variables, HTML screens). The text, portrait and lorebook were imported; those interactive parts were removed, so the story may behave differently.',
  'Descrição livre (cartões importados)': 'Free description (imported cards)',
  '{0} entradas do lorebook não têm palavra-chave (no app de origem, os scripts as ativavam) e ficaram inativas; dá para dar palavras-chave a elas em Histórias e mundo.': '{0} lorebook entries have no keywords (in the original app, scripts activated them) and are inactive; you can give them keywords under Lore and world.',
  'Sempre ativa': 'Always active', 'Inativa: sem palavra-chave': 'Inactive: no keyword',
  'Pasta de modelos: ': 'Models folder: ', 'Imagens (rostos)': 'Images (portraits)', 'Nenhum (só enviar imagens)': 'None (upload images only)', 'Stable Diffusion WebUI (A1111 / Forge)': 'Stable Diffusion WebUI (A1111 / Forge)', 'Mudar endereço…': 'Change address…', 'Endereço do Stable Diffusion WebUI (aberto com --api):': 'Stable Diffusion WebUI address (started with --api):', 'Modelo de imagem: ': 'Image model: ', 'Arquivo não encontrado: ': 'File not found: ', 'Fora da pasta de modelos: ': 'Outside the models folder: ',
  'Escolher modelo (.gguf)': 'Choose a model (.gguf)', 'Escolher modelo de embeddings (.gguf)': 'Choose an embeddings model (.gguf)', 'Escolher modelo de imagem': 'Choose an image model',
  'Escolher a pasta do ComfyUI (a que tem main.py)': 'Choose the ComfyUI folder (the one with main.py)', 'Sem subpastas.': 'No subfolders.', 'Nenhum arquivo {0} aqui.': 'No {0} files here.',
  'Usar esta pasta': 'Use this folder', 'ComfyUI configurado': 'ComfyUI set up', 'Downloads': 'Downloads', 'Transferências': 'Downloads', 'Pasta de modelos': 'Models folder', 'Início': 'Home',
  '⚠ Fora da pasta esperada': '⚠ Outside the expected folder', 'Este arquivo não está em {0}.': 'This file is not in {0}.',
  'O ComfyUI só enxerga modelos de imagem dentro da pasta models/checkpoints dele, então ele precisa ser movido para lá.': 'ComfyUI only sees image models inside its models/checkpoints folder, so the file has to be moved there.',
  'Dá para usar de onde está, mas se o arquivo for movido, renomeado ou apagado (ex.: limpando os Downloads), o Oniria não acha mais e o modelo não carrega. Mover para a pasta de modelos evita isso.':
    'You can use it where it is, but if the file is moved, renamed or deleted (e.g. when cleaning Downloads), Oniria won\'t find it and the model won\'t load. Moving it to the models folder avoids that.',
  'Usar daqui mesmo': 'Use it from here', 'Mover para a pasta': 'Move to the folder',
  // loading e configuração
  'Preparando…': 'Getting ready…', 'Ligando o servidor…': 'Starting the server…', 'Pronto · 100%': 'Ready · 100%', 'quase lá': 'almost there', 'faltam ~{0} s': '~{0} s left', 'faltam ~{0} min': '~{0} min left',
  'Carregando o modelo na placa': 'Loading the model onto the GPU', 'Ligando a memória longa': 'Starting long-term memory', 'Servidor': 'Server', 'Modelo na placa': 'Model on GPU',
  'Antes de conversar': 'Before you chat', 'Motor (llama.cpp)': 'Engine (llama.cpp)', 'Baixando…': 'Downloading…', 'Baixar automaticamente': 'Download automatically', 'Versão para este sistema: ': 'Build for this system: ',
  'Modelo de conversa': 'Chat model', 'Baixar': 'Download', ' · {0} · placa de {1}': ' · {0} · {1} GPU', '+ Já tenho um arquivo .gguf': '+ I already have a .gguf file',
  'Memória longa (opcional)': 'Long-term memory (optional)', 'Faz o bot lembrar de conversas muito antigas. Roda no processador.': 'Lets the bot remember very old messages. Runs on the CPU.',
  'Baixar ({0})': 'Download ({0})', 'Imagens (rostos) são opcionais: configure depois no menu do modelo, no topo.': 'Images (portraits) are optional: set them up later in the model menu at the top.',
  'Começar': 'Start', '{0}% · {1} de {2} GB': '{0}% · {1} of {2} GB', 'baixando': 'downloading', 'procurando': 'looking up', 'extraindo': 'extracting', 'pronto': 'done', 'erro': 'error',
  'processador': 'CPU',
  // criador
  'Estilo da imagem': 'Image style', 'Prompt da imagem': 'Image prompt', 'Tags em inglês: 1girl, long black hair, red eyes, gothic dress…': 'Tags: 1girl, long black hair, red eyes, gothic dress…',
  'Gerar rosto': 'Generate portrait', 'Enviar imagem': 'Upload image', 'Gerando… (~30 s)': 'Generating… (~30 s)', 'Gerando… (~1–2 min; o chat pausa)': 'Generating… (~1–2 min; chat pauses)', 'Não deu para gerar: ': 'Could not generate: ',
  'Base': 'Basics', 'Descrição curta (aparece no card)': 'Short description (shown on the card)', 'Uma frase que vende o personagem': 'One line that sells the character',
  'Identidade': 'Identity', 'Quem é: profissão, título, raça…': 'Who they are: job, title, species…', 'Mundo': 'World', 'Onde e quando vive': 'Where and when they live',
  'Papel': 'Role', 'Que papel tem na história com você': 'Their role in the story with you', 'Pessoa': 'Person', 'Aparência': 'Appearance', 'Personalidade': 'Personality', 'Passado': 'Background',
  'Estilo de interação': 'Interaction style', 'Como trata você, como fala, manias': 'How they treat you, how they talk, quirks', 'Frase inicial do bot': "Bot's opening line",
  'Abertura': 'Opening', 'Texto introdutório (narrador)': 'Intro text (narrator)', 'Frases iniciais (uma ou mais mensagens do bot antes de você falar):': 'Opening lines (one or more bot messages before you speak):',
  'Estilo de jogo': 'Game style', 'Regras especiais': 'Special rules', 'Ex.: Marie opera sob um sistema de "Níveis de Acesso"…': 'E.g.: Marie runs on an "Access Levels" system…',
  'Monólogo interior': 'Inner monologue', 'pensamentos escondidos antes de cada resposta': 'hidden thoughts before each reply', 'Segredo oculto': 'Hidden secret', 'segredos com nível de acesso, liberados aos poucos': 'secrets with access levels, unlocked over time',
  'Estilo de resposta': 'Reply style', 'tamanho, pessoa e formato fixos': 'fixed length, person and format', 'Afinidade / relacionamento': 'Affinity / relationship', 'medidor que sobe e desce com suas atitudes': 'a meter that rises and falls with your actions',
  'Tamanho': 'Length', 'Formato': 'Format', 'curto': 'short', 'médio': 'medium', 'longo': 'long', '1ª': '1st', '2ª': '2nd', '3ª': '3rd',
  'O segredo': 'The secret', 'nível {0}': 'level {0}', '+ segredo': '+ secret', 'Módulos': 'Modules',
  'Segredos (liberados pelo nível de acesso; com Afinidade ligada, o nível vem dela):': 'Secrets (unlocked by access level; with Affinity on, the level comes from it):',
  'Categoria': 'Category', 'Tags (separadas por vírgula)': 'Tags (comma separated)', 'Clique para adicionar ou tirar:': 'Click to add or remove:', 'Catálogo': 'Catalog',
  'palavras-chave': 'keywords', 'O que o bot sabe quando o assunto aparece': 'What the bot knows when the topic comes up', '+ entrada': '+ entry', 'Fato que o bot sempre lembra': 'A fact the bot always remembers',
  'Histórias e mundo': 'Lore and world', 'Entram no prompt só quando a palavra-chave aparece na conversa:': 'Added to the prompt only when the keyword shows up in the chat:', 'Fatos fixos (sempre no prompt):': 'Pinned facts (always in the prompt):',
  'Avançado': 'Advanced', 'Exemplos de fala': 'Example dialogue', "Lembrete periódico (author's note)": "Periodic reminder (author's note)", 'Vazio = usa a personalidade': 'Empty = uses the personality',
  'Instruções extras': 'Extra instructions', 'Exportar JSON': 'Export JSON', 'Exportar PNG': 'Export PNG', 'Salvar e conversar': 'Save and chat', 'Dê um nome ao bot': 'Give the bot a name',
};
function t(s, ...a) { let r = LANG === 'en' ? (EN[s] ?? s) : s; a.forEach((v, i) => { r = r.split('{' + i + '}').join(v); }); return r; }

/* listas do catálogo por idioma (o texto escolhido é o que fica salvo no bot) */
const CATS_PT = ['RPG', 'Fantasia', 'Dark fantasy', 'Crush secreto', 'Romance', 'Anime', 'Mangá / Manhwa', 'Jogos', 'Terror', 'Suspense', 'Mistério', 'Ficção científica', 'Cyberpunk', 'Steampunk',
  'Pós-apocalíptico', 'Aventura', 'Ação', 'Drama', 'Comédia', 'Slice of life', 'Escolar / Faculdade', 'Trabalho / Escritório', 'Histórico', 'Medieval', 'Sobrenatural', 'Vampiros', 'Lobisomens',
  'Monstros', 'Mitologia', 'Super-heróis', 'Militar', 'Máfia / Crime', 'Realeza', 'Isekai', 'Sci-fi espacial', 'Vida real', 'Família', 'Amizade', 'Rival', 'Vilão', 'Yandere', 'Tsundere',
  'Mentor', 'Companheiro', 'Simulador', 'Narrador / Mestre de RPG', 'Multipersonagem', 'Original'];
const CATS_EN = ['RPG', 'Fantasy', 'Dark fantasy', 'Secret crush', 'Romance', 'Anime', 'Manga / Manhwa', 'Games', 'Horror', 'Thriller', 'Mystery', 'Science fiction', 'Cyberpunk', 'Steampunk',
  'Post-apocalyptic', 'Adventure', 'Action', 'Drama', 'Comedy', 'Slice of life', 'School / College', 'Work / Office', 'Historical', 'Medieval', 'Supernatural', 'Vampires', 'Werewolves',
  'Monsters', 'Mythology', 'Superheroes', 'Military', 'Mafia / Crime', 'Royalty', 'Isekai', 'Space sci-fi', 'Real life', 'Family', 'Friendship', 'Rival', 'Villain', 'Yandere', 'Tsundere',
  'Mentor', 'Companion', 'Simulator', 'Narrator / Game master', 'Multi-character', 'Original'];
const TAGS_PT = {
  'Personalidade': ['manipuladora', 'fria', 'doce', 'tímida', 'arrogante', 'sarcástica', 'protetora', 'possessiva', 'ciumenta', 'brincalhona', 'séria', 'misteriosa', 'carinhosa', 'rebelde', 'leal', 'cruel', 'ingênua', 'confiante', 'melancólica', 'excêntrica'],
  'Arquétipo': ['yandere', 'tsundere', 'kuudere', 'dandere', 'deredere', 'femme fatale', 'anti-herói', 'vilã', 'herói', 'mentor', 'rival', 'guarda-costas', 'chefe', 'servo', 'líder', 'outsider'],
  'Estética': ['gótico', 'steampunk', 'cyberpunk', 'vitoriano', 'medieval', 'futurista', 'punk', 'elegante', 'sombrio', 'colorido', 'oriental', 'tropical'],
  'Tema': ['intriga', 'mistério', 'romance lento', 'enemies to lovers', 'friends to lovers', 'proibido', 'segredo', 'vingança', 'poder', 'sobrevivência', 'magia', 'política', 'crime', 'guerra', 'redenção', 'obsessão', 'dominação', 'submissão', 'horror', 'comédia'],
  'Espécie': ['humana', 'elfa', 'demônio', 'anjo', 'vampira', 'lobisomem', 'android', 'IA', 'fada', 'dragão', 'kitsune', 'sereia', 'monstro', 'fantasma', 'deusa', 'alien'],
  'Formato': ['1ª pessoa', '3ª pessoa', 'respostas longas', 'respostas curtas', 'NSFW', 'SFW', 'multipersonagem', 'narrador', 'jogo de escolhas', 'níveis de acesso'],
};
const TAGS_EN = {
  'Personality': ['manipulative', 'cold', 'sweet', 'shy', 'arrogant', 'sarcastic', 'protective', 'possessive', 'jealous', 'playful', 'serious', 'mysterious', 'caring', 'rebellious', 'loyal', 'cruel', 'naive', 'confident', 'melancholic', 'eccentric'],
  'Archetype': ['yandere', 'tsundere', 'kuudere', 'dandere', 'deredere', 'femme fatale', 'anti-hero', 'villainess', 'hero', 'mentor', 'rival', 'bodyguard', 'boss', 'servant', 'leader', 'outsider'],
  'Aesthetic': ['gothic', 'steampunk', 'cyberpunk', 'victorian', 'medieval', 'futuristic', 'punk', 'elegant', 'dark', 'colorful', 'eastern', 'tropical'],
  'Theme': ['intrigue', 'mystery', 'slow burn', 'enemies to lovers', 'friends to lovers', 'forbidden', 'secret', 'revenge', 'power', 'survival', 'magic', 'politics', 'crime', 'war', 'redemption', 'obsession', 'dominance', 'submission', 'horror', 'comedy'],
  'Species': ['human', 'elf', 'demon', 'angel', 'vampire', 'werewolf', 'android', 'AI', 'fairy', 'dragon', 'kitsune', 'mermaid', 'monster', 'ghost', 'goddess', 'alien'],
  'Format': ['1st person', '3rd person', 'long replies', 'short replies', 'NSFW', 'SFW', 'multi-character', 'narrator', 'choice game', 'access levels'],
};
