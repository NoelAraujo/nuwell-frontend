// O CLIENTE da API de projetos (F1). Só `fetch` + as URLs do `deck/projetos.ts`:
// NENHUMA regra de nome mora aqui — se morasse, o navegador e o servidor poderiam
// divergir sobre o que é um projeto válido, e é justamente aí que se escapa da pasta.

import { diagnostico } from '../diagnostico/diagnostico.svelte';
import { urlDoAsset, type PastaAsset, urlDaImagem, urlDeImagemPorEndereco, urlDoProjeto, urlDosProjetos, type ProjetoNoDisco, type ResumoDeProjeto } from '../deck/projetos.ts';
import { bancoNavegador } from './bancoNavegador';
import { modoArmazenamento } from './modoArmazenamento.svelte';
import { debugSync } from '../debugSync';

export type ResultadoDoSalvamento =
  | { ok: true; revisao: string }
  | { ok: false; conflito: boolean; erro: string; revisao: string | null };

export interface ListaDeProjetosComConfig {
  projetos: ResumoDeProjeto[];
  pasta: string;
  pastaPadrao: string;
  customizada: boolean;
}

export async function listarProjetos(): Promise<ResumoDeProjeto[]> {
  if (modoArmazenamento.ehNavegador) return bancoNavegador.listarProjetos();
  const resposta = await fetch(urlDosProjetos());
  if (!resposta.ok) throw new Error(`A lista de projetos falhou (${resposta.status}).`);
  const corpo = await resposta.json() as { projetos?: ResumoDeProjeto[] };
  return corpo.projetos ?? [];
}

export async function listarProjetosComConfig(): Promise<ListaDeProjetosComConfig> {
  if (modoArmazenamento.ehNavegador) return bancoNavegador.listarProjetosComConfig();
  const resposta = await fetch(urlDosProjetos());
  if (!resposta.ok) throw new Error(`A lista de projetos falhou (${resposta.status}).`);
  const corpo = await resposta.json() as Partial<ListaDeProjetosComConfig>;
  return {
    projetos: corpo.projetos ?? [],
    pasta: corpo.pasta ?? 'projetos/',
    pastaPadrao: corpo.pastaPadrao ?? 'projetos/',
    customizada: Boolean(corpo.customizada),
  };
}

/** O deck do projeto, ou `null` quando não existe (404). Outro erro sobe. */
export async function lerProjeto(nome: string, opcoes?: { paraEditor?: boolean }): Promise<ProjetoNoDisco | null> {
  const origem = modoArmazenamento.ehNavegador ? 'indexeddb' : 'api-local';
  debugSync('project:read-start', { nome, origem, paraEditor: Boolean(opcoes?.paraEditor) });
  if (modoArmazenamento.ehNavegador) {
    const projeto = opcoes?.paraEditor
      ? await bancoNavegador.lerProjetoParaEditor(nome)
      : await bancoNavegador.lerProjeto(nome);
    debugSync('project:read-done', {
      nome,
      origem,
      encontrado: Boolean(projeto),
      revisao: projeto?.revisao ?? null,
      bytes: projeto?.texto.length ?? 0,
    });
    return projeto;
  }
  const resposta = await fetch(urlDoProjeto(nome));
  if (resposta.status === 404) {
    debugSync('project:read-done', { nome, origem, status: 404, encontrado: false });
    return null;
  }
  if (!resposta.ok) throw new Error(`Ler "${nome}" falhou (${resposta.status}).`);
  const projeto = await resposta.json() as ProjetoNoDisco;
  debugSync('project:read-done', {
    nome,
    origem,
    status: resposta.status,
    encontrado: true,
    revisao: projeto.revisao,
    bytes: projeto.texto.length,
  });
  return projeto;
}

/** Quanto esperar o PUT do deck. Sem prazo, um servidor mudo prende o autosave e o `flush` para sempre. */
const PRAZO_DO_PUT_MS = 15000;

/** Grava o deck. `revisao` é a que foi lida; o servidor recusa com 409 se mudou. */
/** Abaixo disso o PUT usa `keepalive` (limite do navegador: 64 KiB por requisição em voo). */
const LIMITE_KEEPALIVE = 60_000;

