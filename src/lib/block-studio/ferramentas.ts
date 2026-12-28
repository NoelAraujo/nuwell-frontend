import { VISUAL_PADRAO_CAIXA } from '../blocos/caixa/visual';
import { avaliarCodigo } from './executarCodigo';
import { interpretarLinhasDestacadas } from '../blocos/codigo/linhas';
import type { Block, BlockAppearance, BlockType } from '../types';
import { t } from './i18n';
import { referenciaCorHarmonica } from '../coresHarmonicas';
import { colorLine } from './cores';
import { sessaoEstudio } from './sessao.svelte';
import { estadoEstudio } from '../state/editorStudio.svelte';
import {
  esc,
  pilha,
  acoes,
  nota,
  campoTexto,
  campoAreaTexto,
  campoNumero,
  campoCheck,
  escolhas,
} from './controlesHtml';

type Dados = Record<string, unknown>;

function dados(bloco: Block): Dados {
  return bloco.data as Dados;
}

interface OpcoesPaletaCampo {
  kind?: 'text' | 'background' | 'annotation';
  /** Onde o valor mora: `aparencia` do bloco ou `data` (ex.: cor do marcador da lista). */
  alvo?: 'dados' | 'aparencia';
  /** Amostras apontam para as cores harmônicas em vez do HEX fixo. */
  harmonica?: boolean;
}

function seletorAgrupado(rotulo: string, chave: string, atual: string, grupos: [string, [string, string][]][]): string {
  return (
    `<label class="studio-control-field"><span>${esc(rotulo)}</span><select data-k="${esc(chave)}">` +
    grupos
      .map(
        ([grupo, opcoes]) =>
          `<optgroup label="${esc(grupo)}">` +
          opcoes
            .map(
              ([valor, texto]) =>
                `<option value="${esc(valor)}" ${atual === valor ? 'selected' : ''}>${esc(texto)}</option>`,
            )
            .join('') +
          `</optgroup>`,
      )
      .join('') +
    `</select></label>`
  );
}

function paletaCampo(
  rotulo: string,
  chave: string,
  valor: string | undefined,
  { kind = 'text', alvo = 'aparencia', harmonica = false }: OpcoesPaletaCampo = {},
): string {
  const attr = alvo === 'aparencia' ? `data-ak="${esc(chave)}"` : `data-k="${esc(chave)}"`;
  // Sem cor própria o bloco segue o tema: o botão diz isso e permite voltar a ele.
  const tema = valor
    ? `<button type="button" class="quiet studio-color-reset" ${attr} data-color-reset>${esc(t('color.useTheme'))}</button>`
    : `<button type="button" class="quiet studio-color-reset" disabled>${esc(t('color.usingTheme'))}</button>`;
  return (
    `<section class="studio-color-field"><span class="studio-field-label">${esc(rotulo)}</span>` +
    colorLine({
      kind,
      value: valor ?? '',
      label: rotulo,
      inputAttrs: attr,
      swatchAttrs: (_item, i) =>
        `${attr} data-color-index="${i}" data-color-value="${esc(harmonica ? referenciaCorHarmonica(kind, i) : _item.color)}"`,
    }) +
    tema +
    `</section>`
  );
}

function escolhaConverterPara(atual: unknown, destinos: [string, string][]): string {
  return escolhas(t('field.estilo'), 'converterPara', String(atual ?? ''), destinos) + nota(t('notice.previewOnly'));
}

