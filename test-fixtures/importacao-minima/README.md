# Importação mínima — astronomia

Fixtures sintéticas e autorais, sem imagens de terceiros. Cobrem o caminho de
importação no navegador de quatro formatos:

| Arquivo | Origem | Conteúdo |
| --- | --- | --- |
| `astronomia.pptx` | gerado por `scripts/gerar-fixtures-importacao-minima.mjs` | PPTX mínimo (título + dois parágrafos de corpo) |
| `astronomia.odp` | gerado por `scripts/gerar-fixtures-importacao-minima.mjs` | ODP mínimo (`content.xml` com título + lista) |
| `astronomia.ipynb` | texto autoral | duas células de slide, código Python e lista de planetas rochosos |
| `astronomia.reveal.html` | texto autoral | duas `<section>` do Reveal.js e uma nota do apresentador |

Os binários são determinísticos: o gerador usa `mtime` fixo (1981-01-01) e
`zipSync`, então rodar o script de novo produz os mesmos bytes. Para regenerar:

```bash
./scripts/teste-memoria-limitada.sh node scripts/gerar-fixtures-importacao-minima.mjs
```

O teste que consome estas fixtures é
`scripts/grupos/estatico-casos-importacao-formatos.mjs`. Nenhum teste escreve nesta pasta.