export async function salvarProjeto(nome: string, texto: string, revisao: string | null): Promise<ResultadoDoSalvamento> {
  const origem = modoArmazenamento.ehNavegador ? 'indexeddb' : 'api-local';
  debugSync('project:write-start', { nome, origem, revisaoBase: revisao, bytes: texto.length });
  if (modoArmazenamento.ehNavegador) {
    const inicio = performance.now();
    try {
      const res = await bancoNavegador.salvarProjeto(nome, texto, revisao);
      void modoArmazenamento.atualizarCota();
      const ms = Math.round(performance.now() - inicio);
      debugSync('project:write-done', {
        nome,
        origem,
        ok: res.ok,
        revisao: res.revisao,
        conflito: res.ok ? false : res.conflito,
        ms,
      });
      if (!res.ok) diagnostico.registrar('error', 'armazenamento', `Falha ao gravar projeto (IndexedDB): ${res.erro}`, { bytes: texto.length, ms });
      else if (ms > 500) diagnostico.registrar('warn', 'armazenamento', `Gravação lenta (IndexedDB): ${ms} ms`, { bytes: texto.length, ms });
      return res;
    } catch (erro) {
      diagnostico.registrar('error', 'armazenamento', `Exceção ao gravar projeto (IndexedDB): ${erro instanceof Error ? `${erro.name}: ${erro.message}` : String(erro)}`, { bytes: texto.length });
      throw erro;
    }
  }
  const corpoDaRequisicao = JSON.stringify({ texto, revisao });
  const resposta = await fetch(urlDoProjeto(nome), {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: corpoDaRequisicao,
    // `keepalive` deixa a gravação terminar mesmo se a página for fechada ou recarregada; o navegador
    // recusa corpos acima de ~64 KiB, então só vale para decks pequenos.
    keepalive: corpoDaRequisicao.length < LIMITE_KEEPALIVE,
    signal: AbortSignal.timeout(PRAZO_DO_PUT_MS),
  });
  const corpo = await resposta.json().catch(() => ({})) as { revisao?: string; erro?: string };
  if (resposta.ok && typeof corpo.revisao === 'string') {
    debugSync('project:write-done', { nome, origem, status: resposta.status, ok: true, revisao: corpo.revisao });
    return { ok: true, revisao: corpo.revisao };
  }
  debugSync('project:write-done', {
    nome,
    origem,
    status: resposta.status,
    ok: false,
    conflito: resposta.status === 409,
    revisao: corpo.revisao ?? null,
    error: corpo.erro ?? `O servidor respondeu ${resposta.status}.`,
  });
  return {
    ok: false,
    conflito: resposta.status === 409,
    erro: corpo.erro ?? `O servidor respondeu ${resposta.status}.`,
    revisao: corpo.revisao ?? null,
  };
}

/** Grava um asset binário no projeto e devolve a referência persistente do deck. */
export async function salvarImagemProjeto(nomeProjeto: string, arquivo: string, blob: Blob, signal?: AbortSignal): Promise<string> {
  if (modoArmazenamento.ehNavegador) {
    if (signal?.aborted) throw new DOMException('Envio cancelado.', 'AbortError');
    return bancoNavegador.salvarAsset(nomeProjeto, 'imagens', arquivo, blob);
  }
  const destino = urlDaImagem(nomeProjeto, arquivo);
  const resposta = await fetch(destino, {
    method: 'PUT',
    headers: { 'content-type': blob.type || 'image/png' },
    body: blob,
    signal,
  });
  const corpo = await resposta.json().catch(() => ({})) as { erro?: string };
  if (!resposta.ok) throw new Error(corpo.erro ?? `O upload da imagem falhou (${resposta.status}).`);
  return destino;
}

/** Pede ao servidor que baixe uma imagem (estática ou GIF) de um endereço para dentro do projeto. */
export async function baixarImagemProjeto(nomeProjeto: string, endereco: string, base: string): Promise<{ url: string; arquivo: string }> {
  if (modoArmazenamento.ehNavegador) {
    return { url: endereco, arquivo: base };
  }
  const resposta = await fetch(urlDeImagemPorEndereco(nomeProjeto), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: endereco, base }),
  });
  const corpo = await resposta.json().catch(() => ({})) as { arquivo?: string; erro?: string };
  if (!resposta.ok || typeof corpo.arquivo !== 'string') throw new Error(corpo.erro ?? `Não foi possível baixar a imagem (${resposta.status}).`);
  return { url: urlDaImagem(nomeProjeto, corpo.arquivo), arquivo: corpo.arquivo };
}

