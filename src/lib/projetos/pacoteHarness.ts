/**
 * Empacota o harness CLI (`harness/harness/**`) em um `.zip` sob demanda usando `fflate`.
 * Permite usar o assistente de terminal com qualquer apresentação salva em pasta local,
 * mesmo quando o editor está hospedado online (sem proxy `/harness/api`).
 */
import { strToU8, zipSync } from 'fflate';

const ARQUIVOS_HARNESS = import.meta.glob<string>('../../../harness/harness/**/*.{py,md,json}', {
  query: '?raw',
  import: 'default',
});

const LEIA_ME = `Nuwell Harness CLI
==================

Como usar com o seu projeto (inclusive com o site hospedado online):

1. Extraia este arquivo .zip dentro da pasta do seu projeto (ao lado de deck.ndjson).
2. Abra o terminal nessa pasta.
3. Para conversar com a IA editando o deck (modo REPL):
     python3 -m harness --arquivo deck.ndjson
4. Ou em comando único:
     python3 -m harness "Crie uma aula sobre busca em largura" --arquivo deck.ndjson

Dicas dentro do REPL:
- /ajuda     lista todos os comandos
- /provedor  troca entre local (Ollama), strata, openrouter e deepseek
- /slide N   foca em um slide específico (ou /slide todos)
- /diff      mostra o que mudou no último turno
- /desfazer  reverte a última alteração
`;

/** Monta e devolve o Blob de `nuwell-harness.zip` com os arquivos Python e guia rápido. */
export async function gerarPacoteHarnessBlob(): Promise<Blob> {
  const entradas: Record<string, Uint8Array> = {
    'LEIA-ME.txt': strToU8(LEIA_ME),
  };
  const prefixo = '../../../harness/';
  const caminhos = Object.keys(ARQUIVOS_HARNESS).sort();
  for (const caminho of caminhos) {
    const carregador = ARQUIVOS_HARNESS[caminho];
    if (!carregador) continue;
    const conteudo = await carregador();
    const relativo = caminho.startsWith(prefixo) ? caminho.slice(prefixo.length) : caminho;
    if (relativo.includes('__pycache__')) continue;
    entradas[relativo] = strToU8(conteudo);
  }
  const bytes = zipSync(entradas, { level: 6 });
  return new Blob([Uint8Array.from(bytes)], { type: 'application/zip' });
}

/** Dispara o download de `nuwell-harness.zip` no navegador. */
export async function baixarPacoteHarness(): Promise<void> {
  const blob = await gerarPacoteHarnessBlob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'nuwell-harness.zip';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
