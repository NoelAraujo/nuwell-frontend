// Agrupamento de slides por seção/subseção para a sidebar "Overleaf-lite" do painel Markdown.
// Puro: entra a lista de slides do deck, sai a estrutura de pastas exibida.

import type { Slide } from '../types';
import type { ArquivoOrigemResumo } from '../importacao/vinculoFonte';
import type { AssetMidia } from './markdownComodidades';

/** Slide exibido como folha dentro de uma seção. */
export interface SlideResumo {
  /** Índice global no deck. */
  indice: number;
  numero: string;
  titulo: string;
}

/** Subseção exibida como subpasta. */
export interface SubsecaoResumo {
  nome: string;
  slides: SlideResumo[];
}

/** Seção exibida como pasta de primeiro nível. */
export interface SecaoResumo {
  nome: string;
  /** Todos os slides da seção, na ordem do deck (para o modo foco). */
  slides: SlideResumo[];
  subsecoes: SubsecaoResumo[];
}

/** Título legível de um slide: bloco de título, categoria ou número. */
export function tituloDoSlide(slide: Slide, indice: number): string {
  const blocoTitulo = slide.blocks.find((bloco) => bloco.type === 'titulo');
  const texto = blocoTitulo && blocoTitulo.type === 'titulo' ? blocoTitulo.data.titulo?.trim() : '';
  return texto || slide.category?.trim() || `Slide ${indice + 1}`;
}

/** Agrupa os slides por `secao` e, dentro dela, por `subsecao`. */
export function agruparSlidesPorSecao(slides: readonly Slide[]): SecaoResumo[] {
  const secoes = new Map<string, SecaoResumo>();
  slides.forEach((slide, indice) => {
    const nome = slide.secao?.trim() ?? '';
    let secao = secoes.get(nome);
    if (!secao) {
      secao = { nome, slides: [], subsecoes: [] };
      secoes.set(nome, secao);
    }
    const resumo: SlideResumo = { indice, numero: slide.number, titulo: tituloDoSlide(slide, indice) };
    secao.slides.push(resumo);
    const subsecaoNome = slide.subsecao?.trim() ?? '';
    if (!subsecaoNome) return;
    let subsecao = secao.subsecoes.find((item) => item.nome === subsecaoNome);
    if (!subsecao) {
      subsecao = { nome: subsecaoNome, slides: [] };
      secao.subsecoes.push(subsecao);
    }
    subsecao.slides.push(resumo);
  });
  return [...secoes.values()];
}

/** Rótulo da seção vazia (slides sem `secao:`). */
export function rotuloSecao(nome: string, pt: boolean): string {
  if (nome) return nome;
  return pt ? 'Sem seção' : 'No section';
}

/** Converte os assets listados no formato de árvore de arquivos do projeto. */
export function assetsComoArquivos(assets: readonly AssetMidia[]): ArquivoOrigemResumo[] {
  return assets.map((asset) => ({
    caminho: `${asset.pasta}/${asset.arquivo}`,
    editavel: false,
    tamanho: 0,
    principal: false,
  }));
}

/** Caminho relativo de um asset no deck. */
export function caminhoDoAsset(asset: Pick<AssetMidia, 'pasta' | 'arquivo'>): string {
  return `${asset.pasta}/${asset.arquivo}`;
}

/** Bloco de inserção de um asset no cursor. */
export function snippetDoAsset(asset: Pick<AssetMidia, 'pasta' | 'arquivo'>, alt = ''): string {
  const caminho = caminhoDoAsset(asset);
  if (asset.pasta === 'imagens') return `![${alt}](${caminho})`;
  return caminho;
}
