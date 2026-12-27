/**
 * Leva para o editor o que o assistente muda, enquanto ele trabalha. Só os slides
 * que o assistente mudou são trocados: o que a pessoa edita nos outros fica.
 */
import { abrir, paraNDJSON, type Deck } from '../deck/ndjson';
import { slugDoTitulo } from '../deck/projetos';
import { autossave } from '../projetos/autossave.svelte';
import { editor } from '../state/editor.svelte';

type Chamar = <T>(caminho: string, corpo?: unknown) => Promise<T>;

function ler(ndjson: string): Deck {
  const lido = abrir(ndjson);
  if (!lido.ok) throw new Error(`O editor não conseguiu ler a mudança do assistente. ${lido.erro}`);
  return lido.deck;
}

/** A apresentação aberta: é o nome da sessão dela no harness. */
export function apresentacaoAberta(): string {
  return autossave.nome || slugDoTitulo(editor.title) || 'sem-nome';
}

/** O que o assistente está fazendo em UMA apresentação: o ponto de partida e se já há o que desfazer. */
export class Edicao {
  base: Deck | null = null;
  passoAberto = false;
  readonly projeto: string;

  constructor(projeto: string) {
    this.projeto = projeto;
  }

  get aberta(): boolean {
    return apresentacaoAberta() === this.projeto;
  }

  esquecer(): void {
    this.base = null;
  }
}

/** Manda a apresentação aberta ao harness, antes de cada pedido. */
export async function prepararEdicao(edicao: Edicao, chamar: Chamar): Promise<void> {
  edicao.base = null;
  edicao.passoAberto = false;
  const texto = paraNDJSON(editor.documentoAtual());
  await chamar('/aula/carregar', { sessao: edicao.projeto, ndjson: texto, slide: editor.active + 1 });
  edicao.base = ler(texto);
}

/** Aplica o que mudou desde a última vez. Sem a apresentação na tela, fica para quando ela voltar. */
export async function aplicarMudancas(edicao: Edicao, chamar: Chamar): Promise<void> {
  if (!edicao.base || !edicao.aberta) return;
  const { ndjson } = await chamar<{ ndjson: string }>(`/aula?sessao=${encodeURIComponent(edicao.projeto)}`);
  const base = edicao.base;
  if (!base || !edicao.aberta) return;
  const novo = ler(ndjson);
  const antes = new Map(base.slides.map((s) => [s.id, JSON.stringify(s)]));
  const mudados = new Map(novo.slides.filter((s) => antes.get(s.id) !== JSON.stringify(s)).map((s) => [s.id, s]));
  const removidos = new Set(base.slides.filter((s) => !novo.slides.some((n) => n.id === s.id)).map((s) => s.id));
  // Fora dos slides: título, tema e margens também podem ter mudado.
  const fora = Object.fromEntries(
    (['titulo', 'config', 'metadados', 'aparencia'] as const)
      .filter((c) => JSON.stringify(base[c]) !== JSON.stringify(novo[c]))
      .map((c) => [c, c === 'titulo' ? novo.titulo : { ...base[c], ...novo[c] }]),
  ) as Partial<Deck>;
  // O que voltou ao padrão some do arquivo: precisa sumir daqui também.
  const sumiram = Object.keys(base.config ?? {}).filter((k) => !(k in (novo.config ?? {})));
  // O tamanho padrão some do arquivo, então "mudou" pode ser passar a não existir.
  const tamanhoMudou = JSON.stringify(base.slideSize) !== JSON.stringify(novo.slideSize);
  if (!mudados.size && !removidos.size && !tamanhoMudou && !Object.keys(fora).length) return;
  const atual = ler(paraNDJSON(editor.documentoAtual()));
  const slides = atual.slides.filter((s) => !removidos.has(s.id)).map((s) => mudados.get(s.id) ?? s);
  for (const [indice, slide] of novo.slides.entries()) {
    if (!mudados.has(slide.id) || slides.some((s) => s.id === slide.id)) continue;
    const anterior = slides.findIndex((s) => s.id === novo.slides[indice - 1]?.id);
    slides.splice(anterior >= 0 ? anterior + 1 : slides.length, 0, slide);
  }
  editor.aplicarDoAssistente(
    {
      ...atual,
      ...fora,
      ...(tamanhoMudou && { slideSize: novo.slideSize }),
      ...(fora.config && {
        config: Object.fromEntries(Object.entries({ ...atual.config, ...fora.config }).filter(([k]) => !sumiram.includes(k))),
      }),
      slides,
    },
    !edicao.passoAberto,
  );
  edicao.passoAberto = true;
  edicao.base = novo;
  // Mostra o slide em que o assistente acabou de mexer.
  const alvo = [...mudados.keys()].at(-1);
  const posicao = editor.slides.findIndex((s) => s.id === alvo);
  if (posicao >= 0) editor.selectSlide(posicao);
}
