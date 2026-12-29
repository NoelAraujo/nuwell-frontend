// MEMÓRIA: não remover este import. Execute via npm test -- scripts/colaboracao-fuzz-browser.test.mjs;
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { montarAmbiente } from '../lib/colaboracao-sala.mjs';

// Junções concorrentes do documento: as réplicas leem o mesmo deck, e ele é sempre válido.
let ambiente;
before(async () => {
  ambiente = await montarAmbiente();
  await ambiente.projeto('fuzz');
});
after(() => ambiente?.fechar());

test('três réplicas com gestos aleatórios: sempre iguais e válidas', { timeout: 280000 }, async () => {
  const page = await ambiente.pessoa('fuzz');
  const resultado = await page.evaluate(async () => {
    const [Y, doc_, ndjson, midia_, { editor }] = await Promise.all([
      import('/scripts/lib/colaboracao-yjs.js'),
      import('/src/lib/colaboracao/documento.ts'),
      import('/src/lib/deck/ndjson.ts'),
      import('/src/lib/colaboracao/midia.ts'),
      import('/src/lib/state/editor.svelte.ts'),
    ]);
    const ctx = { midia: new midia_.Midia(), quem: 'x' };
    const n = (x) => Math.floor(Math.random() * x);
    const falhas = [];
    const copia = (v) => JSON.parse(JSON.stringify(v));
    // O editor de verdade produz os gestos; cada réplica carrega o deck dela nele.
    const gesto = (deck) => {
      editor.aplicarDaSala(copia(deck));
      editor.selectSlide(n(editor.slides.length));
      const blocos = editor.slide.blocks;
      const alvo = blocos[n(blocos.length)];
      const outro = blocos[n(blocos.length)];
      const acao = n(16);
      if (acao === 0) editor.addBlock(['texto', 'lista', 'caixa', 'tabela', 'codigo'][n(5)]);
      else if (acao === 1 && alvo) editor.removeBlock(alvo.id);
      else if (acao === 2 && editor.slides.length < 6) editor.insertBlankSlide(n(editor.slides.length + 1));
      else if (acao === 3 && editor.slides.length > 1) editor.removeSlide();
      else if (acao === 4 && editor.slides.length > 1) editor.moveSlide(editor.active, n(editor.slides.length));
      else if (acao === 5 && alvo && outro && alvo !== outro) editor.swapPositions(alvo.id, outro.id);
      else if (acao === 6 && alvo) editor.duplicateBlock(alvo.id);
      else if (acao === 7 && editor.slides.length < 6) editor.duplicateSlide();
      else if (acao === 8) editor.applyLayout(['stack', 'split', 'bento', 'columns', 'coluna'][n(5)]);
      else if (acao === 9) editor.setKeepSlots(Math.random() < 0.5);
      else if (acao === 10 && alvo) editor.moveBlockToNewSlide(editor.slide.id, alvo.id);
      else if (acao === 11) editor.splitSlide(editor.slide.id);
      else if (acao === 12 && alvo?.type === 'texto')
        editor.updateBlockContent(editor.slide.id, alvo.id, {
          ...alvo.data,
          texto: `${alvo.data.texto} \\textcolor{red}{${n(99)}}`,
        });
      else if (acao === 13 && alvo?.type === 'lista') {
        const itens = [...alvo.data.itens];
        if (Math.random() < 0.4 && itens.length > 1) itens.splice(n(itens.length), 1);
        else itens.splice(n(itens.length + 1), 0, `item ${n(99)}`);
        const { estrutura: _, ...dados } = alvo.data;
        editor.updateBlockContent(editor.slide.id, alvo.id, { ...dados, itens });
      } else if (acao === 14 && blocos.length > 1) editor.applyAutomaticLayout();
      else editor.setSlideNotes(editor.slide.id, `nota ${n(99)}`);
      return copia(editor.documentoAtual());
    };
    const { idsDeSala } = await import('/src/lib/colaboracao/ids.ts');
    idsDeSala.ativo = true;
    let mudancas = 0;
    const retrato = (d) => doc_.canonico(d.slides.map(({ number: _, ...s }) => s));
    for (let rodada = 0; rodada < 1500 && falhas.length < 3; rodada++) {
      const base = copia(editor.documentoAtual().slides.length ? editor.documentoAtual() : null);
      const inicial = new Y.Doc();
      doc_.escrever(inicial, null, base, ctx);
      const replicas = [0, 1, 2].map(() => {
        const d = new Y.Doc();
        Y.applyUpdate(d, Y.encodeStateAsUpdate(inicial));
        return { doc: d, deck: doc_.lerDeck(d, base, ctx) };
      });
      const registro = [];
      try {
        for (let passo = 0; passo < 12; passo++) {
          const r = replicas[n(3)];
          if (Math.random() < 0.3) {
            const outra = replicas[n(3)];
            Y.applyUpdate(r.doc, Y.encodeStateAsUpdate(outra.doc));
          } else {
            const depois = gesto(r.deck);
            if (retrato(depois) !== retrato(r.deck)) mudancas++;
            doc_.escrever(r.doc, r.deck, depois, ctx);
          }
          r.deck = doc_.lerDeck(r.doc, r.deck, ctx);
          const v = ndjson.validar(r.deck);
          if (!v.ok) throw Error(`inválido: ${v.erros[0]}`);
          const aberto = ndjson.abrirDocumento(r.deck);
          if (!aberto.ok) throw Error(`não abre: ${aberto.erro}`);
          registro.push(passo);
        }
        for (const a of replicas) for (const b of replicas) Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc));
        const lidos = replicas.map((r) => doc_.lerDeck(r.doc, r.deck, ctx));
        for (const d of lidos) {
          const v = ndjson.validar(d);
          if (!v.ok) throw Error(`junção inválida: ${v.erros[0]}`);
        }
        if (new Set(lidos.map(retrato)).size > 1) {
          const [a, b] = [retrato(lidos[0]), lidos.map(retrato).find((x) => x !== retrato(lidos[0]))];
          let i = 0;
          while (a[i] === b[i]) i++;
          throw Error(`réplicas diferentes: ${a.slice(i - 150, i + 100)} || ${b.slice(i - 150, i + 100)}`);
        }
        if (lidos[0].slides.length) editor.aplicarDaSala(copia(lidos[0]));
      } catch (erro) {
        falhas.push(`rodada ${rodada}: ${erro.message}`);
        editor.resetToExample();
      }
    }
    if (mudancas < 5000) falhas.push(`poucos gestos efetivos: ${mudancas}`);
    console.log(mudancas);
    return falhas;
  });
  assert.deepEqual(resultado, []);
});
