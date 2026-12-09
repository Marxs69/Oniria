# Languages / Idiomas

Each language lives in one file here: `web/lang/<code>.js`. Edit it with any text editor and reload the page.
Cada idioma fica num arquivo só aqui: `web/lang/<código>.js`. Edite com qualquer editor de texto e recarregue a página.

| File | Language | Notes |
|---|---|---|
| — | Português (pt) | the source text: it is written straight in the code (`t('...')`), no file |
| `en.js` | English (en) | default language and the fallback for anything missing |
| `es.js` `fr.js` `de.js` `ru.js` `ja.js` `ko.js` `zh.js` | others | machine-translated from English with a local model: fixes welcome |

## Editing a translation

```js
I18N.es = {
  "Criar personagem": "Crear personaje",       // key = Portuguese source (do NOT change), value = translation
  "{0} anos": "{0} años",                      // keep {0}, {1}… (names and numbers go there)
};
I18N_CAT.es = {                                // catalog: key = English name, value = [name, hover hint]
  "tags": { "tomboy": ["marimacho", "Chica de aire masculino..."] }
};
```

- A missing line shows the English text, so a partial file is fine.
- `__import` (in the language file) is the HTML of the *Import* help window.
- The catalog source (Portuguese + English names, hints and which tags change behavior) is `web/catalog.js`.
  Translated tag names also work in the chat: the server reads `I18N_CAT` to recognize them.

## Adding a language

1. Copy `es.js` to `<code>.js` and translate the values (`I18N.<code>` and `I18N_CAT.<code>`).
2. In `web/i18n.js`, add the code to `LANGS` (name shown in the menu) and `LOCALES` (date format).
3. In `prompt.py`, add it to `LANG_NAMES` (so the model is told to write in that language).
