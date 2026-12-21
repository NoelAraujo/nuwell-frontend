import { T } from '../three.js';
import { itemOf, valuesOf } from '../catalog/registro.js';
import { makeOptics } from '../optics/system.js';
import { aplicarFoco } from '../foco.js';
import { interpolarVista, suavizar } from '../vista.js';
import type { CenaMotor, EtapaMontagem, EtapaMotor, Valores } from '../tipos.ts';
import type { Alvo, ModoDoPalco, MotorCena3d, OpcoesMotorCena3d, Transformacoes } from './contrato.ts';
import {
  aplicarEnquadramento,
  completarVista,
  deslocamentoParaCentralizar,
  enquadrar,
  projetar,
  type VistaMotor,
} from './enquadramento.ts';
import { criarEtapas } from './etapas.ts';
import { criarCamera } from './camera.ts';
import { ligarGestos } from './gestos.ts';
import { motorInerte } from './inerte.ts';
import { ceder, criarLaco } from './laco.ts';
import { criarMarcas, type EstadoDoPalco } from './marcas.ts';
import { criarPecas } from './pecas.ts';
import { criarPalco } from './renderizador.ts';
import { criarSelecao } from './selecao.ts';
import { ligarTeclado } from './teclado.ts';
import {
  clonarCena,
  descartar,
  idsDasPecas,
  indicesDasMarcas,
  vistaDaMontagem,
  vistaParaMontagem,
  type Viva,
} from './viva.ts';

