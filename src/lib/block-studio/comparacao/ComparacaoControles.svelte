<script lang="ts">
  import { untrack } from 'svelte';
  import { uiComparacao as ui } from './ui.svelte';
  import { sessaoEstudio } from '../sessao.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import SettingsDisclosure from '../SettingsDisclosure.svelte';
  import type { LadoComparacao, PontoComparacao } from '../../blocos/comparacao/modelo';
  let { ferramenta }: { ferramenta: string } = $props();
  const pt = (a: string, b: string) => (idioma.atual === 'en-US' ? b : a);
  const dados = $derived(sessaoEstudio.rascunho?.type === 'comparacao' ? sessaoEstudio.rascunho.data : null);
  const camada = $derived(dados?.[ui.lado]);
  const notas = $derived(dados?.anotacoes.filter((n) => n.camada === ui.lado) ?? []);
  const nota = $derived(notas.find((n) => n.id === ui.notaId));
  function trocarLado(lado: LadoComparacao) {
    ui.lado = lado;
    ui.notaId = '';
  }
  function pontoCampo(tipo: 'ponto' | 'caixa', eixo: 'x' | 'y', valor: number) {
    if (!nota) return;
    const p: PontoComparacao = { ...nota[tipo], [eixo]: Math.max(0, Math.min(1, valor / 100)) };
    ui.alterarAnotacao({ [tipo]: p });
  }
  function revelacao(patch: Record<string, unknown>) {
    if (dados) sessaoEstudio.atualizarDados({ revelacao: { ...dados.revelacao, ...patch } });
  }
  $effect(() => {
    const ativa = ferramenta;
    untrack(() => {
      ui.adicionando = false;
      ui.alinhando = false;
      ui.isolada = ativa === 'comparisonNotes';
      ui.posicao = undefined;
    });
  });
  const percent = (value: number) => `${Math.round(value)}%`;
</script>