/** Renderiza os controles da ferramenta ativa sobre o rascunho. */
export function renderizarFerramenta(type: BlockType, toolId: string, bloco: Block): string {
  const d = dados(bloco);
  const ap = (bloco.aparencia ?? {}) as BlockAppearance;
  switch (`${type}:${toolId}`) {
    // ——— Título ———
    case 'titulo:titleContent':
      return pilha(
        campoTexto(t('field.title'), 'titulo', String(d.titulo ?? '')),
        campoCheck(t('field.showSubtitle'), 'semSubtitulo', !d.semSubtitulo),
      );
    case 'titulo:subtitle':
      return pilha(
        campoTexto(t('field.subtitle'), 'subtitulo', String(d.subtitulo ?? '')),
        campoCheck(t('field.showSubtitle'), 'semSubtitulo', !d.semSubtitulo),
      );
    case 'titulo:titleColors':
      return pilha(
        paletaCampo(t('field.titleColor'), 'corTexto', ap.corTexto),
        paletaCampo(t('field.subtitleColor'), 'corSecundaria', ap.corSecundaria),
      );
    case 'titulo:titleAlign':
      return pilha(
        escolhas(t('field.alignment'), 'alinhamento', ap.alinhamento ?? 'left', [
          ['left', t('opt.left')],
          ['center', t('opt.center')],
          ['right', t('opt.right')],
        ]),
        campoNumero(t('field.gap'), 'espaco', ap.espaco ?? 0, 0, 4, 0.1),
      );
    case 'titulo:titleStyle':
      return pilha(
        campoNumero(t('field.spacing'), 'espaco', ap.espaco ?? 0, 0, 4, 0.1),
        paletaCampo(t('field.background'), 'corFundo', ap.corFundo, { kind: 'background' }),
      );
    case 'titulo:description':
      return pilha(campoTexto(t('field.alt'), 'descricao', String(d.descricao ?? '')));
    case 'titulo:convertTitle':
      return pilha(
        escolhas(t('field.estilo'), 'tipoVisual', String(d.tipoVisual ?? 'Título'), [
          ['Título', 'Título'],
          ['Texto', 'Texto'],
          ['Caixa', 'Caixa'],
        ]),
        nota(t('notice.previewOnly')),
      );

    // ——— Texto ———
    case 'texto:edit':
      return pilha(
        campoAreaTexto(t('field.body'), 'texto', String(d.texto ?? '')),
        nota(t('notice.selectFirst')),
        campoCheck(t('field.bold'), 'negrito', Boolean(d.negrito)),
        campoCheck(t('field.italic'), 'italico', Boolean(d.italico)),
      );
    case 'texto:textColors':
      return pilha(
        paletaCampo(t('field.textColor'), 'corTexto', ap.corTexto),
        paletaCampo(t('field.highlight'), 'corSecundaria', ap.corSecundaria, { kind: 'annotation' }),
        paletaCampo(t('field.background'), 'corFundo', ap.corFundo, { kind: 'background' }),
      );
    case 'texto:spacing':
      return pilha(
        escolhas(t('field.alignment'), 'alinhamento', ap.alinhamento ?? 'left', [
          ['left', t('opt.left')],
          ['center', t('opt.center')],
          ['right', t('opt.right')],
          ['justify', t('opt.justify')],
        ]),
        escolhas(t('field.verticalAlignment'), 'alinhamentoVertical', ap.alinhamentoVertical ?? 'center', [
          ['top', t('opt.top')],
          ['center', t('opt.center')],
          ['bottom', t('opt.bottom')],
        ]),
        campoNumero(t('field.lineHeight'), 'espaco', ap.espaco ?? 0, 0, 3, 0.1),
      );
    case 'texto:convert':
      return pilha(
        escolhaConverterPara(d.converterPara, [
          ['lista', 'Lista'],
          ['caixa', 'Caixa'],
        ]),
      );

    // ——— Indicador ———
    case 'indicador:value':
      return pilha(
        campoTexto(t('field.value'), 'valor', String(d.valor ?? '')),
        campoTexto(t('field.unit'), 'unidade', String(d.unidade ?? '')),
        campoTexto(t('field.caption'), 'legenda', String(d.legenda ?? '')),
      );
    case 'indicador:numberFormat':
      return pilha(
        campoNumero(t('field.decimals'), 'casasDecimais', Number(d.casasDecimais ?? 0), 0, 4),
        escolhas(t('field.separator'), 'separador', String(d.separador ?? 'dot'), [
          ['dot', t('opt.point')],
          ['dot-comma', t('opt.dot')],
        ]),
        escolhas(t('field.unitPosition'), 'posicaoUnidade', String(d.posicaoUnidade ?? 'after'), [
          ['after', t('opt.after')],
          ['before', t('opt.before')],
        ]),
      );
    case 'indicador:textColors':
      return pilha(
        paletaCampo(t('field.value'), 'corTexto', ap.corTexto),
        paletaCampo(t('field.caption'), 'corSecundaria', ap.corSecundaria),
      );
    case 'indicador:progress':
      return pilha(
        campoNumero(t('field.min'), 'minimo', Number(d.minimo ?? 0), -100, 100),
        campoNumero(t('field.max'), 'maximo', Number(d.maximo ?? 100), 1, 1000),
        paletaCampo(t('field.progressColor'), 'corSecundaria', ap.corSecundaria, { kind: 'annotation' }),
      );
    case 'indicador:spacing':
      return pilha(
        escolhas(t('field.alignment'), 'alinhamento', ap.alinhamento ?? 'center', [
          ['left', t('opt.left')],
          ['center', t('opt.center')],
          ['right', t('opt.right')],
        ]),
        escolhas(t('field.verticalAlignment'), 'alinhamentoVertical', ap.alinhamentoVertical ?? 'center', [
          ['top', t('opt.top')],
          ['center', t('opt.center')],
          ['bottom', t('opt.bottom')],
        ]),
      );

    // ——— Figura ——— (módulo dedicado)
    // ——— Lista ———
    // Itens, marcadores e espaçamento são componentes Svelte (lista/ListaControles).
    case 'lista:items':
    case 'lista:listTitle':
    case 'lista:markers':
    case 'lista:spacing':
      return '';
    case 'lista:textColors':
      // `corSecundaria` pinta o título da lista (ver block-appearance.css).
      return pilha(
        nota(t('color.harmonicHint')),
        paletaCampo(t('field.textColor'), 'corTexto', ap.corTexto, { harmonica: true }),
        paletaCampo(t('field.titleColor'), 'corSecundaria', ap.corSecundaria, { harmonica: true }),
        paletaCampo(
          t('list.markerColor'),
          'corMarcador',
          typeof d.corMarcador === 'string' ? d.corMarcador : undefined,
          { kind: 'annotation', alvo: 'dados', harmonica: true },
        ),
      );
    case 'lista:convert':
      return pilha(
        escolhaConverterPara(d.converterPara, [
          ['texto', 'Texto'],
          ['caixa', 'Caixa'],
        ]),
      );

    // ——— Equação ——— os controles são componentes Svelte (EquacaoControles).
    case 'equacao:latex':
    case 'equacao:annotate':
    case 'equacao:plot':
    case 'equacao:steps':
      return '';

    // ——— Citação ———
    case 'citacao:quoteText':
      return pilha(
        campoAreaTexto(t('field.text'), 'texto', String(d.texto ?? '')),
        campoTexto(t('field.author'), 'fonte', String(d.fonte ?? '')),
      );
    case 'citacao:quoteStyle':
      return pilha(
        escolhas(t('field.quoteStyle'), 'estiloCitacao', String(d.estiloCitacao ?? 'simple'), [
          ['quoteDecorative', t('opt.quoteDecorative')],
          ['sideBand', t('opt.sideBand')],
          ['simple', t('opt.simple')],
        ]),
        escolhas(t('field.alignment'), 'alinhamento', ap.alinhamento ?? 'left', [
          ['left', t('opt.left')],
          ['center', t('opt.center')],
          ['right', t('opt.right')],
          ['justify', t('opt.justify')],
        ]),
        escolhas(t('field.verticalAlignment'), 'alinhamentoVertical', ap.alinhamentoVertical ?? 'top', [
          ['top', t('opt.top')],
          ['center', t('opt.center')],
          ['bottom', t('opt.bottom')],
        ]),
      );
    case 'citacao:textColors':
      return pilha(
        paletaCampo(t('field.textColor'), 'corTexto', ap.corTexto),
        paletaCampo(t('field.author'), 'corSecundaria', ap.corSecundaria),
      );
    case 'citacao:convert':
      return pilha(
        escolhaConverterPara(d.converterPara, [
          ['texto', 'Texto'],
          ['caixa', 'Caixa'],
        ]),
      );

    // ——— Código ———
    case 'codigo:editCode':
      return pilha(
        campoTexto(t('field.title'), 'titulo', String(d.titulo ?? '')),
        campoTexto(t('field.language'), 'linguagem', String(d.linguagem ?? '')),
        campoAreaTexto(
          t('field.code'),
          'codigo',
          String(d.codigo ?? ''),
          'spellcheck="false" autocapitalize="off" autocomplete="off"',
        ),
      );
    case 'codigo:highlightLines':
      return pilha(
        campoTexto(
          t('field.highlight'),
          'linhasDestacadas',
          Array.isArray(d.linhasDestacadas) ? d.linhasDestacadas.join(', ') : '',
        ),
        nota(t('code.linesHint')),
        campoCheck(t('field.lineNumbers'), 'numeracao', d.numeracao === true),
        campoCheck(t('field.wrap'), 'quebraDeLinha', d.quebraDeLinha === true),
        campoCheck(t('code.compact'), 'compacto', d.compacto === true),
      );
    case 'codigo:run':
      return pilha(
        campoCheck(t('code.allowRun'), 'executar', d.executar !== false),
        nota(t('notice.runtimeLocal')),
        acoes(`<button type="button" data-action="run-code">${esc(t('tool.run'))}</button>`),
        `<pre class="studio-control-note" data-run-output></pre>`,
      );
    case 'codigo:activities': {
      const ativ = (typeof d.atividades === 'object' && d.atividades !== null ? d.atividades : {}) as Record<
        string,
        unknown
      >;
      return pilha(
        campoCheck(t('code.activitiesTyping'), 'atividades.typing', ativ.typing !== false),
        campoCheck(t('code.activitiesReconstruction'), 'atividades.reconstruction', ativ.reconstruction !== false),
        campoNumero(
          t('code.durationSeconds'),
          'atividades.durationSeconds',
          typeof ativ.durationSeconds === 'number' ? ativ.durationSeconds : 600,
          30,
          7200,
          30,
        ),
        campoNumero(
          t('code.maxStudents'),
          'atividades.maxStudents',
          typeof ativ.maxStudents === 'number' ? ativ.maxStudents : 45,
          1,
          1000,
          1,
        ),
        nota(t('code.activitiesPreview')),
      );
    }
    // ——— Caixa ———
    case 'caixa:titleContent':
      return pilha(
        campoTexto(t('field.title'), 'titulo', String(d.titulo ?? '')),
        campoAreaTexto(t('field.body'), 'texto', String(d.texto ?? '')),
      );
    case 'caixa:boxStyle':
      return pilha(
        escolhas(t('field.estilo'), 'estilo', String(d.estilo ?? 'normal'), [
          ['normal', t('opt.normal')],
          ['alerta', t('opt.alerta')],
          ['exemplo', t('opt.exemplo')],
        ]),
        escolhas(t('field.boxVisual'), 'visual', String(d.visual ?? VISUAL_PADRAO_CAIXA), [
          ['moldura', t('opt.boxFrame')],
          ['sublinhado', t('opt.boxUnderline')],
          ['sombra', t('opt.boxShadow')],
          ['faixa', t('opt.boxBand')],
          ['cantoneiras', t('opt.boxCorners')],
          ['tonal', t('opt.boxTonal')],
          ['capsula', t('opt.boxPill')],
          ['regua', t('opt.boxTopRule')],
        ]),
      );
    case 'movimento:movimentoCena':
      return pilha(
        escolhas('Renderização', 'motor', String(d.motor ?? 'formas'), [
          ['formas', '2D · Formas'],
          ['formas3d', '3D · Formas 3D'],
        ]),
        escolhas(t('movimento.cena'), 'cena', String(d.cena ?? 'obliquo'), [
          ['mru', 'MRU'],
          ['mruv', 'MRUV'],
          ['obliquo', 'Lançamento oblíquo'],
          ['circular', 'Movimento circular'],
          ['pendulo', 'Pêndulo simples'],
          ['plano-inclinado', 'Plano inclinado'],
        ]),
        seletorAgrupado(t('movimento.corpo'), 'corpo', String(d.corpo ?? 'esfera'), [
          [
            t('movimento.grupo.parabola'),
            [
              ['basquete', t('movimento.corpo.basquete')],
              ['futebol', t('movimento.corpo.futebol')],
              ['golfinho', t('movimento.corpo.golfinho')],
              ['aguia', t('movimento.corpo.aguia')],
            ],
          ],
          [
            t('movimento.grupo.aero'),
            [
              ['satelite-real', t('movimento.corpo.satelite-real')],
              ['falcon9', t('movimento.corpo.falcon9')],
              ['aviao', t('movimento.corpo.aviao')],
              ['helicoptero', t('movimento.corpo.helicoptero')],
            ],
          ],
          [
            t('movimento.grupo.veiculos'),
            [
              ['maria-fumaca', t('movimento.corpo.maria-fumaca')],
              ['trem-bala', t('movimento.corpo.trem-bala')],
              ['formula1', t('movimento.corpo.formula1')],
              ['esportivo', t('movimento.corpo.esportivo')],
              ['van', t('movimento.corpo.van')],
              ['moto', t('movimento.corpo.moto')],
              ['bicicleta', t('movimento.corpo.bicicleta')],
              ['skate', t('movimento.corpo.skate')],
              ['navio', t('movimento.corpo.navio')],
              ['caixa-carga', t('movimento.corpo.caixa-carga')],
            ],
          ],
          [
            t('movimento.grupo.animais'),
            [
              ['guepardo', t('movimento.corpo.guepardo')],
              ['zebra', t('movimento.corpo.zebra')],
              ['cavalo', t('movimento.corpo.cavalo')],
              ['capivara', t('movimento.corpo.capivara')],
              ['tartaruga', t('movimento.corpo.tartaruga')],
              ['barata-real', t('movimento.corpo.barata-real')],
            ],
          ],
          [
            t('movimento.grupo.classicos'),
            [
              ['esfera', t('movimento.corpo.esfera')],
              ['bola', t('movimento.corpo.bola')],
              ['carrinho', t('movimento.corpo.carrinho')],
              ['barata', t('movimento.corpo.barata')],
              ['foguete', t('movimento.corpo.foguete')],
              ['caixa', t('movimento.corpo.caixa')],
              ['satelite', t('movimento.corpo.satelite')],
              ['disco', t('movimento.corpo.disco')],
            ],
          ],
        ]),
        escolhas(t('movimento.estilo'), 'estilo', String(d.estilo ?? 'classico'), [
          ['classico', t('movimento.estilo.classico')],
          ['estroboscopico', t('movimento.estilo.estroboscopico')],
          ['quadro-negro', t('movimento.estilo.quadro')],
          ['tecnico', t('movimento.estilo.tecnico')],
        ]),
        campoTexto(t('movimento.titulo'), 'titulo', String(d.titulo ?? '')),
        d.cena === 'pendulo' ? '' : campoNumero(t('movimento.v0'), 'v0', Number(d.v0 ?? 18), 0, 40, 0.5),
        d.cena === 'mruv'
          ? campoNumero(t('movimento.aceleracao'), 'aceleracao', Number(d.aceleracao ?? 3), -10, 10, 0.5)
          : '',
        ['obliquo', 'pendulo', 'plano-inclinado'].includes(String(d.cena ?? 'obliquo'))
          ? campoNumero(t('movimento.angulo'), 'angulo', Number(d.angulo ?? 42), 5, 85, 1) +
              campoNumero(t('movimento.gravidade'), 'gravidade', Number(d.gravidade ?? 9.8), 1, 25, 0.1)
          : '',
        ['circular', 'pendulo'].includes(String(d.cena))
          ? campoNumero(t('movimento.raio'), 'raio', Number(d.raio ?? 145), 60, 200, 5)
          : '',
        escolhas(t('movimento.reproducao'), 'reproducao', String(d.reproducao ?? 'continuo'), [
          ['continuo', t('movimento.reproducao.continuo')],
          ['passos', t('movimento.reproducao.passos')],
        ]),
        campoNumero(t('movimento.passos'), 'passos', Number(d.passos ?? 7), 2, 12, 1),
      );
    case 'movimento:movimentoExibir':
      return pilha(
        campoCheck(t('movimento.trajetoria'), 'mostrarTrajetoria', d.mostrarTrajetoria !== false),
        campoCheck(t('movimento.vetores'), 'mostrarVetores', d.mostrarVetores !== false),
        campoCheck(t('movimento.grade'), 'mostrarGrade', d.mostrarGrade !== false),
        campoCheck(t('movimento.quadriculado'), 'quadriculado', d.quadriculado === true),
        campoCheck(t('movimento.rotulos'), 'mostrarRotulos', d.mostrarRotulos !== false),
        campoCheck(t('movimento.girarCamera'), 'girarCamera', d.girarCamera === true),
      );
    case 'caixa:textColors':
      return pilha(
        paletaCampo(t('field.background'), 'corFundo', ap.corFundo, { kind: 'background' }),
        paletaCampo(t('field.titleColor'), 'corTexto', ap.corTexto),
        paletaCampo(t('field.borderColor'), 'borda', ap.borda, { kind: 'annotation' }),
      );
    case 'caixa:padding':
      return pilha(
        escolhas(t('field.alignment'), 'alinhamento', ap.alinhamento ?? 'left', [
          ['left', t('opt.left')],
          ['center', t('opt.center')],
          ['right', t('opt.right')],
          ['justify', t('opt.justify')],
        ]),
        escolhas(t('field.verticalAlignment'), 'alinhamentoVertical', ap.alinhamentoVertical ?? 'top', [
          ['top', t('opt.top')],
          ['center', t('opt.center')],
          ['bottom', t('opt.bottom')],
        ]),
        campoNumero(t('field.spacing'), 'espaco', ap.espaco ?? 0, 0, 2, 0.1),
      );
    case 'caixa:convert':
      return pilha(
        escolhaConverterPara(d.converterPara, [
          ['texto', 'Texto'],
          ['lista', 'Lista'],
        ]),
      );

    // ——— Fonte ———
    case 'fonte:editSource':
      return pilha(campoAreaTexto(t('field.latex'), 'codigo', String(d.codigo ?? '')));
    case 'fonte:diagnosis':
      return pilha(campoTexto(t('field.motivo'), 'motivo', String(d.motivo ?? '')), nota(t('notice.sourcePreserved')));
    case 'fonte:manualCopy':
      return pilha(
        campoAreaTexto(t('field.latex'), 'codigo', String(d.codigo ?? '')),
        acoes(`<button type="button" data-action="copy-source">${esc(t('action.copy'))}</button>`),
      );
    case 'fonte:convert':
      return pilha(
        campoCheck(t('field.keepSource'), 'manterFonte', d.manterFonte !== false),
        nota(t('notice.previewOnly')),
      );

    default:
      return pilha(nota(t('studio.local')));
  }
}