const RAZAO_MAXIMA = 2;
const RAZAO_MINIMA = 0.25;
const VISTA_PADRAO = [0, -28, 64, 100, 0, 0, 0, 0];
const DURACAO_DE_CENTRALIZAR_MS = 320;
const menosMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function criarMotorCena3d(opcoes: OpcoesMotorCena3d): MotorCena3d {
  const { canvas, camadaPins } = opcoes;
  let palco: ReturnType<typeof criarPalco>;
  try {
    palco = criarPalco(canvas, () => opcoes.aoFalhar(new Error('Contexto WebGL perdido')));
  } catch (erro) {
    return motorInerte(opcoes, erro);
  }
  const { camera, root, renderer } = palco;

  /** A cena visível. Uma nova é montada fora dela e entra de uma vez, para não piscar nem perder gestos. */
  let viva: Viva | null = null;
  /** Mudanças de lugar feitas enquanto a nova versão se monta: valem também nela. */
  let ajustes: Transformacoes = {};
  let montando = false;
  let destaque: Alvo[] = [];
  let modo: ModoDoPalco = 'escolher';
  let vista: VistaMotor = completarVista(VISTA_PADRAO);
  let foco: string[] | null = null;
  let girar = opcoes.girar;
  const reserva = { atual: 0, alvo: 0 };
  let ativo = true;
  let emVista = true;
  let destruido = false;
  let geracao = 0;
  let pronto: Promise<void> = Promise.resolve();
  let medidas = { largura: 0, altura: 0, razao: 0 };
  let ampliacao = 1;
  let cancelarVista: (() => void) | null = null;
  const tarefas = new Set<(ms: number) => boolean>();
  const semPecas = new Map();
  const solids = () => viva?.pecas.solids ?? semPecas;
  const naPagina = () => ativo && emVista && !document.hidden && !destruido && !!viva;

  const marcas = criarMarcas(palco.scene, camera, solids, camadaPins);
  const laco = criarLaco(pintar, naPagina);
  const selecao = criarSelecao(camera, root, solids, () => medidas, laco.invalidar);

  function refazer(id: string) {
    if (!viva) return;
    viva.pecas.refazer(id);
    viva.optica?.redeliver(id);
    const holder = viva.pecas.solids.get(id);
    if (foco && holder) aplicarFoco(new Map([[id, holder]]), foco);
  }
  const agendar = (tarefa: (ms: number) => boolean) => {
    tarefas.add(tarefa);
    laco.invalidar();
    return () => tarefas.delete(tarefa);
  };
  const etapas = criarEtapas({
    etapas: () => viva?.cena.etapas ?? [],
    objetos: () => viva?.cena.objetos ?? [],
    vista: () => vista,
    definirVista(nova) {
      vista = nova;
      laco.invalidar();
    },
    refazer,
    aoEntrar(_, etapa: EtapaMotor) {
      foco = etapa.focus?.length ? etapa.focus : null;
      aplicarFoco(solids(), foco);
    },
    agendar,
  });

  /** Mede o canvas em pixels de layout; a razão compensa `transform: scale` do palco. */
  function medir(): boolean {
    const { clientWidth: largura, clientHeight: altura } = canvas;
    if (!largura || !altura) return false;
    const visual = canvas.getBoundingClientRect().width / largura || 1;
    const razao = Math.min(RAZAO_MAXIMA, Math.max(RAZAO_MINIMA, devicePixelRatio * visual));
    if (largura !== medidas.largura || altura !== medidas.altura || Math.abs(razao - medidas.razao) > 0.05) {
      medidas = { largura, altura, razao };
      palco.dimensionar(largura, altura, razao);
    }
    return true;
  }

  /** Aproxima a reserva do alvo (ou salta, com menos movimento). Devolve true enquanto ainda se move. */
  function acomodarReserva(): boolean {
    const falta = reserva.alvo - reserva.atual;
    if (Math.abs(falta) < 0.5 || menosMovimento()) {
      reserva.atual = reserva.alvo;
      return false;
    }
    reserva.atual += falta * 0.18;
    return true;
  }

  const estadoDoPalco = (largura: number, altura: number): EstadoDoPalco => ({
    largura,
    altura,
    ampliacao,
    etapa: etapas.atual(),
    reduzido: menosMovimento(),
    escala: root.scale.x,
    razao: renderer.getPixelRatio(),
  });

  /** Um quadro nas dimensões dadas. Devolve true se ainda há movimento. */
  function desenhar(ms: number, largura: number, altura: number): boolean {
    let movimento = acomodarReserva();
    for (const tarefa of [...tarefas]) {
      if (tarefa(ms)) movimento = true;
      else tarefas.delete(tarefa);
    }
    if (viva?.pecas.animar(ms / 1000)) movimento = true;
    const quadro = enquadrar(vista, largura, altura, reserva.atual);
    aplicarEnquadramento(palco, quadro, largura, altura);
    ampliacao = quadro.ampliacao;
    root.updateMatrixWorld(true);
    viva?.optica?.sync();
    selecao.acompanhar();
    if (marcas.pintar(ms, estadoDoPalco(largura, altura))) movimento = true;
    renderer.render(palco.scene, camera);
    return movimento;
  }
  function pintar(ms: number) {
    return medir() && desenhar(ms, medidas.largura, medidas.altura);
  }
  const pintarAgora = () => medir() && desenhar(performance.now(), medidas.largura, medidas.altura);

  function aplicarDestaque() {
    selecao.destacar(idsDasPecas(destaque));
    marcas.destacar(indicesDasMarcas(destaque));
  }

  /** Põe a cena pronta no lugar da anterior, no mesmo instante. */
  function trocar(nova: Viva, indice: number, manterCamera: boolean) {
    const antiga = viva;
    etapas.parar();
    cancelarVista?.();
    tarefas.clear();
    if (antiga) descartar(antiga);
    selecao.liberar();
    root.add(nova.grupo);
    viva = nova;
    montando = false;
    const etapa = nova.cena.etapas[Math.min(indice, nova.cena.etapas.length - 1)];
    if (!(manterCamera && etapas.cameraDoUsuario() && indice === etapas.atual())) {
      vista = completarVista(etapa?.values ?? VISTA_PADRAO);
      etapas.prenderCamera();
    }
    marcas.reconstruir(nova.cena.marcas);
    nova.optica = makeOptics({
      root,
      solids: nova.pecas.solids,
      planes: [nova.grupo],
      invalidate: laco.invalidar,
      layers: () => [{ objects: nova.cena.objetos, visible: true }],
    });
    foco = etapa?.focus?.length ? etapa.focus : null;
    aplicarFoco(nova.pecas.solids, foco);
    nova.pecas.transformar(ajustes);
    ajustes = {};
    aplicarDestaque();
    etapas.definirAtual(Math.max(0, indice));
    reserva.atual = reserva.alvo;
    pintarAgora();
    laco.invalidar();
  }

  async function montar(nova: CenaMotor, indice: number, minha: number, manterCamera: boolean) {
    const cena = clonarCena(nova);
    const etapa = cena.etapas[Math.min(indice, cena.etapas.length - 1)];
    for (const [id, params] of Object.entries(etapa?.params ?? {})) {
      const objeto = cena.objetos.find((o) => o.id === id);
      if (objeto) objeto.params = { ...params };
    }
    const grupo = new T.Group();
    const pecas = criarPecas(grupo, manterCamera ? viva?.pecas.relogios : undefined);
    await pecas.montar(cena.objetos, { cancelado: () => minha !== geracao, ceder });
    if (minha !== geracao) return descartar({ grupo, optica: null });
    trocar({ cena, grupo, pecas, optica: null }, indice, manterCamera);
  }

  /** Espera a montagem atual. Devolve false se outra cena entrou no lugar ou se o motor foi destruído. */
  async function aguardarMontagem(): Promise<boolean> {
    const minha = geracao;
    await pronto;
    return !destruido && minha === geracao;
  }
  const quandoPronto = async (fn: () => void) => {
    if (await aguardarMontagem()) fn();
  };

  /** Leva a câmera à vista em `duracaoMs`. É um gesto do usuário: uma edição seguinte não a desfaz. */
  function levarCamera(para: VistaMotor, duracaoMs: number) {
    cancelarVista?.();
    cancelarVista = null;
    etapas.soltarCamera();
    if (duracaoMs <= 0 || menosMovimento() || !naPagina()) {
      vista = para;
      laco.invalidar();
      return;
    }
    const de = vista.slice();
    let inicio: number | null = null;
    cancelarVista = agendar((ms) => {
      inicio ??= ms;
      const t = Math.min(1, (ms - inicio) / duracaoMs);
      vista = interpolarVista(de, para, suavizar(t));
      return t < 1;
    });
  }
  function assumirCamera() {
    cancelarVista?.();
    cancelarVista = null;
    etapas.soltarCamera();
  }

  function centroDe(id?: string) {
    const caixa = new T.Box3();
    for (const [outro, holder] of solids()) if (holder.visible && (!id || id === outro)) caixa.expandByObject(holder);
    return caixa.isEmpty() ? null : caixa.getCenter(new T.Vector3());
  }
  function centralizar(id?: string) {
    const centro = centroDe(id);
    if (!viva || !centro || !medidas.largura) return;
    const alvo = vista.slice();
    const { x, y } = projetar(camera, centro, medidas.largura, medidas.altura);
    [alvo[6], alvo[7]] = deslocamentoParaCentralizar(vista, { x, y }, medidas.largura, medidas.altura, reserva.atual);
    levarCamera(alvo, DURACAO_DE_CENTRALIZAR_MS);
  }

  function transformar(mudancas: Transformacoes) {
    if (montando) for (const [id, m] of Object.entries(mudancas)) ajustes[id] = { ...ajustes[id], ...m };
    if (!viva) return;
    viva.pecas.transformar(mudancas);
    laco.invalidar();
  }

  const observadorDeTamanho = new ResizeObserver(() => laco.invalidar());
  observadorDeTamanho.observe(canvas);
  const observadorDeVista = new IntersectionObserver((entradas) => {
    emVista = entradas.at(-1)?.isIntersecting ?? true;
    if (emVista) laco.invalidar();
  });
  observadorDeVista.observe(canvas);
  const aoMudarAba = () => laco.invalidar();
  document.addEventListener('visibilitychange', aoMudarAba);

  const estudio = !!(
    opcoes.aoEscolher ||
    opcoes.aoTransformar ||
    opcoes.aoAncorar ||
    opcoes.aoAbrirMenu ||
    opcoes.aoAbrirPeca
  );
  const atualizarInteracao = () => {
    canvas.style.touchAction = girar || estudio ? 'none' : '';
    canvas.tabIndex = girar ? 0 : -1;
    canvas.style.cursor = modo === 'ancorar' ? 'crosshair' : '';
  };
  atualizarInteracao();
  const alvosEm = (x: number, y: number): Alvo[] => [
    ...marcas
      .acertar(x, y, estadoDoPalco(medidas.largura, medidas.altura))
      .map((indice) => ({ tipo: 'marca' as const, indice })),
    ...selecao.pecasEm(x, y).map((id) => ({ tipo: 'peca' as const, id })),
  ];
  const comandos = {
    canvas,
    camera: criarCamera({
      vista: () => vista,
      horizonteFixo: () => !!viva?.cena.horizonteFixo,
      palco: () => medidas,
      aoMudar: laco.invalidar,
    }),
    vista: () => vista,
    girar: () => girar,
    aoAssumirCamera: assumirCamera,
    restaurar: () => void etapas.ir(etapas.atual(), menosMovimento() ? 0 : 450),
  };
  const desligarTeclado = ligarTeclado({ ...comandos, aposClique: estudio });
  const desligarGestos = ligarGestos({
    ...comandos,
    palco: () => medidas,
    ...(estudio && {
      estudio: {
        aoEscolher: opcoes.aoEscolher,
        aoTransformar: opcoes.aoTransformar,
        aoAncorar: opcoes.aoAncorar,
        aoAbrirMenu: opcoes.aoAbrirMenu,
        aoAbrirPeca: opcoes.aoAbrirPeca,
        modo: () => modo,
        alvosEm,
        pecaEm: (x: number, y: number) => selecao.pecasEm(x, y)[0] ?? null,
        pontoEm: selecao.pontoEm,
        planoEm: selecao.planoEm,
        bloqueada: (id: string) => !!viva?.pecas.objetos.get(id)?.locked,
        pecasDoGesto: opcoes.pecasDoGesto ?? ((id: string) => [id]),
        valores: (ids: string[]) => viva?.pecas.transformacoes(ids) ?? {},
        aplicar: transformar,
      },
    }),
  });

  return {
    carregar(nova, indice, { manterCamera = false } = {}) {
      const minha = ++geracao;
      montando = true;
      ajustes = {};
      pronto = montar(nova, indice, minha, manterCamera);
      return pronto;
    },
    async irPara(indice, duracaoMs) {
      if (!(await aguardarMontagem())) return;
      const instantaneo = menosMovimento() || !naPagina();
      await etapas.ir(indice, instantaneo ? 0 : duracaoMs);
      laco.invalidar();
      if (instantaneo) pintarAgora();
    },
    definirParametros(id, params: Valores) {
      void quandoPronto(() => {
        const objeto = viva?.pecas.objetos.get(id);
        if (!objeto) return;
        objeto.params = { ...objeto.params, ...params };
        refazer(id);
        laco.invalidar();
      });
    },
    transformar,
    definirModo(novo) {
      modo = novo;
      atualizarInteracao();
    },
    definirGirar(novo) {
      girar = novo;
      atualizarInteracao();
    },
    destacar(alvos) {
      destaque = alvos;
      aplicarDestaque();
    },
    mostrarVista: (nova: EtapaMontagem['vista'], duracaoMs) => levarCamera(vistaDaMontagem(nova), duracaoMs),
    centralizar,
    vista: () => vistaParaMontagem(vista),
    leituras(id) {
      const objeto = viva?.pecas.objetos.get(id);
      const definicao = itemOf(objeto);
      return objeto && definicao?.readings ? definicao.readings(valuesOf(objeto), viva?.optica?.lightOf(id)) : [];
    },
    async capturar(largura, altura) {
      // Outra cena pode entrar durante a espera: a foto é sempre de uma cena completa.
      while (!destruido && !(await aguardarMontagem()));
      const saida = document.createElement('canvas');
      saida.width = largura;
      saida.height = altura;
      const ctx = saida.getContext('2d');
      if (!ctx || destruido || !viva) return '';
      palco.dimensionar(largura, altura, 1);
      reserva.atual = reserva.alvo;
      desenhar(performance.now(), largura, altura);
      ctx.drawImage(canvas, 0, 0, largura, altura);
      marcas.desenhar(ctx, estadoDoPalco(largura, altura));
      medidas = { largura: 0, altura: 0, razao: 0 };
      pintarAgora();
      laco.invalidar();
      return saida.toDataURL('image/png');
    },
    definirReserva(altura) {
      reserva.alvo = Math.max(0, altura);
      laco.invalidar();
    },
    definirAtivo(novo) {
      ativo = novo;
      if (novo) laco.invalidar();
    },
    destruir() {
      if (destruido) return;
      destruido = true;
      geracao++;
      laco.parar();
      desligarGestos();
      desligarTeclado();
      observadorDeTamanho.disconnect();
      observadorDeVista.disconnect();
      document.removeEventListener('visibilitychange', aoMudarAba);
      etapas.parar();
      tarefas.clear();
      if (viva) descartar(viva);
      viva = null;
      marcas.liberar();
      selecao.liberar();
      palco.liberar();
    },
  };
}
