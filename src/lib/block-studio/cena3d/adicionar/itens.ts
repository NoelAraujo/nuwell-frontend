import { normalizarTexto } from '../../../blocos/tabela/dados.ts';
import type { Disciplina, IdDisciplina } from '../../../cenas3d/tipos.ts';

export type CategoriaDoMenu = 'formas' | 'camadas' | 'marcacoes' | 'movimento' | Exclude<IdDisciplina, 'formas'>;
export type TipoDeMarca = 'pin' | 'feixe' | 'fluxo';
export type AcaoDoMenu =
  | { tipo: 'peca'; peca: string }
  | { tipo: 'camada-desenho' }
  | { tipo: 'camada-imagem' }
  | { tipo: 'marca'; marca: TipoDeMarca };

export interface ItemDoMenu {
  chave: string;
  nome: string;
  palavras: string;
  /** Atributo `d` de um path SVG 24 × 24. */
  icone: string;
  detalhe?: string;
  acao: AcaoDoMenu;
  /** Motivo de a ação não estar disponível agora. */
  indisponivel?: string;
}
export interface GrupoDoMenu {
  nome: string;
  itens: ItemDoMenu[];
}

type Texto = (br: string, en: string) => string;

/** Peças de movimento e de gráficos, que ficam na disciplina `matematica`. */
export const PECAS_DE_MOVIMENTO = ['mat-trajetoria', 'mat-fluxo', 'mat-grafico', 'mat-superficie'] as const;
export const ICONE_FORMAS = 'M12 3l8 5v8l-8 5l-8-5V8zM12 12l8-4M12 12v9M12 12L4 8';

const ICONES = {
  desenhar: 'M4 16L17 3L21 7L8 20L3 21ZM14 6L18 10',
  imagem: 'M4 5h16v14H4zM4 16l5-5l4 4l3-3l4 4M15 9h.01',
  anotacao: 'M12 21s-6-5.500-6-10a6 6 0 0 1 12 0c0 4.500-6 10-6 10zM12 8v3',
  feixe: 'M3 12h18M17 8l4 4l-4 4',
  fluxo: 'M4 6c5 0 3 6 8 6s3 6 8 6M17 15l3 3l-3 3',
};

export const itensDeCamada = (pt: Texto): ItemDoMenu[] => [
  {
    chave: 'camada-desenho',
    nome: pt('Camada para desenhar', 'Layer to draw on'),
    palavras: 'camada folha desenho desenhar lousa quadro',
    icone: ICONES.desenhar,
    detalhe: pt('Começa em branco, no modo de desenho', 'Starts blank, in drawing mode'),
    acao: { tipo: 'camada-desenho' },
  },
  {
    chave: 'camada-imagem',
    nome: pt('Camada com imagem', 'Layer with an image'),
    palavras: 'camada imagem foto mapa png jpg svg fundo',
    icone: ICONES.imagem,
    detalhe: pt('Escolha uma imagem ou SVG do computador', 'Pick an image or SVG from your computer'),
    acao: { tipo: 'camada-imagem' },
  },
];

/** `pecas` é quantas peças a cena tem: as marcas ligam peças e só fazem sentido com elas. */
export const itensDeMarcacao = (pt: Texto, pecas: number): ItemDoMenu[] => {
  const faltam = (minimo: number) =>
    pecas >= minimo
      ? undefined
      : pt(
          minimo === 1 ? 'Adicione uma peça antes' : `Adicione ${minimo} peças antes`,
          minimo === 1 ? 'Add a part first' : `Add ${minimo} parts first`,
        );
  return [
    {
      chave: 'marca-pin',
      nome: pt('Anotação', 'Note'),
      palavras: 'anotacao nota texto rotulo legenda pin',
      icone: ICONES.anotacao,
      detalhe: pt('Texto preso a um ponto da cena', 'Text pinned to a point in the scene'),
      acao: { tipo: 'marca', marca: 'pin' },
      indisponivel: faltam(1),
    },
    {
      chave: 'marca-feixe',
      nome: pt('Feixe', 'Beam'),
      palavras: 'feixe raio luz linha laser',
      icone: ICONES.feixe,
      detalhe: pt('Linha que passa pelos pontos clicados', 'A line through the points you click'),
      acao: { tipo: 'marca', marca: 'feixe' },
      indisponivel: faltam(2),
    },
    {
      chave: 'marca-fluxo',
      nome: pt('Fluxo entre peças', 'Flow between parts'),
      palavras: 'fluxo agua particulas pulsos chuva cachoeira movimento ligacao',
      icone: ICONES.fluxo,
      detalhe: pt(
        'Água, partículas ou pulsos de uma peça à outra',
        'Water, particles or pulses from one part to another',
      ),
      acao: { tipo: 'marca', marca: 'fluxo' },
      indisponivel: faltam(2),
    },
  ];
};

const itemDePeca = (peca: Disciplina['groups'][number]['parts'][number], grupo: string): ItemDoMenu => ({
  chave: peca.id,
  nome: peca.name,
  palavras: `${peca.words ?? ''} ${grupo}`,
  icone: peca.icon,
  acao: { tipo: 'peca', peca: peca.id },
});

export const gruposDaDisciplina = (disciplina: Disciplina): GrupoDoMenu[] =>
  disciplina.groups
    .map((g) => ({ nome: g.name, itens: g.parts.map((p) => itemDePeca(p, g.name)) }))
    .filter((g) => g.itens.length);

export function itensDeMovimento(matematica: Disciplina): ItemDoMenu[] {
  const doGrupo = gruposDaDisciplina(matematica).flatMap((g) => g.itens);
  return PECAS_DE_MOVIMENTO.flatMap((id) => doGrupo.filter((i) => i.chave === id));
}

/** Todos os termos precisam aparecer no nome ou nas palavras; acentos e maiúsculas não contam. */
export function buscarItens(itens: ItemDoMenu[], texto: string, maximo = 60): ItemDoMenu[] {
  const termos = normalizarTexto(texto).split(/\s+/).filter(Boolean);
  if (!termos.length) return [];
  const vistos = new Set<string>();
  const achados = itens.filter((item) => {
    if (vistos.has(item.chave)) return false;
    const base = normalizarTexto(`${item.nome} ${item.palavras} ${item.detalhe ?? ''}`);
    const serve = termos.every((termo) => base.includes(termo));
    if (serve) vistos.add(item.chave);
    return serve;
  });
  return achados.slice(0, maximo);
}
