import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { detectarUrlSolta, extrairUrlUnica } from '../../src/lib/blocos/urlStandalone.ts';

describe('urlStandalone (auto-embed de URLs soltas)', () => {
  it('detecta imagens diretas e GIFs', () => {
    const png = detectarUrlSolta('https://exemplo.com/figuras/grafico.png');
    assert.equal(png?.tipo, 'imagem');
    if (png?.tipo === 'imagem') {
      assert.equal(png.gif, false);
      assert.equal(png.url, 'https://exemplo.com/figuras/grafico.png');
    }

    const gif = detectarUrlSolta('https://media.giphy.com/media/abc123/giphy.gif');
    assert.equal(gif?.tipo, 'imagem');
    if (gif?.tipo === 'imagem') assert.equal(gif.gif, true);
  });

  it('detecta links Markdown soltos e preserva o texto alternativo', () => {
    const md = detectarUrlSolta('[Diagrama de fases](https://cdn.site.org/fases.webp)');
    assert.equal(md?.tipo, 'imagem');
    if (md?.tipo === 'imagem') assert.equal(md.alt, 'Diagrama de fases');
  });

  it('detecta vídeos incorporáveis (YouTube/Vimeo) e MP4 direto', () => {
    const yt = detectarUrlSolta('https://youtu.be/dQw4w9WgXcQ');
    assert.equal(yt?.tipo, 'video');
    if (yt?.tipo === 'video') assert.equal(yt.embed?.provider, 'youtube');

    const mp4 = detectarUrlSolta('<https://exemplo.com/aula.mp4>');
    assert.equal(mp4?.tipo, 'video');
    if (mp4?.tipo === 'video') assert.equal(mp4.embed, null);
  });

  it('ignora parágrafos com texto extra, múltiplas linhas ou URLs comuns', () => {
    assert.equal(detectarUrlSolta('Veja https://exemplo.com/foto.png aqui'), null);
    assert.equal(detectarUrlSolta('https://exemplo.com/foto.png\nsegunda linha'), null);
    assert.equal(detectarUrlSolta('https://exemplo.com/artigo'), null);
    assert.equal(extrairUrlUnica('texto sem link'), null);
  });
});
