import { arquivoParaBase64, type PreviaImportacao, type PedidoImportacao } from '../importacao/pacote';
import { autossave } from '../projetos/autossave.svelte';
import { abrir, paraNDJSON } from '../deck/ndjson';
import { slugDoTitulo } from '../deck/projetos';
import { lerRespostaJson, loadWorkspace, workspaceCommand } from './api';
import type { WorkspacePresentation } from './types';

/** Estágios emitidos por `onprogress`, na ordem do fluxo. */
export type EstagioImportacao = 'prepare' | 'commit' | 'adopt';

export interface ImportWorkspaceOptions {
  files: File[];
  principal?: string;
  projetoId: string;
  pastaId?: string;
  titulo?: string;
  substituirId?: string;
  preservarOrigem?: boolean;
  onprogress?: (stage: EstagioImportacao) => void;
  onpreview?: (texto: string) => void;
  signal?: AbortSignal;
}

function abortIfCancelled(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Importação cancelada.', 'AbortError');
}

/** Prepara, disponibiliza a prévia compilada, grava e adota no espaço de trabalho. */
export async function importWorkspaceBeamer(options: ImportWorkspaceOptions): Promise<{ id: string; texto: string }> {
  const { files, signal } = options;
  let token: string | undefined;
  let committed = false;
  const cancelToken = () => {
    if (token && !committed) {
      void fetch(`/api/importar/beamer/${encodeURIComponent(token)}`, { method: 'DELETE' }).catch(() => {});
    }
  };
  signal?.addEventListener('abort', cancelToken, { once: true });

  try {
    abortIfCancelled(signal);
    options.onprogress?.('prepare');
    const request: PedidoImportacao = {
      arquivos: await Promise.all(
        files.map(async (file) => ({
          nome: file.webkitRelativePath || file.name,
          base64: await arquivoParaBase64(file),
        })),
      ),
      ...(options.principal?.trim() && { principal: options.principal.trim() }),
    };

    abortIfCancelled(signal);
    const prepared = await lerRespostaJson<PreviaImportacao>(
      await fetch('/api/importar/beamer', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
        signal,
      }),
      'Falha na importação',
    );
    token = prepared.token;
    abortIfCancelled(signal);

    if (!prepared.texto) throw new Error('A conversão não retornou o conteúdo da prévia.');
    const parsed = abrir(prepared.texto);
    if (!parsed.ok) throw new Error(`A prévia não pôde ser aberta: ${parsed.erro}`);

    const previewDeck = structuredClone(parsed.deck);
    const assetPrefix = `/api/projetos/${encodeURIComponent(prepared.nome)}/imagens/`;
    for (const slide of previewDeck.slides) {
      if (slide.fundo?.tipo === 'imagem' && slide.fundo.imagem?.startsWith(assetPrefix)) {
        slide.fundo.imagem = '';
      }
      for (const block of slide.blocks) {
        if (block.type === 'figura' && block.data.imagem.startsWith(assetPrefix)) {
          block.data.imagem = '';
        }
      }
    }
    options.onpreview?.(paraNDJSON(previewDeck));

    options.onprogress?.('commit');
    let replaceTarget: WorkspacePresentation | undefined;
    if (options.substituirId) {
      const ws = await loadWorkspace();
      replaceTarget = ws.apresentacoes.find((item) => item.id === options.substituirId);
      if (!replaceTarget) throw new Error('A apresentação escolhida para substituição não existe mais.');
      if (autossave.nome === replaceTarget.id && !(await autossave.flush())) {
        throw new Error('Não foi possível salvar as alterações atuais antes de substituir os slides.');
      }
    }

    abortIfCancelled(signal);
    const basePayload = replaceTarget
      ? { substituir: replaceTarget.id }
      : options.titulo?.trim()
        ? { nomeDestino: slugDoTitulo(options.titulo.trim()) }
        : {};
    const payload = options.preservarOrigem
      ? { ...basePayload, preservarOrigem: true }
      : Object.keys(basePayload).length > 0
        ? basePayload
        : undefined;

    const result = await lerRespostaJson<{ nome: string; texto: string; revisao: string }>(
      await fetch(`/api/importar/beamer/${encodeURIComponent(token)}`, {
        method: 'POST',
        ...(payload && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }),
        signal,
      }),
      'Falha na importação',
    );
    committed = true;

    options.onprogress?.('adopt');
    const id = replaceTarget?.id ?? result.nome;
    await workspaceCommand({
      acao: 'adotar-apresentacao',
      id,
      projetoId: options.projetoId,
      ...(options.pastaId && { pastaId: options.pastaId }),
    });
    return { id, texto: result.texto };
  } catch (error) {
    cancelToken();
    throw error;
  } finally {
    signal?.removeEventListener('abort', cancelToken);
  }
}
