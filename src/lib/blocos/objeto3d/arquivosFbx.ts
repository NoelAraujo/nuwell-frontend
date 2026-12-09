// O que veio na seleção de envio de um FBX: o modelo e as texturas, soltas ou dentro de um .zip.
// Funções puras (sem DOM nem three), testáveis em Node.
import { unzipSync } from 'fflate';

export interface ArquivoSelecionado {
  nome: string;
  bytes: Uint8Array;
}

export type PapelTextura =
  'base' | 'normal' | 'metalSuavidade' | 'metal' | 'rugosidade' | 'suavidade' | 'oclusao' | 'emissao';

export interface TexturaClassificada {
  arquivo: ArquivoSelecionado;
  papel: PapelTextura;
  /** Nome sem o sufixo do papel: `RobotHand_Albedo.png` → `robothand`. */
  conjunto: string;
}

const IMAGEM = /\.(png|jpe?g|webp|tga)$/i;
const IMAGEM_SEM_SUPORTE = /\.(tiff?|psd|exr|hdr|bmp|dds)$/i;
/** Teto do conteúdo descompactado: um zip pequeno não pode encher a memória da aba. */
const MAXIMO_DESCOMPACTADO = 512 * 1024 * 1024;

/** A ordem importa: `MetallicSmoothness` precisa ser testado antes de `Metallic` e `Smoothness`. */
const SUFIXOS: ReadonlyArray<[PapelTextura, RegExp]> = [
  ['metalSuavidade', /(metal(lic|ness)?[ _.-]?(smooth(ness)?|gloss(iness)?))$/],
  ['normal', /(normal(gl|map)?|nrm|nml|[ _.-]n)$/],
  ['base', /(albedo([ _.-]?transparency)?|base[ _.-]?colou?r|diffuse|colou?r|[ _.-](col|diff?|d|bc))$/],
  ['metal', /(metal(lic|ness)?|[ _.-]m)$/],
  ['rugosidade', /(rough(ness)?|[ _.-]r)$/],
  ['suavidade', /(smooth(ness)?|gloss(iness)?)$/],
  ['oclusao', /(ambient[ _.-]?occlusion|occlusion|[ _.-]ao)$/],
  ['emissao', /(emissi(ve|on)|[ _.-]e)$/],
];

export const nomeBase = (caminho: string) => caminho.split(/[\\/]/).pop()!.toLowerCase();

/** Abre os .zip e devolve os arquivos de dentro; os demais passam como vieram. */
export function expandirSelecao(selecao: readonly ArquivoSelecionado[]): ArquivoSelecionado[] {
  let total = 0;
  return selecao.flatMap((arquivo) => {
    if (!/\.zip$/i.test(arquivo.nome)) return [arquivo];
    const dentro = unzipSync(arquivo.bytes, {
      filter: (entrada) => {
        if (
          entrada.name.startsWith('__MACOSX/') ||
          !/\.(fbx|png|jpe?g|webp|tga|tiff?|psd|exr|hdr|bmp|dds)$/i.test(entrada.name)
        )
          return false;
        total += entrada.originalSize;
        if (total > MAXIMO_DESCOMPACTADO) throw new Error('O .zip é grande demais depois de descompactado.');
        return true;
      },
    });
    return Object.entries(dentro).map(([nome, bytes]) => ({ nome, bytes }));
  });
}

export function classificarTextura(arquivo: ArquivoSelecionado): TexturaClassificada | null {
  if (!IMAGEM.test(arquivo.nome)) return null;
  const semExtensao = nomeBase(arquivo.nome).replace(IMAGEM, '');
  for (const [papel, sufixo] of SUFIXOS) {
    const achado = sufixo.exec(semExtensao);
    if (achado) return { arquivo, papel, conjunto: semExtensao.slice(0, achado.index).replace(/[ _.-]+$/, '') };
  }
  return null;
}

/** Separa o modelo e as imagens da seleção já expandida. */
export function separarSelecao(arquivos: readonly ArquivoSelecionado[]) {
  const modelos = arquivos.filter((a) => /\.fbx$/i.test(a.nome));
  return {
    modelos,
    imagens: arquivos.filter((a) => IMAGEM.test(a.nome)),
    semSuporte: arquivos.filter((a) => IMAGEM_SEM_SUPORTE.test(a.nome)).map((a) => nomeBase(a.nome)),
  };
}

/**
 * Conjunto de texturas de um material, pelo nome. Com um conjunto só, ele vale para todos os
 * materiais; com vários, só quando o nome do material casa com o do conjunto.
 */
export function conjuntoDoMaterial(texturas: readonly TexturaClassificada[], material: string): TexturaClassificada[] {
  const conjuntos = [...new Set(texturas.map((t) => t.conjunto))];
  if (conjuntos.length <= 1) return [...texturas];
  const limpar = (v: string) =>
    v
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .replace(/^(mat|mi|m|t)(?=.{3})/, '');
  const alvo = limpar(material);
  const escolhido = conjuntos
    .filter((c) => alvo && limpar(c) && (alvo.includes(limpar(c)) || limpar(c).includes(alvo)))
    .sort((a, b) => b.length - a.length)[0];
  return escolhido === undefined ? [] : texturas.filter((t) => t.conjunto === escolhido);
}