const CHAVES_DE_APARENCIA_ESCOLHA = new Set(['alinhamento', 'alinhamentoVertical', 'espaco']);

/** Grava um campo `data-k` no rascunho. */
function aplicarCampo(elemento: HTMLElement, valor: string | boolean | number) {
  const chave = elemento.dataset.k;
  const rascunho = sessaoEstudio.rascunho;
  if (!chave || !rascunho) return;
  if (CHAVES_DE_APARENCIA_ESCOLHA.has(chave)) {
    sessaoEstudio.atualizarAparencia({ [chave]: valor } as Partial<BlockAppearance>);
    return;
  }
  const d = dados(rascunho);
  const ehCodigo = rascunho.type === 'codigo';
  if (ehCodigo && chave === 'linhasDestacadas' && elemento instanceof HTMLInputElement) {
    const linhas = interpretarLinhasDestacadas(String(valor), String(d.codigo ?? '').split('\n').length);
    elemento.setCustomValidity(linhas === null ? t('code.linesInvalid') : '');
    elemento.setAttribute('aria-invalid', String(linhas === null));
    if (linhas === null) {
      estadoEstudio.mensagem = t('code.linesInvalid');
      return;
    }
    estadoEstudio.mensagem = '';
    sessaoEstudio.atualizarDados({ linhasDestacadas: linhas });
    return;
  }
  if (ehCodigo && chave.startsWith('atividades.')) {
    const subchave = chave.slice('atividades.'.length);
    const atual = (typeof d.atividades === 'object' && d.atividades !== null ? d.atividades : {}) as Record<
      string,
      unknown
    >;
    const convertido =
      subchave === 'durationSeconds' || subchave === 'maxStudents' ? Math.round(Number(valor)) : Boolean(valor);
    sessaoEstudio.atualizarDados({ atividades: { ...atual, [subchave]: convertido } });
    return;
  }
  if (ehCodigo && chave === 'codigo') {
    const total = String(valor).split('\n').length;
    const destaques = Array.isArray(d.linhasDestacadas) ? (d.linhasDestacadas as number[]) : [];
    const existentes = destaques.filter((linha) => linha <= total);
    if (existentes.length !== destaques.length) {
      sessaoEstudio.atualizarDados({ codigo: valor, linhasDestacadas: existentes });
      estadoEstudio.mensagem = t('code.linesRemoved');
      return;
    }
  }
  // Campos que o modelo ainda não persiste: guardamos como extras em `data`
  // (o codec NDJSON preserva chaves desconhecidas em `d`).
  sessaoEstudio.atualizarDados({ [chave]: valor });
}

