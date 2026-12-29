// MEMÓRIA: não remover este import. Execute via npm test -- scripts/importacao-seguranca.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { abrirArquivosNavegador, prepararImportacaoNavegador } from '../../src/lib/importacao/clienteNavegador.ts';
import { LIMITE_IMPORTACAO } from '../../src/lib/importacao/pacote.ts';
import { ErroZipSeguro, validarZipSeguro } from '../../src/lib/importacao/zipSeguro.ts';

const MB = 1024 * 1024;

/**
 * Reescreve o tamanho descompactado declarado no cabeçalho local e no diretório
 * central para simular um ZIP que mente ("declara pouco, descompacta muito").
 * O fluxo do DEFLATE continua íntegro: só o campo informativo muda.
 */
function declararDescompactadoPequeno(zip, declarado = 1024) {
  const copia = new Uint8Array(zip);
  const view = new DataView(copia.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50, 'cabeçalho local no início');
  view.setUint32(22, declarado, true);

  let eocd = copia.length - 22;
  while (eocd >= 0 && view.getUint32(eocd, true) !== 0x06054b50) eocd -= 1;
  assert.ok(eocd >= 0, 'diretório central precisa existir');
  const central = view.getUint32(eocd + 16, true);
  assert.equal(view.getUint32(central, true), 0x02014b50, 'primeira entrada central');
  view.setUint32(central + 24, declarado, true);
  return copia;
}

function erroBomba(erro) {
  return erro instanceof ErroZipSeguro && erro.codigo === 'zip-bomba';
}

/**
 * 30 MB com compressão moderada (~2:1): o ZIP continua abaixo do teto reduzido e a
 * razão fica longe do teto, forçando o limite por entrada/total a agir.
 * Cada bloco de 8 KB tem 4 KB pseudoaleatórios repetidos na segunda metade.
 */
function payloadModerado(total = 30 * MB) {
  const dados = new Uint8Array(total);
  let semente = 0x12345678;
  for (let deslocamento = 0; deslocamento < total; deslocamento += 8192) {
    const fim = Math.min(deslocamento + 4096, total);
    for (let i = deslocamento; i < fim; i++) {
      semente = (Math.imul(semente, 1664525) + 1013904223) >>> 0;
      dados[i] = semente >>> 24;
    }
    for (let i = deslocamento; i + 4096 < deslocamento + 8192 && i + 4096 < total; i++) {
      dados[i + 4096] = dados[i];
    }
  }
  return dados;
}

test('ZIP que declara 1 KB e descompacta 30 MB é abortado pelo tamanho real', () => {
  const zip = declararDescompactadoPequeno(zipSync({ 'enorme.bin': payloadModerado() }, { level: 9 }));
  assert.ok(zip.length < 24 * MB, `o pacote comprimido precisa caber em 24 MB (${zip.length} bytes)`);
  assert.throws(
    () => validarZipSeguro(zip, { rotulo: 'mentiroso.zip', limiteTotal: 24 * MB, limitePorEntrada: 24 * MB }),
    (erro) =>
      erroBomba(erro) &&
      /limite descompactado|24 MB/.test(erro.message) &&
      /proteção contra ZIP bomb/.test(erro.message),
  );
});

test('razão de compressão real acima do teto aborta mesmo abaixo do limite em bytes', () => {
  const zip = zipSync({ 'zeros.txt': new Uint8Array(4 * MB) }, { level: 9 });
  assert.ok(zip.length < 64 * 1024, 'o conteúdo comprime muito');
  assert.throws(
    () => abrirArquivosNavegador([{ nome: 'razao.zip', bytes: zip }]),
    (erro) => erroBomba(erro) && /razão de compressão máxima/.test(erro.message),
  );
});

test('ZIP aninhado com cabeçalho mentiroso não escapa do orçamento compartilhado', () => {
  const interna = declararDescompactadoPequeno(zipSync({ 'bomba.bin': payloadModerado() }, { level: 9 }));
  const externa = zipSync(
    {
      'pacote/main.md': strToU8('# Título'),
      'pacote/interna.zip': interna,
    },
    { level: 9 },
  );
  assert.ok(externa.length < 24 * MB);
  assert.throws(
    () =>
      validarZipSeguro(externa, {
        rotulo: 'aninhado.zip',
        expandirAninhados: true,
        limiteTotal: 24 * MB,
        limitePorEntrada: 24 * MB,
      }),
    (erro) =>
      erroBomba(erro) &&
      /limite descompactado|24 MB/.test(erro.message) &&
      /proteção contra ZIP bomb/.test(erro.message),
  );
});

test('o orçamento da importação aceita 240 MB e recusa um byte a mais', () => {
  assert.equal(LIMITE_IMPORTACAO, 240 * MB);
  const bytes = new Uint8Array(LIMITE_IMPORTACAO + 1);
  const noLimite = bytes.subarray(0, LIMITE_IMPORTACAO);
  assert.equal(abrirArquivosNavegador([{ nome: 'grande.pptx', bytes: noLimite }]).get('grande.pptx'), noLimite);
  assert.throws(() => abrirArquivosNavegador([{ nome: 'grande.pptx', bytes }]), /240 MB/);
});

test('ZIP aninhado legítimo é expandido com prefixo de caminho', () => {
  const interna = zipSync({ 'a.txt': strToU8('ok'), 'sub/b.txt': strToU8('também') });
  const externa = zipSync({ 'pacote/interna.zip': interna, 'main.md': strToU8('# Oi') });
  const arquivos = abrirArquivosNavegador([{ nome: 'pacote.zip', bytes: externa }]);
  assert.equal(new TextDecoder().decode(arquivos.get('pacote/a.txt')), 'ok');
  assert.equal(new TextDecoder().decode(arquivos.get('pacote/sub/b.txt')), 'também');
  assert.ok(arquivos.has('main.md'));
});

test('limite de entradas é tipado e continua valendo', () => {
  const entradas = {};
  for (let i = 0; i < 501; i++) entradas[`f${i}.txt`] = strToU8('x');
  const zip = zipSync(entradas, { level: 0 });
  assert.throws(
    () => abrirArquivosNavegador([{ nome: 'muitos.zip', bytes: zip }]),
    (erro) => erroBomba(erro) && /500 entradas/.test(erro.message),
  );
});

test('cancelamento antes de iniciar rejeita com AbortError', async () => {
  const controle = new AbortController();
  controle.abort();
  await assert.rejects(
    prepararImportacaoNavegador([{ nome: 'main.md', bytes: strToU8('# Oi') }], {
      signal: controle.signal,
      usarWorker: false,
    }),
    (erro) => erro instanceof DOMException && erro.name === 'AbortError',
  );
});
