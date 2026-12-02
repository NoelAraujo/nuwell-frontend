// Lista de imagens e modelos do projeto para o autocomplete e a árvore do painel Markdown.
// No servidor local a lista vem de `GET /api/projetos/:nome/assets`; no modo navegador,
// dos assets gravados no IndexedDB (bancoNavegador).

import { urlDoAsset } from '../deck/projetos.ts';
import { bancoNavegador } from '../projetos/bancoNavegador';
import { modoArmazenamento } from '../projetos/modoArmazenamento.svelte';
import type { AssetMidia } from './markdownComodidades';

interface RespostaAssets {
  imagens?: string[];
  modelos?: string[];
}

/** Assets do projeto, com URL de leitura pronta para miniatura. */
export async function listarAssetsProjeto(nome: string): Promise<AssetMidia[]> {
  if (!nome.trim()) return [];
  if (modoArmazenamento.ehNavegador) {
    const assets = await bancoNavegador.listarAssets(nome);
    return assets.map((asset) => ({ pasta: asset.pasta, arquivo: asset.arquivo, url: asset.url }));
  }
  const resposta = await fetch(`/api/projetos/${encodeURIComponent(nome)}/assets`, {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  });
  if (!resposta.ok) return [];
  const corpo = (await resposta.json()) as RespostaAssets;
  const imagem = (corpo.imagens ?? []).map((arquivo) => ({
    pasta: 'imagens' as const,
    arquivo,
    url: urlDoAsset(nome, 'imagens', arquivo),
  }));
  const modelo = (corpo.modelos ?? []).map((arquivo) => ({
    pasta: 'modelos' as const,
    arquivo,
    url: urlDoAsset(nome, 'modelos', arquivo),
  }));
  return [...imagem, ...modelo];
}
