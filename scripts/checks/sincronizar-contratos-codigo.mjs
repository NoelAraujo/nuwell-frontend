import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

// FONTE DE VERDADE: o backend mantém os schemas; o artefato VERSIONADO neste repositório são os dois .ts gerados.
// Fluxo comum (`--check` sem BACKEND_DIR): só confere a integridade dos artefatos versionados (hash do corpo no
// cabeçalho), sem ler nenhum checkout irmão. Desenvolvimento conjunto: `BACKEND_DIR=../nuwell-backend` (sync e
// check completo contra o backend). Mensagens aceitas/rejeitadas: test-fixtures/contratos/live-activity.json.
const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const backend = process.env.BACKEND_DIR ? resolve(process.env.BACKEND_DIR) : null;
const sha = (texto) => createHash('sha256').update(texto).digest('hex').slice(0, 16);
const comCabecalho = (corpo) =>
  `// GERADO de nuwell-backend. Não editar; usar BACKEND_DIR=<backend> npm run contracts:sync. sha256:${sha(corpo)}\n${corpo}`;
const corpoDe = (texto) => texto.slice(texto.indexOf('\n') + 1);
const hashDoCabecalho = (texto) => /sha256:([0-9a-f]{16})\n/.exec(texto.slice(0, texto.indexOf('\n') + 1))?.[1];
const alvo = resolve(raiz, 'src/lib/backend/contratos/liveActivity.contract.ts');
const defaultsAlvo = resolve(raiz, 'src/lib/backend/contratos/live-activity-defaults.ts');

export async function gerarContratos(backendRoot = backend) {
  if (!backendRoot) throw new Error('Defina BACKEND_DIR (caminho do nuwell-backend) para gerar os contratos.');
  let fonte = await readFile(resolve(backendRoot, 'src/contracts/live-activity.contract.js'), 'utf8');
  const importOriginal = '"../utils/live-activity-defaults.js"';
  if (!fonte.includes(importOriginal)) throw new Error('Import dos padrões mudou no backend; revisar o gerador.');
  fonte = fonte.replace(importOriginal, '"./live-activity-defaults"');
  for (const nome of ['createCanonicalSuccessSchema', 'createCanonicalResponseSchema']) {
    const assinatura = `export function ${nome}(dataSchema)`;
    if (!fonte.includes(assinatura)) throw new Error(`Assinatura de ${nome} mudou no backend; revisar o gerador.`);
    fonte = fonte.replace(assinatura, `export function ${nome}<TSchema extends z.ZodType>(dataSchema: TSchema)`);
  }
  return [
    [alvo, comCabecalho(fonte)],
    [defaultsAlvo, comCabecalho(await readFile(resolve(backendRoot, 'src/utils/live-activity-defaults.js'), 'utf8'))],
  ];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const verificar = process.argv.includes('--check');
  if (verificar && !backend) {
    for (const caminho of [alvo, defaultsAlvo]) {
      const atual = await readFile(caminho, 'utf8').catch(() => '');
      if (!atual || hashDoCabecalho(atual) !== sha(corpoDe(atual))) {
        throw new Error(
          `Contrato versionado alterado à mão ou sem hash: ${caminho}. Regenere com BACKEND_DIR=<backend> npm run contracts:sync.`,
        );
      }
    }
  } else {
    for (const [caminho, esperado] of await gerarContratos()) {
      if (verificar) {
        const atual = await readFile(caminho, 'utf8').catch(() => '');
        if (atual !== esperado)
          throw new Error(`Contrato desatualizado: ${caminho}. Execute BACKEND_DIR=<backend> npm run contracts:sync.`);
      } else {
        await mkdir(dirname(caminho), { recursive: true });
        await writeFile(caminho, esperado);
      }
    }
  }
}
