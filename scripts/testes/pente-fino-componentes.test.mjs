// MEMÓRIA: não remover este import. Use npm test -- scripts/pente-fino-componentes.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Suspeitas do pente fino (slideDimensions, aviso do editor, valor do <input type=color>).
// Rodar: node --test scripts/pente-fino-componentes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dimensaoEmPixels, DEFAULT_SLIDE_HEIGHT_PX } from '../../src/lib/presentation/slideDimensions.ts';
import { avisoSuprimido } from '../../src/lib/components/editorActionNoticeFilter.ts';
import { valorDoInputCor } from '../../src/lib/components/colorControlValue.ts';

test('dimensaoEmPixels: valor não finito usa o padrão do EIXO pedido (altura != largura)', () => {
  assert.equal(dimensaoEmPixels(1e308, 'cm', DEFAULT_SLIDE_HEIGHT_PX), DEFAULT_SLIDE_HEIGHT_PX);
  assert.equal(dimensaoEmPixels(Number.NaN, 'px', DEFAULT_SLIDE_HEIGHT_PX), DEFAULT_SLIDE_HEIGHT_PX);
  assert.equal(dimensaoEmPixels(Number.NaN, 'px'), 1920);
  assert.equal(dimensaoEmPixels(1280, 'px', DEFAULT_SLIDE_HEIGHT_PX), 1280);
});

test('aviso do editor: só silencia os avisos que o card/janela já mostram', () => {
  assert.equal(avisoSuprimido('Anotações atualizadas no editor.'), true);
  assert.equal(avisoSuprimido('Deck aberto: 3 slide(s).'), true);
  // As mesmas mensagens em en-US (o editor passou a emitir no idioma do usuário).
  assert.equal(avisoSuprimido('Notes updated in the editor.'), true);
  assert.equal(avisoSuprimido('Deck opened: 3 slide(s).'), true);
  // Erros reais de abrirNDJSON que mencionam "notes" não podem sumir.
  assert.equal(avisoSuprimido('Linha 4: notes precisa ser texto.'), false);
  assert.equal(avisoSuprimido('slides[0]: notes precisa ser texto.'), false);
  assert.equal(avisoSuprimido('Slide apagado.'), false);
});

test('valor do <input type=color>: converte #abc, rgb() e hex com alfa; nunca devolve valor inválido', () => {
  assert.equal(valorDoInputCor('#1f2937'), '#1f2937');
  assert.equal(valorDoInputCor('#abc'), '#aabbcc');
  assert.equal(valorDoInputCor('#11223380'), '#112233');
  assert.equal(valorDoInputCor('rgba(255, 0, 0, 0.5)'), '#ff0000');
  assert.equal(valorDoInputCor('rgb(0,128,255)'), '#0080ff');
  assert.equal(valorDoInputCor('coisa-estranha'), '#000000');
});

test('valor do <input type=color>: hsl()/hsla() em todas as formas que o deck aceita (COR_CSS)', async () => {
  const { parseColorWithAlpha } = await import('../../src/lib/block-studio/cores.ts');
  // hsl(200 80% 50%) -> #1aa2e6 ; hsl(0 100% 50%) -> #ff0000 ; hsl(120 100% 25%) -> #008000
  for (const f of [
    'hsl(200 80% 50%)',
    'hsl(200, 80%, 50%)',
    'hsl( 200 , 80% , 50% )',
    'hsl(200.0 80% 50%)',
    'HSL(200,80%,50%)',
    'hsl(560 80% 50%)',
  ]) {
    assert.equal(valorDoInputCor(f), '#1aa2e6', f);
  }
  assert.equal(valorDoInputCor('hsl(0 100% 50%)'), '#ff0000');
  assert.equal(valorDoInputCor('hsl(120, 100%, 25%)'), '#008000');
  assert.equal(valorDoInputCor('hsl(0 0% 100%)'), '#ffffff');
  // alpha preservado: vírgula, espaço, barra, percentual
  for (const f of [
    'hsla(200, 80%, 50%, 0.5)',
    'hsl(200 80% 50% 0.5)',
    'hsl(200 80% 50% / 0.5)',
    'hsla(200,80%,50%,50%)',
  ]) {
    assert.deepEqual(parseColorWithAlpha(f), { r: 26, g: 162, b: 230, a: 50 }, f);
    assert.equal(valorDoInputCor(f), '#1aa2e6', f);
  }
  // inválidos seguem no fallback
  for (const f of ['hsl(200 80%)', 'hsl(a 80% 50%)', 'hsl()', 'hsl(200 80% 50% 1 2)'])
    assert.equal(valorDoInputCor(f), '#000000', f);
});