function aplicarAparencia(elemento: HTMLElement, valor: string | number | boolean | undefined) {
  const chave = elemento.dataset.ak;
  if (!chave) return;
  sessaoEstudio.atualizarAparencia({ [chave]: valor } as Partial<BlockAppearance>);
}

/** Roteia o valor para aparência (`data-ak`) ou dados (`data-k`). */
function aplicarValor(elemento: HTMLElement, valor: string | number | boolean) {
  if (elemento.dataset.ak) aplicarAparencia(elemento, valor);
  else aplicarCampo(elemento, valor);
}

function eventoAlvo(event: Event): HTMLElement | null {
  return event.target instanceof HTMLElement ? event.target : null;
}

function onInput(event: Event) {
  const elemento = eventoAlvo(event);
  if (!elemento || !sessaoEstudio.rascunho) return;
  if (elemento instanceof HTMLInputElement && elemento.type === 'color') {
    const hex = elemento.value;
    aplicarValor(elemento, hex);
    elemento
      .closest('.studio-color-line')
      ?.querySelector('[data-studio-color-hex]')
      ?.replaceChildren(hex.toUpperCase());
    return;
  }
  if (elemento instanceof HTMLInputElement && elemento.type === 'range') {
    const valor = Number(elemento.value);
    const rotulo = elemento.closest('label')?.querySelector('span');
    if (rotulo) {
      const base = rotulo.textContent?.split('·')[0]?.trim() ?? '';
      rotulo.textContent = `${base} · ${valor}`;
    }
    aplicarValor(elemento, valor);
    return;
  }
  if (elemento instanceof HTMLTextAreaElement || (elemento instanceof HTMLInputElement && elemento.type === 'text')) {
    aplicarValor(elemento, elemento.value);
  }
}

