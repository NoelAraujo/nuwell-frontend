/**
 * Exportação e importação 100% no navegador (sem servidor):
 * - Exportar apresentação individual (`.ndjson`)
 * - Exportar backup completo do workspace (`.json`)
 * - Importar `.ndjson` ou `.json` (backup) diretamente no workspace ativo
 */

import { abrir, paraNDJSON } from '../deck/ndjson.ts';
import { bancoNavegador, type BackupWorkspacePayload, type BancoNavegador } from '../projetos/bancoNavegador.ts';

export function baixarTextoComoArquivo(nomeArquivo: string, conteudo: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([conteudo], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Baixa uma apresentação específica como arquivo `<id>.ndjson`. */
export async function exportarApresentacaoNdjson(id: string): Promise<boolean> {
  const { lerProjeto } = await import('../projetos/api.ts');
  const disk = await lerProjeto(id);
  if (!disk) return false;
  baixarTextoComoArquivo(`${id}.ndjson`, disk.texto, 'application/x-ndjson;charset=utf-8');
  return true;
}

/** Baixa um backup JSON com todos os projetos e apresentações do workspace atual. */
export async function exportarBackupWorkspace(): Promise<{ apresentacoes: number; projetos: number }> {
  const { lerProjeto } = await import('../projetos/api.ts');
  const { loadWorkspace } = await import('./api.ts');
  const snap = await loadWorkspace();
  const apresentacoes: BackupWorkspacePayload['apresentacoes'] = [];
  for (const item of snap.apresentacoes) {
    const disk = await lerProjeto(item.id);
    if (!disk) continue;
    apresentacoes.push({
      id: item.id,
      titulo: item.titulo,
      projetoId: item.projetoId,
      pastaId: item.pastaId,
      texto: disk.texto,
      modificadoEm: item.modificadoEm,
    });
  }
  const payload: BackupWorkspacePayload = {
    formato: 'nuwell-backup',
    versao: 1,
    exportadoEm: new Date().toISOString(),
    projetos: snap.projetos,
    apresentacoes,
  };
  const data = new Date().toISOString().slice(0, 10);
  baixarTextoComoArquivo(
    `nuwell-backup-${data}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8',
  );
  return { apresentacoes: apresentacoes.length, projetos: snap.projetos.length };
}

export type ResultadoImportacaoLocal =
  { kind: 'deck'; id: string } | { kind: 'backup'; importadas: number; projetos: number };

function ehBackupPayload(valor: unknown): valor is BackupWorkspacePayload {
  if (!valor || typeof valor !== 'object') return false;
  const obj = valor as Partial<BackupWorkspacePayload>;
  return obj.formato === 'nuwell-backup' && Array.isArray(obj.apresentacoes);
}

export interface OpcoesDeckImportado {
  texto: string;
  projetoId: string;
  pastaId?: string;
  titulo?: string;
  substituirId?: string;
  /** Injeção para testes; o app usa o singleton `bancoNavegador`. */
  banco?: BancoNavegador;
}

/**
 * Grava no armazenamento do navegador um deck já convertido pelo importador
 * multi-formato; a prévia e os diagnósticos ficam com quem chamou.
 */
export async function gravarDeckImportadoNoCliente(
  opcoes: OpcoesDeckImportado,
): Promise<{ id: string; texto: string }> {
  const banco = opcoes.banco ?? bancoNavegador;
  const aberto = abrir(opcoes.texto);
  if (!aberto.ok) throw new Error(`Arquivo NDJSON inválido: ${aberto.erro}`);

  if (opcoes.substituirId) {
    const atual = await banco.lerProjeto(opcoes.substituirId);
    const salvo = await banco.salvarProjeto(opcoes.substituirId, opcoes.texto, atual?.revisao ?? null);
    if (!salvo.ok) throw new Error(salvo.erro);
    return { id: opcoes.substituirId, texto: opcoes.texto };
  }

  const titulo = opcoes.titulo?.trim() || aberto.deck.titulo?.trim() || 'Apresentação importada';
  aberto.deck.titulo = titulo;
  const texto = paraNDJSON(aberto.deck);
  const res = await banco.workspaceCommand({
    acao: 'criar-apresentacao',
    titulo,
    projetoId: opcoes.projetoId,
    ...(opcoes.pastaId && { pastaId: opcoes.pastaId }),
    texto,
  });
  return { id: res.id ?? '', texto };
}

/**
 * Importa um arquivo `.ndjson` ou um backup `.json` (`nuwell-backup`) diretamente
 * no cliente, sem depender do servidor local.
 */
export async function importarArquivoNoCliente(
  arquivo: File,
  opcoes: { projetoId?: string; titulo?: string; substituirId?: string } = {},
): Promise<ResultadoImportacaoLocal> {
  const { lerProjeto, salvarProjeto } = await import('../projetos/api.ts');
  const { loadWorkspace, workspaceCommand } = await import('./api.ts');
  const texto = await arquivo.text();
  const nome = arquivo.name.toLowerCase();

  if (nome.endsWith('.json')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(texto);
    } catch {
      throw new Error('O arquivo JSON não é válido.');
    }
    if (!ehBackupPayload(parsed)) {
      throw new Error('Este arquivo JSON não é um backup do nuwell.');
    }
    let snap = await loadWorkspace();
    const mapaProjetos = new Map<string, string>();
    let projetosCriados = 0;

    for (const proj of parsed.projetos ?? []) {
      const existente = snap.projetos.find((p) => p.nome.toLowerCase() === proj.nome.toLowerCase());
      if (existente) {
        mapaProjetos.set(proj.id, existente.id);
      } else {
        const res = await workspaceCommand({
          acao: 'criar-projeto',
          nome: proj.nome,
          pastaId: snap.pastaPadrao,
        });
        snap = res.workspace;
        if (res.id) {
          mapaProjetos.set(proj.id, res.id);
          projetosCriados++;
        }
      }
    }

    let importadas = 0;
    const projetoFallback = opcoes.projetoId || snap.projetos[0]?.id || '';
    for (const item of parsed.apresentacoes) {
      const aberto = abrir(item.texto);
      if (!aberto.ok) continue;
      const projetoDestino = mapaProjetos.get(item.projetoId) || projetoFallback;
      await workspaceCommand({
        acao: 'criar-apresentacao',
        titulo: item.titulo || aberto.deck.titulo || item.id,
        projetoId: projetoDestino,
        texto: paraNDJSON(aberto.deck),
      });
      importadas++;
    }
    return { kind: 'backup', importadas, projetos: projetosCriados };
  }

  // .ndjson individual
  const aberto = abrir(texto);
  if (!aberto.ok) {
    throw new Error(`Arquivo NDJSON inválido: ${aberto.erro}`);
  }
  const tituloFinal =
    opcoes.titulo?.trim() ||
    aberto.deck.titulo?.trim() ||
    arquivo.name.replace(/\.ndjson$/i, '') ||
    'Apresentação importada';
  aberto.deck.titulo = tituloFinal;
  const textoNormalizado = paraNDJSON(aberto.deck);

  if (opcoes.substituirId) {
    const atual = await lerProjeto(opcoes.substituirId);
    const salvo = await salvarProjeto(opcoes.substituirId, textoNormalizado, atual?.revisao ?? null);
    if (!salvo.ok) throw new Error(salvo.erro);
    return { kind: 'deck', id: opcoes.substituirId };
  }

  const snap = await loadWorkspace();
  const projetoId = opcoes.projetoId || snap.projetos[0]?.id || '';
  const res = await workspaceCommand({
    acao: 'criar-apresentacao',
    titulo: tituloFinal,
    projetoId,
    texto: textoNormalizado,
  });
  return { kind: 'deck', id: res.id ?? '' };
}

/**
 * Tenta importar um `.nuwell.zip` (ou `.zip` contendo `deck.ndjson`) diretamente no cliente.
 * Retorna `null` quando o `.zip` não é um pacote Nuwell (ex.: Beamer/Markdown compactado),
 * permitindo que o fluxo de importação de documentos siga normalmente.
 */
export async function importarPacoteNuwellNoCliente(
  arquivo: File,
  opcoes: { projetoId?: string; titulo?: string; substituirId?: string } = {},
): Promise<{ kind: 'deck'; id: string; assetsFalharam: string[] } | null> {
  const nome = arquivo.name.toLowerCase();
  const ehNuwellExplicito = nome.endsWith('.nuwell.zip');
  const { lerPacoteNuwellBytes, reescreverUrlsAssetsNDJSON } = await import('../projetos/pacoteNuwell.ts');
  const { lerProjeto, salvarAssetProjeto, salvarProjeto } = await import('../projetos/api.ts');
  const { tipoDoAsset } = await import('../deck/projetos.ts');
  const { loadWorkspace, workspaceCommand } = await import('./api.ts');

  const buf = await arquivo.arrayBuffer();
  const lido = lerPacoteNuwellBytes(new Uint8Array(buf));
  if (!lido.ok) {
    if (ehNuwellExplicito) throw new Error(lido.erro);
    return null;
  }

  const aberto = abrir(lido.ndjson);
  if (!aberto.ok) {
    throw new Error(`O deck.ndjson dentro do pacote é inválido: ${aberto.erro}`);
  }

  const tituloFinal =
    opcoes.titulo?.trim() ||
    lido.titulo.trim() ||
    arquivo.name.replace(/\.nuwell\.zip$/i, '').replace(/\.zip$/i, '') ||
    'Apresentação importada';
  aberto.deck.titulo = tituloFinal;
  const textoBase = paraNDJSON(aberto.deck);

  let destinoId = opcoes.substituirId || '';
  if (!destinoId) {
    const snap = await loadWorkspace();
    const projetoId = opcoes.projetoId || snap.projetos[0]?.id || '';
    const res = await workspaceCommand({
      acao: 'criar-apresentacao',
      titulo: tituloFinal,
      projetoId,
      texto: textoBase,
    });
    destinoId = res.id ?? '';
    if (!destinoId) throw new Error('Não foi possível criar a apresentação.');
  }

  // Os arquivos vão antes do deck: ao substituir, uma falha não deixa a apresentação antiga
  // trocada por outra com arquivos faltando.
  const enviados: typeof lido.assets = [];
  const assetsFalharam: string[] = [];
  for (const asset of lido.assets) {
    try {
      const mime = tipoDoAsset(asset.pasta, asset.arquivo) ?? 'application/octet-stream';
      const copia = new Uint8Array(asset.bytes.byteLength);
      copia.set(asset.bytes);
      await salvarAssetProjeto(destinoId, asset.pasta, asset.arquivo, new Blob([copia.buffer], { type: mime }));
      enviados.push(asset);
    } catch {
      assetsFalharam.push(`${asset.pasta}/${asset.arquivo}`);
    }
  }
  if (opcoes.substituirId && assetsFalharam.length) {
    throw new Error(
      `A apresentação não foi substituída: falhou o envio de ${assetsFalharam.length} arquivo(s) do pacote.`,
    );
  }

  const textoReescrito = reescreverUrlsAssetsNDJSON(textoBase, destinoId, enviados);
  if (opcoes.substituirId || textoReescrito !== textoBase) {
    const atual = await lerProjeto(destinoId);
    const salvo = await salvarProjeto(destinoId, textoReescrito, atual?.revisao ?? null);
    if (!salvo.ok) throw new Error(salvo.erro);
  }

  return { kind: 'deck', id: destinoId, assetsFalharam };
}