export async function excluirProjeto(nome: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  if (modoArmazenamento.ehNavegador) {
    const res = await bancoNavegador.excluirProjeto(nome);
    void modoArmazenamento.atualizarCota();
    return res;
  }
  const resposta = await fetch(urlDoProjeto(nome), { method: 'DELETE' });
  const corpo = await resposta.json().catch(() => ({})) as { erro?: string };
  if (resposta.ok) return { ok: true };
  return { ok: false, erro: corpo.erro ?? `Falha ao excluir "${nome}" (${resposta.status}).` };
}

export async function renomearProjeto(nome: string, novoNome: string): Promise<{ ok: true; nome: string; revisao: string; texto: string } | { ok: false; erro: string }> {
  if (modoArmazenamento.ehNavegador) return bancoNavegador.renomearProjeto(nome, novoNome);
  const resposta = await fetch(`${urlDoProjeto(nome)}/renomear`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: novoNome }),
  });
  const corpo = await resposta.json().catch(() => ({})) as { nome?: string; revisao?: string; texto?: string; erro?: string };
  if (resposta.ok && typeof corpo.nome === 'string' && typeof corpo.revisao === 'string' && typeof corpo.texto === 'string') {
    return { ok: true, nome: corpo.nome, revisao: corpo.revisao, texto: corpo.texto };
  }
  return { ok: false, erro: corpo.erro ?? `Falha ao renomear "${nome}" (${resposta.status}).` };
}

export async function alterarPastaServidor(pasta: string | null): Promise<{ ok: true; pasta: string; pastaPadrao: string; customizada: boolean } | { ok: false; erro: string }> {
  if (modoArmazenamento.ehNavegador) {
    return { ok: false, erro: 'A pasta no disco requer o servidor local.' };
  }
  const resposta = await fetch('/api/projetos-config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pasta }),
  });
  const corpo = await resposta.json().catch(() => ({})) as { pasta?: string; pastaPadrao?: string; customizada?: boolean; erro?: string };
  if (resposta.ok && typeof corpo.pasta === 'string') {
    return { ok: true, pasta: corpo.pasta, pastaPadrao: corpo.pastaPadrao ?? corpo.pasta, customizada: Boolean(corpo.customizada) };
  }
  return { ok: false, erro: corpo.erro ?? `Falha ao configurar pasta (${resposta.status}).` };
}

/** Envio binário em fluxo pelo navegador, progresso real e cancelamento. */
export function salvarAssetProjeto(projeto: string, pasta: PastaAsset, arquivo: string, blob: Blob, signal?: AbortSignal, progresso?: (fracao: number) => void): Promise<string> {
  if (modoArmazenamento.ehNavegador) {
    if (signal?.aborted) return Promise.reject(new DOMException('Envio cancelado.', 'AbortError'));
    return bancoNavegador.salvarAsset(projeto, pasta, arquivo, blob, progresso);
  }
  const destino = urlDoAsset(projeto, pasta, arquivo);
  return new Promise((resolve, reject) => {
    const req = new XMLHttpRequest();
    const abortar = () => req.abort();
    if (signal?.aborted) { reject(signal.reason); return; }
    req.open('PUT', destino);
    req.setRequestHeader('content-type', pasta === 'modelos' ? 'model/gltf-binary' : (blob.type || 'image/png'));
    req.upload.onprogress = e => { if (e.lengthComputable) progresso?.(e.loaded / e.total); };
    const fim = () => signal?.removeEventListener('abort', abortar);
    req.onload = () => { fim(); if (req.status >= 200 && req.status < 300) resolve(destino); else { let erro = ''; try { erro = JSON.parse(req.responseText).erro; } catch {} reject(new Error(erro || `Falha no upload (${req.status}). Tente novamente.`)); } };
    req.onerror = () => { fim(); reject(new Error('Falha de rede ao enviar o arquivo. Tente novamente.')); };
    req.onabort = () => { fim(); reject(new DOMException('Envio cancelado.', 'AbortError')); };
    signal?.addEventListener('abort', abortar, { once: true }); req.send(blob);
  });
}
