// MEMÓRIA: não remover este import. Execute via ./scripts/teste-memoria-limitada.sh node scripts/gerar-posters-cenas3d.mjs [ids...].
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

/**
 * Pôsteres das cenas 3D: `public/cenas3d/<id>.webp`, 16:9, primeira etapa, gerados com o motor real do site.
 * São a imagem que aparece enquanto o WebGL abre, no slide exportado sem WebGL e na galeria.
 * Sem argumentos gera todas as cenas; com ids, só elas. Saída em `--saida=pasta` (padrão `public/cenas3d`).
 */
const LARGURA = 960;
const ALTURA = 540;
const LIMITE_BYTES = 40 * 1024;
const ABAS = 4;

const argumentos = process.argv.slice(2);
const saida = argumentos.find((a) => a.startsWith('--saida='))?.slice(8) ?? 'public/cenas3d';
const pedidos = argumentos.filter((a) => !a.startsWith('--'));

/** Roda no navegador: monta a cena no motor do site e devolve o WebP em base64, o mais nítido que cabe no limite. */
async function fotografar({ id, largura, altura, limite }) {
  const { CENAS } = await import('/src/lib/cenas3d/indice.ts');
  const resumo = CENAS.find((c) => c.id === id);
  if (!resumo) throw new Error(`Cena desconhecida: ${id}`);
  const { carregarConteudo } = await import('/src/lib/blocos/cena3d/carga.ts');
  const { criarMotorCena3d } = await import('/src/lib/cenas3d/motor/motor.ts');
  const cena = await carregarConteudo({ cena: id });

  const palco = document.createElement('div');
  palco.style.cssText = `position:fixed;left:0;top:0;width:${largura}px;height:${altura}px;`;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
  const camadaPins = document.createElement('div');
  camadaPins.style.cssText = 'position:absolute;inset:0;';
  palco.append(canvas, camadaPins);
  document.body.append(palco);
  let falha;
  const motor = criarMotorCena3d({ canvas, camadaPins, girar: false, aoFalhar: (erro) => (falha = erro) });
  try {
    // Mesma reserva do bloco no slide (espaço do cartão da etapa): o pôster coincide com o primeiro quadro 3D.
    motor.definirReserva(Math.round(altura * 0.2));
    await motor.carregar(cena, 0);
    if (falha) throw falha;
    const imagem = await createImageBitmap(await (await fetch(await motor.capturar(largura, altura))).blob());
    const tela = new OffscreenCanvas(largura, altura);
    tela.getContext('2d').drawImage(imagem, 0, 0);
    let qualidade = 0.9;
    let blob = await tela.convertToBlob({ type: 'image/webp', quality: qualidade });
    while (blob.size > limite && qualidade > 0.3) {
      qualidade -= 0.1;
      blob = await tela.convertToBlob({ type: 'image/webp', quality: qualidade });
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binario = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { base64: btoa(binario), qualidade, bytes: bytes.length };
  } finally {
    motor.destruir();
    palco.remove();
  }
}

const raiz = await mkdtemp(join(tmpdir(), 'nuwell-posters-'));
process.env.NUWELL_PROJECT_ROOT = raiz;
const vite = await createServer({ logLevel: 'error', cacheDir: join(raiz, '.vite'), server: { port: 0, hmr: false } });
let navegador;
try {
  await vite.listen();
  const origem = `http://127.0.0.1:${vite.httpServer.address().port}`;
  navegador = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl'],
  });
  const abrir = async () => {
    const aba = await navegador.newPage({ viewport: { width: LARGURA, height: ALTURA }, deviceScaleFactor: 1 });
    // Uma página vazia na origem do Vite: os módulos do site resolvem como no editor.
    await aba.route(`${origem}/_posters.html`, (rota) =>
      rota.fulfill({ contentType: 'text/html', body: '<!doctype html><html data-theme="light"><body></body></html>' }),
    );
    await aba.goto(`${origem}/_posters.html`);
    await aba.evaluate(() => Promise.all(['tokens', 'base', 'layers'].map((css) => import(`/src/styles/${css}.css`))));
    return aba;
  };
  const primeira = await abrir();
  const ids = pedidos.length
    ? pedidos
    : await primeira.evaluate(async () => (await import('/src/lib/cenas3d/indice.ts')).CENAS.map((c) => c.id));
  await mkdir(saida, { recursive: true });
  const fila = [...ids];
  const falhas = [];
  const trabalhar = async (aba) => {
    for (let id = fila.shift(); id; id = fila.shift()) {
      try {
        const r = await aba.evaluate(fotografar, { id, largura: LARGURA, altura: ALTURA, limite: LIMITE_BYTES });
        await writeFile(join(saida, `${id}.webp`), Buffer.from(r.base64, 'base64'));
        console.log(`${id}: ${(r.bytes / 1024).toFixed(1)} KB (qualidade ${r.qualidade.toFixed(1)})`);
      } catch (erro) {
        falhas.push(id);
        console.error(`${id}: ${erro.message}`);
      }
    }
  };
  const abas = [primeira, ...(await Promise.all(Array.from({ length: Math.min(ABAS, ids.length) - 1 }, abrir)))];
  await Promise.all(abas.map(trabalhar));
  if (falhas.length) throw new Error(`Falharam: ${falhas.join(', ')}`);
} finally {
  await navegador?.close();
  await vite.close();
  await rm(raiz, { recursive: true, force: true });
}