function onChange(event: Event) {
  const elemento = eventoAlvo(event);
  if (!elemento || !sessaoEstudio.rascunho) return;
  if (!(elemento instanceof HTMLInputElement) || elemento.type !== 'checkbox') return;
  const chave = elemento.dataset.k;
  if (!chave) return;
  if (chave === 'semSubtitulo') {
    sessaoEstudio.atualizarDados(
      { semSubtitulo: !elemento.checked ? true : undefined },
      !elemento.checked ? [] : ['semSubtitulo'],
    );
    return;
  }
  sessaoEstudio.atualizarDados({ [chave]: elemento.checked });
}

function aplicarEscolha(botao: HTMLButtonElement, escolha: string) {
  const valor = botao.dataset.v ?? '';
  botao
    .closest('.studio-control-choice')
    ?.querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', String(b === botao)));
  if (CHAVES_DE_APARENCIA_ESCOLHA.has(escolha)) {
    sessaoEstudio.atualizarAparencia({
      [escolha]: escolha === 'espaco' ? Number(valor) : valor,
    } as Partial<BlockAppearance>);
  } else {
    sessaoEstudio.atualizarDados({ [escolha]: valor });
  }
}

function copiarFonte(d: Dados) {
  void navigator.clipboard?.writeText(String(d.codigo ?? ''));
}

