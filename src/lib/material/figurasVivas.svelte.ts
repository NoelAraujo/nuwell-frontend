import { nomeArquivoImagemColada } from '../components/markdownComodidades';
import { salvarImagemProjeto } from '../projetos/api';
import { autossave } from '../projetos/autossave.svelte';
import { slugDoTitulo } from '../deck/projetos';
import { pastaLocal } from '../projetos/pastaLocal.svelte';
import { editor } from '../state/editor.svelte';
import { idioma } from '../state/idioma.svelte';
import type { Slide } from '../types';
import { blocosDoSlideEmOrdem, comentariosDoBloco, comentariosLivresDoSlide } from './blocosParaEstudo';
import { escreverFigura, lerFigura, linhasDeFigura, nomeLivre, type FiguraMaterial } from './figuras';

const semCodigo = (texto: string) =>
  texto.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[ \t]*$|$(?![\s\S]))/gm, '');

/** Figuras com nome, na ordem em que o aluno lê. */
function figurasDoMaterial(slides: readonly Slide[]): Array<FiguraMaterial & { numero: number }> {
  const saida: Array<FiguraMaterial & { numero: number }> = [];
  const vistos = new Set<string>();
  for (const slide of slides) {
    if (!slide.material?.some((c) => c.texto.includes('!['))) continue;
    const notas = [
      ...blocosDoSlideEmOrdem(slide).flatMap((b) => comentariosDoBloco(slide, b.id)),
      ...comentariosLivresDoSlide(slide),
    ];
    for (const nota of notas)
      for (const [linha] of semCodigo(nota.texto).matchAll(linhasDeFigura())) {
        const figura = lerFigura(linha);
        if (!figura?.nome || vistos.has(figura.nome)) continue;
        vistos.add(figura.nome);
        saida.push({ ...figura, numero: saida.length + 1 });
      }
  }
  return saida;
}

const lista = $derived(figurasDoMaterial(editor.slides));
const porNome = $derived(new Map(lista.map((f) => [f.nome, f])));
export const figuras = {
  get lista() {
    return lista;
  },
  numero: (nome: string): number | undefined => porNome.get(nome)?.numero,
};
export const projetoAtual = () => autossave.nome || slugDoTitulo(editor.title);

export const TIPOS_DE_IMAGEM = 'image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml';
export const imagemDe = (dados: DataTransfer | null): File | undefined =>
  Array.from(dados?.files ?? []).find((f) => TIPOS_DE_IMAGEM.split(',').includes(f.type));

/** Guarda a imagem no projeto. O texto leva só `imagens/<arquivo>`, que vale em qualquer modo. */
export async function guardarImagem(arquivo: File): Promise<string | null> {
  try {
    const projeto = projetoAtual();
    const nome = nomeArquivoImagemColada(arquivo.type, arquivo.name);
    await salvarImagemProjeto(projeto, nome, arquivo);
    await pastaLocal.espelharImagem(projeto, nome, arquivo);
    return `imagens/${nome}`;
  } catch (erro) {
    const motivo = erro instanceof Error ? erro.message : String(erro);
    editor.announcement =
      idioma.atual === 'pt-BR' ? `A imagem não foi enviada: ${motivo}` : `The image was not uploaded: ${motivo}`;
    return null;
  }
}
/** A linha da figura nova, já com um nome que ninguém usa. */
export async function novaFigura(arquivo: File): Promise<string | null> {
  const src = await guardarImagem(arquivo);
  // `1700843914569.png` e `image.png` não dizem nada: melhor `figura`.
  const semExtensao = arquivo.name.replace(/\.\w+$/, '');
  const base = /^(image|imagem|img|captura|screenshot|whatsapp image)?[\d\s_.-]*$/i.test(semExtensao)
    ? 'figura'
    : semExtensao;
  return src && escreverFigura({ legenda: '', src, nome: nomeLivre(base, new Set(lista.map((f) => f.nome))) });
}
