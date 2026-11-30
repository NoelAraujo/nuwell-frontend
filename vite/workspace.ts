import { randomUUID, createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile, cp } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, basename, relative, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { abrir, paraNDJSON } from '../src/lib/deck/ndjson.ts';
import type {
  WorkspaceCommand,
  WorkspaceSnapshot,
  WorkspaceStorage,
  WorkspaceProject,
  WorkspacePresentation,
} from '../src/lib/workspace/types.ts';
import type { NucleoDeProjetos } from './projetos.ts';
import { nomeValido } from '../src/lib/deck/projetos.ts';
import { gravarArquivosDoAgente } from './arquivos-agente.ts';

interface Catalog {
  pastas: WorkspaceStorage[];
  pastaPadrao: string;
  projetos: WorkspaceProject[];
  apresentacoes: WorkspacePresentation[];
}

const VALID_ACTIONS = new Set<WorkspaceCommand['acao']>([
  'criar-projeto',
  'renomear-projeto',
  'excluir-projeto',
  'mover-projeto',
  'adicionar-pasta',
  'pasta-padrao',
  'criar-apresentacao',
  'renomear-apresentacao',
  'excluir-apresentacao',
  'mover-apresentacao',
  'adotar-apresentacao',
]);

const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64) || 'sem-titulo';

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const safe = (p: string) => isAbsolute(p) && resolve(p) === p;

function inside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function run(command: string, args: string[]): Promise<string | null> {
  return new Promise((ok, fail) => {
    const proc = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    proc.stdout.setEncoding('utf8').on('data', (x) => (out += x));
    proc.stderr.setEncoding('utf8').on('data', (x) => (err += x));
    proc.on('error', (e) =>
      fail(
        new Error(
          `Não foi possível abrir o seletor de pastas (${command}): ${e.message}. Informe o caminho absoluto manualmente.`,
        ),
      ),
    );
    proc.on('close', (code) => {
      if (code === 0) ok(out.trim() || null);
      else if (code === 1 || code === 2) ok(null);
      else {
        fail(
          new Error(
            `Seletor de pastas falhou: ${err.trim() || `código ${code}`}. Informe o caminho absoluto manualmente.`,
          ),
        );
      }
    });
  });
}

export async function escolherPasta(): Promise<string | null> {
  if (process.platform === 'linux') {
    const candidates: [string, string[]][] = [
      ['zenity', ['--file-selection', '--directory', '--title=Escolha a pasta de armazenamento']],
      ['kdialog', ['--getexistingdirectory', process.cwd(), 'Escolha a pasta de armazenamento']],
    ];
    for (const [cmd, args] of candidates) {
      try {
        return await run(cmd, args);
      } catch (e) {
        const msg = String((e as Error).message);
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT' && !msg.includes('ENOENT') && !msg.includes('spawn')) {
          throw e;
        }
      }
    }
    throw new Error('Instale zenity ou kdialog para escolher uma pasta, ou informe manualmente o caminho absoluto.');
  }
  if (process.platform === 'darwin') {
    return run('osascript', ['-e', 'POSIX path of (choose folder with prompt "Escolha a pasta de armazenamento")']);
  }
  if (process.platform === 'win32') {
    return run('powershell.exe', [
      '-NoProfile',
      '-Command',
      'Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.FolderBrowserDialog; if($d.ShowDialog() -eq "OK"){$d.SelectedPath}',
    ]);
  }
  throw new Error('Seletor nativo indisponível neste sistema. Informe manualmente o caminho absoluto.');
}

async function sincronizarMetadadosDoDeck(apresentacao: WorkspacePresentation, deckFile: string) {
  const text = await readFile(deckFile, 'utf8');
  const opened = abrir(text);
  const info = await stat(deckFile);
  if (opened.ok) {
    apresentacao.titulo = opened.deck.titulo;
    apresentacao.slides = opened.deck.slides.length;
  }
  apresentacao.revisao = hash(text);
  apresentacao.modificadoEm = info.mtime.toISOString();
}

