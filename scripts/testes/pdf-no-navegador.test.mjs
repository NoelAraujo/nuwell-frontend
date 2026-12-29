// MEMÓRIA: não remover este import. Execute via npm test -- scripts/pdf-no-navegador.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';
import { montarPdfDeImagens } from '../../src/lib/presentation/pdfNoNavegador.ts';

// JPEG mínimo: só os marcadores importam para a estrutura do PDF.
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

test('montarPdfDeImagens: uma página por imagem, tabela de endereços certa e título com acento', async () => {
  const pdf = montarPdfDeImagens(
    [
      { jpeg: JPEG, largura: 2880, altura: 1620 },
      { jpeg: JPEG, largura: 2880, altura: 1620 },
    ],
    { larguraPt: 1440, alturaPt: 810 },
    'Gêmeo (TCC)',
  );
  assert.equal(pdf.type, 'application/pdf');
  const bytes = Buffer.from(await pdf.arrayBuffer());
  const texto = bytes.toString('latin1');

  assert.ok(texto.startsWith('%PDF-1.4\n'));
  assert.ok(texto.endsWith('%%EOF\n'));
  assert.match(texto, /\/Type \/Pages \/Count 2 \/Kids \[4 0 R 7 0 R\]/);
  assert.equal(texto.match(/\/MediaBox \[0 0 1440 810\]/g)?.length, 2);
  assert.equal(texto.match(/\/Width 2880 \/Height 1620 .*\/Filter \/DCTDecode \/Length 4 >>/g)?.length, 2);
  // Título fora do ASCII vai em UTF-16BE com BOM.
  assert.match(texto, /\/Title <FEFF004700EA006D0065006F002000280054004300430029>/);

  // Cada entrada da tabela aponta para o começo do objeto de mesmo número.
  const inicioXref = Number(texto.match(/startxref\n(\d+)\n%%EOF\n$/)[1]);
  assert.ok(texto.startsWith('xref\n0 10\n', inicioXref));
  const entradas = texto.slice(inicioXref).match(/^(\d{10}) 00000 n $/gm);
  assert.equal(entradas.length, 9);
  entradas.forEach((linha, i) => {
    const posicao = Number(linha.slice(0, 10));
    assert.ok(texto.startsWith(`${i + 1} 0 obj\n`, posicao), `objeto ${i + 1} fora do lugar`);
  });
  // O JPEG entra inteiro, byte a byte.
  assert.ok(bytes.includes(Buffer.from(JPEG)));
});

test('montarPdfDeImagens: título só ASCII escapa parênteses', async () => {
  const texto = Buffer.from(
    await montarPdfDeImagens(
      [{ jpeg: JPEG, largura: 10, altura: 10 }],
      { larguraPt: 7.5, alturaPt: 7.5 },
      'a (b)',
    ).arrayBuffer(),
  ).toString('latin1');
  assert.match(texto, /\/Title \(a \\\(b\\\)\)/);
});
