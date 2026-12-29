import { VISUAL_PADRAO_CAIXA } from '../blocos/caixa/visual';
import { LIMITES_MOVIMENTO, PADROES_MOVIMENTO } from '../blocos/movimento/modelo';
import { GRUPOS_CORPOS_MOVIMENTO } from '../blocos/movimento/sprites';
import {
  acoes,
  campoAreaTexto,
  campoCheck,
  campoNumero,
  campoTexto,
  esc,
  escolhas,
  nota,
  pilha,
  seletor,
  seletorAgrupado,
} from './controlesHtml';
import {
  escolhaConverterPara,
  escolhasAlinhamentoHorizontal,
  escolhasAlinhamentoVertical,
  paletaCampo,
  type RenderizadorFerramenta,
} from './ferramentasComuns';
import { t } from './i18n';

const vazio: RenderizadorFerramenta = () => '';

/** Mapa de renderizadores de controles HTML por chave `tipo:ferramenta`. */
export const RENDERIZADORES_FERRAMENTA: Record<string, RenderizadorFerramenta> = {
  // ——— Título ———
  'titulo:titleContent': ({ d }) =>
    pilha(
      campoTexto(t('field.title'), 'titulo', String(d.titulo ?? '')),
      campoCheck(t('field.showSubtitle'), 'semSubtitulo', !d.semSubtitulo),
    ),
  'titulo:subtitle': ({ d }) =>
    pilha(
      campoTexto(t('field.subtitle'), 'subtitulo', String(d.subtitulo ?? '')),
      campoCheck(t('field.showSubtitle'), 'semSubtitulo', !d.semSubtitulo),
    ),
  'titulo:titleColors': ({ ap }) =>
    pilha(
      paletaCampo(t('field.titleColor'), 'corTexto', ap.corTexto),
      paletaCampo(t('field.subtitleColor'), 'corSecundaria', ap.corSecundaria),
    ),
  'titulo:titleAlign': ({ ap }) =>
    pilha(
      escolhasAlinhamentoHorizontal(ap.alinhamento ?? 'left'),
      campoNumero(t('field.gap'), 'espaco', ap.espaco ?? 0, 0, 4, 0.1),
    ),
  'titulo:titleStyle': ({ ap }) =>
    pilha(
      campoNumero(t('field.spacing'), 'espaco', ap.espaco ?? 0, 0, 4, 0.1),
      paletaCampo(t('field.background'), 'corFundo', ap.corFundo, { kind: 'background' }),
    ),
  'titulo:description': ({ d }) => pilha(campoTexto(t('field.alt'), 'descricao', String(d.descricao ?? ''))),
  'titulo:convertTitle': ({ d }) =>
    pilha(
      escolhas(t('field.estilo'), 'tipoVisual', String(d.tipoVisual ?? 'Título'), [
        ['Título', 'Título'],
        ['Texto', 'Texto'],
        ['Caixa', 'Caixa'],
      ]),
      nota(t('notice.previewOnly')),
    ),

  // ——— Texto ———
  'texto:edit': ({ d }) =>
    pilha(
      campoAreaTexto(t('field.body'), 'texto', String(d.texto ?? '')),
      nota(t('notice.selectFirst')),
      campoCheck(t('field.bold'), 'negrito', Boolean(d.negrito)),
      campoCheck(t('field.italic'), 'italico', Boolean(d.italico)),
    ),
  'texto:textColors': ({ ap }) =>
    pilha(
      paletaCampo(t('field.textColor'), 'corTexto', ap.corTexto),
      paletaCampo(t('field.highlight'), 'corSecundaria', ap.corSecundaria, { kind: 'annotation' }),
      paletaCampo(t('field.background'), 'corFundo', ap.corFundo, { kind: 'background' }),
    ),
  'texto:spacing': ({ ap }) =>
    pilha(
      escolhasAlinhamentoHorizontal(ap.alinhamento ?? 'left', true),
      escolhasAlinhamentoVertical(ap.alinhamentoVertical ?? 'center'),
      campoNumero(t('field.lineHeight'), 'espaco', ap.espaco ?? 0, 0, 3, 0.1),
    ),
  'texto:convert': ({ d }) =>
    pilha(
      escolhaConverterPara(d.converterPara, [
        ['lista', 'Lista'],
        ['caixa', 'Caixa'],
      ]),
    ),

  // ——— Indicador ———
  'indicador:value': ({ d }) =>
    pilha(
      campoTexto(t('field.value'), 'valor', String(d.valor ?? '')),
      campoTexto(t('field.unit'), 'unidade', String(d.unidade ?? '')),
      campoTexto(t('field.caption'), 'legenda', String(d.legenda ?? '')),
    ),
  'indicador:numberFormat': ({ d }) =>
    pilha(
      campoNumero(t('field.decimals'), 'casasDecimais', Number(d.casasDecimais ?? 0), 0, 4),
      escolhas(t('field.separator'), 'separador', String(d.separador ?? 'dot'), [
        ['dot', t('opt.point')],
        ['dot-comma', t('opt.dot')],
      ]),
      escolhas(t('field.unitPosition'), 'posicaoUnidade', String(d.posicaoUnidade ?? 'after'), [
        ['after', t('opt.after')],
        ['before', t('opt.before')],
      ]),
    ),
  'indicador:textColors': ({ ap }) =>
    pilha(
      paletaCampo(t('field.value'), 'corTexto', ap.corTexto),
      paletaCampo(t('field.caption'), 'corSecundaria', ap.corSecundaria),
    ),
  'indicador:progress': ({ d, ap }) =>
    pilha(
      campoNumero(t('field.min'), 'minimo', Number(d.minimo ?? 0), -100, 100),
      campoNumero(t('field.max'), 'maximo', Number(d.maximo ?? 100), 1, 1000),
      paletaCampo(t('field.progressColor'), 'corSecundaria', ap.corSecundaria, { kind: 'annotation' }),
    ),
  'indicador:spacing': ({ ap }) =>
    pilha(
      escolhasAlinhamentoHorizontal(ap.alinhamento ?? 'center'),
      escolhasAlinhamentoVertical(ap.alinhamentoVertical ?? 'center'),
    ),

  // ——— Lista (itens/marcadores/espaçamento são componentes Svelte) ———
  'lista:items': vazio,
  'lista:listTitle': vazio,
  'lista:markers': vazio,
  'lista:spacing': vazio,
  'lista:textColors': ({ d, ap }) =>
    // `corSecundaria` pinta o título da lista (ver block-appearance.css).
    pilha(
      nota(t('color.harmonicHint')),
      paletaCampo(t('field.textColor'), 'corTexto', ap.corTexto, { harmonica: true }),
      paletaCampo(t('field.titleColor'), 'corSecundaria', ap.corSecundaria, { harmonica: true }),
      paletaCampo(
        t('list.markerColor'),
        'corMarcador',
        typeof d.corMarcador === 'string' ? d.corMarcador : undefined,
        { kind: 'annotation', alvo: 'dados', harmonica: true },
      ),
    ),
  'lista:convert': ({ d }) =>
    pilha(
      escolhaConverterPara(d.converterPara, [
        ['texto', 'Texto'],
        ['caixa', 'Caixa'],
      ]),
    ),

  // ——— Equação (controles Svelte em EquacaoControles) ———
  'equacao:latex': vazio,
  'equacao:annotate': vazio,
  'equacao:plot': vazio,
  'equacao:steps': vazio,

  // ——— Citação ———
  'citacao:quoteText': ({ d }) =>
    pilha(
      campoAreaTexto(t('field.text'), 'texto', String(d.texto ?? '')),
      campoTexto(t('field.author'), 'fonte', String(d.fonte ?? '')),
    ),
  'citacao:quoteStyle': ({ d, ap }) =>
    pilha(
      escolhas(t('field.quoteStyle'), 'estiloCitacao', String(d.estiloCitacao ?? 'simple'), [
        ['quoteDecorative', t('opt.quoteDecorative')],
        ['sideBand', t('opt.sideBand')],
        ['simple', t('opt.simple')],
      ]),
      escolhasAlinhamentoHorizontal(ap.alinhamento ?? 'left', true),
      escolhasAlinhamentoVertical(ap.alinhamentoVertical ?? 'top'),
    ),
  'citacao:textColors': ({ ap }) =>
    pilha(
      paletaCampo(t('field.textColor'), 'corTexto', ap.corTexto),
      paletaCampo(t('field.author'), 'corSecundaria', ap.corSecundaria),
    ),
  'citacao:convert': ({ d }) =>
    pilha(
      escolhaConverterPara(d.converterPara, [
        ['texto', 'Texto'],
        ['caixa', 'Caixa'],
      ]),
    ),

  // ——— Código ———
  'codigo:editCode': ({ d }) =>
    pilha(
      campoTexto(t('field.title'), 'titulo', String(d.titulo ?? '')),
      campoTexto(t('field.language'), 'linguagem', String(d.linguagem ?? '')),
      campoAreaTexto(
        t('field.code'),
        'codigo',
        String(d.codigo ?? ''),
        'spellcheck="false" autocapitalize="off" autocomplete="off"',
      ),
    ),
  'codigo:highlightLines': ({ d }) =>
    pilha(
      campoTexto(
        t('field.highlight'),
        'linhasDestacadas',
        Array.isArray(d.linhasDestacadas) ? d.linhasDestacadas.join(', ') : '',
      ),
      nota(t('code.linesHint')),
      campoCheck(t('field.lineNumbers'), 'numeracao', d.numeracao === true),
      campoCheck(t('field.wrap'), 'quebraDeLinha', d.quebraDeLinha === true),
      campoCheck(t('code.compact'), 'compacto', d.compacto === true),
    ),
  'codigo:run': ({ d }) =>
    pilha(
      campoCheck(t('code.allowRun'), 'executar', d.executar !== false),
      nota(t('notice.runtimeLocal')),
      acoes(`<button type="button" data-action="run-code">${esc(t('tool.run'))}</button>`),
      `<pre class="studio-control-note" data-run-output></pre>`,
    ),
  'codigo:activities': ({ d }) => {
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
  },

  // ——— Caixa ———
  'caixa:titleContent': ({ d }) =>
    pilha(
      campoTexto(t('field.title'), 'titulo', String(d.titulo ?? '')),
      campoAreaTexto(t('field.body'), 'texto', String(d.texto ?? '')),
    ),
  'caixa:boxStyle': ({ d }) =>
    pilha(
      escolhas(t('field.estilo'), 'estilo', String(d.estilo ?? 'normal'), [
        ['normal', t('opt.normal')],
        ['alerta', t('opt.alerta')],
        ['exemplo', t('opt.exemplo')],
      ]),
      seletor(t('field.boxVisual'), 'visual', String(d.visual ?? VISUAL_PADRAO_CAIXA), [
        ['moldura', t('opt.boxFrame')],
        ['sublinhado', t('opt.boxUnderline')],
        ['sombra', t('opt.boxShadow')],
        ['faixa', t('opt.boxBand')],
        ['cantoneiras', t('opt.boxCorners')],
        ['tonal', t('opt.boxTonal')],
        ['capsula', t('opt.boxPill')],
        ['elevada', t('opt.boxElevated')],
        ['regua', t('opt.boxTopRule')],
      ]),
    ),
  'caixa:textColors': ({ ap }) =>
    pilha(
      paletaCampo(t('field.background'), 'corFundo', ap.corFundo, { kind: 'background' }),
      paletaCampo(t('field.titleColor'), 'corTexto', ap.corTexto),
      paletaCampo(t('field.borderColor'), 'borda', ap.borda, { kind: 'annotation' }),
    ),
  'caixa:padding': ({ ap }) =>
    pilha(
      escolhasAlinhamentoHorizontal(ap.alinhamento ?? 'left', true),
      escolhasAlinhamentoVertical(ap.alinhamentoVertical ?? 'top'),
      campoNumero(t('field.spacing'), 'espaco', ap.espaco ?? 0, 0, 2, 0.1),
    ),
  'caixa:convert': ({ d }) =>
    pilha(
      escolhaConverterPara(d.converterPara, [
        ['texto', 'Texto'],
        ['lista', 'Lista'],
      ]),
    ),

  // ——— Movimento ———
  'movimento:movimentoCena': ({ d }) => {
    const cenaAtual = String(d.cena ?? PADROES_MOVIMENTO.cena);
    const gruposCorpos: [string, [string, string][]][] = GRUPOS_CORPOS_MOVIMENTO.map(([grupo, ids]) => [
      t(`movimento.grupo.${grupo}`),
      ids.map((id) => [id, t(`movimento.corpo.${id}`)] as [string, string]),
    ]);
    return pilha(
      escolhas(t('movimento.motor'), 'motor', String(d.motor ?? PADROES_MOVIMENTO.motor), [
        ['formas', t('movimento.motor.2d')],
        ['formas3d', t('movimento.motor.3d')],
      ]),
      escolhas(t('movimento.cena'), 'cena', cenaAtual, [
        ['mru', 'MRU'],
        ['mruv', 'MRUV'],
        ['obliquo', t('movimento.cena.obliquo')],
        ['circular', t('movimento.cena.circular')],
        ['pendulo', t('movimento.cena.pendulo')],
        ['plano-inclinado', t('movimento.cena.rampa')],
      ]),
      seletorAgrupado(t('movimento.corpo'), 'corpo', String(d.corpo ?? PADROES_MOVIMENTO.corpo), gruposCorpos),
      escolhas(t('movimento.estilo'), 'estilo', String(d.estilo ?? PADROES_MOVIMENTO.estilo), [
        ['classico', t('movimento.estilo.classico')],
        ['estroboscopico', t('movimento.estilo.estroboscopico')],
        ['quadro-negro', t('movimento.estilo.quadro')],
        ['tecnico', t('movimento.estilo.tecnico')],
      ]),
      campoTexto(t('movimento.titulo'), 'titulo', String(d.titulo ?? '')),
      cenaAtual === 'pendulo'
        ? ''
        : campoNumero(t('movimento.v0'), 'v0', Number(d.v0 ?? PADROES_MOVIMENTO.v0), LIMITES_MOVIMENTO.v0.min, 40, 0.5),
      cenaAtual === 'mruv'
        ? campoNumero(t('movimento.aceleracao'), 'aceleracao', Number(d.aceleracao ?? PADROES_MOVIMENTO.aceleracao), -10, 10, 0.5)
        : '',
      ['obliquo', 'pendulo', 'plano-inclinado'].includes(cenaAtual)
        ? campoNumero(
            t('movimento.angulo'),
            'angulo',
            Number(d.angulo ?? PADROES_MOVIMENTO.angulo),
            LIMITES_MOVIMENTO.angulo.min,
            LIMITES_MOVIMENTO.angulo.max,
            1,
          ) +
            campoNumero(
              t('movimento.gravidade'),
              'gravidade',
              Number(d.gravidade ?? PADROES_MOVIMENTO.gravidade),
              LIMITES_MOVIMENTO.gravidade.min,
              LIMITES_MOVIMENTO.gravidade.max,
              0.1,
            )
        : '',
      ['circular', 'pendulo'].includes(cenaAtual)
        ? campoNumero(
            t('movimento.raio'),
            'raio',
            Number(d.raio ?? PADROES_MOVIMENTO.raio),
            LIMITES_MOVIMENTO.raio.min,
            LIMITES_MOVIMENTO.raio.max,
            5,
          )
        : '',
      escolhas(t('movimento.reproducao'), 'reproducao', String(d.reproducao ?? PADROES_MOVIMENTO.reproducao), [
        ['continuo', t('movimento.reproducao.continuo')],
        ['passos', t('movimento.reproducao.passos')],
      ]),
      campoNumero(
        t('movimento.passos'),
        'passos',
        Number(d.passos ?? PADROES_MOVIMENTO.passos),
        LIMITES_MOVIMENTO.passos.min,
        LIMITES_MOVIMENTO.passos.max,
        1,
      ),
    );
  },
  'movimento:movimentoExibir': ({ d }) =>
    pilha(
      campoCheck(t('movimento.trajetoria'), 'mostrarTrajetoria', d.mostrarTrajetoria !== false),
      campoCheck(t('movimento.vetores'), 'mostrarVetores', d.mostrarVetores !== false),
      campoCheck(t('movimento.grade'), 'mostrarGrade', d.mostrarGrade !== false),
      campoCheck(t('movimento.quadriculado'), 'quadriculado', d.quadriculado === true),
      campoCheck(t('movimento.rotulos'), 'mostrarRotulos', d.mostrarRotulos !== false),
      campoCheck(t('movimento.girarCamera'), 'girarCamera', d.girarCamera === true),
    ),

  // ——— Fonte ———
  'fonte:editSource': ({ d }) => pilha(campoAreaTexto(t('field.latex'), 'codigo', String(d.codigo ?? ''))),
  'fonte:diagnosis': ({ d }) =>
    pilha(campoTexto(t('field.motivo'), 'motivo', String(d.motivo ?? '')), nota(t('notice.sourcePreserved'))),
  'fonte:manualCopy': ({ d }) =>
    pilha(
      campoAreaTexto(t('field.latex'), 'codigo', String(d.codigo ?? '')),
      acoes(`<button type="button" data-action="copy-source">${esc(t('action.copy'))}</button>`),
    ),
  'fonte:convert': ({ d }) =>
    pilha(campoCheck(t('field.keepSource'), 'manterFonte', d.manterFonte !== false), nota(t('notice.previewOnly'))),
};