export function abrirWorkspace(root: string, nucleo: NucleoDeProjetos) {
  const cfg = resolve(root, '.nuwell', 'workspace.json');
  const defaultPath = resolve(root, 'projetos');
  let data: Catalog = {
    pastas: [{ id: 'local', nome: 'Neste computador', caminho: defaultPath, padrao: true }],
    pastaPadrao: 'local',
    projetos: [],
    apresentacoes: [],
  };

  let queue: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(fn: () => Promise<T>) => {
    const next = queue.catch(() => {}).then(fn);
    queue = next;
    return next;
  };

  const save = async () => {
    await mkdir(dirname(cfg), { recursive: true });
    const tmp = `${cfg}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2));
    await rename(tmp, cfg);
  };

  const pathFor = (id: string) => {
    const path = data.apresentacoes.find((a) => a.id === id)?.caminho;
    return path && safe(path) ? path : null;
  };

  async function descubrirDiretorios(baseDir: string, projeto: WorkspaceProject) {
    const entries = await readdir(baseDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || !nomeValido(entry.name)) continue;
      const dir = resolve(baseDir, entry.name);
      const deckFile = resolve(dir, 'deck.ndjson');
      try {
        let item = data.apresentacoes.find((a) => a.id === entry.name);
        if (!item) {
          item = {
            id: entry.name,
            titulo: entry.name,
            projetoId: projeto.id,
            pastaId: projeto.pastaId,
            caminho: dir,
            slides: 0,
            modificadoEm: '',
            revisao: '',
          };
          data.apresentacoes.push(item);
        }
        await sincronizarMetadadosDoDeck(item, deckFile);
      } catch {
        /* ignora pastas sem deck.ndjson legível */
      }
    }
  }

  async function sincronizarEPodarAusentes() {
    const mantidas: WorkspacePresentation[] = [];
    for (const apresentacao of data.apresentacoes) {
      try {
        await sincronizarMetadadosDoDeck(apresentacao, resolve(apresentacao.caminho, 'deck.ndjson'));
        mantidas.push(apresentacao);
      } catch (erro) {
        const codigo = (erro as NodeJS.ErrnoException)?.code;
        if (codigo === 'ENOENT' || codigo === 'ENOTDIR') {
          // Descarta entradas cujo arquivo/pasta não existe mais no disco.
          continue;
        }
        mantidas.push(apresentacao);
      }
    }
    data.apresentacoes = mantidas;
  }

  async function init() {
    try {
      data = JSON.parse(await readFile(cfg, 'utf8')) as Catalog;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new Error(`Catálogo de workspace inválido: ${(e as Error).message}`, { cause: e });
      }
    }
    data.pastas ??= [];
    data.projetos ??= [];
    data.apresentacoes ??= [];
    if (!data.pastas.length) {
      data.pastas = [{ id: 'local', nome: 'Neste computador', caminho: defaultPath, padrao: true }];
    }
    await mkdir(defaultPath, { recursive: true });
    let existing = data.projetos.find((p) => p.id === 'existentes');
    if (!existing) {
      existing = {
        id: 'existentes',
        nome: 'Apresentações existentes',
        pastaId: data.pastaPadrao,
        caminho: defaultPath,
      };
      data.projetos.push(existing);
    }
    await descubrirDiretorios(defaultPath, existing);
    await sincronizarEPodarAusentes();
    nucleo.definirResolutor(pathFor);
    await save();
  }

  async function refresh() {
    const existing = data.projetos.find((p) => p.id === 'existentes');
    if (existing) await descubrirDiretorios(nucleo.pasta, existing);
    await sincronizarEPodarAusentes();
    await save();
  }

  function snapshot(): WorkspaceSnapshot {
    return structuredClone({
      projetos: data.projetos,
      apresentacoes: data.apresentacoes,
      pastas: data.pastas,
      pastaPadrao: data.pastaPadrao,
    });
  }

  const requireProject = (id: string) => {
    const project = data.projetos.find((x) => x.id === id);
    if (!project) throw new Error('Projeto não encontrado.');
    return project;
  };

  const uniqueDir = async (parent: string, name: string) => {
    const target = resolve(parent, name);
    if (!inside(parent, target)) throw new Error('Caminho inválido.');
    try {
      await stat(target);
      throw new Error(`Já existe uma pasta em ${target}.`);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    return target;
  };

  async function transferDir(source: string, target: string) {
    await mkdir(dirname(target), { recursive: true });
    try {
      await rename(source, target);
      return {
        rollback: async () => {
          await mkdir(dirname(source), { recursive: true });
          await rename(target, source);
        },
        commit: async () => {},
      };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e;
    }
    const staged = `${target}.moving-${randomUUID()}`;
    try {
      await cp(source, staged, { recursive: true, errorOnExist: true });
      await rename(staged, target);
    } catch (e) {
      await rm(staged, { recursive: true, force: true }).catch(() => {});
      throw e;
    }
    return {
      rollback: async () => rm(target, { recursive: true, force: true }),
      commit: async () => rm(source, { recursive: true }),
    };
  }

  async function command(c: WorkspaceCommand) {
    return exclusive(async () => {
      if (!c || !VALID_ACTIONS.has(c.acao)) {
        throw new Error('Comando de workspace desconhecido.');
      }
      let id: string | undefined;

      if (c.acao === 'adicionar-pasta') {
        if (!isAbsolute(c.caminho)) throw new Error('Informe um caminho absoluto válido.');
        const caminho = resolve(c.caminho);
        if (!safe(caminho)) throw new Error('Informe um caminho absoluto válido.');
        await mkdir(caminho, { recursive: true });
        const folder = { id: randomUUID(), nome: c.nome.trim() || basename(caminho), caminho };
        data.pastas.push(folder);
        id = folder.id;
      } else if (c.acao === 'pasta-padrao') {
        if (!data.pastas.some((p) => p.id === c.id)) throw new Error('Pasta não encontrada.');
        data.pastaPadrao = c.id;
        data.pastas = data.pastas.map((p) => ({ ...p, padrao: p.id === c.id }));
      } else if (c.acao === 'criar-projeto') {
        const folder = data.pastas.find((p) => p.id === c.pastaId);
        if (!folder) throw new Error('Pasta de armazenamento não encontrada.');
        const path = await uniqueDir(folder.caminho, slug(c.nome));
        await mkdir(path, { recursive: true });
        const project = { id: randomUUID(), nome: c.nome.trim(), pastaId: folder.id, caminho: path };
        data.projetos.push(project);
        id = project.id;
      } else if (c.acao === 'renomear-projeto') {
        const project = requireProject(c.id);
        const name = c.nome.trim();
        if (!name) throw new Error('Informe um nome.');
        const next = resolve(dirname(project.caminho), slug(name));
        if (next !== project.caminho) {
          await uniqueDir(dirname(project.caminho), basename(next));
          const docs = data.apresentacoes.filter((a) => a.projetoId === project.id);
          const oldPath = project.caminho;
          const oldName = project.nome;
          const oldPaths = new Map(docs.map((a) => [a.id, a.caminho]));
          const tx = await transferDir(oldPath, next);
          project.caminho = next;
          for (const doc of docs) {
            if (inside(oldPath, doc.caminho)) {
              doc.caminho = resolve(next, relative(oldPath, doc.caminho));
            }
          }
          project.nome = name;
          try {
            await save();
            await tx.commit();
          } catch (e) {
            project.caminho = oldPath;
            for (const doc of docs) doc.caminho = oldPaths.get(doc.id)!;
            project.nome = oldName;
            await tx
              .rollback()
              .catch((rollbackErr) =>
                console.error('[nuwell:workspace] Falha no rollback de renomear-projeto:', rollbackErr),
              );
            throw e;
          }
        } else {
          project.nome = name;
        }
      } else if (c.acao === 'excluir-projeto') {
        const project = requireProject(c.id);
        const docs = data.apresentacoes.filter((a) => a.projetoId === project.id);
        if (docs.length) throw new Error('O projeto contém apresentações. Mova ou exclua todas antes.');
        if (project.id !== 'existentes') {
          const contents = await readdir(project.caminho).catch((e) => {
            if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
            throw e;
          });
          if (contents.length) {
            throw new Error('O projeto contém arquivos que não pertencem ao catálogo; mova-os antes de excluí-lo.');
          }
          await rm(project.caminho, { recursive: false, force: true });
        }
        data.projetos = data.projetos.filter((x) => x.id !== project.id);
      } else if (c.acao === 'mover-projeto') {
        const project = requireProject(c.id);
        const folder = data.pastas.find((x) => x.id === c.pastaId);
        if (!folder) throw new Error('Pasta de armazenamento não encontrada.');
        if (project.id === 'existentes') {
          throw new Error('Adote as apresentações existentes em um projeto antes de mover o grupo reservado.');
        }
        if (folder.id === project.pastaId) return { workspace: snapshot() };
        const dest = await uniqueDir(folder.caminho, basename(project.caminho));
        const docs = data.apresentacoes.filter((x) => x.projetoId === project.id);
        const oldPath = project.caminho;
        const oldDocPaths = new Map(docs.map((a) => [a.id, a.caminho]));
        const moves: { from: string; to: string; rollback: () => Promise<void>; commit: () => Promise<void> }[] = [];
        await mkdir(dirname(oldPath), { recursive: true });
        await mkdir(oldPath, { recursive: true });
        try {
          const rootMove = await transferDir(oldPath, dest);
          moves.push({ from: oldPath, to: dest, ...rootMove });
          project.caminho = dest;
          project.pastaId = folder.id;
          for (const doc of docs) {
            const previous = oldDocPaths.get(doc.id)!;
            doc.caminho = inside(oldPath, previous)
              ? resolve(dest, relative(oldPath, previous))
              : resolve(dest, basename(previous));
            doc.pastaId = folder.id;
            if (!inside(oldPath, previous)) {
              await uniqueDir(dest, basename(previous));
              const tx = await transferDir(previous, doc.caminho);
              moves.push({ from: previous, to: doc.caminho, ...tx });
            }
          }
          await save();
          for (const move of moves) await move.commit();
        } catch (e) {
          project.caminho = oldPath;
          for (const doc of docs) doc.caminho = oldDocPaths.get(doc.id)!;
          for (const move of moves.reverse()) {
            await move
              .rollback()
              .catch((rollbackErr) =>
                console.error('[nuwell:workspace] Falha no rollback de mover-projeto:', rollbackErr),
              );
          }
          throw e;
        }
      } else if (c.acao === 'criar-apresentacao') {
        const project = requireProject(c.projetoId);
        const folder = data.pastas.find((x) => x.id === (c.pastaId ?? project.pastaId));
        if (!folder) throw new Error('Pasta de armazenamento não encontrada.');
        const source = c.origemId ? data.apresentacoes.find((a) => a.id === c.origemId) : undefined;
        if (c.origemId && !source) throw new Error('Apresentação de origem não encontrada.');
        const newId = `${slug(c.titulo).slice(0, 45).replace(/-+$/, '')}-${randomUUID().slice(0, 8)}`;
        const groupDir =
          folder.id === project.pastaId ? project.caminho : resolve(folder.caminho, basename(project.caminho));
        await mkdir(groupDir, { recursive: true });
        const dir = resolve(groupDir, newId);
        await mkdir(dir, { recursive: false });
        try {
          if (source) {
            await cp(source.caminho, dir, { recursive: true, errorOnExist: true });
            const file = resolve(dir, 'deck.ndjson');
            const text = await readFile(file, 'utf8');
            const title = c.titulo.trim();
            const rebased = text.replaceAll(
              `/api/projetos/${encodeURIComponent(source.id)}/imagens/`,
              `/api/projetos/${encodeURIComponent(newId)}/imagens/`,
            );
            const opened = abrir(rebased);
            if (opened.ok) {
              opened.deck.titulo = title;
              await writeFile(file, paraNDJSON(opened.deck));
            }
          } else {
            const title = c.titulo.trim() || 'Apresentação sem título';
            const text =
              c.texto ??
              paraNDJSON({
                titulo: title,
                slides: [
                  {
                    id: 1,
                    layout: 'coluna',
                    square: false,
                    category: '',
                    number: '01',
                    footer: '',
                    blocks: [],
                    grid: { colunas: [1], linhas: [1], areas: [['.']], rolagem: true },
                  },
                ],
              });
            const initial = abrir(text);
            if (!initial.ok) throw new Error(`Conteúdo inicial inválido: ${initial.erro}`);
            await writeFile(resolve(dir, 'deck.ndjson'), text);
          }
          const text = await readFile(resolve(dir, 'deck.ndjson'), 'utf8');
          const opened = abrir(text);
          await gravarArquivosDoAgente(dir, newId, source?.id);
          data.apresentacoes.push({
            id: newId,
            titulo: c.titulo.trim() || 'Apresentação sem título',
            projetoId: project.id,
            pastaId: folder.id,
            caminho: dir,
            slides: opened.ok ? opened.deck.slides.length : 0,
            modificadoEm: new Date().toISOString(),
            revisao: hash(text),
          });
          id = newId;
        } catch (e) {
          await rm(dir, { recursive: true, force: true });
          throw e;
        }
      } else if (c.acao === 'renomear-apresentacao') {
        const item = data.apresentacoes.find((x) => x.id === c.id);
        if (!item) throw new Error('Apresentação não encontrada.');
        const title = c.titulo.trim();
        if (!title) throw new Error('Informe um título.');
        const file = resolve(item.caminho, 'deck.ndjson');
        const txt = await readFile(file, 'utf8');
        const opened = abrir(txt);
        if (!opened.ok) throw new Error('O deck não pode ser renomeado porque está inválido.');
        opened.deck.titulo = title;
        const next = paraNDJSON(opened.deck);
        const tmp = `${file}.tmp`;
        await writeFile(tmp, next);
        await rename(tmp, file);
        item.titulo = title;
        item.revisao = hash(next);
        item.modificadoEm = new Date().toISOString();
      } else if (c.acao === 'excluir-apresentacao') {
        const item = data.apresentacoes.find((x) => x.id === c.id);
        if (!item) throw new Error('Apresentação não encontrada.');
        await rm(item.caminho, { recursive: true, force: false });
        data.apresentacoes = data.apresentacoes.filter((x) => x.id !== c.id);
      } else if (c.acao === 'mover-apresentacao' || c.acao === 'adotar-apresentacao') {
        if (c.acao === 'adotar-apresentacao') await refresh();
        const item = data.apresentacoes.find((x) => x.id === c.id);
        if (!item) throw new Error('Apresentação não encontrada.');
        const project = requireProject(c.projetoId ?? item.projetoId);
        const folder = data.pastas.find((x) => x.id === (c.pastaId ?? project.pastaId));
        if (!folder) throw new Error('Pasta de armazenamento não encontrada.');
        if (project.id === 'existentes') throw new Error('Escolha um projeto de destino.');
        const targetRoot =
          folder.id === project.pastaId ? project.caminho : resolve(folder.caminho, basename(project.caminho));
        const target = resolve(targetRoot, basename(item.caminho));
        const old = { caminho: item.caminho, projetoId: item.projetoId, pastaId: item.pastaId };
        let tx: { rollback: () => Promise<void>; commit: () => Promise<void> } | null = null;
        if (target !== item.caminho) {
          await uniqueDir(targetRoot, basename(item.caminho));
          tx = await transferDir(item.caminho, target);
        }
        item.caminho = target;
        item.projetoId = project.id;
        item.pastaId = folder.id;
        try {
          await save();
          await tx?.commit();
        } catch (e) {
          item.caminho = old.caminho;
          item.projetoId = old.projetoId;
          item.pastaId = old.pastaId;
          await tx
            ?.rollback()
            .catch((rollbackErr) =>
              console.error('[nuwell:workspace] Falha no rollback de mover-apresentacao:', rollbackErr),
            );
          throw e;
        }
      }

      await save();
      return { workspace: snapshot(), ...(id && { id }) };
    });
  }

  return { init, refresh, snapshot, command };
}
