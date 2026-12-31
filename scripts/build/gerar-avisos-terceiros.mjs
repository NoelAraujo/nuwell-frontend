#!/usr/bin/env node
// Gera THIRD-PARTY-NOTICES.md a partir das entradas de produção do
// package-lock.json, dos arquivos de licença instalados em node_modules/ e dos
// componentes não-npm vendorizados no repositório.
//
// Uso:
//   node scripts/build/gerar-avisos-terceiros.mjs          # grava o arquivo
//   node scripts/build/gerar-avisos-terceiros.mjs --check  # falha se estiver desatualizado
//
// Os textos padrão de MIT, BSD-3-Clause, Apache-2.0, LPPL e do aviso de
// hyph-en-us ficam em docs/AVISOS-TEXTOS-DE-LICENCA/ para não repetir o mesmo
// texto dezenas de vezes dentro do script. O mapa abaixo é explícito: só entra
// nele pacote cujo arquivo de licença não existe no npm.

import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const RAIZ = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const SAIDA = path.join(RAIZ, 'docs/legal/THIRD-PARTY-NOTICES.md');
const DIR_TEXTOS = path.join(RAIZ, 'docs/legal/AVISOS-TEXTOS-DE-LICENCA');

const RE_ARQUIVO_LICENCA = /^(?:licen[cs]e|copying|unlicense|bsd|copyright)(?:[._-].*)?$/i;
const RE_ARQUIVO_NOTICE = /^notice(?:[._-].*)?$/i;
const FAMILIAS_COM_COPYRIGHT_PROPRIO = new Set(['MIT', 'BSD-3-Clause', 'BSD-2-Clause', 'ISC', 'Unlicense']);

// Versões fixadas em public/decoders/*/VERSAO.md. Os hashes foram conferidos
// contra as cópias de three@0.186.1 (libs/draco/gltf e libs/basis).
const DRACO_GLTF = {
  versao: '1.5.6',
  origem: 'build glTF de google/draco, cópia de three@0.186.1 (examples/jsm/libs/draco/gltf)',
  arquivos: {
    'draco_decoder.js': '8625489da79a805f4f2a7d511c3e52d8b4085608a9d2a4d5f4f9de5db0aea04f',
    'draco_decoder.wasm': 'a680d927bed9cb864ddbd63521868891af2bfbe755092761b4837487618df8ac',
    'draco_wasm_wrapper.js': '8bb2952d2ba7d67e1414f8df819410cb0434a666be53f671fff75f68843d76f6',
  },
};
const BASIS_UNIVERSAL = {
  versao: 'v1.50',
  origem: 'BinomialLLC/basis_universal, cópia de three@0.186.1 (examples/jsm/libs/basis)',
  arquivos: {
    'basis_transcoder.js': '8478b5b6d6b74e7d3082b89f6417321d8d1dc0307f2b30d4484bb11b441696a1',
    'basis_transcoder.wasm': '6cf17dc889352c42e9acf8897107978d127005fe3386c36a0e3845e27967630a',
  },
};
const PYODIDE = {
  versao: '0.27.7',
  origem: 'release 0.27.7 do projeto pyodide/pyodide (CPython 3.12.7, ABI 2024_0, Emscripten 3.1.58)',
  arquivos: {
    'pyodide.asm.js': '6b4c90de5b7172873f04f21884d0e9d2274e305fe32116558fe3e4fbe3618d51',
    'pyodide.asm.wasm': 'a50dd1843f805a0b7c45b61037ee0d7b26dfe85efe0e18ef95a34ad24e401f5f',
    'pyodide.js': 'b4cb23a53aba19c221659b9fb40a2f18281d685691dc06647fb0afd0681baf98',
    'pyodide-lock.json': '9c45b916001a750f4102fc287494f3eab215909c7535c626a20db80fd6333e2c',
    'python_stdlib.zip': '16611534726e5d8ac2bd8f926410b2dcb8d6f49aa24913463533b457a2115c16',
    'sympy-1.13.3-py3-none-any.whl': 'f36c07ec53e3992f8d02ea833e4e277c51138791f07b508677dd37ef5c2965dd',
    'mpmath-1.3.0-py3-none-any.whl': '5c8b3c27ea61c54b90c56a5adf9ddb07d7c3591b80e9f83d4f03009bba6f5ac5',
  },
};

const AVISO_LPPL_RESUMIDO = `This work may be distributed and/or modified under the
conditions of the LaTeX Project Public License, either version 1.3c of this
license or (at your option) any later version. The latest version of this
license is at https://www.latex-project.org/lppl/ and version 1.3c or later
is part of all distributions of LaTeX version 2005/12/01 or later.`;

const AVISO_AMS = `Copyright 2001, 2009, 2013 American Mathematical Society.

Unlimited copying and redistribution of this file are permitted as long as
this file is not modified. Modifications, and distribution of modified
versions, are permitted, but only if the resulting file is renamed.`;

function limparTexto(texto) {
  return texto
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .trim();
}

