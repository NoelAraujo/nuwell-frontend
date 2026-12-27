<script lang="ts">
  import { tick } from 'svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { contorno } from '../../blocos/formas/desenho';
  import { CATALOGO, NOMES } from '../../blocos/formas/geometria';
  import {
    CORES,
    LIMITES_FORMAS,
    alinhar,
    criarModelo,
    ehLigacao,
    estado,
    gravar,
    mudouNoPasso,
    nomeDe,
    todos,
    type Elemento,
    type EstadoForma,
    type EstadoLigacao,
    type ModeloFormas,
  } from '../../blocos/formas/modelo';
  import { uiFormas } from './ui.svelte';
  import { IC } from './icones';
  import SettingsDisclosure from '../SettingsDisclosure.svelte';

  let { ferramenta, onferramenta }: { ferramenta: string; onferramenta: (id: string) => void } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const dados = $derived(uiFormas.dados!);
  const passo = $derived(uiFormas.atual);
  const forma = $derived(uiFormas.formas[0] ? (estado(uiFormas.formas[0], passo) as EstadoForma) : null);
  const ligacao = $derived(uiFormas.ligacoes[0] ? (estado(uiFormas.ligacoes[0], passo) as EstadoLigacao) : null);
  const ehTexto = $derived(forma?.forma === 'texto');
  const soTextos = $derived(uiFormas.formas.length > 0 && uiFormas.formas.every((f) => f.base.forma === 'texto'));
  const linhas = $derived([...[...dados.formas].reverse(), ...dados.ligacoes]);

  const ehForma = (e: Elemento) => !ehLigacao(e);
  const textoOuNao = (sim: boolean) => (e: Elemento) => !ehLigacao(e) && (e.base.forma === 'texto') === sim;

  /* Um gesto contínuo num controle (digitar, deslizar) vale um Desfazer. */
  let emUso = '';
  function definir(prop: string, valor: unknown, quais: (e: Elemento) => boolean) {
    const chave = `${prop}:${[...uiFormas.selecao].join()}`;
    if (emUso !== chave) uiFormas.marcar();
    emUso = chave;
    uiFormas.parar();
    uiFormas.definir(prop, valor, quais);
  }
  const soltar = () => (emUso = '');
  function escolher(prop: string, valor: unknown, quais: (e: Elemento) => boolean) {
    definir(prop, valor, quais);
    soltar();
  }

  let campoRotulo = $state<HTMLTextAreaElement>();
  let vistoFoco = uiFormas.focarRotulo;
  $effect(() => {
    if (uiFormas.focarRotulo === vistoFoco || ferramenta !== 'formasAparencia' || !campoRotulo) return;
    vistoFoco = uiFormas.focarRotulo;
    void tick().then(() => {
      campoRotulo?.focus();
      campoRotulo?.select();
    });
  });

  /* ---------- catálogo ---------- */
  let busca = $state('');
  const semAcento = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const grupos = $derived.by(() => {
    const q = semAcento(busca.trim());
    const saida: Record<string, [string, string][]> = {};
    for (const [chave, [grupo, nome]] of Object.entries(CATALOGO))
      if (!q || semAcento(`${grupo} ${nome}`).includes(q)) (saida[grupo] ??= []).push([chave, nome]);
    return Object.entries(saida);
  });
  const icone = (chave: string) => `M${CATALOGO[chave]![2].map((p) => p.map((v) => v.toFixed(2))).join('L')}Z`;

  function adicionar(tipo: string) {
    uiFormas.adicionarForma(tipo);
    if (tipo === 'texto') onferramenta('formasAparencia');
  }

  /* ---------- lista ---------- */
  let renomeando = $state('');
  let arrastado = '';
  function renomear(id: string, valor: string, original: string) {
    if (renomeando !== id) return;
    renomeando = '';
    if (valor === original) return;
    const k = passo;
    uiFormas.editar((d) => {
      const e = todos(d).find((i) => i.id === id);
      if (e) gravar(e, k, 'rotulo', valor.trim());
    });
  }
  function clicarLinha(e: MouseEvent, item: Elemento) {
    uiFormas.parar();
    if (item.nasce > passo) uiFormas.passo = item.nasce;
    if (e.shiftKey || e.ctrlKey || e.metaKey) uiFormas.alternar(item.id);
    else uiFormas.selecionar([item.id]);
  }
  function naLinha(item: Elemento, acao: () => void) {
    uiFormas.selecionar([item.id]);
    acao();
  }
  function soltarNaLinha(destino: string) {
    const de = dados.formas.findIndex((f) => f.id === arrastado);
    const para = dados.formas.findIndex((f) => f.id === destino);
    arrastado = '';
    if (de < 0 || para < 0 || de === para) return;
    uiFormas.editar((d) => void d.formas.splice(para, 0, ...d.formas.splice(de, 1)));
  }
  function excluirTudo() {
    uiFormas.editar((d) => {
      d.formas = [];
      d.ligacoes = [];
    });
    uiFormas.selecionar([]);
    uiFormas.aviso = 'excluido';
  }

  /* ---------- modelos ---------- */
  function usarModelo(modelo: ModeloFormas) {
    uiFormas.editar((d) => Object.assign(d, criarModelo(modelo, idioma.atual), { fundo: d.fundo }));
    uiFormas.passo = 0;
    uiFormas.selecionar([]);
  }

  const ALINHAMENTOS = $derived([
    ['x-min', pt('Esquerda', 'Left')],
    ['x-meio', pt('Centro', 'Center')],
    ['x-max', pt('Direita', 'Right')],
    ['x-dist', pt('Distribuir ↔', 'Distribute ↔')],
    ['y-min', pt('Topo', 'Top')],
    ['y-meio', pt('Meio', 'Middle')],
    ['y-max', pt('Base', 'Bottom')],
    ['y-dist', pt('Distribuir ↕', 'Distribute ↕')],
  ] as const);
