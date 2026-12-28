import { readFile, readdir } from 'node:fs/promises';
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

async function conteudo(nome: string, minify: boolean): Promise<string> {
  if (nome === 'dist/editor.js') {
    const { outputFiles } = await empacotarEditor({ outfile: nome, write: false, minify, logLevel: 'silent' });
    return outputFiles![0]!.text;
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
            res.setHeader('content-type', TIPOS[nome.split('.').pop()!] ?? 'application/octet-stream');
            res.setHeader('cache-control', 'no-cache');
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
