import type { DadosCena3d } from '../../blocos/cena3d/modelo';
import type { Alvo } from '../../cenas3d/motor/contrato';
import type { MontagemCena, PecaMontagem } from '../../cenas3d/tipos';
import {
  alinharPecas,
  alternarNasPecas,
  colarPecas,
  deslocarPecas,
  distribuirPecas,
  ehCamada,
  girarPecas,
  removerMarca,
  removerPecas,
} from './edicao';
import type { uiCena3d } from './ui.svelte';

type Ui = typeof uiCena3d;
type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
type Eixo = 'x' | 'y' | 'altura';

export interface ContextoDeComandos {
  ui: Ui;
  dados: () => DadosCena3d;
  atualizar: Atualizar;
  pt: (br: string, en: string) => string;
}

export interface Comando {
  id: string;
  rotulo: string;
  /** Como o atalho aparece nos menus e botões. */
  atalho?: string;
  /** Pode rodar agora, com a seleção e o histórico de agora. */
  vale: () => boolean;
  /** `valor`: o passo (setas, PageUp/PageDown) ou os graus (colchetes). */
  executar: (valor?: number) => void;
  perigoso?: boolean;
}

export type Comandos = Record<string, Comando>;

const DESLOCAMENTO_PADRAO = 1;
const clonar = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;

const EIXOS: [Eixo, string, string][] = [
  ['x', 'esquerda–direita', 'left–right'],
  ['y', 'frente–fundo', 'front–back'],
  ['altura', 'altura', 'height'],
];