</script>

{#snippet html(codigo: string)}
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- ícone estático de icones.ts -->
  {@html codigo}
{/snippet}

{#snippet deslizante(
  rotulo: string,
  valor: number,
  min: number,
  max: number,
  passoDo: number,
  mostrar: string,
  aoMudar: (v: number) => void,
)}
  <label class="campo">
    <span>{rotulo}<output>{mostrar}</output></span>
    <input
      type="range"
      {min}
      {max}
      step={passoDo}
      value={valor}
      oninput={(e) => aoMudar(+e.currentTarget.value)}
      onchange={soltar}
    />
  </label>
{/snippet}

{#snippet cores(atual: string, quais: (e: Elemento) => boolean, extras: string[])}
  <div class="cores">
    {#each [...extras, ...CORES] as cor (cor)}
      <button
        type="button"
        class="amostra"
        class:automatica={cor === 'auto'}
        style:background={cor === 'auto' ? undefined : cor}
        aria-pressed={atual === cor}
        title={cor === 'auto' ? pt('Cor do texto do tema', 'Theme text colour') : cor}
        aria-label={cor === 'auto' ? pt('Cor do texto do tema', 'Theme text colour') : cor}
        onclick={() => escolher('cor', cor, quais)}
      >
        {cor === 'auto' ? 'A' : ''}
      </button>
    {/each}
    <input
      type="color"
      title={pt('Outra cor', 'Other colour')}
      value={atual === 'auto' ? '#16181d' : atual}
      oninput={(e) => definir('cor', e.currentTarget.value, quais)}
      onchange={soltar}
    />
  </div>
{/snippet}

<div class="formas-controles">
  {#if ferramenta === 'formasAdicionar'}
    <div class="linha">
      <button type="button" title="{pt('Texto solto', 'Free text')} (T)" onclick={() => adicionar('texto')}>
        {@render html(IC.texto)}{pt('Texto', 'Text')}
      </button>
      <button
        type="button"
        aria-pressed={!!uiFormas.conectando}
        title="{pt('Ligar duas formas', 'Connect two shapes')} (C)"
        onclick={() => uiFormas.conectar()}
      >
        {@render html(IC.ligar)}{pt('Conectar', 'Connect')}
      </button>
      <button
        type="button"
        aria-pressed={uiFormas.desenhando}
        onclick={() => {
          uiFormas.parar();
          uiFormas.selecionar([]);
          uiFormas.conectando = null;
          uiFormas.desenhando = !uiFormas.desenhando;
        }}
      >
        {@render html(IC.lapis)}{pt('Desenhar', 'Draw')}
      </button>
    </div>
    <input
      type="search"
      bind:value={busca}
      placeholder={pt('Buscar formato…', 'Search shape…')}
      aria-label={pt('Buscar formato', 'Search shape')}
    />
    {#each grupos as [grupo, itens], i (grupo)}
      <details open={!!busca || i < 2 || grupo === 'Fluxograma'}>
        <summary>{grupo}</summary>
        <div class="grade">
          {#each itens as [chave, nome] (chave)}
            <button
              type="button"
              data-forma={chave}
              draggable="true"
              title={pt('Clique para adicionar ou arraste até o palco', 'Click to add or drag to the stage')}
              ondragstart={(e) => e.dataTransfer?.setData('application/x-nuwell-forma', chave)}
              onclick={() => adicionar(chave)}
            >
              <svg class="icone-forma" width="32" height="26" viewBox="-1.5 -1.5 3 3">
                <path d={icone(chave)} vector-effect="non-scaling-stroke" />
              </svg>
              {nome}
            </button>
          {/each}
        </div>
      </details>
    {:else}
      <p class="nota">{pt('Nenhum formato com esse nome.', 'No shape with that name.')}</p>
    {/each}
  {:else if ferramenta === 'formasElementos'}
    <div class="linha entre">
      <p class="nota">
        {pt('Arraste para mudar as camadas. Duplo clique renomeia.', 'Drag to reorder layers. Double-click renames.')}
      </p>
      {#if linhas.length}<button type="button" class="perigo" onclick={excluirTudo}>
          {pt('Excluir tudo', 'Delete all')}
        </button>{/if}
    </div>
    <ul>
      {#each linhas as item (item.id)}
        {@const futura = item.nasce > passo}
        {@const s = estado(item, Math.max(passo, item.nasce))}
        {@const nome = nomeDe(dados, item, passo)}
        <li
          class:marcado={uiFormas.selecao.has(item.id)}
          class:apagado={futura || s.oculto}
          draggable={!ehLigacao(item) && !renomeando}
          ondragstart={(e) => {
            arrastado = item.id;
            e.dataTransfer?.setData('text/plain', item.id);
          }}
          ondragover={(e) => arrastado && e.preventDefault()}
          ondrop={(e) => {
            e.preventDefault();
            soltarNaLinha(item.id);
          }}
          data-item={item.id}
        >
          {#if ehLigacao(item)}
            {@render html(IC.ligar)}
          {:else if (s as EstadoForma).forma === 'texto'}
            {@render html(IC.texto)}
          {:else}
            <svg class="miniforma" width="18" height="18" viewBox="-1.25 -1.25 2.5 2.5" fill={s.cor}>
              <path
                d="M{contorno(s as EstadoForma)
                  .map((q) => q.map((v) => v.toFixed(2)))
                  .join('L')}Z"
              />
            </svg>
          {/if}
          {#if renomeando === item.id}
            <!-- svelte-ignore a11y_autofocus -->
            <input
              type="text"
              class="renome"
              autofocus
              value={s.rotulo}
              placeholder={nome}
              onblur={(e) => renomear(item.id, e.currentTarget.value, s.rotulo)}
              onkeydown={(e) => {
                if (e.key !== 'Enter' && e.key !== 'Escape') return;
                e.preventDefault();
                e.stopPropagation();
                if (e.key === 'Escape') renomeando = '';
                else e.currentTarget.blur();
              }}
            />
          {:else}
            <button
              type="button"
              class="nome"
              title={nome}
              onclick={(e) => clicarLinha(e, item)}
              ondblclick={() => (renomeando = item.id)}
            >
              <b>{nome}</b>
              <small>
                {futura
                  ? pt(`surge no passo ${item.nasce + 1}`, `appears in step ${item.nasce + 1}`)
                  : s.oculto
                    ? pt('escondido neste passo', 'hidden in this step')
                    : mudouNoPasso(item, passo)
                      ? pt('alterado neste passo', 'changed in this step')
                      : ehLigacao(item)
                        ? pt('ligação', 'connector')
                        : NOMES[(s as EstadoForma).forma]}
              </small>
            </button>
          {/if}
          {#if !futura}
            {#if mudouNoPasso(item, passo)}
              <button
                type="button"
                class="acao"
                title={pt('Desfazer as mudanças deste passo', 'Revert this step')}
                onclick={() => naLinha(item, () => uiFormas.reverter())}
              >
                {@render html(IC.voltar)}
              </button>
            {/if}
            <button
              type="button"
              class="acao"
              data-acao="ver"
              title={s.oculto ? pt('Mostrar', 'Show') : pt('Esconder a partir deste passo', 'Hide from this step on')}
              onclick={() => naLinha(item, () => uiFormas.alternarVisao())}
            >
              {@render html(s.oculto ? IC.semOlho : IC.olho)}
            </button>
            {#if !ehLigacao(item)}
              <button
                type="button"
                class="acao"
                data-acao="duplicar"
                title={pt('Duplicar', 'Duplicate')}
                onclick={() => naLinha(item, () => uiFormas.duplicar())}
              >
                {@render html(IC.copia)}
              </button>
            {/if}
          {/if}
          <button
            type="button"
            class="acao perigo"
            data-acao="excluir"
            title={pt('Excluir de todos os passos', 'Delete from all steps')}
            onclick={() => uiFormas.remover(true, new Set([item.id]))}
          >
            {@render html(IC.lixo)}
          </button>
        </li>
      {:else}
        <li class="sem">
          {pt('Nada por aqui ainda.', 'Nothing here yet.')}
          <button type="button" onclick={() => onferramenta('formasAdicionar')}>
            {pt('Adicionar uma forma', 'Add a shape')}
          </button>
        </li>
      {/each}
    </ul>
  {:else if ferramenta === 'formasAparencia'}
    {#if !forma && !ligacao}
      <p class="nota">
        {pt(
          'Selecione um elemento no palco. Shift+clique seleciona vários.',
          'Select an element on the stage. Shift+click selects several.',
        )}
      </p>
    {/if}
    {#if uiFormas.formas.length > 1}
      <h4>{pt('Alinhar seleção', 'Align selection')}</h4>
      <div class="alinhar">
        {#each ALINHAMENTOS as [modo, nome] (modo)}
          <button
            type="button"
            onclick={() => {
              const k = passo,
                ids = uiFormas.selecao;
              uiFormas.editar((d) => alinhar(d, k, ids, modo));
            }}
          >
            {nome}
          </button>
        {/each}
      </div>
    {/if}
    {#if forma}
      <label class="campo">
        <span>
          {ehTexto ? pt('Texto (Enter quebra a linha)', 'Text (Enter breaks the line)') : pt('Rótulo', 'Label')}
        </span>
        <textarea
          bind:this={campoRotulo}
          data-campo="rotulo"
          rows="2"
          maxlength={LIMITES_FORMAS.rotulo}
          value={forma.rotulo}
          oninput={(e) => definir('rotulo', e.currentTarget.value, ehForma)}
          onblur={soltar}></textarea>
      </label>
      {#if ehTexto}
        {@render deslizante(
          pt('Tamanho da letra', 'Font size'),
          forma.tam ?? 32,
          12,
          120,
          1,
          String(forma.tam ?? 32),
          (v) => definir('tam', v, textoOuNao(true)),
        )}
        <label class="check">
          <span>{pt('Negrito', 'Bold')}</span>
          <input
            type="checkbox"
            role="switch"
            class="studio-switch-input"
            checked={forma.negrito}
            onchange={(e) => escolher('negrito', e.currentTarget.checked, textoOuNao(true))}
          />
        </label>
      {/if}
      <h4>{pt('Cor', 'Colour')}</h4>
      {@render cores(forma.cor, ehForma, ehTexto ? ['auto', '#16181d', '#ffffff'] : [])}
      {@render deslizante(pt('Opacidade', 'Opacity'), forma.op, 0, 1, 0.01, `${Math.round(forma.op * 100)}%`, (v) =>
        definir('op', v, ehForma),
      )}
      <SettingsDisclosure
        title={pt('Efeitos', 'Effects')}
        summary={forma.blur
          ? `${pt('Difuso', 'Blur')} ${Math.round(forma.blur)}`
          : pt('Sem efeitos extras', 'No extra effects')}
      >
        {@render deslizante(pt('Difuso (blur)', 'Blur'), forma.blur, 0, 60, 1, String(Math.round(forma.blur)), (v) =>
          definir('blur', v, ehForma),
        )}
      </SettingsDisclosure>
    {/if}
    {#if ligacao}
      <label class="campo">
        <span>{pt('Rótulo da ligação', 'Connector label')}</span>
        <input
          type="text"
          maxlength={LIMITES_FORMAS.rotulo}
          value={ligacao.rotulo}
          oninput={(e) => definir('rotulo', e.currentTarget.value, ehLigacao)}
          onblur={soltar}
        />
      </label>
      <h4>{pt('Cor da ligação', 'Connector colour')}</h4>
      {@render cores(ligacao.cor, ehLigacao, ['#7a828e', 'auto'])}
      <SettingsDisclosure
        title={pt('Linha e pontas', 'Line and ends')}
        summary={`${ligacao.esp}px · ${ligacao.tracejado ? pt('tracejada', 'dashed') : pt('contínua', 'solid')}`}
      >
        <label class="campo">
          <span>{pt('Pontas', 'Ends')}</span>
          <select value={ligacao.ponta} onchange={(e) => escolher('ponta', e.currentTarget.value, ehLigacao)}>
            <option value="fim">{pt('Seta no destino', 'Arrow at target')}</option>
            <option value="dupla">{pt('Seta dupla', 'Double arrow')}</option>
            <option value="nenhuma">{pt('Só a linha', 'Line only')}</option>
          </select>
        </label>
        {@render deslizante(pt('Espessura', 'Width'), ligacao.esp, 1, 16, 1, String(ligacao.esp), (v) =>
          definir('esp', v, ehLigacao),
        )}
        {@render deslizante(pt('Curva', 'Curve'), ligacao.curva, -200, 200, 1, String(Math.round(ligacao.curva)), (v) =>
          definir('curva', v, ehLigacao),
        )}
        <label class="check">
          <span>{pt('Tracejada', 'Dashed')}</span>
          <input
            type="checkbox"
            role="switch"
            class="studio-switch-input"
            checked={ligacao.tracejado}
            onchange={(e) => escolher('tracejado', e.currentTarget.checked, ehLigacao)}
          />
        </label>
      </SettingsDisclosure>
    {/if}
    {#if forma || ligacao}
      <div class="linha">
        {#if forma}<button type="button" onclick={() => uiFormas.duplicar()}>{pt('Duplicar', 'Duplicate')}</button>{/if}
        <button type="button" onclick={() => uiFormas.alternarVisao()}>
          {pt('Esconder / mostrar', 'Hide / show')}
        </button>
        <button type="button" class="perigo" onclick={() => uiFormas.remover(true)}>
          {@render html(IC.lixo)}{pt('Excluir', 'Delete')}
        </button>
      </div>
    {/if}
  {:else if ferramenta === 'formasDeformar'}
    {#if !forma}
      <p class="nota">{pt('Selecione uma forma no palco.', 'Select a shape on the stage.')}</p>
    {:else if soTextos}
      <p class="nota">{pt('Textos não têm formato para deformar.', 'Text has no outline to deform.')}</p>
    {:else}
      <label class="campo">
        <span>{pt('Formato', 'Shape')}</span>
        <select value={forma.forma} onchange={(e) => escolher('forma', e.currentTarget.value, textoOuNao(false))}>
          {#each grupos as [grupo, itens] (grupo)}
            <optgroup label={grupo}>
              {#each itens as [chave, nome] (chave)}<option value={chave}>{nome}</option>{/each}
            </optgroup>
          {/each}
          {#if forma.forma === 'livre'}<option value="livre">{pt('Desenho livre', 'Freehand')}</option>{/if}
        </select>
      </label>
      {@render deslizante(
        pt('Amorfo', 'Amorphous'),
        forma.amorfo,
        0,
        1,
        0.01,
        `${Math.round(forma.amorfo * 100)}%`,
        (v) => definir('amorfo', v, textoOuNao(false)),
      )}
      <div class="linha">
        <button
          type="button"
          onclick={() => {
            if (!forma.amorfo) definir('amorfo', 0.6, textoOuNao(false));
            escolher('seed', +(Math.random() * 10).toFixed(2), textoOuNao(false));
          }}
        >
          {pt('Outra mancha', 'Another blob')}
        </button>
        <button
          type="button"
          aria-pressed={uiFormas.editandoPontos}
          disabled={uiFormas.formas.length !== 1}
          onclick={() => (uiFormas.editandoPontos = !uiFormas.editandoPontos)}
        >
          {pt('Editar pontos', 'Edit points')}
        </button>
      </div>
      <SettingsDisclosure title={pt('Rotação', 'Rotation')} summary={`${Math.round(forma.rot)}°`}>
        {@render deslizante(pt('Rotação', 'Rotation'), forma.rot, -180, 180, 1, `${Math.round(forma.rot)}°`, (v) =>
          definir('rot', v, textoOuNao(false)),
        )}
      </SettingsDisclosure>
    {/if}
  {:else if ferramenta === 'formasCena'}
    <label class="campo">
      <span>{pt('Começar de um modelo', 'Start from a template')}</span>
      <select
        value=""
        onchange={(e) => {
          const m = e.currentTarget.value as ModeloFormas;
          e.currentTarget.value = '';
          if (m) usarModelo(m);
        }}
      >
        <option value="">{pt('Escolher…', 'Choose…')}</option>
        <option value="venn">{pt('Venn → amorfo → difuso', 'Venn → amorphous → blurred')}</option>
        <option value="fluxo">{pt('Processo em 3 etapas', '3-step process')}</option>
        <option value="decisao">{pt('Fluxograma de decisão', 'Decision flowchart')}</option>
        <option value="metamorfose">{pt('Metamorfose', 'Metamorphosis')}</option>
        <option value="vazio">{pt('Palco vazio', 'Empty stage')}</option>
      </select>
    </label>
    <SettingsDisclosure
      title={pt('Fundo e transição', 'Background and transition')}
      summary={`${pt(dados.fundo === 'transparente' ? 'Transparente' : dados.fundo === 'claro' ? 'Claro' : 'Escuro', dados.fundo === 'transparente' ? 'Transparent' : dados.fundo === 'claro' ? 'Light' : 'Dark')} · ${(dados.duracao / 1000).toFixed(1)} s`}
    >
      <label class="campo">
        <span>{pt('Fundo', 'Background')}</span>
        <select
          value={dados.fundo}
          onchange={(e) => {
            const v = e.currentTarget.value as typeof dados.fundo;
            uiFormas.editar((d) => void (d.fundo = v));
          }}
        >
          <option value="transparente">{pt('Transparente (tema do slide)', 'Transparent (slide theme)')}</option>
          <option value="claro">{pt('Claro', 'Light')}</option>
          <option value="escuro">{pt('Escuro', 'Dark')}</option>
        </select>
      </label>
      <label class="check">
        <span>{pt('Misturar cores nas interseções', 'Blend colours where shapes overlap')}</span>
        <input
          type="checkbox"
          role="switch"
          class="studio-switch-input"
          checked={dados.misturar}
          onchange={(e) => {
            const v = e.currentTarget.checked;
            uiFormas.editar((d) => void (d.misturar = v));
          }}
        />
      </label>
      {@render deslizante(
        pt('Duração da transição', 'Transition duration'),
        dados.duracao,
        200,
        2500,
        100,
        `${(dados.duracao / 1000).toFixed(1)} s`,
        (v) => {
          if (emUso !== 'duracao') uiFormas.marcar();
          emUso = 'duracao';
          uiFormas.mudar((d) => void (d.duracao = v));
        },
      )}
    </SettingsDisclosure>
    <p class="nota">
      {pt('Na apresentação, cada clique avança um passo.', 'When presenting, each click advances one step.')}
    </p>
  {/if}
</div>

<style>
  .formas-controles {
    display: grid;
    gap: 12px;
    align-content: start;
  }
  .linha {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .linha.entre {
    justify-content: space-between;
  }
  .linha button {
    gap: 6px;
  }
  button[aria-pressed='true'] {
    border-color: var(--accent, #356fd1);
    box-shadow: inset 0 0 0 1px var(--accent, #356fd1);
  }
  .perigo {
    color: #c0392b;
  }
  .nota {
    margin: 0;
    font-size: 12px;
    opacity: 0.75;
  }
  h4 {
    margin: 0;
    font-size: 13px;
  }
  .campo {
    display: grid;
    gap: 6px;
    font-weight: 700;
    font-size: 13px;
  }
  .campo span {
    display: flex;
    justify-content: space-between;
  }
  .campo input,
  .campo select,
  .campo textarea {
    width: 100%;
  }
  .check {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 32px;
    font-size: 13px;
    cursor: pointer;
  }
  summary {
    cursor: pointer;
    font-weight: 700;
    font-size: 13px;
  }
  .grade,
  .alinhar {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    padding-top: 6px;
  }
  .alinhar {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .alinhar button {
    padding: 4px;
    font-size: 11px;
  }
  .grade button {
    flex-direction: column;
    gap: 4px;
    padding: 8px 4px;
    font-size: 11px;
    cursor: grab;
  }
  .grade .icone-forma {
    width: 32px;
    height: 26px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
  }
  .cores {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .amostra {
    width: 28px;
    min-height: 28px;
    padding: 0;
    border-radius: 50%;
  }
  .automatica {
    font-weight: 700;
  }
  ul {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 6px;
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  li.marcado {
    border-color: var(--accent, #356fd1);
  }
  li.apagado > :not(.acao) {
    opacity: 0.5;
  }
  li.sem {
    justify-content: space-between;
  }
  .formas-controles .miniforma {
    flex: none;
    width: 18px;
    height: 18px;
  }
  .nome {
    flex: 1;
    display: grid;
    justify-content: flex-start;
    min-width: 0;
    padding: 0 4px;
    border: 0;
    background: transparent;
    text-align: left;
    color: inherit;
  }
  .nome b,
  .nome small {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .nome small {
    font-size: 11px;
    opacity: 0.7;
  }
  .renome {
    flex: 1;
    min-width: 0;
  }
  .acao {
    flex: none;
    width: 28px;
    min-height: 28px;
    padding: 0;
    border: 0;
    background: transparent;
  }
</style>
