// Conversa com o backend: criar e entrar por HTTP, o resto por Socket.IO em `/colab-socket`.
import { io, type Socket } from 'socket.io-client';
import { configuracaoBackend } from '../backend/configuracao';
import type { Imagem } from './midia';

export interface Credencial {
  salaId: string;
  chave: string;
  pessoaId: string;
  grupoId: string;
}

export interface Pessoa {
  id: string;
  apelido: string;
  desde: number;
  online: boolean;
}

export interface InfoDaSala {
  nome: string;
  codigo: string;
  vagas: number;
  imagens: boolean;
  grupoId: string;
  donoId: string;
  criadaEm: number;
  fimEm: number;
  encerradaEm: number;
  fechada: boolean;
  pausada: boolean;
  assumirAPartirDe: number;
  apagaEm: number;
  agora: number;
  pessoas: Pessoa[];
}

export class ErroDaSala extends Error {
  constructor(
    mensagem: string,
    readonly codigo: string,
  ) {
    super(mensagem);
  }
}

const base = () => configuracaoBackend().url;

async function pedir<T>(caminho: string, corpo: unknown): Promise<T> {
  const resposta = await fetch(`${base()}/api/colab${caminho}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const lido = (await resposta.json().catch(() => null)) as {
    data?: T;
    error?: { code?: string; message?: string };
  } | null;
  if (!resposta.ok || !lido?.data)
    throw new ErroDaSala(
      lido?.error?.message ?? 'A edição em grupo não está disponível.',
      lido?.error?.code ?? 'E_REDE',
    );
  return lido.data;
}

export const paraBase64 = (bytes: Uint8Array): string => {
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
};

export const criarSala = (dados: {
  nome: string;
  vagas: number;
  imagens: boolean;
  apelido: string;
  grupoId?: string;
  estado: Uint8Array;
}) => pedir<Credencial & { codigo: string }>('/salas', { ...dados, estado: paraBase64(dados.estado) });

export const entrarPorCodigo = (dados: { codigo: string; apelido: string; chave?: string; grupoId?: string }) =>
  pedir<Credencial & { nome?: string }>('/entrar', dados);

export function abrirCanal({ salaId, chave }: Credencial): Socket {
  return io(base() || window.location.origin, {
    path: '/colab-socket',
    auth: { salaId, chave },
    transports: ['websocket'],
    forceNew: true,
  });
}

const urlDaImagem = (credencial: Credencial, hash: string) =>
  `${base()}/api/colab/salas/${credencial.salaId}/imagens/${hash}`;

export async function enviarImagem(credencial: Credencial, hash: string, imagem: Imagem): Promise<void> {
  const resposta = await fetch(urlDaImagem(credencial, hash), {
    method: 'PUT',
    headers: {
      'content-type': 'application/octet-stream',
      'x-colab-chave': credencial.chave,
      'x-colab-tipo': imagem.tipo,
    },
    body: imagem.bytes.slice().buffer,
  });
  if (!resposta.ok) throw new ErroDaSala('A imagem não pôde ser enviada.', String(resposta.status));
}

export async function baixarImagem(credencial: Credencial, hash: string): Promise<Imagem | null> {
  const resposta = await fetch(urlDaImagem(credencial, hash), { headers: { 'x-colab-chave': credencial.chave } });
  if (!resposta.ok) return null;
  return {
    tipo: resposta.headers.get('x-colab-tipo') ?? 'image/png',
    bytes: new Uint8Array(await resposta.arrayBuffer()),
  };
}


const urlDoVideo = (credencial: Credencial, arquivo: string) =>
  `${base()}/api/colab/salas/${credencial.salaId}/videos/${encodeURIComponent(arquivo)}`;

export async function enviarVideo(
  credencial: Credencial, arquivo: string, blob: Blob, signal: AbortSignal,
): Promise<void> {
  const resposta = await fetch(urlDoVideo(credencial, arquivo), {
    method: 'PUT',
    headers: { 'content-type': 'application/octet-stream', 'x-colab-chave': credencial.chave },
    body: blob,
    signal,
  });
  if (!resposta.ok) {
    const corpo = await resposta.json().catch(() => null);
    throw new ErroDaSala(corpo?.error?.message ?? 'O vídeo não pôde ser compartilhado.', String(resposta.status));
  }
}

export async function baixarVideo(
  credencial: Credencial, arquivo: string, signal: AbortSignal,
): Promise<Blob | null> {
  const resposta = await fetch(urlDoVideo(credencial, arquivo), {
    headers: { 'x-colab-chave': credencial.chave },
    signal,
  });
  if (!resposta.ok) return null;
  const tipo = arquivo.endsWith('.mp4') ? 'video/mp4' : 'video/webm';
  if (resposta.headers.get('content-type') !== tipo) return null;
  return resposta.blob();
}
