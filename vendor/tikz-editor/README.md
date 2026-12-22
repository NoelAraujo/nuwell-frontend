# Núcleo TikZ vendorizado

Origem: tikz-editor, revisão `22d0a4d92593f49db0c1840714b285671b852bf1`.
Licença MIT em `TIKZ-EDITOR-LICENSE.txt`.

`origem/` contém o subconjunto de fontes necessário para a entrada
`tikz-core.entry.ts.txt`, incluindo os parsers já gerados. As mudanças de
coordenadas 3D estão aplicadas e registradas em `nuwell-eixo-z.patch`, junto com
duas correções: `++(x,y,z)` parte do ponto atual, e o fim de uma curva em
coordenada nomeada ou 3D passa a ser o ponto atual do trecho seguinte.
`provenance.json` registra a origem, hashes e adaptações locais.

A partir da raiz do projeto, com as dependências instaladas pelo lockfile:

```bash
npm run build:tikz-core
node --test scripts/figuras-tikz-exemplos.test.mjs
node scripts/figuras-tikz-interacoes-browser.mjs
```

A reconstrução não precisa de checkout externo nem acesso à rede. O resultado
é `mockups/figuras-tikz/vendor/tikz-core.js`. O build substitui a entrada do motor
de fontes TeX por `origem/stubs/tex-index.ts`, preservando a análise leve de
recursos. Os rótulos do mockup são desenhados pelo KaTeX.

Tamanho original: 3.434.168 bytes, gzip 549.873, Brotli 350.324.
Tamanho reduzido: 863.468 bytes, gzip 244.398, Brotli 198.611.