function assinatura(texto) {
  return limparTexto(texto).toLowerCase().replace(/[‘’]/g, "'").replace(/'/g, '"').replace(/\s+/g, ' ').trim();
}

function ehLinhaDeCopyright(linha) {
  const t = linha.trim();
  if (!t) return false;
  if (
    /copyright notice|copyright holder|copyright owner|copyright law|copyright interest|copyright and related/i.test(t)
  )
    return false;
  if (/^copyright\b/i.test(t)) return true;
  if (/^©/.test(t)) return true;
  if (/(?:©|\(c\))/i.test(t) && /copyright/i.test(t)) return true;
  return /copyright/i.test(t) && /(?:©|\(c\)|\b(?:19|20)\d{2}\b|<[^>]+>)/i.test(t);
}

function ehTituloDeLicenca(linha) {
  return /^\(?\s*(?:the\s+)?(?:mit|bsd(?:\s+[23][-\s]?clause)?|isc|unlicense)\s+licen[cs]e\.?\s*(?:\(\s*(?:mit|expat)\s*\))?\s*\)?$/i.test(
    linha.trim(),
  );
}

function separarCopyright(texto, familia) {
  const linhas = limparTexto(texto).split('\n');
  if (!FAMILIAS_COM_COPYRIGHT_PROPRIO.has(familia)) {
    return { copyrights: [], corpo: limparTexto(texto) };
  }
  const copyrights = [];
  const corpo = [];
  for (const linha of linhas) {
    if (ehLinhaDeCopyright(linha)) copyrights.push(linha.trim());
    else if (!ehTituloDeLicenca(linha)) corpo.push(linha);
  }
  return { copyrights, corpo: limparTexto(corpo.join('\n')) };
}

function inferirFamilia(texto, declarada) {
  const baixo = texto.toLowerCase();
  if (baixo.includes('mozilla public license') && /version\s+2\.0/.test(baixo)) return 'MPL-2.0';
  if (baixo.includes('gnu affero general public license')) return 'AGPL-3.0';
  if (baixo.includes('gnu general public license')) {
    if (/version\s+3\b/.test(baixo)) return 'GPL-3.0';
    if (/version\s+2\b/.test(baixo)) return 'GPL-2.0';
    return 'GPL';
  }
  if (baixo.includes('apache license') && /version\s+2\.0/.test(baixo)) return 'Apache-2.0';
  if (baixo.includes('latex project public license')) return 'LPPL-1.3c';
  if (baixo.includes('gust font license')) return 'GUST-Font-License';
  if (baixo.includes('this is free and unencumbered software')) return 'Unlicense';
  if (baixo.includes('permission is hereby granted, free of charge')) return 'MIT';
  if (baixo.includes('redistribution and use in source and binary forms')) {
    if (baixo.includes('neither the name') || /\b3\.\s/.test(baixo)) return 'BSD-3-Clause';
    return 'BSD-2-Clause';
  }
  return declarada || 'Licenca-nao-declarada';
}

function spdxDeclarada(pkg, lock) {
  const bruta = pkg?.license ?? pkg?.licenses ?? lock?.license;
  if (typeof bruta === 'string') return bruta.trim();
  if (Array.isArray(bruta)) {
    const tipos = bruta.map((item) => (typeof item === 'string' ? item : item?.type)).filter(Boolean);
    if (tipos.length) return tipos.join(' OR ');
  }
  if (bruta && typeof bruta === 'object' && bruta.type) return bruta.type;
  return null;
}

function autorDe(pkg) {
  const autor = pkg?.author ?? (Array.isArray(pkg?.maintainers) ? pkg.maintainers[0] : pkg?.maintainers);
  if (!autor) return null;
  if (typeof autor === 'string') return autor;
  return [autor.name, autor.email ? `<${autor.email}>` : ''].filter(Boolean).join(' ');
}

function urlDoPacote(pkg, nome, versao) {
  let url =
    pkg?.homepage || (pkg?.repository && (typeof pkg.repository === 'string' ? pkg.repository : pkg.repository.url));
  if (typeof url === 'string') {
    url = url
      .replace(/^git\+/, '')
      .replace(/^git:\/\//, 'https://')
      .replace(/^ssh:\/\/git@/, 'https://')
      .replace(/^git@github\.com:/, 'https://github.com/')
      .replace(/^github:/, 'https://github.com/')
      .replace(/\.git$/, '');
    if (/^[\w.-]+\/[\w.-]+$/.test(url)) url = `https://github.com/${url}`;
    if (/^https?:\/\//.test(url)) return url;
  }
  return `https://www.npmjs.com/package/${nome}/v/${versao}`;
}

function nomeDoPacote(chave) {
  const m = chave.match(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)$/);
  return m ? m[1] : chave;
}

function ancora(id) {
  return `licenca-${id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')}`;
}

function linkTexto(id) {
  return `[${id}](#${ancora(id)})`;
}

class RegistroTextos {
  constructor() {
    this.porAssinatura = new Map();
    this.lista = [];
  }

  adicionar({ familia, corpo, origem }) {
    const texto = limparTexto(corpo);
    const chave = assinatura(texto);
    const existente = this.porAssinatura.get(chave);
    if (existente) {
      existente.origens.add(origem);
      return existente;
    }
    const base =
      String(familia || 'Licenca')
        .replace(/[^A-Za-z0-9.+-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'Licenca';
    let id = base;
    let n = 2;
    while (this.lista.some((item) => item.id === id)) id = `${base}-${n++}`;
    const entrada = { id, familia, corpo: texto, origens: new Set([origem]) };
    this.porAssinatura.set(chave, entrada);
    this.lista.push(entrada);
    return entrada;
  }

  porId(id) {
    return this.lista.find((item) => item.id === id) || null;
  }
}

async function lerJson(caminho) {
  return JSON.parse(await readFile(caminho, 'utf8'));
}

async function lerTextosPadrao() {
  const nomes = ['MIT', 'BSD-3-Clause', 'Apache-2.0', 'LPPL-1.3c', 'hyph-en-us'];
  const textos = {};
  for (const nome of nomes) {
    textos[nome] = limparTexto(await readFile(path.join(DIR_TEXTOS, `${nome}.txt`), 'utf8'));
  }
  return textos;
}

// Mapa explícito para pacotes npm que não publicam arquivo de licença. A chave
// é nome@versão; se a versão mudar, o gerador não aplica o texto por engano.
function mapaSemArquivo(textos) {
  return {
    'javascript-natural-sort@0.7.1': {
      familia: 'MIT',
      spdx: 'MIT',
      copyright: '© Jim Palmer (cabeçalho de naturalSort.js; o pacote não traz LICENSE)',
      texto: `Copyright (c) Jim Palmer\n\n${textos.MIT}`,
      url: 'https://github.com/Bill4Time/javascript-natural-sort',
      nota: 'O pacote npm não inclui arquivo de licença; o texto MIT é o declarado no pacote/README e no cabeçalho do código.',
    },
    'seedrandom@3.0.5': {
      familia: 'MIT',
      spdx: 'MIT',
      copyright: 'Copyright 2019 David Bau.',
      texto: `Copyright 2019 David Bau.\n\n${textos.MIT}`,
      url: 'https://github.com/davidbau/seedrandom',
      nota: 'O pacote npm não inclui arquivo de licença; o texto MIT e o copyright vêm do README e do cabeçalho de seedrandom.js.',
    },
    'mj-context-menu@0.6.1': {
      familia: 'Apache-2.0',
      spdx: 'Apache-2.0',
      copyright: '© Volker Sorge / MathJax contributors',
      texto: textos['Apache-2.0'],
      url: 'https://github.com/zorkow/context-menu',
      nota: 'O package.json declara Apache-2.0, mas o arquivo LICENSE não foi publicado no tarball; o texto é o padrão Apache-2.0.',
    },
    'hyphenation.pt@0.2.1': {
      familia: 'BSD-3-Clause',
      spdx: 'BSD-3-Clause',
      copyright: '© Pedro J. de Rezende, J. João Dias Almeida, Leonardo Araujo, Aline Benevides',
      texto: `© Pedro J. de Rezende, J. João Dias Almeida, Leonardo Araujo, Aline Benevides\n\n${textos['BSD-3-Clause']}`,
      url: 'https://github.com/hyphenation/tex-hyphen',
      nota: 'Os padrões vêm de hyph-pt.tex (tex-hyphen v1.4); o pacote npm não declara licença nem inclui LICENSE. O cabeçalho do arquivo de padrões declara BSD-3-Clause.',
    },
    'hyphenation.en-us@0.2.1': {
      familia: 'LicenseRef-hyph-en-us',
      spdx: 'LicenseRef-hyph-en-us',
      copyright: '© 1990, 2004, 2005 Gerard D.C. Kuiken',
      texto: textos['hyph-en-us'],
      url: 'https://github.com/hyphenation/tex-hyphen',
      nota: 'Os padrões vêm de hyph-en-us.tex; o pacote npm não declara licença nem inclui LICENSE. O aviso permissivo do cabeçalho é reproduzido integralmente.',
    },
    'fsevents@2.3.2': {
      familia: 'MIT',
      spdx: 'MIT',
      autor: 'Philipp Dunkel, Ben Noordhuis, Elan Shankar, Paul Miller',
      copyright: 'Copyright (C) 2010-2020 by Philipp Dunkel, Ben Noordhuis, Elan Shankar, Paul Miller',
      texto: `Copyright (C) 2010-2020 by Philipp Dunkel, Ben Noordhuis, Elan Shankar, Paul Miller\n\n${textos.MIT}`,
      url: 'https://github.com/fsevents/fsevents',
      nota: 'Dependência opcional específica do macOS. Não está instalada neste ambiente Linux; a licença MIT vem do lockfile e do LICENSE do upstream, não de uma cópia local. A presença no artefato publicado não foi verificada.',
    },
  };
}

async function arquivosDoDiretorio(dir, regex) {
  let itens;
  try {
    itens = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return itens
    .filter((item) => item.isFile() && regex.test(item.name))
    .map((item) => item.name)
    .sort();
}

async function textosDeLicencaDoPacote(dir) {
  const arquivos = await arquivosDoDiretorio(dir, RE_ARQUIVO_LICENCA);
  const textos = [];
  for (const arquivo of arquivos) {
    textos.push({ arquivo, texto: await readFile(path.join(dir, arquivo), 'utf8') });
  }
  return textos;
}

async function noticesDoPacote(dir) {
  const arquivos = await arquivosDoDiretorio(dir, RE_ARQUIVO_NOTICE);
  const textos = [];
  for (const arquivo of arquivos) {
    textos.push({ arquivo, texto: limparTexto(await readFile(path.join(dir, arquivo), 'utf8')) });
  }
  return textos;
}

function juntarCopyright(copyrights, autor) {
  if (copyrights.length) return copyrights.join('; ');
  return autor || 'não declarado no pacote';
}

async function coletarPacotesNpm(registro, textos) {
  const lock = await lerJson(path.join(RAIZ, 'package-lock.json'));
  const mapa = mapaSemArquivo(textos);
  const entradas = [];
  for (const [chave, meta] of Object.entries(lock.packages || {})) {
    if (chave === '' || meta.dev) continue;
    const dir = path.join(RAIZ, chave);
    let pkg;
    try {
      pkg = await lerJson(path.join(dir, 'package.json'));
    } catch {
      pkg = null;
    }
    const nome = pkg?.name || nomeDoPacote(chave);
    const versao = meta.version || pkg?.version || '0.0.0';
    entradas.push({ chave, dir, meta, pkg, nome, versao });
  }

  const pacotes = [];
  for (const entrada of entradas) {
    const { chave, dir, meta, pkg, nome, versao } = entrada;
    const autor = autorDe(pkg);
    let url = urlDoPacote(pkg, nome, versao);
    const declarada = spdxDeclarada(pkg, meta);
    const mapaEntrada = mapa[`${nome}@${versao}`];
    const licencas = [];
    const copyrights = new Set();
    const notas = [];
    let spdx = declarada || mapaEntrada?.spdx || 'não declarada';

    const aplicarMapa = () => {
      const familia = mapaEntrada.familia;
      const { copyrights: c, corpo } = separarCopyright(mapaEntrada.texto, familia);
      for (const item of c) copyrights.add(item);
      const registroTexto = registro.adicionar({ familia, corpo, origem: `${nome}@${versao} (mapa explícito)` });
      licencas.push(registroTexto.id);
      if (mapaEntrada.copyright && !copyrights.size) copyrights.add(mapaEntrada.copyright);
      if (mapaEntrada.url) url = mapaEntrada.url;
      if (mapaEntrada.nota) notas.push(mapaEntrada.nota);
      spdx = mapaEntrada.spdx || spdx;
    };

    if (pkg) {
      const arquivos = await textosDeLicencaDoPacote(dir);
      for (const { arquivo, texto } of arquivos) {
        const familia = inferirFamilia(texto, declarada);
        const { copyrights: c, corpo } = separarCopyright(texto, familia);
        for (const item of c) copyrights.add(item);
        const registroTexto = registro.adicionar({ familia, corpo, origem: `${nome}@${versao}/${arquivo}` });
        licencas.push(registroTexto.id);
      }
      const notices = await noticesDoPacote(dir);
      if (notices.length) {
        entrada.notices = notices;
        for (const notice of notices) {
          for (const linha of notice.texto.split('\n')) {
            if (ehLinhaDeCopyright(linha)) copyrights.add(linha.trim());
          }
        }
      }
      if (!arquivos.length) {
        if (mapaEntrada) {
          aplicarMapa();
        } else {
          // Fallback genérico: mantém o pacote no aviso mesmo quando o tarball
          // não publicou o texto. Não há caso especial para nenhum pacote.
          const rotulo = declarada || 'Licença não declarada no pacote';
          const corpo = [
            `Licença declarada no pacote: ${rotulo}`,
            '',
            'O pacote não inclui arquivo de licença no tarball. O texto integral não está disponível localmente.',
            url ? `Consulte: ${url}` : '',
          ]
            .filter(Boolean)
            .join('\n');
          const familia = /^[A-Za-z0-9.+-]+(?:\s+(?:AND|OR)\s+[A-Za-z0-9.+-]+)*$/.test(rotulo)
            ? rotulo
            : `LicenseRef-${nome.replace(/[^A-Za-z0-9]+/g, '-')}`;
          const registroTexto = registro.adicionar({ familia, corpo, origem: `${nome}@${versao} (declaração)` });
          licencas.push(registroTexto.id);
          spdx = familia;
          notas.push(
            `Licença declarada no pacote: ${rotulo.replace(/[.;]\s*$/, '')}. O pacote não inclui arquivo de licença; o texto integral não está disponível localmente.`,
          );
        }
      }
    } else if (mapaEntrada) {
      aplicarMapa();
    } else {
      // Sem package.json instalado e sem mapa: não invente licença.
      const rotulo = declarada || 'Licença não declarada';
      const corpo = [
        `Licença declarada no lockfile: ${rotulo}`,
        '',
        'O pacote não está instalado em node_modules/; o texto integral não foi lido localmente.',
      ].join('\n');
      const registroTexto = registro.adicionar({
        familia: `LicenseRef-${nome.replace(/[^A-Za-z0-9]+/g, '-')}`,
        corpo,
        origem: `${nome}@${versao} (lockfile)`,
      });
      licencas.push(registroTexto.id);
      notas.push('Pacote não instalado neste ambiente; entrada lida apenas do lockfile.');
    }

    if (!copyrights.size && autor) copyrights.add(autor);

    pacotes.push({
      chave,
      nome,
      versao,
      spdx,
      autor: autor || (mapaEntrada ? mapaEntrada.autor || mapaEntrada.copyright : null),
      copyright: juntarCopyright([...copyrights], autor),
      url,
      licencas,
      notices: entrada.notices || [],
      notas,
    });
  }

  pacotes.sort(
    (a, b) =>
      a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }) ||
      a.versao.localeCompare(b.versao, 'pt-BR', { numeric: true }),
  );
  return pacotes;
}

async function inventariarTexFiles() {
  const dir = path.join(RAIZ, 'public/vendor/tikzjax/tex_files');
  const arquivos = (await readdir(dir)).filter((nome) => nome.endsWith('.gz')).sort();
  const contagem = {
    lppl: 0,
    lppl13c: 0,
    lpplSemVersao: 0,
    lpplDual: 0,
    gpl: 0,
    ams: 0,
    dominioPublico: 0,
    semCabecalho: 0,
  };
  const semCabecalho = [];
  const ams = [];
  const lpplDual = [];
  for (const arquivo of arquivos) {
    let texto;
    try {
      // O cabeçalho pode estar depois dos primeiros milhares de bytes; 20 kB
      // cobrem todos os arquivos deste vendor sem descomprimir o conteúdo TeX.
      texto = gunzipSync(await readFile(path.join(dir, arquivo))).toString('latin1', 0, 20000);
    } catch {
      contagem.semCabecalho += 1;
      semCabecalho.push(arquivo);
      continue;
    }
    const baixo = texto.toLowerCase();
    const gpl = /gnu general public license/.test(baixo);
    const lppl = /latex project public license|lppl/.test(baixo);
    if (gpl && /(?:version\s+3|v3\s+or\s+later|either\s+version\s+3)/.test(baixo)) {
      contagem.gpl += 1;
    } else if (lppl) {
      contagem.lppl += 1;
      if (/1\.3c/.test(baixo)) contagem.lppl13c += 1;
      else contagem.lpplSemVersao += 1;
      if (gpl) {
        contagem.lpplDual += 1;
        lpplDual.push(arquivo);
      }
    } else if (/american mathematical society/.test(baixo) && /renamed/.test(baixo)) {
      contagem.ams += 1;
      ams.push(arquivo);
    } else if (/public domain|unlicense/.test(baixo)) {
      contagem.dominioPublico += 1;
    } else {
      contagem.semCabecalho += 1;
      semCabecalho.push(arquivo);
    }
  }
  return { total: arquivos.length, contagem, semCabecalho, ams, lpplDual };
}

async function inventariarFontesTikz() {
  const dir = path.join(RAIZ, 'public/vendor/tikzjax/fonts');
  const arquivos = (await readdir(dir)).filter((nome) => nome.endsWith('.woff2')).sort();
  const regras = [
    { nome: 'Computer Modern', regex: /^(?:cm|lcm)/, licenca: 'Knuth/CM (texto não encontrado nos binários)' },
    { nome: 'AMS (msam/msbm)', regex: /^ms(?:am|bm)/, licenca: 'AMS (aviso customizado nos .sty/.fd)' },
    { nome: 'AMS Euler', regex: /^eu(?:r|s|f|e)/, licenca: 'AMS (texto não encontrado nos binários)' },
    { nome: 'LaTeX symbols (lasy)', regex: /^lasy/, licenca: 'LPPL-1.3c ou posterior' },
  ];
  const familias = regras.map((regra) => ({ ...regra, arquivos: [] }));
  for (const arquivo of arquivos) {
    const familia = familias.find((item) => item.regex.test(arquivo));
    if (familia) familia.arquivos.push(arquivo);
  }
  return { total: arquivos.length, familias };
}

async function lerLicencaDoRepo(relativo) {
  return limparTexto(await readFile(path.join(RAIZ, relativo), 'utf8'));
}

async function definirItensNaoNpm(registro, textos, tex) {
  const agplProjeto = await lerLicencaDoRepo('LICENSE');
  const gplTikz = await lerLicencaDoRepo('public/vendor/tikzjax/LICENSE');
  const mitTikzEditor = await lerLicencaDoRepo('vendor/tikz-editor/TIKZ-EDITOR-LICENSE.txt');
  const apacheDraco = await lerLicencaDoRepo('public/decoders/draco/LICENSE');
  const apacheBasis = await lerLicencaDoRepo('public/decoders/basis/LICENSE');
  const mplPyodide = await lerLicencaDoRepo('public/sympy-verificacao/LICENSE-PYODIDE.txt');
  const bsdSympy = await lerLicencaDoRepo('public/sympy-verificacao/LICENSE-SYMPY.txt');
  const bsdMpmath = await lerLicencaDoRepo('public/sympy-verificacao/LICENSE-MPMATH.txt');
  const mitThree = await lerLicencaDoRepo('public/decoders/LICENSE-THREE');
  const agplRemocao = await lerLicencaDoRepo('public/figure-studio/figura/remocao-fundo/LICENSE.md');
  const gust = await lerLicencaDoRepo('assets-originais/fonts/GUST-FONT-LICENSE.txt');
  const lppl = textos['LPPL-1.3c'];

  function registrar(rel, familia, texto) {
    const { copyrights, corpo } = separarCopyright(texto, familia);
    return { id: registro.adicionar({ familia, corpo, origem: rel }).id, copyrights };
  }

  const refProjeto = registrar('LICENSE', 'AGPL-3.0', agplProjeto);
  const refGplTikz = registrar('public/vendor/tikzjax/LICENSE', 'GPL-3.0', gplTikz);
  const refMitTikzEditor = registrar('vendor/tikz-editor/TIKZ-EDITOR-LICENSE.txt', 'MIT', mitTikzEditor);
  const refApacheDraco = registrar('public/decoders/draco/LICENSE', 'Apache-2.0', apacheDraco);
  const refApacheBasis = registrar('public/decoders/basis/LICENSE', 'Apache-2.0', apacheBasis);
  const refMplPyodide = registrar('public/sympy-verificacao/LICENSE-PYODIDE.txt', 'MPL-2.0', mplPyodide);
  const refBsdSympy = registrar('public/sympy-verificacao/LICENSE-SYMPY.txt', 'BSD-3-Clause', bsdSympy);
  const refBsdMpmath = registrar('public/sympy-verificacao/LICENSE-MPMATH.txt', 'BSD-3-Clause', bsdMpmath);
  const refMitThree = registrar('public/decoders/LICENSE-THREE', 'MIT', mitThree);
  const refAgpl = registrar('public/figure-studio/figura/remocao-fundo/LICENSE.md', 'AGPL-3.0', agplRemocao);
  const refGust = registrar('assets-originais/fonts/GUST-FONT-LICENSE.txt', 'GUST-Font-License', gust);
  const refLppl = registro.adicionar({
    familia: 'LPPL-1.3c',
    corpo: lppl,
    origem: 'docs/legal/AVISOS-TEXTOS-DE-LICENCA/LPPL-1.3c.txt (tex_files)',
  }).id;
  const refMitIsnet = registro.adicionar({
    familia: 'MIT',
    corpo: separarCopyright(textos.MIT, 'MIT').corpo,
    origem: 'ISNET/isnet_fp16 (modelo remoto)',
  }).id;

  const terceirosRemocao = JSON.parse(
    await readFile(path.join(RAIZ, 'public/figure-studio/figura/remocao-fundo/ThirdPartyLicenses.json'), 'utf8'),
  );
  const listaRemocao = Object.entries(terceirosRemocao)
    .map(([nome, info]) => `${nome} (${info.license}, ${info.type}, ${info.source})`)
    .join('; ');
  const itens = [
    {
      titulo: 'vendor/tikz-editor',
      url: 'https://github.com/DominikPeters/tikz-editor',
      linhas: [
        ['Licença', 'MIT'],
        ['Copyright', refMitTikzEditor.copyrights.join('; ') || 'Copyright (c) 2026 Dominik Peters'],
        ['Texto da licença', linkTexto(refMitTikzEditor.id)],
        [
          'Observação',
          'Inclui o subconjunto de origem no commit 22d0a4d92593f49db0c1840714b285671b852bf1. Três arquivos foram modificados pelo patch local `nuwell-eixo-z.patch` (axis-basis.ts, evaluate.ts, apply-kv.ts) e `origem/stubs/tex-index.ts` é um stub local; a licença MIT é mantida e as modificações estão documentadas no README e no manifesto.',
        ],
      ],
    },
    {
      titulo: 'vendor/equation-engine',
      url: 'repositório local (sem upstream)',
      linhas: [
        ['Licença', 'AGPL-3.0-or-later (código autoral do projeto)'],
        ['Copyright', '© Equipe Nuwell'],
        ['Texto da licença', linkTexto(refProjeto.id)],
        [
          'Observação',
          'Núcleo autoral do motor de equações. O bundle gerado inclui MathJax, KaTeX, MathJS, Nerdamer e dependências transitivas; os avisos desses pacotes estão na seção npm e as licenças passaram a ser copiadas pelo build para `src/lib/block-studio/equacao/graficos/`.',
        ],
      ],
    },
    {
      titulo: 'public/vendor/tikzjax (@rod2ik/tikzjax 1.6.0)',
      url: 'https://www.npmjs.com/package/@rod2ik/tikzjax',
      linhas: [
        ['Licença', 'GPL-3.0-or-later'],
        ['Copyright', '© @rod2ik/tikzjax e colaboradores (autor não nomeado nos arquivos vendorizados)'],
        ['Texto da licença', linkTexto(refGplTikz.id)],
        [
          'Observação',
          'Runtime vendorizado do pacote @rod2ik/tikzjax 1.6.0. Patch local em `run-tex.js`/`run-tex.min.js` para não descomprimir duas vezes respostas com `Content-Encoding`; ver `NUWELL-PATCH.md`. As 152 fontes `.woff2` e os 8 SVGs de `assets/` vêm do mesmo pacote e são cobertos pelo `LICENSE` da pasta, conforme a resolução das pendências 11, 12 e 15.',
        ],
        [
          'Arquivos TeX',
          `Os ${tex.total} arquivos .gz de \`tex_files/\` foram classificados pelos primeiros 20 kB descomprimidos com zlib. Contagem por licença reconhecida: **${tex.contagem.lppl} LPPL** (${tex.contagem.lppl13c} declaram 1.3c ou posterior e ${tex.contagem.lpplSemVersao} citam a LPPL sem versão), **${tex.contagem.gpl} GPL-3.0-or-later**, **${tex.contagem.dominioPublico} domínio público/Unlicense**, **${tex.contagem.ams} com aviso AMS** e **${tex.contagem.semCabecalho} sem cabeçalho reconhecido** (total ${tex.total}). Os GPL usam ${linkTexto(refGplTikz.id)}; os LPPL usam ${linkTexto(refLppl)}. O inventário completo, as famílias de fontes e os avisos exigidos estão em [TeX/fontes do TikZJax](#texfontes-do-tikzjax).`,
        ],
      ],
    },
    {
      titulo: 'public/decoders',
      url: 'https://github.com/google/draco e https://github.com/BinomialLLC/basis_universal',
      linhas: [
        ['Draco', `Apache-2.0; Google; **${DRACO_GLTF.versao}** (build glTF); ${linkTexto(refApacheDraco.id)}`],
        [
          'Basis Universal',
          `Apache-2.0; Binomial LLC; **Basis Universal ${BASIS_UNIVERSAL.versao}**; ${linkTexto(refApacheBasis.id)}`,
        ],
        ['three.js (LICENSE-THREE)', `MIT; © 2010-2026 three.js authors; ${linkTexto(refMitThree.id)}`],
        [
          'Versões e hashes',
          `\`public/decoders/draco/VERSAO.md\` registra Draco ${DRACO_GLTF.versao} (${DRACO_GLTF.origem}) e \`public/decoders/basis/VERSAO.md\` registra Basis Universal ${BASIS_UNIVERSAL.versao} (${BASIS_UNIVERSAL.origem}), com o SHA-256 de cada binário. Os arquivos são cópia exata das pastas \`node_modules/three/examples/jsm/libs/draco/gltf/\` e \`.../basis/\` de \`three@0.186.1\`.`,
        ],
        ['Observação', 'Os decodificadores são carregados sob demanda por `src/lib/blocos/objeto3d/carregador.ts`.'],
      ],
    },
    {
      titulo: 'public/sympy-verificacao (Pyodide 0.27.7, SymPy 1.13.3, mpmath 1.3.0)',
      url: 'https://github.com/pyodide/pyodide/releases/tag/0.27.7',
      linhas: [
        ['Pyodide', `MPL-2.0; **${PYODIDE.versao}**; ${linkTexto(refMplPyodide.id)}`],
        [
          'SymPy',
          `BSD-3-Clause; **1.13.3**; © 2006-2023 SymPy Development Team e outros titulares (ver texto); ${linkTexto(refBsdSympy.id)}`,
        ],
        [
          'mpmath',
          `BSD-3-Clause; **1.3.0**; © 2005-2021 Fredrik Johansson e colaboradores do mpmath; ${linkTexto(refBsdMpmath.id)}`,
        ],
        [
          'CPython/PSF',
          'Python 3.12.7 embutido (PSF License); `python_stdlib.zip` não contém `LICENSE`/`COPYING`/`NOTICE`; texto em https://github.com/python/cpython/blob/v3.12.7/LICENSE.',
        ],
        [
          'Emscripten',
          'MIT; binários gerados com Emscripten 3.1.58; texto em https://github.com/emscripten-core/emscripten/blob/3.1.58/LICENSE.',
        ],
        [
          'Versões e hashes',
          '`public/sympy-verificacao/VERSAO.md` registra as versões, a origem e o SHA-256 dos nove arquivos de execução; Pyodide 0.27.7 (CPython 3.12.7, ABI 2024_0, Emscripten 3.1.58), SymPy 1.13.3 e mpmath 1.3.0.',
        ],
        [
          'Observação',
          'Arquivos servidos localmente pelo worker em `/sympy-verificacao/`, sem CDN. `worker.js` e `motor.py` são código do projeto. Os arquivos são carregados por `importScripts` e `loadPyodide` com `indexURL` local.',
        ],
      ],
    },
    {
      titulo: 'public/figure-studio/figura/remocao-fundo',
      url: 'https://github.com/imgly/background-removal-js',
      linhas: [
        ['Componente principal', `@imgly/background-removal 1.7.0 (IMG.LY GmbH), AGPL-3.0; ${linkTexto(refAgpl.id)}`],
        ['Copyright', '© IMG.LY GmbH'],
        [
          'Modelo ISNET/isnet_fp16',
          `MIT; © autores do ISNET/DIS (Xuebin Qin et al.); ${linkTexto(refMitIsnet)}. O modelo não está armazenado em public/: é baixado em tempo de execução de https://staticimgly.com/@imgly/background-removal-data/1.7.0/dist/.`,
        ],
        [
          'Componentes de ThirdPartyLicenses.json',
          `${listaRemocao}. O texto MIT aplicável é o mesmo das entradas npm; a lista é lida do JSON da pasta.`,
        ],
        [
          'Observação',
          'O bundle `vendor/background-removal.mjs` é AGPL-3.0 e é carregado por `import()` sob demanda em `estudioFigura.js`. Manter o `LICENSE.md` AGPL junto da pasta e cumprir a oferta de fonte correspondente.',
        ],
      ],
    },
    {
      titulo: 'assets-originais/fonts',
      url: 'http://www.gust.org.pl/projects/e-foundry/tex-gyre',
      linhas: [
        ['Licença', 'GUST Font License (LPPL 1.3c ou posterior + cláusula de renomeação)'],
        ['Copyright', '© GUST / Polish TeX Users Group; autores do TeX Gyre Heros'],
        ['Texto da licença', linkTexto(refGust.id)],
        [
          'Observação',
          'Fontes TeX Gyre Heros (`texgyreheros-regular.otf` e `texgyreheros-bold.otf`) em `assets-originais/fonts/`; o arquivo `GUST-FONT-LICENSE.txt` acompanha as fontes.',
        ],
      ],
    },
    {
      titulo: 'public/figure-studio/comum e public/figure-studio/figura (exceto remoção de fundo)',
      url: 'repositório local (sem upstream)',
      linhas: [
        ['Licença', 'AGPL-3.0-or-later (código autoral do projeto)'],
        ['Copyright', '© Equipe Nuwell'],
        ['Texto da licença', linkTexto(refProjeto.id)],
        [
          'Observação',
          'Código autoral adaptado do `nuwell-frontend` legado do próprio dono; a origem está nos cabeçalhos dos arquivos. A subpasta `figura/remocao-fundo/` tem licença AGPL-3.0 própria e está tratada no item acima.',
        ],
      ],
    },
    {
      titulo: 'examples/tour-nuwell/imagens',
      url: 'examples/tour-nuwell/CREDITOS.md',
      linhas: [
        ['Licença', 'Domínio público (NASA)'],
        ['Copyright', 'NASA; créditos individuais em `examples/tour-nuwell/CREDITOS.md`'],
        [
          'Observação',
          'As quatro imagens (`sol.jpg`, `terra.jpg`, `jupiter.jpg`, `saturno.jpg`) vêm do catálogo público `images.nasa.gov` e são de domínio público. Consulte `examples/tour-nuwell/CREDITOS.md` para NASA ID, crédito, data e URL de cada imagem.',
        ],
      ],
    },
  ];
  return { itens, textoGplTex: refGplTikz.id };
}

function renderizarSecaoTex(tex, fontes, textoGplTex) {
  const tfm = tex.semCabecalho.filter((nome) => nome.endsWith('.tfm.gz'));
  const outrosSemCabecalho = tex.semCabecalho.filter((nome) => !nome.endsWith('.tfm.gz'));
  const lista = (nomes) => nomes.map((nome) => `\`${nome}\``).join(', ');
  const linhas = [
    '## TeX/fontes do TikZJax',
    '',
    'Inventário de `public/vendor/tikzjax/tex_files/` (245 arquivos `.gz`) e de',
    '`public/vendor/tikzjax/fonts/` (152 arquivos `.woff2`). Os cabeçalhos dos `.gz`',
    'foram lidos descomprimindo cada arquivo com zlib e examinando os primeiros 20 kB;',
    'o que não tem licença reconhecível fica marcado como **não verificado**.',
    '',
    '### Contagem por licença em `tex_files/`',
    '',
    '| licença | arquivos | detalhe |',
    '| --- | ---: | --- |',
    `| LPPL (inclui os 2 duais LPPL/GPL sem versão) | ${tex.contagem.lppl} | ${tex.contagem.lppl13c} declaram 1.3c ou posterior; ${tex.contagem.lpplSemVersao} citam a LPPL sem versão |`,
    `| GPL-3.0-or-later | ${tex.contagem.gpl} | cabeçalhos de \`pgfplots*\`, \`tikz-feynhand\` e \`tikzlibraryfeynhand\` |`,
    `| AMS customizado | ${tex.contagem.ams} | ${lista(tex.ams)} |`,
    `| Domínio público/Unlicense | ${tex.contagem.dominioPublico} | \`cancel.sty\` |`,
    `| Sem cabeçalho reconhecido | ${tex.contagem.semCabecalho} | ${tfm.length} \`.tfm\` e ${outrosSemCabecalho.length} \`.sty\`/\`.tex\`; **não verificado** |`,
    `| **Total** | **${tex.total}** | |`,
    '',
    `Os dois arquivos duais são ${lista(tex.lpplDual)}: podem ser usados sob LPPL ou`,
    'GPL, e o aviso aplicável é o da LPPL. Os 30 sem cabeçalho são:',
    '',
    `- \`.tfm\`: ${lista(tfm)}.`,
    `- \`.sty\`/\`.tex\`: ${lista(outrosSemCabecalho)}.`,
    '',
    'Esses 30 arquivos não trazem copyright nem licença no trecho lido; por isso',
    'permanecem **não verificados** quanto à redistribuição, mesmo quando o nome',
    'sugere a família (por exemplo, `cmbx10.tfm` e `msam10.tfm`).',
    '',
    '### Famílias de fontes',
    '',
    '| família | arquivos `.woff2` | licença conhecida | estado |',
    '| --- | ---: | --- | --- |',
    ...fontes.familias.map(
      (familia) => `| ${familia.nome} | ${familia.arquivos.length} | ${familia.licenca} | ver observação abaixo |`,
    ),
    `| **Total** | **${fontes.total}** | | |`,
    '',
    'As 152 fontes vêm do pacote `@rod2ik/tikzjax` 1.6.0 e seguem o `LICENSE`',
    'GPL-3.0-or-later da pasta do runtime, mas **nenhum `.woff2` traz cabeçalho de',
    'licença legível**; a família é inferida pelo nome do arquivo e pelo `fonts.css`.',
    'Nos `.tfm` de `tex_files/`, 2 são Computer Modern (`cmbx10`, `cmex7`) e 6 são AMS',
    '(`msam5`, `msam7`, `msam10`, `msbm5`, `msbm7`, `msbm10`); os binários só trazem',
    'metadados (`CMBX`, `CMEX V2.2`, `MSAM V2.2`, `MSBM V2.2`), sem aviso de licença.',
    'A licença individual das fontes Computer Modern e AMS/Euler não está comprovada',
    'localmente: **não verificado**.',
    '',
    '### Avisos exigidos',
    '',
    '**LPPL (180 arquivos).** Aviso padrão resumido, com o link oficial:',
    '',
    '```text',
    AVISO_LPPL_RESUMIDO,
    '```',
    '',
    'O texto integral da LPPL 1.3c está em [LPPL-1.3c](#licenca-lppl-1-3c). A LPPL',
    'exige preservar os avisos de copyright e, em versões modificadas, renomear os',
    'arquivos; os 145 que não declaram versão ficam como **não verificado** quanto à',
    'versão exata, mas o cabeçalho os vincula à LPPL.',
    '',
    `**GPL-3.0-or-later (30 arquivos).** Aplica-se o texto ${linkTexto(textoGplTex)}`,
    'e a oferta do código-fonte correspondente. Os cabeçalhos dizem “either version 3',
    'of the License, or (at your option) any later version”.',
    '',
    '**AMS customizado (4 arquivos).** Aviso real encontrado em',
    '`amsfonts.sty`, `amssymb.sty`, `umsa.fd` e `umsb.fd`:',
    '',
    '```text',
    AVISO_AMS,
    '```',
    '',
    '**Computer Modern (Knuth/CM).** Os `.tfm` e `.woff2` não trazem copyright nem',
    'licença; a licença histórica de Knuth para as CM não está reproduzida no',
    'repositório. **Não verificado** localmente.',
    '',
    '**AMS/Euler (msam, msbm, eurm, eusm, eufm, euex).** Os binários `.tfm`/`.woff2`',
    'têm apenas metadados; o aviso AMS acima foi encontrado nos arquivos `.sty`/`.fd`',
    'e não comprova, por si, a licença dos binários das fontes. **Não verificado**.',
  ];
  return `${linhas.join('\n')}\n`;
}

function renderizarTextoLicenca(entrada) {
  return [`<a id="${ancora(entrada.id)}"></a>`, `### ${entrada.id}`, '', '```text', entrada.corpo, '```', ''].join(
    '\n',
  );
}

function renderizarPacote(pkg) {
  const linhas = [
    `### ${pkg.nome}@${pkg.versao}`,
    '',
    `- **Licença:** ${pkg.spdx}`,
    `- **Autor:** ${pkg.autor || 'não declarado no package.json'}`,
    `- **Copyright:** ${pkg.copyright}`,
    `- **URL:** ${pkg.url}`,
    `- **Texto da licença:** ${pkg.licencas.map(linkTexto).join(', ')}`,
  ];
  for (const nota of pkg.notas) linhas.push(`- **Observação:** ${nota}`);
  linhas.push('');
  if (pkg.notices.length) {
    for (const notice of pkg.notices) {
      linhas.push(`**Avisos (${notice.arquivo}):**`, '', '```text', notice.texto, '```', '');
    }
  }
  return linhas.join('\n');
}

function renderizarItemNaoNpm(item) {
  const linhas = [`### ${item.titulo}`, '', `- **URL:** ${item.url}`];
  for (const [rotulo, valor] of item.linhas) linhas.push(`- **${rotulo}:** ${valor}`);
  linhas.push('');
  return linhas.join('\n');
}

function renderizar(pacotes, itens, registro, secaoTex) {
  const blocos = [
    '# Avisos de terceiros',
    '',
    'Este arquivo foi gerado por `scripts/build/gerar-avisos-terceiros.mjs`. Não edite à mão.',
    'Ele cobre as entradas de **produção** do `package-lock.json` e os componentes',
    'não-npm vendorizados no repositório. O projeto é licenciado sob',
    '**AGPL-3.0-or-later** (ver `LICENSE`).',
    '',
    '> Para licenças MIT, BSD e ISC, as linhas de copyright foram separadas do corpo',
    '> para agrupar textos idênticos; o copyright de cada pacote aparece na entrada',
    '> respectiva. Para as demais licenças, o texto é reproduzido integralmente.',
    '',
    '## Pacotes npm de produção',
    '',
    ...pacotes.map(renderizarPacote),
    '## Itens não-npm',
    '',
    ...itens.map(renderizarItemNaoNpm),
    secaoTex,
    '## Textos de licença',
    '',
    'Cada id abaixo é referenciado pelas entradas acima. Os textos foram lidos dos',
    'arquivos de licença instalados/vendorizados ou, quando o pacote não publica o',
    'arquivo, dos textos padrão em `docs/legal/AVISOS-TEXTOS-DE-LICENCA/` e do mapa',
    'explícito do gerador.',
    '',
    ...registro.lista
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id, 'pt-BR', { numeric: true }))
      .map(renderizarTextoLicenca),
  ];
  return `${blocos.join('\n').trim()}\n`;
}

export async function gerarAvisos() {
  const textos = await lerTextosPadrao();
  const registro = new RegistroTextos();
  const pacotes = await coletarPacotesNpm(registro, textos);
  const tex = await inventariarTexFiles();
  const fontes = await inventariarFontesTikz();
  const { itens, textoGplTex } = await definirItensNaoNpm(registro, textos, tex);
  const secaoTex = renderizarSecaoTex(tex, fontes, textoGplTex);
  const conteudo = renderizar(pacotes, itens, registro, secaoTex);
  return { conteudo, pacotes, itens, registro, textos, tex, fontes };
}

async function main(argv) {
  const check = argv.includes('--check');
  const desconhecido = argv.find((arg) => arg !== '--check');
  if (desconhecido) throw new Error(`Argumento desconhecido: ${desconhecido}`);
  const { conteudo, pacotes, registro } = await gerarAvisos();

  if (check) {
    let atual;
    try {
      atual = await readFile(SAIDA, 'utf8');
    } catch {
      atual = null;
    }
    if (atual !== conteudo) {
      console.error('THIRD-PARTY-NOTICES.md está desatualizado em relação ao lockfile/node_modules.');
      console.error('Rode: node scripts/build/gerar-avisos-terceiros.mjs');
      process.exitCode = 1;
      return;
    }
    console.log('THIRD-PARTY-NOTICES.md está atualizado.');
    return;
  }

  await writeFile(SAIDA, conteudo, 'utf8');
  console.log(
    `THIRD-PARTY-NOTICES.md gerado: ${pacotes.length} pacotes npm, ${registro.lista.length} textos de licença.`,
  );
}

const executadoDiretamente = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDiretamente) {
  main(process.argv.slice(2)).catch((erro) => {
    console.error(erro.stack || String(erro));
    process.exitCode = 1;
  });
}
