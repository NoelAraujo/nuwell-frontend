/// <reference lib="webworker" />
/**
 * Worker da importação: recebe `File`s (ou bytes) e devolve o pacote preparado.
 *
 * A conversão de PPTX/ODP/IPYNB/ZIP e a descompactação com limite real rodam
 * aqui, fora da thread principal. O `clienteNavegador` só grava no IndexedDB
 * depois que este worker termina; cancelar = `terminate()`.
 */

import {
  prepararImportacaoNavegadorCore,
  type EntradaImportacao,
  type ImportacaoPreparada,
  type ProgressoImportacaoNavegador,
} from './nucleoImportacao.ts';
import { ErroZipSeguro } from './zipSeguro.ts';

declare const self: DedicatedWorkerGlobalScope;

export interface PedidoImportacaoWorker {
  entradas: Array<EntradaImportacao | File>;
  principal?: string;
  referenciarAssets?: boolean;
}

export interface ErroImportacaoSerializado {
  nome: string;
  mensagem: string;
  codigo?: string;
}

export type RespostaImportacaoWorker =
  | { tipo: 'progresso'; progresso: ProgressoImportacaoNavegador }
  | { tipo: 'resultado'; preparada: ImportacaoPreparada }
  | { tipo: 'erro'; erro: ErroImportacaoSerializado };

function serializarErro(erro: unknown): ErroImportacaoSerializado {
  if (erro instanceof ErroZipSeguro) {
    return { nome: erro.name, mensagem: erro.message, codigo: erro.codigo };
  }
  if (erro instanceof DOMException) {
    return { nome: erro.name, mensagem: erro.message };
  }
  if (erro instanceof Error) {
    return { nome: erro.name, mensagem: erro.message };
  }
  return { nome: 'Error', mensagem: String(erro) };
}

function buffersTransferiveis(preparada: ImportacaoPreparada): ArrayBuffer[] {
  const vistos = new Set<ArrayBuffer>();
  for (const bytes of preparada.arquivos.values()) {
    if (bytes.buffer instanceof ArrayBuffer) vistos.add(bytes.buffer);
  }
  for (const asset of preparada.assets) {
    if (asset.bytes.buffer instanceof ArrayBuffer) vistos.add(asset.bytes.buffer);
  }
  return [...vistos];
}

self.onmessage = (evento: MessageEvent<PedidoImportacaoWorker>) => {
  void (async () => {
    const pedido = evento.data;
    try {
      const preparada = await prepararImportacaoNavegadorCore(pedido.entradas, {
        ...(pedido.principal && { principal: pedido.principal }),
        ...(pedido.referenciarAssets && { referenciarAssets: true }),
        onprogresso: (progresso) => {
          const resposta: RespostaImportacaoWorker = { tipo: 'progresso', progresso };
          self.postMessage(resposta);
        },
      });
      const resposta: RespostaImportacaoWorker = { tipo: 'resultado', preparada };
      self.postMessage(resposta, buffersTransferiveis(preparada));
    } catch (erro) {
      const resposta: RespostaImportacaoWorker = { tipo: 'erro', erro: serializarErro(erro) };
      self.postMessage(resposta);
    }
  })();
};
