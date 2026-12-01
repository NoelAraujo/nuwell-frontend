// Pacote de edição para agentes de IA (AGENTS.md, SKILL.md, nuwell.py, deck.schema.json).
//
// No servidor local (plugin do Vite) quem grava esses arquivos é `vite/arquivos-agente.ts`.
// Na pasta do computador espelhada pelo navegador (`pastaLocal`) não há servidor, então o
// mesmo pacote é montado aqui. Os arquivos pesados (nuwell.py ~45 KB, SKILL.md ~22 KB) entram
// por import dinâmico: só são baixados quando uma pasta local realmente precisa deles.
import { ESQUEMA_REGISTROS } from '../deck/esquema';
import { instrucoesDoProjeto } from '../../../vite/instrucoes-agente';

export const ARQUIVOS_DO_AGENTE = ['AGENTS.md', 'SKILL.md', 'nuwell.py', 'deck.schema.json'] as const;
export type ArquivoDoAgente = (typeof ARQUIVOS_DO_AGENTE)[number];

/** Conteúdo de um arquivo do pacote; o mesmo texto que o servidor local grava. */
export async function conteudoDoArquivoDoAgente(arquivo: ArquivoDoAgente, nomeProjeto: string): Promise<string> {
  switch (arquivo) {
    case 'AGENTS.md':
      return instrucoesDoProjeto(nomeProjeto);
    case 'SKILL.md':
      return (await import('../../../vite/templates/SKILL.md?raw')).default;
    case 'nuwell.py':
      return (await import('../../../vite/templates/nuwell.py?raw')).default;
    case 'deck.schema.json':
      return `${JSON.stringify(ESQUEMA_REGISTROS, null, 2)}\n`;
  }
}
