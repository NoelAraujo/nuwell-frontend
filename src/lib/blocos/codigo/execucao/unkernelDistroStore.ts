/**
 * Armazenamento local (IndexedDB) de imagens Linux ARM64 (.erofs) para o `unkernel`.
 * Permite baixar Alpine ou Debian em 1 clique via `/api/unkernel/distros/:arquivo`
 * (ou importar um arquivo `.erofs` do computador) e reutilizá-lo offline no navegador.
 */
import { execucaoCodigo } from '../../../state/execucaoCodigo.svelte';

const DB_NAME = 'nuwell:unkernel-distros';
const DB_VERSION = 1;
const STORE_NAME = 'imagens';
const CHAVE_ATIVA = 'ativo';
const TAMANHO_MINIMO_BYTES = 1024;

export type DistroOficialId = 'alpine' | 'debian';

export interface DistroOficialSpec {
  id: DistroOficialId;
  arquivo: 'alpine.erofs' | 'debian.erofs';
  titulo: string;
  tamanhoAproximado: string;
  descricaoPt: string;
  descricaoEn: string;
}

export const DISTROS_OFICIAIS: readonly DistroOficialSpec[] = [
  {
    id: 'alpine',
    arquivo: 'alpine.erofs',
    titulo: 'Alpine Linux ARM64',
    tamanhoAproximado: '~4 MB',
    descricaoPt: 'Download rápido — leve para shell e utilitários Linux.',
    descricaoEn: 'Fast download — lightweight Linux rootfs.',
  },
  {
    id: 'debian',
    arquivo: 'debian.erofs',
    titulo: 'Debian ARM64',
    tamanhoAproximado: '~57 MB',
    descricaoPt: 'Mais completo — maior compatibilidade com bibliotecas Linux.',
    descricaoEn: 'More complete — broader Linux library compatibility.',
  },
] as const;

export interface UnkernelDistroMeta {
  id: string;
  nome: string;
  tamanhoBytes: number;
  baixadoEm: number;
  origem: 'oficial' | 'arquivo';
}

export interface ProgressoDownloadDistro {
  carregado: number;
  total: number | null;
}

interface RegistroDistro extends UnkernelDistroMeta {
  dados: ArrayBuffer;
}

function abrirBanco(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB indisponível neste navegador.'));
  }
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Não foi possível abrir o cache de imagens do unkernel.'));
  });
}

async function lerRegistroAtivo(): Promise<RegistroDistro | null> {
  if (typeof indexedDB === 'undefined') return null;
  let db: IDBDatabase | null = null;
  try {
    db = await abrirBanco();
    return await new Promise<RegistroDistro | null>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(CHAVE_ATIVA);
      req.onsuccess = () => {
        const val = req.result as RegistroDistro | undefined;
        resolve(val && val.dados instanceof ArrayBuffer ? val : null);
      };
      req.onerror = () => reject(req.error ?? new Error('Falha ao ler imagem local do unkernel.'));
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

async function salvarRegistroAtivo(registro: RegistroDistro): Promise<void> {
  const db = await abrirBanco();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(registro, CHAVE_ATIVA);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Falha ao salvar imagem no navegador.'));
      tx.onabort = () => reject(tx.error ?? new Error('Gravação cancelada (espaço insuficiente no navegador?).'));
    });
  } finally {
    db.close();
  }
}

export async function obterDistroLocalMeta(): Promise<UnkernelDistroMeta | null> {
  const reg = await lerRegistroAtivo();
  if (!reg) return null;
  return {
    id: reg.id,
    nome: reg.nome,
    tamanhoBytes: reg.tamanhoBytes,
    baixadoEm: reg.baixadoEm,
    origem: reg.origem,
  };
}

export async function obterDistroLocalBytes(): Promise<{ meta: UnkernelDistroMeta; bytes: Uint8Array } | null> {
  const reg = await lerRegistroAtivo();
  if (!reg) return null;
  return {
    meta: {
      id: reg.id,
      nome: reg.nome,
      tamanhoBytes: reg.tamanhoBytes,
      baixadoEm: reg.baixadoEm,
      origem: reg.origem,
    },
    bytes: new Uint8Array(reg.dados),
  };
}

