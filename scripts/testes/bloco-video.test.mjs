// AVISO DE MEMÓRIA: rode via `npm test -- scripts/bloco-video.test.mjs` (limitador cgroup de 4 GiB).
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { deckParaMarkdown, reconciliarMarkdownNoDeck } from '../../src/lib/markdown/index.ts';
import { isEmbeddableVideoUrl, resolveVideoEmbed } from '../../src/lib/blocos/video/embed.ts';

test('resolveVideoEmbed reconhece YouTube (nocookie), Vimeo e Dailymotion', () => {
  const yt = resolveVideoEmbed('https://youtu.be/dQw4w9WgXcQ');
  assert.ok(yt);
  assert.equal(yt.provider, 'youtube');
  assert.equal(yt.videoId, 'dQw4w9WgXcQ');
  assert.equal(yt.playerUrl, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0');
  assert.equal(yt.thumbnailUrl, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

  const ytShorts = resolveVideoEmbed('youtube.com/shorts/dQw4w9WgXcQ');
  assert.equal(ytShorts?.videoId, 'dQw4w9WgXcQ');

  const vimeo = resolveVideoEmbed('https://vimeo.com/123456789');
  assert.equal(vimeo?.provider, 'vimeo');
  assert.equal(vimeo?.playerUrl, 'https://player.vimeo.com/video/123456789');
  assert.equal(vimeo?.thumbnailUrl, '');

  const dm = resolveVideoEmbed('https://dai.ly/x8abcde');
  assert.equal(dm?.provider, 'dailymotion');
  assert.equal(dm?.playerUrl, 'https://www.dailymotion.com/embed/video/x8abcde');

  assert.equal(isEmbeddableVideoUrl('/api/projetos/aula/imagens/demo.mp4'), false);
  assert.equal(resolveVideoEmbed(''), null);
});

test('bloco video faz round-trip em deck.ndjson v3', () => {
  const bloco = blocoNovo('video', 'b0000001');
  assert.equal(bloco.type, 'video');
  bloco.data.url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  bloco.data.legenda = 'Demonstração experimental';

  const ndjson = paraNDJSON({
    titulo: 'Aula com Vídeo',
    slides: [
      {
        id: 1,
        name: 'Slide 1',
        category: 'Vídeo',
        layout: 'coluna',
        grid: { colunas: [1], linhas: [1], areas: [['b0000001']] },
        blocks: [bloco],
      },
    ],
  });

  const aberto = abrir(ndjson);
  assert.equal(aberto.ok, true, aberto.ok ? '' : aberto.erro);
  if (!aberto.ok) return;
  const blocoLido = aberto.deck.slides[0]?.blocks[0];
  assert.ok(blocoLido && blocoLido.type === 'video');
  assert.equal(blocoLido.data.url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(blocoLido.data.legenda, 'Demonstração experimental');
});

test('diretiva :::video faz round-trip na projecao Markdown', () => {
  const bloco = blocoNovo('video', 'b0000001');
  assert.equal(bloco.type, 'video');
  bloco.data.url = 'https://youtu.be/dQw4w9WgXcQ';
  bloco.data.legenda = 'Experimento 1';

  const ndjson = paraNDJSON({
    titulo: 'Aula Vídeo',
    slides: [
      {
        id: 1,
        name: 'Slide 1',
        category: 'Vídeo',
        layout: 'coluna',
        grid: { colunas: [1], linhas: [1], areas: [['b0000001']] },
        blocks: [bloco],
      },
    ],
  });
  const aberto = abrir(ndjson);
  assert.equal(aberto.ok, true, aberto.ok ? '' : aberto.erro);
  if (!aberto.ok) return;
  const deck = aberto.deck;

  const { texto } = deckParaMarkdown(deck, { modo: 'completo' });
  assert.ok(texto.includes(':::video'));
  assert.ok(texto.includes('url: https://youtu.be/dQw4w9WgXcQ'));

  const volta = reconciliarMarkdownNoDeck(deck, texto, { modo: 'completo' });
  assert.equal(volta.ok, true, JSON.stringify(volta));
  if (!volta.ok) return;
  const b = volta.deck.slides[0]?.blocks[0];
  assert.ok(b && b.type === 'video');
  assert.equal(b.data.url, 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(b.data.legenda, 'Experimento 1');
});