{#if dados && camada}
  <fieldset class="comparison-controls" disabled={ui.ocupado}>
    <label class="studio-control-field">
      <span>{pt('Camada em edição', 'Layer to edit')}</span><select
        aria-label={pt('Camada em edição', 'Layer to edit')}
        value={ui.lado}
        onchange={(e) => trocarLado(e.currentTarget.value as LadoComparacao)}
      >
        <option value="inicial">{dados.inicial.nome || pt('Exterior', 'Outside')}</option><option value="revelada">
          {dados.revelada.nome || pt('Interior', 'Inside')}
        </option>
      </select>
    </label>
    {#if ferramenta === 'comparisonImages'}
      <p class="studio-control-note">
        {pt(
          'Escolha duas imagens com o mesmo enquadramento. Os arquivos só são enviados quando você aplica.',
          'Choose two images with matching framing. Files upload only when you apply.',
        )}
      </p>
      {#each ['inicial', 'revelada'] as lado (lado)}
        <label class="studio-control-field">
          <span>
            {lado === 'inicial'
              ? pt('Imagem inicial (exterior)', 'Initial image (outside)')
              : pt('Imagem revelada (interior)', 'Revealed image (inside)')}
          </span><input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
            aria-label={lado === 'inicial'
              ? pt('Imagem inicial', 'Initial image')
              : pt('Imagem revelada', 'Revealed image')}
            onchange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void ui.selecionarArquivo(lado as LadoComparacao, file);
            }}
          />
        </label>
        {#if ui.pendentes[lado as LadoComparacao]}<p class="studio-control-note">
            {pt('Nova imagem preparada', 'New image ready')} · {ui.pendentes[lado as LadoComparacao]!.largura} × {ui
              .pendentes[lado as LadoComparacao]!.altura}
          </p>
          {#if dados.anotacoes.some((n) => n.camada === lado && sessaoEstudio.base?.type === 'comparacao' && sessaoEstudio.base.data.anotacoes.some((base) => base.id === n.id))}<label
              class="studio-control-field"
            >
              <span>
                {pt(
                  'Revise os pontos ao trocar a imagem. Anotações desta camada:',
                  'Review anchors after replacing the image. Annotations in this layer:',
                )}
              </span><select
                aria-label={`${pt('Anotações ao trocar', 'Annotations when replacing')} ${dados[lado as LadoComparacao].nome}`}
                value={ui.decisoes[lado as LadoComparacao] || ''}
                onchange={(e) => (ui.decisoes = { ...ui.decisoes, [lado]: e.currentTarget.value || undefined })}
              >
                <option value="">{pt('Escolha uma opção', 'Choose an option')}</option><option value="preservar">
                  {pt('Preservar e revisar os pontos', 'Keep and review anchors')}
                </option><option value="remover">{pt('Remover desta camada', 'Remove from this layer')}</option>
              </select>
            </label>{/if}
        {/if}
      {/each}
      <SettingsDisclosure title={pt('Descrição e crédito', 'Description and credit')}>
        <label class="studio-control-field">
          <span>{pt('Nome da camada', 'Layer name')}</span><input
            maxlength="80"
            value={camada.nome}
            oninput={(e) => ui.alterarCamada({ nome: e.currentTarget.value })}
          />
        </label>
        <label class="studio-control-field">
          <span>{pt('Descrição da imagem', 'Image description')}</span><textarea
            maxlength="2000"
            value={camada.descricao}
            oninput={(e) => ui.alterarCamada({ descricao: e.currentTarget.value })}></textarea>
        </label>
        <label class="studio-control-field">
          <span>{pt('Crédito da imagem', 'Image credit')}</span><input
            maxlength="500"
            value={camada.credito}
            oninput={(e) => ui.alterarCamada({ credito: e.currentTarget.value })}
          />
        </label>
      </SettingsDisclosure>
    {:else if ferramenta === 'comparisonAlign'}
      <label class="studio-control-check studio-control-switch comparison-check">
        <span>{pt('Sobreposição transparente para alinhar', 'Transparent overlay for alignment')}</span>
        <input
          type="checkbox"
          role="switch"
          class="studio-switch-input"
          checked={ui.alinhando}
          onchange={(e) => {
            ui.alinhando = e.currentTarget.checked;
            ui.isolada = false;
            ui.adicionando = false;
          }}
        />
      </label>
      <p class="studio-control-note">
        {pt(
          'Ative a sobreposição e arraste a imagem na prévia, ou use os controles abaixo.',
          'Enable the overlay and drag the image in the preview, or use these controls.',
        )}
      </p>
      <label class="studio-control-field">
        <span>{pt('Encaixe', 'Fit')}</span><select
          value={camada.transformacao.encaixe}
          onchange={(e) => ui.alterarTransformacao({ encaixe: e.currentTarget.value as 'conter' | 'cobrir' })}
        >
          <option value="conter">{pt('Mostrar imagem inteira', 'Contain image')}</option><option value="cobrir">
            {pt('Preencher e recortar', 'Fill and crop')}
          </option>
        </select>
      </label>
      <SettingsSlider
        id="comparison-zoom"
        label={pt('Ampliação', 'Scale')}
        min={50}
        max={250}
        step={1}
        value={camada.transformacao.ampliacao * 100}
        format={percent}
        oninput={(v) => ui.alterarTransformacao({ ampliacao: v / 100 })}
      />
      <SettingsDisclosure title={pt('Posição fina', 'Fine positioning')}>
        <SettingsSlider
          id="comparison-x"
          label={pt('Posição horizontal', 'Horizontal position')}
          min={-50}
          max={50}
          step={1}
          value={camada.transformacao.deslocamento.x * 100}
          format={percent}
          oninput={(v) =>
            ui.alterarTransformacao({ deslocamento: { ...camada.transformacao.deslocamento, x: v / 100 } })}
        />
        <SettingsSlider
          id="comparison-y"
          label={pt('Posição vertical', 'Vertical position')}
          min={-50}
          max={50}
          step={1}
          value={camada.transformacao.deslocamento.y * 100}
          format={percent}
          oninput={(v) =>
            ui.alterarTransformacao({ deslocamento: { ...camada.transformacao.deslocamento, y: v / 100 } })}
        />
        <button type="button" onclick={() => ui.redefinirEnquadramento()}>
          {pt('Redefinir enquadramento desta camada', 'Reset this layer framing')}
        </button>
      </SettingsDisclosure>
    {:else if ferramenta === 'comparisonNotes'}
      <label class="studio-control-check studio-control-switch comparison-check">
        <span>{pt('Mostrar só esta camada para anotar', 'Isolate this layer to annotate')}</span>
        <input
          type="checkbox"
          role="switch"
          class="studio-switch-input"
          checked={ui.isolada}
          onchange={(e) => {
            ui.isolada = e.currentTarget.checked;
            ui.alinhando = false;
            ui.adicionando = false;
          }}
        />
      </label>
      <button
        type="button"
        aria-pressed={ui.adicionando}
        disabled={dados.anotacoes.length >= 50}
        onclick={() => {
          ui.adicionando = !ui.adicionando;
          ui.alinhando = false;
          ui.isolada = true;
        }}
      >
        {ui.adicionando
          ? pt('Cancelar inclusão', 'Cancel adding')
          : pt('Adicionar anotação na imagem', 'Add annotation on image')}
      </button>
      <p class="studio-control-note">
        {ui.adicionando
          ? pt(
              'Clique no ponto da imagem. Pelo teclado, ative a prévia para criar no centro.',
              'Click the image anchor. With keyboard, activate the preview to add at the center.',
            )
          : pt(
              'Selecione uma anotação para editar. Arraste o ponto ou a caixa na prévia; setas movem o alvo em foco.',
              'Select an annotation to edit. Drag its anchor or label; arrows move the focused handle.',
            )}
      </p>
      <label class="studio-control-field">
        <span>{pt('Anotações desta camada', 'Layer annotations')}</span><select
          aria-label={pt('Anotações desta camada', 'Layer annotations')}
          value={ui.notaId}
          onchange={(e) => (ui.notaId = e.currentTarget.value)}
        >
          <option value="">{pt('Selecione uma anotação', 'Select annotation')}</option>{#each notas as n (n.id)}<option
              value={n.id}
            >
              {n.texto || pt('Sem texto', 'Empty text')}
            </option>{/each}
        </select>
      </label>
      {#if nota}
        <label class="studio-control-field">
          <span>{pt('Texto da anotação', 'Annotation text')}</span><textarea
            aria-label={pt('Texto da anotação', 'Annotation text')}
            maxlength="500"
            value={nota.texto}
            oninput={(e) => ui.alterarAnotacao({ texto: e.currentTarget.value })}></textarea>
        </label>
        <SettingsDisclosure title={pt('Posições da anotação', 'Annotation positions')}>
          {#each ['ponto', 'caixa'] as tipo (tipo)}
            <h4>
              {tipo === 'ponto' ? pt('Ponto na imagem', 'Image anchor') : pt('Caixa no quadro', 'Label in frame')}
            </h4>
            <div class="studio-control-row">
              {#each ['x', 'y'] as eixo (eixo)}<label class="studio-control-field">
                  <span>
                    {eixo === 'x' ? pt('Horizontal (%)', 'Horizontal (%)') : pt('Vertical (%)', 'Vertical (%)')}
                  </span><input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={Math.round(nota[tipo as 'ponto' | 'caixa'][eixo as 'x' | 'y'] * 100)}
                    oninput={(e) =>
                      pontoCampo(tipo as 'ponto' | 'caixa', eixo as 'x' | 'y', Number(e.currentTarget.value))}
                  />
                </label>{/each}
            </div>
          {/each}
          <button type="button" onclick={() => ui.removerAnotacao()}>
            {pt('Excluir anotação', 'Delete annotation')}
          </button>
        </SettingsDisclosure>
      {/if}
    {:else if ferramenta === 'comparisonReveal'}
      <label class="studio-control-field">
        <span>{pt('Direção', 'Direction')}</span><select
          value={dados.revelacao.direcao}
          onchange={(e) => revelacao({ direcao: e.currentTarget.value })}
        >
          <option value="vertical">{pt('Vertical · esquerda/direita', 'Vertical · left/right')}</option><option
            value="horizontal"
          >
            {pt('Horizontal · cima/baixo', 'Horizontal · top/bottom')}
          </option>
        </select>
      </label>
      <SettingsSlider
        id="comparison-initial"
        label={pt('Posição inicial da divisão', 'Initial divider position')}
        help={pt(
          `100% mostra só ${dados.inicial.nome || 'a imagem inicial'}; 0% mostra só ${dados.revelada.nome || 'a imagem revelada'}.`,
          `100% shows only ${dados.inicial.nome || 'the initial image'}; 0% shows only ${dados.revelada.nome || 'the revealed image'}.`,
        )}
        min={0}
        max={100}
        step={1}
        value={dados.revelacao.posicaoInicial}
        format={percent}
        oninput={(v) => {
          revelacao({ posicaoInicial: v });
          ui.posicao = v;
        }}
      />
      <label class="studio-control-field">
        <span>{pt('Ao apresentar', 'When presenting')}</span><select
          value={dados.revelacao.modo}
          onchange={(e) => revelacao({ modo: e.currentTarget.value })}
        >
          <option value="manual">{pt('Manual', 'Manual')}</option><option value="automatico">
            {pt('Automático', 'Automatic')}
          </option>
        </select>
      </label>
      <SettingsDisclosure title={pt('Duração e teste', 'Duration and preview')}>
        <SettingsSlider
          id="comparison-duration"
          label={pt('Duração', 'Duration')}
          min={1}
          max={30}
          step={1}
          value={dados.revelacao.duracao}
          format={(v) => `${v} s`}
          oninput={(v) => revelacao({ duracao: v })}
        />
        <button type="button" onclick={() => ui.teste++}>{pt('Testar apresentação', 'Preview presentation')}</button>
      </SettingsDisclosure>
    {/if}
    {#if ui.ocupado}<p role="status" class="studio-control-note">
        {pt('Preparando ou salvando imagens…', 'Preparing or saving images…')}
      </p>{/if}
    {#if ui.erro}<p role="alert" class="comparison-error">{ui.erro}</p>{/if}
  </fieldset>
{/if}

<style>
  .comparison-controls {
    border: 0;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 16px;
    min-width: 0;
  }
  .comparison-controls h4 {
    font-size: 13px;
    margin: 8px 0 0;
  }
  .comparison-check {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .comparison-error {
    color: var(--danger);
    line-height: 1.5;
  }
  .comparison-controls input[type='file'] {
    width: 100%;
    min-width: 0;
    font: inherit;
  }
  .comparison-controls :global(.settings-row) {
    background: transparent;
    border: 0;
    border-radius: 0;
    padding: 13px 0;
  }
  .comparison-controls :global(.settings-slider-row) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 12px 16px;
  }
  .comparison-controls :global(.settings-slider-value) {
    grid-column: 2;
    grid-row: 1;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .comparison-controls :global(.settings-slider-row > input) {
    grid-column: 1/-1;
    width: 100%;
    margin: 0;
  }
  .comparison-controls :global(.settings-slider-limits) {
    grid-column: 1/-1;
    display: flex;
    justify-content: space-between;
    color: var(--muted);
    font-size: 12px;
  }
  .comparison-controls :global(.settings-slider-row p) {
    margin: 4px 0 0;
    color: var(--muted);
    font-size: 12px;
  }
</style>
