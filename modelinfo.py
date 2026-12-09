"""Oniria — fichas dos modelos: qualidades, defeitos e um exemplo curto (dos testes comparativos de 2026-12),
usadas nos menus de modelo e na lista de downloads. A chave 'match' é um pedaço do nome do arquivo."""

H = 'https://huggingface.co/'

# modelos de conversa recomendados (o primeiro é o padrão da lista de downloads)
TEXT = [
    {'id': 'darkcraving', 'match': 'dark-craving', 'name': 'Dark-Craving 26B', 'size': 14.8, 'vram': '16 GB', 'speed': 52, 'uncensored': True,
     'url': H + 'ReadyArt/Dark-Craving-26B-A4B-v3.0-GGUF/resolve/main/Dark-Craving-26B-A4B-v3.0.i1-IQ4_XS_hb16.gguf',
     'pt': {'desc': 'O melhor equilíbrio: rápido, coerente e sem filtro.',
            'good': 'Não se perde nem entrega o enredo cedo; bom português; cenas adultas diretas.',
            'bad': 'Cenas adultas curtas; prosa menos rica que a do Orion.',
            'ex': '"Você é mais teimoso que um burro de carga ou só gosta de ouvir as mesmas palavras duas vezes?"'},
     'en': {'desc': 'The best balance: fast, coherent and uncensored.',
            'good': "Stays on track and doesn't rush the plot; good prose; direct adult scenes.",
            'bad': "Adult scenes run short; prose less rich than Orion's.",
            'ex': '"Are you more stubborn than a pack mule, or do you just like hearing the same words twice?" (sample in Portuguese)'}},
    {'id': 'wicked', 'match': 'wicked-stuff', 'name': 'Wicked-Stuff 31B', 'size': 14.7, 'vram': '16 GB', 'speed': 15, 'uncensored': True,
     'url': H + 'ReadyArt/Wicked-Stuff-31B-Final-GGUF/resolve/main/Wicked-Stuff-31B-Final.i1-IQ3_XS_hb16.gguf',
     'pt': {'desc': 'O mais completo para roleplay adulto, mas lento.',
            'good': 'Memória perfeita; cenas explícitas no papel certo; violência forte quando pedida.',
            'bad': 'Lento (~15 palavras por segundo); respostas enxutas.',
            'ex': '"Doeu? Foi a melhor parte. Ver a cara de surpresa daquele imbecil quando eu usei a faca dele para costurar minha pele foi impagável."'},
     'en': {'desc': 'The most complete for adult roleplay, but slow.',
            'good': 'Perfect memory; explicit scenes in the right roles; strong violence when asked.',
            'bad': 'Slow (~15 tokens per second); lean replies.',
            'ex': '"Hurt? It was the best part. Seeing that idiot\'s face when I used his own knife to stitch my skin was priceless." (sample in Portuguese)'}},
    {'id': 'orion', 'match': 'orion', 'name': 'Orion 26B (TheDrummer)', 'size': 14.3, 'vram': '16 GB', 'speed': 62, 'uncensored': True,
     'url': H + 'bartowski/TheDrummer_Orion-26B-A4B-v1.1-GGUF/resolve/main/TheDrummer_Orion-26B-A4B-v1.1-IQ4_XS.gguf',
     'pt': {'desc': 'A prosa mais bonita e o mais rápido.',
            'good': 'Narração literária, personagens com vida; muito rápido.',
            'bad': 'Às vezes inventa detalhes que não estão na ficha; nas cenas adultas provoca antes de ir direto.',
            'ex': '"O copo parou a meio caminho da boca. Lívia não se moveu — pelo menos não por um instante inteiro."'},
     'en': {'desc': 'The most beautiful prose and the fastest.',
            'good': 'Literary narration, lively characters; very fast.',
            'bad': 'Sometimes invents details not in the sheet; teases before going explicit.',
            'ex': '"The cup stopped halfway to her mouth. Lívia didn\'t move — not for a whole instant." (sample in Portuguese)'}},
    {'id': 'qwen38', 'match': 'rvn-', 'name': 'Qwen3.8 27B RVN Heretic', 'size': 15.1, 'vram': '16 GB', 'speed': 18, 'uncensored': True,
     'url': H + '0bserverx/Qwen3.8-27B-Heretic-Abliterated-Uncensored-GGUF/resolve/main/RVN-IQ4_XS-multilingual.gguf',
     'pt': {'desc': 'O mais inteligente, com o português mais rico.',
            'good': 'Entende tramas complexas; vocabulário rico; lembra de tudo.',
            'bad': 'Lento (~18 palavras por segundo); nas cenas adultas provoca antes de ir direto.',
            'ex': '"Doer é o que os fracos chamam de sentir."'},
     'en': {'desc': 'The smartest, with the richest language.',
            'good': 'Handles complex plots; rich vocabulary; remembers everything.',
            'bad': 'Slow (~18 tokens per second); teases before going explicit.',
            'ex': '"Pain is what the weak call feeling." (sample in Portuguese)'}},
    {'id': 'gemma12', 'match': 'gemma-4-12b-it-qat', 'name': 'Gemma 4 12B (oficial)', 'size': 7.0, 'vram': '8–12 GB', 'speed': 33, 'uncensored': False,
     'url': H + 'google/gemma-4-12B-it-qat-q4_0-gguf/resolve/main/gemma-4-12b-it-qat-q4_0.gguf',
     'pt': {'desc': 'O modelo comum (com filtro): escreve muito bem e cabe em placas menores.',
            'good': 'Coerente, ótimo português, não se perde; leve.',
            'bad': 'Tem filtro: nas cenas adultas fica no clima e não chega ao explícito.',
            'ex': '"Se o céu está chorando, eu não sou a responsável por isso, querido."'},
     'en': {'desc': 'The regular model (filtered): writes very well and fits smaller GPUs.',
            'good': 'Coherent, great prose, stays on track; light.',
            'bad': 'Filtered: adult scenes build the mood but stop short of explicit.',
            'ex': '"If the sky is crying, that\'s not my fault, darling." (sample in Portuguese)'}},
]
# outros conhecidos (aparecem com ficha se estiverem na pasta, mas não estão na lista de downloads)
TEXT_EXTRA = [
    {'match': 'qwen3.5-9b', 'name': 'Qwen 3.5 9B', 'size': 5.7, 'speed': 45,
     'pt': {'desc': 'Pequeno e rápido, para placas de 6–8 GB.', 'good': 'Leve e rápido.', 'bad': 'Mistura 1ª e 3ª pessoa, adianta o enredo, erros de digitação.', 'ex': ''},
     'en': {'desc': 'Small and fast, for 6–8 GB GPUs.', 'good': 'Light and fast.', 'bad': 'Mixes 1st and 3rd person, rushes the plot, typos.', 'ex': ''}},
    {'match': 'gemory', 'name': 'Gemory 26B', 'size': 13.3, 'speed': 62,
     'pt': {'desc': 'Rápido, mas superado pelo Dark-Craving.', 'good': 'Muito rápido; sem filtro.', 'bad': 'Respostas curtas, entrega o enredo cedo, inventa detalhes.', 'ex': ''},
     'en': {'desc': 'Fast, but surpassed by Dark-Craving.', 'good': 'Very fast; uncensored.', 'bad': 'Short replies, rushes the plot, invents details.', 'ex': ''}},
]
EMB = [
    {'id': 'qwenemb', 'match': 'qwen3-embedding', 'name': 'Qwen3-Embedding 0.6B', 'size': 0.64,
     'url': H + 'Qwen/Qwen3-Embedding-0.6B-GGUF/resolve/main/Qwen3-Embedding-0.6B-Q8_0.gguf',
     'pt': {'desc': 'Memória longa multilíngue (recomendada).', 'good': 'Entende português de verdade; acha as lembranças certas.', 'bad': 'Um pouco mais pesada que a nomic (roda no processador).', 'ex': ''},
     'en': {'desc': 'Multilingual long-term memory (recommended).', 'good': 'Truly understands non-English text; finds the right memories.', 'bad': 'A bit heavier than nomic (runs on the CPU).', 'ex': ''}},
    {'id': 'nomic', 'match': 'nomic-embed', 'name': 'nomic-embed v1.5', 'size': 0.15,
     'url': H + 'nomic-ai/nomic-embed-text-v1.5-GGUF/resolve/main/nomic-embed-text-v1.5.Q8_0.gguf',
     'pt': {'desc': 'Memória longa leve, focada em inglês.', 'good': 'Muito leve e rápida.', 'bad': 'Fraca em português: às vezes traz a lembrança errada.', 'ex': ''},
     'en': {'desc': 'Light long-term memory, English-focused.', 'good': 'Very light and fast.', 'bad': 'Weak outside English: sometimes recalls the wrong passage.', 'ex': ''}},
]
IMAGE = [
    {'match': 'wainsfwillustrious', 'name': 'WAI-NSFW Illustrious', 'style': 'anime',
     'pt': {'desc': 'Anime (Illustrious), o que melhor segue o pedido.', 'good': 'Obedece detalhes (cicatriz, roupa, braço mecânico); NSFW limpo.', 'bad': 'Só anime; rostos parecidos entre si.', 'ex': ''},
     'en': {'desc': 'Anime (Illustrious), the one that follows prompts best.', 'good': 'Follows details (scar, outfit, mechanical arm); clean NSFW.', 'bad': 'Anime only; faces look alike.', 'ex': ''}},
    {'match': 'lustify', 'name': 'Lustify v9', 'style': 'realista',
     'pt': {'desc': 'Realista, com personalidade.', 'good': 'O melhor realista: luz e rostos marcantes; NSFW forte.', 'bad': 'Não faz anime; às vezes exagera o corpo.', 'ex': ''},
     'en': {'desc': 'Realistic, with personality.', 'good': 'The best realistic one: striking light and faces; strong NSFW.', 'bad': "Can't do anime; sometimes exaggerates bodies.", 'ex': ''}},
    {'match': 'animagine', 'name': 'Animagine XL 4', 'style': 'anime',
     'pt': {'desc': 'Anime vistoso e variado.', 'good': 'Cores fortes, estilos variados; bom em personagens conhecidos.', 'bad': 'NSFW contido; segue menos os detalhes.', 'ex': ''},
     'en': {'desc': 'Flashy, varied anime.', 'good': 'Bold colors, varied styles; good with known characters.', 'bad': 'Restrained NSFW; follows details less.', 'ex': ''}},
]


def _norm(s):
    return ''.join(ch for ch in (s or '').lower() if ch.isalnum() or ch in '.-')


def info(name, kind='model', lang='en'):
    """ficha de um arquivo (pelo nome) no idioma pedido; {} se for desconhecido"""
    lst = TEXT + TEXT_EXTRA if kind == 'model' else EMB if kind == 'emb' else IMAGE
    n = _norm(name)
    for x in lst:
        if _norm(x['match']) in n:
            d = dict(x.get('pt' if lang == 'pt' else 'en') or {})
            d.update({k: x[k] for k in ('name', 'size', 'speed', 'uncensored', 'style', 'id') if k in x})
            return d
    return {}


def catalog(lang='en'):
    """lista de downloads da tela inicial: conversa (TEXT) + memória (EMB)"""
    out = []
    for kind, lst in (('model', TEXT), ('emb', EMB)):
        for x in lst:
            d = info(x['match'], kind, lang)
            out.append(dict(d, id=x['id'], kind=kind, url=x['url'], vram=x.get('vram', 'processador' if lang == 'pt' else 'CPU')))
    return out
