import { nomeValido, urlDaImagem } from '../../deck/projetos.ts';
import { PADRAO_IMAGEM_COMPARACAO, LIMITES_COMPARACAO, type DadosComparacao } from './modelo.ts';
/** Renderização recebe o contexto explicitamente, inclusive nas prévias de outro projeto. */
export function urlImagemComparacao(referencia: string, projeto: string): string {
  if (!referencia) return '';
  if (referencia.length > LIMITES_COMPARACAO.imagem || !new RegExp(PADRAO_IMAGEM_COMPARACAO).test(referencia))
    throw new Error('Referência de imagem inválida.');
  if (referencia.startsWith('/api/projetos/')) return referencia;
  if (!nomeValido(projeto)) throw new Error('Projeto inválido.');
  return urlDaImagem(projeto, referencia.slice('imagens/'.length));
}
export function imagensDaComparacao(dados: DadosComparacao): string[] {
  return [...new Set([dados.inicial.imagem, dados.revelada.imagem].filter(Boolean))];
}
