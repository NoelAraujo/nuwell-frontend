import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
// @ts-expect-error o módulo do mockup é .mjs, sem tipos
import { empacotarEditor } from '../mockups/formas-3d/empacotar.mjs';

/**
 * Serve o editor de `mockups/formas-3d` em `formas3d/`, para o site abri-lo em um iframe como editor do bloco
 * `cena3d`. A fonte é só a do mockup: os arquivos são lidos da pasta dele e o `editor.js` é empacotado do `src/`.
 */
const PASTA = new URL('../mockups/formas-3d/', import.meta.url);
const SELETOR = new URL('../src/styles/seletor.css', import.meta.url);
const PREFIXO = '/formas3d/';
const TIPOS: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
};

async function arquivos(): Promise<string[]> {
  const estilos = await readdir(new URL('styles/', PASTA));
  return [
    'index.html',
    'seletor.css',
    'dist/editor.js',
    'vendor/offline.js',
    'vendor/THREE-LICENSE.txt',
    'vendor/ACORN-LICENSE.txt',
    ...estilos.filter((nome) => nome.endsWith('.css')).map((nome) => `styles/${nome}`),
  ];
}

const empacotar = (minify: boolean) =>
  empacotarEditor({ outfile: 'dist/editor.js', write: false, minify, metafile: true, logLevel: 'silent' });

/** Data e tamanho de cada fonte: enquanto não mudam, o `editor.js` empacotado continua valendo. */
const marcaDe = async (fontes: string[]) =>
  (await Promise.all(fontes.map((fonte) => stat(fonte))))
    .map(({ mtimeMs, size }) => `${mtimeMs}:${size}`)
    .join();

let guardado: { texto: string; fontes: string[]; marca: string } | undefined;

async function editorEmDesenvolvimento(): Promise<string> {
  // Fonte apagada ou renomeada faz o stat falhar: empacota de novo.
  if (guardado && (await marcaDe(guardado.fontes).catch(() => '')) === guardado.marca) return guardado.texto;
  const inicio = Date.now();
  const { outputFiles, metafile } = await empacotar(false);
  const texto = outputFiles![0]!.text;
  // Nomes com "namespace:" são módulos virtuais do build, sem arquivo.
  const fontes = Object.keys(metafile!.inputs)
    .filter((nome) => !nome.includes(':'))
    .map((nome) => fileURLToPath(new URL(nome, PASTA)));
  const datas = await Promise.all(fontes.map(async (fonte) => (await stat(fonte)).mtimeMs));
  // Arquivo salvo durante o empacotamento: o resultado pode estar velho, então não é guardado.
  guardado = datas.every((data) => data < inicio) ? { texto, fontes, marca: await marcaDe(fontes) } : undefined;
  return texto;
}

async function conteudo(nome: string, minify: boolean): Promise<string> {
  if (nome === 'dist/editor.js') {
    return minify ? (await empacotar(true)).outputFiles![0]!.text : editorEmDesenvolvimento();
  }
  if (nome === 'seletor.css') return readFile(SELETOR, 'utf8');
  const texto = await readFile(fileURLToPath(new URL(nome, PASTA)), 'utf8');
  // Na pasta do mockup o estilo do seletor vem de src/; aqui ele é servido ao lado.
  return nome === 'index.html' ? texto.replace('../../src/styles/seletor.css', 'seletor.css') : texto;
}

export function formas3d(): Plugin {
  return {
    name: 'nuwell:formas3d',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const caminho = new URL(req.url ?? '/', 'http://localhost').pathname;
        if (!caminho.startsWith(PREFIXO)) return next();
        const nome = caminho.slice(PREFIXO.length) || 'index.html';
        arquivos()
          .then(async (lista) => {
            // Só o que está na lista: nada de sair da pasta pelo endereço.
            if (!lista.includes(nome)) return next();
            const corpo = await conteudo(nome, false);
            const etag = `"${createHash('sha1').update(corpo).digest('base64url')}"`;
            res.setHeader('content-type', TIPOS[nome.split('.').pop()!] ?? 'application/octet-stream');
            // `no-cache`: o navegador sempre pergunta, mas reabrir o editor não baixa de novo o que não mudou.
            res.setHeader('cache-control', 'no-cache');
            res.setHeader('etag', etag);
            if (req.headers['if-none-match'] === etag) {
              res.statusCode = 304;
              return res.end();
            }
            res.end(corpo);
          })
          .catch(next);
      });
    },
    async generateBundle() {
      for (const nome of await arquivos()) {
        this.emitFile({ type: 'asset', fileName: `formas3d/${nome}`, source: await conteudo(nome, true) });
      }
    },
  };
}
