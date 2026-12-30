import { luminanciaHex, razaoContraste } from '../figura/contraste.ts';
import { coresVisiveis, vooComTexto, type DadosDinamico } from './modelo.ts';

/** Contraste contra o que está de fato atrás do texto: a paleta, ou a placa preta do voo estelar. */
export function contrasteDoTexto(dados: DadosDinamico) {
  const cores = coresVisiveis(dados);
  if (vooComTexto(dados)) return contrasteDaPaleta({ fundo: '#000000', manchas: [] }, dados.corTexto);
  if (dados.estilo === 'vetores') return contrasteDaPaleta({ fundo: cores.fundo, manchas: [] }, dados.corTexto);
  return contrasteDaPaleta(cores, dados.corTexto);
}
export function contrasteDaPaleta(cores: { fundo: string; manchas: readonly string[] }, escolhida?: string) {
  const luminancias = [cores.fundo, ...cores.manchas].map(luminanciaHex);
  const pior = (cor: string) => Math.min(...luminancias.map((l) => razaoContraste(luminanciaHex(cor), l)));
  const branca = pior('#ffffff'),
    escura = pior('#101820');
  const cor = escolhida ?? (branca >= escura ? '#ffffff' : '#101820');
  const razao = pior(cor);
  return { cor, razao, nivel: razao >= 7 ? 'AAA' : razao >= 4.5 ? 'AA' : 'baixo' };
}
/** Pose fixa: não depende de horário, Math.random ou tamanho da janela. */
export const MANCHAS = [
  { x: -12, y: -18, largura: 78, altura: 110, duracao: 23 },
  { x: 42, y: -25, largura: 70, altura: 105, duracao: 29 },
  { x: -5, y: 38, largura: 82, altura: 105, duracao: 31 },
  { x: 55, y: 35, largura: 70, altura: 100, duracao: 37 },
] as const;
