import type { MarcaMontagem, MontagemCena, PecaMontagem } from '../../../cenas3d/tipos.ts';
import { ID_CAMADA } from '../adicionar/posicao.ts';
import { editarMarca, editarPeca } from '../edicao.ts';

// Operações puras que só os painéis de propriedades usam.

export const PASSO_ENTRE_CAMADAS = 30;
export const MAXIMO_DE_ANCORAS = 24;

export const ehCamada = (peca: Pick<PecaMontagem, 'peca'>) => peca.peca === ID_CAMADA;

/** Camadas em degraus iguais de altura, da mais baixa para a mais alta, mantendo a ordem em que já estavam. */
export function afastarCamadas(montagem: MontagemCena, ids: string[], passo = PASSO_ENTRE_CAMADAS): MontagemCena {
  const camadas = montagem.pecas
    .filter((p) => ids.includes(p.id) && ehCamada(p))
    .map((p, ordem) => ({ id: p.id, altura: p.altura ?? 0, ordem }))
    .sort((a, b) => a.altura - b.altura || a.ordem - b.ordem);
  const base = camadas[0]?.altura ?? 0;
  return camadas.reduce((m, c, i) => editarPeca(m, c.id, { altura: base + i * passo || undefined }), montagem);
}

type Ancoras = MarcaMontagem['ancoras'];
const comAncoras = (montagem: MontagemCena, indice: number, ancoras: Ancoras) =>
  editarMarca(montagem, indice, { ancoras } as Partial<MarcaMontagem>);

/** A marca precisa de pelo menos duas âncoras (uma, na anotação). */
export const minimoDeAncoras = (marca: Pick<MarcaMontagem, 'tipo'>) => (marca.tipo === 'pin' ? 1 : 2);

export function retirarAncora(montagem: MontagemCena, indice: number, ancora: number): MontagemCena {
  const marca = montagem.marcas[indice];
  if (!marca || marca.ancoras.length <= minimoDeAncoras(marca)) return montagem;
  return comAncoras(
    montagem,
    indice,
    marca.ancoras.filter((_, i) => i !== ancora),
  );
}

/** Troca origem e destino (ou a ordem dos pontos do feixe). */
export function inverterAncoras(montagem: MontagemCena, indice: number): MontagemCena {
  const marca = montagem.marcas[indice];
  return marca ? comAncoras(montagem, indice, [...marca.ancoras].reverse()) : montagem;
}

/** Etapas em que a anotação aparece. `todas` = em todas; a última etapa marcada não pode ser desmarcada. */
export function alternarEtapaDaAnotacao(montagem: MontagemCena, indice: number, etapa: number): MontagemCena {
  const marca = montagem.marcas[indice];
  if (marca?.tipo !== 'pin') return montagem;
  const total = montagem.etapas.length;
  const atuais = marca.etapas ?? Array.from({ length: total }, (_, i) => i);
  const novas = atuais.includes(etapa) ? atuais.filter((e) => e !== etapa) : [...atuais, etapa].sort((a, b) => a - b);
  if (!novas.length) return montagem;
  return editarMarca(montagem, indice, { etapas: novas.length === total ? undefined : novas });
}

/** A peça está travada agora: o que o bloco diz, ou o que a definição manda (mesas e bancadas nascem travadas). */
export const travadaEfetiva = (peca: Pick<PecaMontagem, 'travada'>, definicao?: { locked?: boolean }) =>
  peca.travada ?? Boolean(definicao?.locked);
