// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cores-texto-inline.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { maskMathText, parseRichText } from '../../src/lib/math/mathText.ts';
import {
  aplicarCorNoTrecho,
  paletaMarcadorInteligente,
  resolverCorInline,
  resolverCorMarcador,
  resolverParMarcador,
} from '../../src/lib/math/coresInline.ts';
import { contrastRatio } from '../../src/lib/block-studio/cores.ts';
import { textoParaHtmlEditavel } from '../../src/lib/components/deckSlideTexto.ts';

test('parseRichText reconhece \\textcolor e \\colorbox com aninhamento e matemática', () => {
  const fonte = 'Antes \\textcolor{#dc2626}{\\textbf{alerta} $x^2$} e \\colorbox{#fde04788}{destaque}.';
  const partes = parseRichText(fonte);
  assert.equal(partes.map((p) => p.text).join(''), fonte);
  assert.equal(maskMathText(fonte).length, fonte.length);

  const parteCor = partes[1];
  assert.ok('formato' in parteCor && parteCor.formato === 'cor');
  assert.equal(parteCor.cor, '#dc2626');
  assert.equal(parteCor.partes.length, 3);
  assert.ok('formato' in parteCor.partes[0] && parteCor.partes[0].formato === 'negrito');
  assert.ok('latex' in parteCor.partes[2] && parteCor.partes[2].latex === 'x^2');

  const parteMarcador = partes[3];
  assert.ok('formato' in parteMarcador && parteMarcador.formato === 'marcador');
  assert.equal(parteMarcador.cor, '#fde04788');
  assert.equal(parteMarcador.partes[0]?.text, 'destaque');
});

test('parseRichText mantém literal quando falta chave de fechamento', () => {
  const fonte = 'Texto \\textcolor{red}{sem fechar';
  const partes = parseRichText(fonte);
  assert.equal(partes.map((p) => p.text).join(''), fonte);
  assert.ok(partes.every((p) => !('formato' in p)));
});

test('resolverCorInline e resolverCorMarcador validam cores seguras e rejeitam CSS arbitrário', () => {
  assert.equal(resolverCorInline('#dc2626'), '#dc2626');
  assert.equal(resolverCorInline('vermelho'), '#dc2626');
  assert.equal(resolverCorInline('blue'), '#2563eb');
  assert.equal(resolverCorInline('accent'), 'var(--harmonia-text-0, var(--accent, #256779))');
  assert.equal(resolverCorInline('red; background:url(x)'), undefined);

  assert.equal(resolverCorMarcador('#fde04788'), '#fde04788');
  assert.equal(resolverCorMarcador('amarelo'), '#fde04788');
  assert.equal(resolverCorMarcador('javascript:alert(1)'), undefined);
});

test('aplicarCorNoTrecho aplica, troca cor sem aninhar e limpa', () => {
  const r1 = aplicarCorNoTrecho('Olá mundo bonito', 4, 9, { tipo: 'cor', cor: '#dc2626' });
  assert.equal(r1.texto, 'Olá \\textcolor{#dc2626}{mundo} bonito');
  assert.equal(r1.texto.slice(r1.selecaoInicio, r1.selecaoFim), 'mundo');

  // Trocar a cor do mesmo trecho substitui a cor em vez de aninhar
  const r2 = aplicarCorNoTrecho(r1.texto, r1.selecaoInicio, r1.selecaoFim, { tipo: 'cor', cor: '#2563eb' });
  assert.equal(r2.texto, 'Olá \\textcolor{#2563eb}{mundo} bonito');

  // Marca-texto pode ser aplicado sobre o texto colorido
  const r3 = aplicarCorNoTrecho('Olá mundo', 4, 9, { tipo: 'marcador', cor: '#fde04788' });
  assert.equal(r3.texto, 'Olá \\colorbox{#fde04788}{mundo}');

  // Limpar remove o comando preservando o texto
  const r4 = aplicarCorNoTrecho(r2.texto, r2.selecaoInicio, r2.selecaoFim, { tipo: 'limpar' });
  assert.equal(r4.texto, 'Olá mundo bonito');
  assert.equal(r4.texto.slice(r4.selecaoInicio, r4.selecaoFim), 'mundo');

  // Sem seleção insere o comando com cursor dentro das chaves
  const r5 = aplicarCorNoTrecho('Abc', 3, 3, { tipo: 'cor', cor: '#16a34a' });
  assert.equal(r5.texto, 'Abc\\textcolor{#16a34a}{}');
  assert.equal(r5.selecaoInicio, 'Abc\\textcolor{#16a34a}{'.length);
  assert.equal(r5.selecaoFim, r5.selecaoInicio);
});