async function executarCodigo(d: Dados, raiz: HTMLElement, sinal?: AbortSignal) {
  const saida = raiz.querySelector('[data-run-output]');
  const texto = await avaliarCodigo(String(d.codigo ?? ''), String(d.linguagem ?? ''), sinal);
  if (saida && !sinal?.aborted && raiz.isConnected) saida.textContent = texto;
}

function executarAcao(acao: string, d: Dados, raiz: HTMLElement, sinal?: AbortSignal) {
  if (acao === 'copy-source') copiarFonte(d);
  else if (acao === 'run-code') void executarCodigo(d, raiz, sinal);
}

/** Delegação de eventos dos controles → mutação no rascunho. */
export function ligarControles(raiz: HTMLElement, _preview?: HTMLElement): () => void {
  let execucao: AbortController | null = null;

  function onClick(event: Event) {
    const elemento = eventoAlvo(event);
    if (!elemento || !sessaoEstudio.rascunho) return;
    const botao = elemento.closest('button');
    if (!botao) return;

    const escolha = botao.dataset.choice;
    if (escolha) {
      aplicarEscolha(botao, escolha);
      return;
    }
    // Amostras da paleta (`paletaCampo`): o rascunho muda e os controles se redesenham.
    if (botao.dataset.colorValue !== undefined) {
      aplicarValor(botao, botao.dataset.colorValue);
      return;
    }
    if (botao.hasAttribute('data-color-reset')) {
      if (botao.dataset.ak) aplicarAparencia(botao, undefined);
      else if (botao.dataset.k) sessaoEstudio.atualizarDados({}, [botao.dataset.k]);
      return;
    }
    const acao = botao.dataset.action;
    if (!acao) return;
    if (acao === 'run-code') {
      execucao?.abort();
      execucao = new AbortController();
    }
    executarAcao(acao, dados(sessaoEstudio.rascunho), raiz, execucao?.signal);
  }

  raiz.addEventListener('input', onInput);
  raiz.addEventListener('change', onChange);
  raiz.addEventListener('click', onClick);
  return () => {
    execucao?.abort();
    raiz.removeEventListener('input', onInput);
    raiz.removeEventListener('change', onChange);
    raiz.removeEventListener('click', onClick);
  };
}