export async function baixarDistroOficial(
  id: DistroOficialId,
  onProgress?: (progresso: ProgressoDownloadDistro) => void,
  signal?: AbortSignal,
): Promise<UnkernelDistroMeta> {
  const spec = DISTROS_OFICIAIS.find((d) => d.id === id);
  if (!spec) throw new Error(`Distro desconhecida: ${id}`);

  const url = `/api/unkernel/distros/${spec.arquivo}`;
  const resposta = await fetch(url, { signal });
  if (!resposta.ok) {
    let detalhe = '';
    try {
      detalhe = (await resposta.text()).trim();
    } catch {
      /* ignore */
    }
    throw new Error(detalhe || `Erro HTTP ${resposta.status} ao baixar ${spec.arquivo}.`);
  }

  const contentLengthHeader = resposta.headers.get('content-length');
  const total = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : null;
  const totalValido = total !== null && Number.isFinite(total) && total > 0 ? total : null;

  let buffer: ArrayBuffer;
  if (resposta.body) {
    const reader = resposta.body.getReader();
    const pedacos: Uint8Array[] = [];
    let carregado = 0;
    onProgress?.({ carregado: 0, total: totalValido });
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        pedacos.push(value);
        carregado += value.byteLength;
        onProgress?.({ carregado, total: totalValido });
      }
    }
    const combinado = new Uint8Array(carregado);
    let offset = 0;
    for (const pedaco of pedacos) {
      combinado.set(pedaco, offset);
      offset += pedaco.byteLength;
    }
    buffer = combinado.buffer;
  } else {
    buffer = await resposta.arrayBuffer();
    onProgress?.({ carregado: buffer.byteLength, total: buffer.byteLength });
  }

  if (buffer.byteLength < TAMANHO_MINIMO_BYTES) {
    throw new Error(`Arquivo ${spec.arquivo} recebido está vazio ou incompleto.`);
  }

  const meta: UnkernelDistroMeta = {
    id: spec.id,
    nome: spec.arquivo,
    tamanhoBytes: buffer.byteLength,
    baixadoEm: Date.now(),
    origem: 'oficial',
  };
  await salvarRegistroAtivo({ ...meta, dados: buffer });
  execucaoCodigo.setUnkernelDistroUrl(`idb://${spec.arquivo}`);
  return meta;
}

export async function salvarDistroDeArquivo(arquivo: File): Promise<UnkernelDistroMeta> {
  if (!arquivo || arquivo.size < TAMANHO_MINIMO_BYTES) {
    throw new Error('Selecione um arquivo de imagem Linux válido (.erofs ou .ext4).');
  }
  const nome = arquivo.name.trim() || 'custom.erofs';
  const buffer = await arquivo.arrayBuffer();
  const meta: UnkernelDistroMeta = {
    id: 'arquivo',
    nome,
    tamanhoBytes: buffer.byteLength,
    baixadoEm: Date.now(),
    origem: 'arquivo',
  };
  await salvarRegistroAtivo({ ...meta, dados: buffer });
  execucaoCodigo.setUnkernelDistroUrl(`idb://${nome}`);
  return meta;
}

export async function removerDistroLocal(): Promise<void> {
  if (typeof indexedDB !== 'undefined') {
    let db: IDBDatabase | null = null;
    try {
      db = await abrirBanco();
      await new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(CHAVE_ATIVA);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Falha ao remover imagem do cache.'));
      });
    } finally {
      db?.close();
    }
  }
  if (execucaoCodigo.unkernelDistroUrl.startsWith('idb://')) {
    execucaoCodigo.setUnkernelDistroUrl('');
  }
}

export function formatarBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1).replace('.', ',')} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 100 ? 0 : 1).replace('.', ',')} MB`;
}