test('textoParaHtmlEditavel renderiza cores visualmente sem expor \\textcolor nem \\colorbox', () => {
  const html = textoParaHtmlEditavel('Olá \\textcolor{#dc2626}{mundo} e \\colorbox{#fde04788}{sol}');
  assert.ok(!html.includes('\\textcolor'));
  assert.ok(!html.includes('\\colorbox'));
  assert.ok(html.includes('data-inline-color="#dc2626"'));
  assert.ok(html.includes('style="color:#dc2626"'));
  assert.ok(html.includes('data-inline-mark="#fde04788"'));
  assert.ok(html.includes('--mark-light:'));
  assert.ok(html.includes('--mark-dark:'));
});

test('resolverParMarcador adapta automaticamente marca-texto entre tema claro e tema escuro', () => {
  for (const pastel of ['#8ee0f7', '#ebd585', '#fde047']) {
    const par = resolverParMarcador(pastel);
    assert.ok(par);
    assert.ok(contrastRatio('#111c22', par.light) >= 4.5, `contraste claro baixo para ${pastel}: ${par.light}`);
    assert.ok(contrastRatio('#eaf3ee', par.dark) >= 4.5, `contraste escuro baixo para ${pastel}: ${par.dark}`);
    assert.notEqual(par.light.toLowerCase(), par.dark.toLowerCase());
  }
  const escuro = resolverParMarcador('#1d5a6b');
  assert.ok(escuro);
  assert.ok(contrastRatio('#111c22', escuro.light) >= 4.5);
  assert.ok(contrastRatio('#eaf3ee', escuro.dark) >= 4.5);
});

test('referências harmônicas de texto e marca-texto acompanham mudanças da cor de destaque', () => {
  const txtTeal = resolverCorInline('var(--harmonia-text-0)', '#256779');
  const txtRoxo = resolverCorInline('var(--harmonia-text-0)', '#7c3aed');
  assert.equal(txtTeal, '#256779');
  assert.equal(txtRoxo, '#7c3aed');

  const markTeal = resolverParMarcador('marcador:destaque', '#256779');
  const markRoxo = resolverParMarcador('marcador:destaque', '#7c3aed');
  assert.ok(markTeal && markRoxo);
  assert.notEqual(markTeal.light, markRoxo.light);
  assert.notEqual(markTeal.dark, markRoxo.dark);
  assert.ok(contrastRatio('#111c22', markRoxo.light) >= 4.5);
  assert.ok(contrastRatio('#eaf3ee', markRoxo.dark) >= 4.5);
});

test('paletaMarcadorInteligente garante contraste WCAG >= 4.5 e visibilidade em fundos claros, escuros e coloridos', () => {
  const cenarios = [
    { destaque: '#256779', fundo: '#ffffff', texto: '#111c22' },
    { destaque: '#dc2626', fundo: '#ffffff', texto: '#111c22' },
    { destaque: '#256779', fundo: '#111c22', texto: '#ffffff' },
    { destaque: '#7c3aed', fundo: '#1e293b', texto: '#ffffff' },
    { destaque: '#2563eb', fundo: '#dbeafe', texto: '#0f172a' },
    { destaque: '#d97706', fundo: '#fef3c7', texto: '#111c22' },
  ];
  for (const c of cenarios) {
    const paleta = paletaMarcadorInteligente(c);
    assert.equal(paleta.length, 5);
    for (const item of paleta) {
      const ratioTexto = contrastRatio(c.texto, item.color);
      assert.ok(
        ratioTexto >= 4.5,
        `contraste baixo (${ratioTexto.toFixed(2)}) para ${item.label}=${item.color} com texto=${c.texto} fundo=${c.fundo}`,
      );
      assert.notEqual(item.color.toLowerCase(), c.fundo.toLowerCase());
    }
  }
});