/** Todos os comandos do editor em um só lugar: teclado, menu de contexto e botões chamam os mesmos. */
export function criarComandos({ ui, dados, atualizar, pt }: ContextoDeComandos): Comandos {
  const montagem = () => ui.efetiva(dados());
  const editar = (fazer: (m: MontagemCena) => MontagemCena, grupo = '') => ui.editar(dados(), atualizar, fazer, grupo);
  const pecas = (): PecaMontagem[] => {
    const base = montagem();
    return base ? ui.pecas.flatMap((id) => base.pecas.filter((p) => p.id === id)) : [];
  };
  const livres = () => pecas().filter((p) => !p.travada);
  const unica = () => (ui.selecao.length === 1 ? pecas()[0] : undefined);
  const marca = () => (ui.marca === null ? undefined : montagem()?.marcas[ui.marca]);
  const escolher = (ids: string[]) => (ui.selecao = ids.map((id): Alvo => ({ tipo: 'peca', id })));
  const avisar = (br: string, en: string) => (ui.aviso = pt(br, en));
  const bloqueadas = () => {
    if (pecas().length && !livres().length) avisar('Bloqueado. Use L para desbloquear.', 'Locked. Press L to unlock.');
  };

  function excluir() {
    const m = marca();
    if (m && ui.marca !== null) {
      const indice = ui.marca;
      ui.selecao = [];
      return editar((base) => removerMarca(base, indice));
    }
    const ids = livres().map((p) => p.id);
    if (!ids.length) return bloqueadas();
    if (ids.length < pecas().length) avisar('As peças travadas foram mantidas.', 'Locked parts were kept.');
    ui.selecao = ui.selecao.filter((a) => a.tipo !== 'peca' || !ids.includes(a.id));
    editar((base) => removerPecas(base, ids));
  }

  function colar(copias: PecaMontagem[]) {
    const base = montagem();
    if (!base || !copias.length) return;
    const resultado = colarPecas(base, copias);
    ui.editar(dados(), atualizar, () => resultado.montagem);
    escolher(resultado.ids);
  }

  function duplicar() {
    const m = marca();
    const base = montagem();
    if (m && base && ui.marca !== null) {
      const copia = clonar(m);
      if (copia.tipo === 'pin') copia.dy = Math.max(-600, copia.dy - 40);
      editar((b) => ({ ...b, marcas: [...b.marcas, copia] }));
      ui.selecao = [{ tipo: 'marca', indice: base.marcas.length }];
      return;
    }
    colar(pecas().map((p) => ({ ...clonar(p), nome: p.nome ? `${p.nome} 2` : undefined })));
  }

  function copiar() {
    const lista = pecas();
    if (!lista.length) return;
    ui.copiadas = clonar(lista);
    avisar(
      lista.length > 1 ? `${lista.length} peças copiadas.` : 'Peça copiada.',
      lista.length > 1 ? `${lista.length} parts copied.` : 'Part copied.',
    );
  }

  function selecionarTudo() {
    const livresDaCena = (montagem()?.pecas ?? []).filter((p) => !p.oculta && !p.travada);
    if (livresDaCena.length) escolher(livresDaCena.map((p) => p.id));
    else avisar('Não há peças livres na cena.', 'There are no free parts in the scene.');
  }

  function alternar(campo: 'oculta' | 'travada') {
    const ids = pecas().map((p) => p.id);
    if (ids.length) editar((m) => alternarNasPecas(m, ids, campo));
  }

  function mover(delta: { x?: number; y?: number; altura?: number }, passo: number, grupo: string) {
    const ids = livres().map((p) => p.id);
    if (!ids.length) return bloqueadas();
    const escala = (n = 0) => n * passo;
    editar(
      (m) => deslocarPecas(m, ids, { x: escala(delta.x), y: escala(delta.y), altura: escala(delta.altura) }),
      grupo,
    );
  }

  const passo = (valor?: number) => valor ?? DESLOCAMENTO_PADRAO;
  const algumaPeca = () => pecas().length > 0;
  const duasOuMais = () => livres().length > 1;
  const tresOuMais = () => livres().length > 2;

  const lista: Comando[] = [
    {
      id: 'excluir',
      rotulo: pt('Excluir', 'Delete'),
      atalho: 'Del',
      perigoso: true,
      vale: () => !!montagem() && ui.selecao.length > 0,
      executar: excluir,
    },
    {
      id: 'duplicar',
      rotulo: pt('Duplicar', 'Duplicate'),
      atalho: 'Ctrl D',
      vale: () => algumaPeca() || !!marca(),
      executar: duplicar,
    },
    { id: 'copiar', rotulo: pt('Copiar', 'Copy'), atalho: 'Ctrl C', vale: algumaPeca, executar: copiar },
    {
      id: 'colar',
      rotulo: pt('Colar', 'Paste'),
      atalho: 'Ctrl V',
      vale: () => !!montagem() && ui.copiadas.length > 0,
      executar: () => colar(ui.copiadas),
    },
    {
      id: 'selecionarTudo',
      rotulo: pt('Selecionar tudo', 'Select all'),
      atalho: 'Ctrl A',
      vale: () => !!montagem()?.pecas.length,
      executar: selecionarTudo,
    },
    {
      id: 'travar',
      rotulo: pt('Travar ou liberar', 'Lock or unlock'),
      atalho: 'L',
      vale: algumaPeca,
      executar: () => alternar('travada'),
    },
    {
      id: 'ocultar',
      rotulo: pt('Ocultar ou mostrar', 'Hide or show'),
      atalho: 'H',
      vale: algumaPeca,
      executar: () => alternar('oculta'),
    },
    {
      id: 'centralizar',
      rotulo: pt('Centralizar na peça', 'Center on the part'),
      atalho: 'F',
      vale: () => !!ui.motor,
      executar: () => ui.motor?.centralizar(unica()?.id),
    },
    ...(
      [
        ['moverEsquerda', 'Mover para a esquerda', 'Move left', { x: -1 }],
        ['moverDireita', 'Mover para a direita', 'Move right', { x: 1 }],
        ['moverFundo', 'Mover para o fundo', 'Move back', { y: 1 }],
        ['moverFrente', 'Mover para a frente', 'Move forward', { y: -1 }],
        ['subir', 'Subir', 'Raise', { altura: 1 }],
        ['descer', 'Descer', 'Lower', { altura: -1 }],
      ] as const
    ).map(
      ([id, br, en, delta]): Comando => ({
        id,
        rotulo: pt(br, en),
        atalho: id === 'subir' ? 'PageUp' : id === 'descer' ? 'PageDown' : undefined,
        vale: algumaPeca,
        executar: (valor) => mover(delta, passo(valor), id),
      }),
    ),
    {
      id: 'girarHorario',
      rotulo: pt('Girar para a direita', 'Turn right'),
      atalho: ']',
      vale: algumaPeca,
      executar: (graus = 1) => editar((m) => girarPecas(m, livres().map((p) => p.id), graus), 'girar'),
    },
    {
      id: 'girarAntiHorario',
      rotulo: pt('Girar para a esquerda', 'Turn left'),
      atalho: '[',
      vale: algumaPeca,
      executar: (graus = 1) => editar((m) => girarPecas(m, livres().map((p) => p.id), -graus), 'girar'),
    },
    ...EIXOS.flatMap(([eixo, br, en]): Comando[] => [
      {
        id: `alinhar-${eixo}`,
        rotulo: pt(`Alinhar (${br})`, `Align (${en})`),
        vale: duasOuMais,
        executar: () => editar((m) => alinharPecas(m, livres().map((p) => p.id), eixo)),
      },
      {
        id: `distribuir-${eixo}`,
        rotulo: pt(`Distribuir (${br})`, `Distribute (${en})`),
        vale: tresOuMais,
        executar: () => editar((m) => distribuirPecas(m, livres().map((p) => p.id), eixo)),
      },
    ]),
    {
      id: 'desenhar',
      rotulo: pt('Desenhar nesta camada', 'Draw on this layer'),
      vale: () => {
        const peca = unica();
        return !!peca && ehCamada(peca.peca) && !peca.travada;
      },
      executar: () => {
        const peca = unica();
        if (peca) ui.desenhando = peca.id;
      },
    },
    {
      id: 'apoiar',
      rotulo: pt('Apoiar em uma superfície', 'Rest on a surface'),
      vale: () => !!unica() && !unica()!.travada && (montagem()?.pecas.length ?? 0) > 1,
      executar: () => {
        const peca = unica();
        if (peca) ui.marcacao = { tipo: 'apoiar', peca: peca.id };
      },
    },
    {
      id: 'desfazer',
      rotulo: pt('Desfazer', 'Undo'),
      atalho: 'Ctrl Z',
      vale: () => ui.podeDesfazer,
      executar: () => ui.desfazer(dados(), atualizar),
    },
    {
      id: 'refazer',
      rotulo: pt('Refazer', 'Redo'),
      atalho: 'Ctrl Shift Z',
      vale: () => ui.podeRefazer,
      executar: () => ui.refazer(dados(), atualizar),
    },
    {
      id: 'etapaAnterior',
      rotulo: pt('Etapa anterior', 'Previous step'),
      atalho: '←',
      vale: () => ui.etapa > 0,
      executar: () => (ui.etapa = Math.max(0, ui.etapa - 1)),
    },
    {
      id: 'etapaSeguinte',
      rotulo: pt('Etapa seguinte', 'Next step'),
      atalho: '→',
      vale: () => ui.etapa < (montagem()?.etapas.length ?? 1) - 1,
      executar: () => (ui.etapa = ui.etapa + 1),
    },
    {
      id: 'renomear',
      rotulo: pt('Renomear', 'Rename'),
      atalho: 'F2',
      vale: () => ui.selecao.length === 1 && (!!unica() || marca()?.tipo === 'pin'),
      executar: () => {
        const peca = unica();
        ui.renomeando = peca ? `peca:${peca.id}` : `marca:${ui.marca}`;
      },
    },
  ];

  return Object.fromEntries(lista.map((c) => [c.id, c]));
}
