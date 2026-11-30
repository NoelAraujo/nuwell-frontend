import { readFile, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ESQUEMA_REGISTROS } from '../src/lib/deck/esquema.ts';
import { instrucoesDoProjeto } from './instrucoes-agente.ts';

async function montarPacoteDoAgente(nome: string): Promise<Map<string, string>> {
  return new Map([
    ['AGENTS.md', instrucoesDoProjeto(nome)],
    ['SKILL.md', await readFile(new URL('./templates/SKILL.md', import.meta.url), 'utf8')],
    ['nuwell.py', await readFile(new URL('./templates/nuwell.py', import.meta.url), 'utf8')],
    ['deck.schema.json', `${JSON.stringify(ESQUEMA_REGISTROS, null, 2)}\n`],
  ]);
}

function arquivoGerenciadoPeloNuwell(arquivo: string, existente: string): boolean {
  if (arquivo === 'AGENTS.md') return existente.startsWith('# Editar esta apresentação Nuwell\n');
  if (arquivo === 'SKILL.md') return existente.startsWith('---\nname: editar-apresentacao-nuwell\n');
  if (arquivo === 'nuwell.py')
    return existente.includes('"""Edite o deck desta pasta usando a validação e as revisões do Nuwell local."""');
  if (arquivo === 'deck.schema.json') return existente.includes('https://nuwell.app/schemas/deck-record-v3.json');
  return false;
}

/** Completa o pacote de edição sem substituir arquivos personalizados existentes. */
export async function gravarArquivosDoAgente(diretorio: string, nome: string, origemId?: string): Promise<void> {
  const arquivos = await montarPacoteDoAgente(nome);
  for (const [arquivo, conteudo] of arquivos) {
    const destino = resolve(diretorio, arquivo);
    try {
      await writeFile(destino, conteudo, { flag: 'wx' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (!(await stat(destino)).isFile())
        throw new Error(`O pacote do agente precisa do arquivo ${arquivo}.`, { cause: error });
      if (arquivo === 'AGENTS.md' && origemId) {
        const existente = await readFile(destino, 'utf8');
        if (existente.startsWith('# Editar esta apresentação Nuwell\n')) {
          const origemEnc = encodeURIComponent(origemId);
          const nomeEnc = encodeURIComponent(nome);
          const atualizado = existente
            .replaceAll(`/api/projetos/${origemEnc}/`, `/api/projetos/${nomeEnc}/`)
            .replaceAll(`/api/projetos/${origemId}/`, `/api/projetos/${nome}/`);
          await writeFile(destino, atualizado);
        }
      }
    }
  }
}

/**
 * Sincroniza `AGENTS.md`, `SKILL.md`, `nuwell.py` e `deck.schema.json` em um projeto
 * já existente. Preserva arquivos personalizados pelo usuário, salvo com `forcar: true`.
 */
export async function atualizarArquivosDoAgente(
  diretorio: string,
  nome: string,
  opcoes: { forcar?: boolean } = {},
): Promise<string[]> {
  const arquivos = await montarPacoteDoAgente(nome);
  const atualizados: string[] = [];
  for (const [arquivo, conteudo] of arquivos) {
    const destino = resolve(diretorio, arquivo);
    let existente: string | null = null;
    try {
      const info = await stat(destino);
      if (!info.isFile()) throw new Error(`O pacote do agente precisa do arquivo ${arquivo}.`);
      existente = await readFile(destino, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (existente === conteudo) continue;
    if (existente !== null && !opcoes.forcar && !arquivoGerenciadoPeloNuwell(arquivo, existente)) continue;
    await writeFile(destino, conteudo);
    atualizados.push(arquivo);
  }
  return atualizados;
}
