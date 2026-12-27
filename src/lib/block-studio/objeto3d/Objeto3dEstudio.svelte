<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { baixarModeloCatalogo3d, type ModeloCatalogo3d } from '../../blocos/objeto3d/catalogos';
  import Icon from '../../components/Icon.svelte';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import NumberValueInput from '../../components/NumberValueInput.svelte';
  import ColorControl from '../../components/ColorControl.svelte';
  import SettingsDisclosure from '../SettingsDisclosure.svelte';
  import type { DadosObjeto3d, VetorObjeto3d } from '../../blocos/objeto3d/modelo';
  import { distanciaParaSlider, sliderParaDistancia, limitar } from '../../blocos/objeto3d/geometria';
  import { validarGlb } from '../../blocos/objeto3d/validarGlb';
  import { avisosCapacidade, medirAparelho } from '../../blocos/objeto3d/capacidade';
  import { criarDadosObjeto3d, LIMITES_OBJETO3D } from '../../blocos/objeto3d/modelo';
  import { prepararModeloObjeto3d, enviarAssetObjeto3d } from '../../blocos/objeto3d/arquivos';
  import { sessaoEstudio } from '../sessao.svelte';
  import { uiObjeto3d as ui } from './ui.svelte';
  let {
    dados,
    ferramenta,
    projeto,
    atualizar,
  }: {
    dados: DadosObjeto3d;
    ferramenta: string;
    projeto: string;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
  } = $props();
  let controller: AbortController | null = null,
    manterRotulos = $state(true);
  let avisoPeso = $state(''),
    confirmarPeso: ((sim: boolean) => void) | null = null;
  const rotulo = $derived(dados.rotulos.find((r) => r.id === ui.selecionado));
  const creditoIncompleto = $derived(
    dados.credito.exigeAtribuicao &&
      (!dados.credito.autor.trim() || !dados.credito.licenca.trim() || !dados.credito.fonte.trim()),
  );
  let seletorArquivo = $state<HTMLInputElement>();
  const campoId = (nome: string) =>
    `object3d-${ferramenta}-${nome
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}`;
  function camera(campo: keyof DadosObjeto3d['camera'], valor: number | boolean) {
    atualizar({ camera: { ...dados.camera, [campo]: valor } });
  }
  function vetor(grupo: 'orientacao' | 'pivo', eixo: keyof VetorObjeto3d, valor: number) {
    atualizar({ modelo: { ...dados.modelo, [grupo]: { ...dados.modelo[grupo], [eixo]: valor } } });
  }
  function editarRotulo(patch: Record<string, unknown>) {
    atualizar({ rotulos: dados.rotulos.map((r) => (r.id === ui.selecionado ? { ...r, ...patch } : r)) });
  }
  function adicionar() {
    if (dados.rotulos.length >= LIMITES_OBJETO3D.rotulos) return;
    const id = crypto.randomUUID();
    atualizar({
      rotulos: [
        ...dados.rotulos,
        { id, texto: 'Novo rótulo', ponto: { x: 0, y: 0, z: 0.5 }, caixa: { x: 0.7, y: 0.3 } },
      ],
    });
    ui.selecionado = id;
  }
  async function enviar(e: Event) {
    const input = e.currentTarget as HTMLInputElement,
      selecao = [...(input.files ?? [])];
    input.value = '';
    if (!selecao.length || ui.ocupado) return;
    if (selecao.length === 1 && /\.glb$/i.test(selecao[0]!.name)) {
      const [arquivo] = selecao;
      await importarModelo(async () => arquivo!, arquivo!.name.replace(/\.glb$/i, ''));
      return;
    }
    const principal = selecao.find((a) => /\.fbx$/i.test(a.name)) ?? selecao.find((a) => /\.zip$/i.test(a.name));
    if (!principal) {
      ui.erro = 'Escolha um .glb, ou um .fbx (junto com as texturas ou o .zip delas).';
      return;
    }
    let aviso = '';
    await importarModelo(
      async () => {
        ui.etapa = 'Convertendo FBX para GLB…';
        const { expandirSelecao, separarSelecao } = await import('../../blocos/objeto3d/arquivosFbx');
        const lidos = await Promise.all(
          selecao.map(async (a) => ({ nome: a.name, bytes: new Uint8Array(await a.arrayBuffer()) })),
        );
        const { modelos, imagens, semSuporte } = separarSelecao(expandirSelecao(lidos));
        if (modelos.length !== 1)
          throw new Error(
            modelos.length
              ? 'Envie um modelo .fbx por vez.'
              : 'Falta o .fbx: selecione o modelo junto com o .zip das texturas, na mesma janela.',
          );
        const { converterFbxParaGlb } = await import('../../blocos/objeto3d/converterFbx');
        const convertido = await converterFbxParaGlb(new Blob([modelos[0]!.bytes.slice()]), imagens);
        const sobras = [...convertido.imagensSemUso, ...semSuporte];
        aviso = [
          convertido.texturasAusentes
            ? `Faltaram ${convertido.texturasAusentes} textura(s): selecione junto as imagens ou o .zip delas.`
            : '',
          sobras.length ? `Imagens não usadas: ${sobras.join(', ')}.` : '',
        ]
          .filter(Boolean)
          .join(' ');
        return convertido.glb;
      },
      principal.name.replace(/\.(fbx|zip)$/i, ''),
    );
    if (aviso && !ui.erro) ui.etapa = aviso;
  }
  async function usarCatalogo(modelo: ModeloCatalogo3d, variante: 'full' | 'light') {
    await importarModelo(
      (signal) => baixarModeloCatalogo3d(modelo, variante, signal, (n) => (ui.progresso = n)),
      modelo.nome,
      { autor: modelo.autor, licenca: modelo.licenca, fonte: modelo.fonte, exigeAtribuicao: false },
    );
  }
  async function importarModelo(
    obter: (signal: AbortSignal) => Promise<Blob>,
    nome: string,
    credito?: DadosObjeto3d['credito'],
  ) {
    if (ui.ocupado || ui.aplicando) return;
    const endereco = sessaoEstudio.endereco;
    controller = new AbortController();
    const signal = controller.signal;
    ui.ocupado = true;
    ui.erro = '';
    ui.progresso = 0;
    ui.etapa = ui.catalogoAberto ? 'Baixando modelo…' : 'Validando modelo…';
    try {
      const arquivo = await obter(signal);
      signal.throwIfAborted();
      ui.etapa = 'Validando e decodificando o modelo…';
      const inspecao = await validarGlb(arquivo);
      signal.throwIfAborted();
      const motivos = avisosCapacidade(inspecao, medirAparelho());
      if (motivos.length) {
        avisoPeso = `Modelo pesado para este aparelho: ${motivos.join('; ')}.`;
        const seguir = await new Promise<boolean>((resolve) => {
          confirmarPeso = resolve;
          signal.addEventListener('abort', () => resolve(false), { once: true });
        });
        avisoPeso = '';
        confirmarPeso = null;
        if (!seguir) return;
      }
      const stats = await prepararModeloObjeto3d(arquivo, signal);
      signal.throwIfAborted();
      ui.etapa = 'Enviando modelo…';
      const referencia = await enviarAssetObjeto3d(projeto, 'modelos', arquivo, signal, (n) => (ui.progresso = n));
      signal.throwIfAborted();
      if (sessaoEstudio.endereco !== endereco) return;
      ui.clipes = stats.clipes;
      atualizar(
        {
          modelo: { ...dados.modelo, arquivo: referencia, nome },
          animacao: { ...dados.animacao, clipe: '' },
          rotulos: manterRotulos ? dados.rotulos : [],
          ...(credito ? { credito } : {}),
        },
        ['poster'],
      );
      ui.catalogoAberto = false;
      ui.etapa = manterRotulos && dados.rotulos.length ? 'Modelo substituído. Revise os pontos dos rótulos.' : '';
    } catch (erro) {
      ui.etapa = '';
      if (!signal.aborted)
        ui.erro =
          erro instanceof Error ? erro.message : 'Não foi possível enviar o modelo. O arquivo anterior foi mantido.';
    } finally {
      if (controller?.signal === signal) {
        ui.ocupado = false;
        controller = null;
      }
    }
  }
  onMount(() => {
    ui.usarCatalogo = usarCatalogo;
  });
  onDestroy(() => {
    controller?.abort();
    ui.ocupado = false;
    ui.usarCatalogo = null;
  });
</script>

{#snippet slider(
  nome: string,
  valor: number,
  min: number,
  max: number,
  passo: number,
  padrao: number,
  unidade: string,
  alterar: (v: number) => void,
  limiteMinimo: number | null = min,
  limiteMaximo: number | null = max,
)}
  <div class="object3d-slider">
    <SettingsSlider
      id={campoId(nome)}
      label={nome}
      {min}
      {max}
      step={passo}
      value={valor}
      format={(v) => `${Number(v.toFixed(2)).toLocaleString('pt-BR')}${unidade}`}
      oninput={alterar}
      onreset={() => alterar(padrao)}
    />
    <NumberValueInput
      id={`${campoId(nome)}-number`}
      label={nome}
      value={valor}
      min={limiteMinimo ?? undefined}
      max={limiteMaximo ?? undefined}
      step={passo}
      resetValue={padrao}
      oninput={(v) => alterar(Number(v))}
    />
  </div>
{/snippet}

{#snippet interruptor(nome: string, ativo: boolean, alterar: () => void)}
  <div class="settings-row object3d-switch-row">
    <b>{nome}</b>
    <button
      type="button"
      class="settings-switch"
      role="switch"
      aria-label={nome}
      aria-checked={ativo}
      onclick={alterar}
    >
      <span></span>
    </button>
  </div>
{/snippet}

<div class="object3d-controls studio-control-stack">
  {#if ferramenta === 'object3dModel'}
    <input
      class="object3d-file-input"
      id="object3d-file"
      aria-label="Arquivo 3D"
      bind:this={seletorArquivo}
      type="file"
      accept=".glb,.fbx,.zip,.png,.jpg,.jpeg,.webp,.tga,model/gltf-binary"
      multiple
      onchange={enviar}
    />
    {#if ui.catalogoAberto}
      <fieldset class="object3d-fields" disabled={ui.ocupado || ui.aplicando}>
        <p class="studio-control-note">
          Escolha um modelo na galeria ao lado. Ele é copiado para o projeto e entra só no rascunho até você aplicar.
        </p>
        <label class="studio-control-field">
          <span>Qualidade preferida</span><select
            class="settings-choice"
            aria-label="Qualidade preferida"
            bind:value={ui.qualidade}
          >
            <option value="light">Versão leve, quando disponível</option><option value="full">Versão completa</option>
          </select>
        </label>
        {#if dados.rotulos.length}<p class="studio-control-note">
            Ao substituir o modelo, revise os pontos dos rótulos.
          </p>
          <label class="studio-control-field">
            <span>Rótulos ao importar</span><select
              class="settings-choice"
              aria-label="Rótulos ao importar"
              bind:value={manterRotulos}
            >
              <option value={true}>Preservar e revisar os pontos</option><option value={false}>Remover rótulos</option>
            </select>
          </label>{/if}
        <div class="studio-control-actions">
          <button type="button" onclick={() => seletorArquivo?.click()}>Enviar arquivo GLB ou FBX</button><button
            type="button"
            onclick={() => {
              ui.erro = '';
              ui.catalogoAberto = false;
            }}
          >
            Voltar ao modelo
          </button>
        </div>
      </fieldset>
    {:else}
      <fieldset class="object3d-fields" disabled={ui.ocupado || ui.aplicando}>
        <div class="studio-control-field">
          <span>Modelo</span>
          <div class="studio-control-actions">
            <button
              type="button"
              class="primary"
              onclick={() => {
                ui.erro = '';
                ui.catalogoAberto = true;
              }}
            >
              <Icon name="search" />Escolher no catálogo
            </button><button type="button" onclick={() => seletorArquivo?.click()}>
              <Icon name="image" />Enviar arquivo GLB ou FBX
            </button>
          </div>
          <p class="studio-control-note">
            {dados.modelo.arquivo
              ? dados.modelo.nome
              : 'Escolha no catálogo ou envie um GLB, ou um FBX (selecione junto as texturas ou o .zip delas).'}
          </p>
        </div>
        {#if dados.rotulos.length}
          <p class="studio-control-note">Ao substituir o modelo, revise os pontos dos rótulos.</p>
          <label class="studio-control-field">
            <span>Rótulos ao substituir</span><select
              aria-label="Rótulos ao substituir"
              class="settings-choice"
              bind:value={manterRotulos}
            >
              <option value={true}>Preservar e revisar os pontos</option><option value={false}>Remover rótulos</option>
            </select>
          </label>
        {/if}
        <label class="studio-control-field">
          <span>Nome acessível</span><input
            value={dados.modelo.nome}
            onchange={(e) => atualizar({ modelo: { ...dados.modelo, nome: e.currentTarget.value } })}
          />
        </label>
        {@render slider(
          'Escala do modelo',
          dados.modelo.escala,
          0.1,
          5,
          0.05,
          1,
          '×',
          (v) => atualizar({ modelo: { ...dados.modelo, escala: v } }),
          0.01,
          null,
        )}
        <SettingsDisclosure title="Orientação do modelo">
          <div class="studio-control-choice">
            <button
              type="button"
              aria-pressed={ui.modo === 'modelo'}
              onclick={() => (ui.modo = ui.modo === 'modelo' ? 'camera' : 'modelo')}
            >
              Girar modelo na prévia
            </button>
          </div>
          {#each ['x', 'y', 'z'] as eixo (eixo)}{@const k = eixo as keyof VetorObjeto3d}
            {@render slider(`Rotação ${eixo.toUpperCase()}`, dados.modelo.orientacao[k], -180, 180, 1, 0, '°', (v) =>
              vetor('orientacao', k, v),
            )}
          {/each}
          <div class="studio-control-actions">
            {#each ['x', 'y', 'z'] as eixo (eixo)}{@const k = eixo as keyof VetorObjeto3d}<button
                type="button"
                onclick={() => vetor('orientacao', k, ((dados.modelo.orientacao[k] + 270) % 360) - 180)}
              >
                +90° {eixo.toUpperCase()}
              </button>{/each}
          </div>
        </SettingsDisclosure>
        <SettingsDisclosure title="Pivô">
          <p class="studio-control-note">Ponto em torno do qual o modelo gira.</p>
          {#each ['x', 'y', 'z'] as eixo (eixo)}{@const k = eixo as keyof VetorObjeto3d}{@render slider(
              `Pivô ${eixo.toUpperCase()}`,
              dados.modelo.pivo[k],
              -0.5,
              0.5,
              0.01,
              0,
              '',
              (v) => vetor('pivo', k, v),
            )}{/each}
        </SettingsDisclosure>
        <!-- O resumo avisa do que falta mesmo com a seção fechada. -->
        <SettingsDisclosure
          title="Crédito do modelo"
          summary={creditoIncompleto ? 'Crédito incompleto' : dados.credito.autor || 'Sem crédito informado'}
        >
          <label class="studio-control-field">
            <span>Autor</span><input
              value={dados.credito.autor}
              onchange={(e) => atualizar({ credito: { ...dados.credito, autor: e.currentTarget.value } })}
            />
          </label>
          <label class="studio-control-field">
            <span>Licença</span><input
              value={dados.credito.licenca}
              placeholder="Ex.: CC BY 4.0"
              onchange={(e) => {
                const licenca = e.currentTarget.value;
                atualizar({
                  credito: {
                    ...dados.credito,
                    licenca,
                    exigeAtribuicao: /\bby\b|attribution/i.test(licenca) || dados.credito.exigeAtribuicao,
                  },
                });
              }}
            />
          </label>
          <label class="studio-control-field">
            <span>Fonte</span><input
              type="text"
              value={dados.credito.fonte}
              onchange={(e) => atualizar({ credito: { ...dados.credito, fonte: e.currentTarget.value } })}
            />
          </label>
          {@render interruptor('Licença exige atribuição', dados.credito.exigeAtribuicao, () =>
            atualizar({ credito: { ...dados.credito, exigeAtribuicao: !dados.credito.exigeAtribuicao } }),
          )}
          {#if creditoIncompleto}<p
              class="studio-control-note"
              role="status"
            >
              Preencha autor, licença e fonte antes de aplicar.
            </p>{/if}
        </SettingsDisclosure>
      </fieldset>
    {/if}
    {#if avisoPeso}<p class="studio-control-note" role="status">{avisoPeso}</p>
      <div class="studio-control-actions">
        <button
          type="button"
          onclick={() => {
            confirmarPeso?.(true);
            confirmarPeso = null;
          }}
        >
          Abrir mesmo assim
        </button>
      </div>{/if}
    {#if ui.ocupado}<p class="studio-control-note" role="status">{ui.etapa} {Math.round(ui.progresso * 100)}%</p>
      <progress value={ui.progresso} max="1" aria-label="Envio do modelo"></progress>
      <div class="studio-control-actions">
        <button
          type="button"
          onclick={() => {
            controller?.abort();
            ui.ocupado = false;
            avisoPeso = '';
          }}
        >
          Cancelar envio
        </button>
      </div>{:else if ui.etapa}<p class="studio-control-note" role="status">{ui.etapa}</p>{/if}
  {:else if ferramenta === 'object3dCamera'}
    <p class="studio-control-note">
      Arraste para girar e use a roda ou a pinça para aproximar. Os campos acompanham a prévia; Aplicar salva o
      enquadramento.
    </p>
    <div class="studio-control-choice">
      <button type="button" onclick={() => (ui.modo = 'camera')} aria-pressed={ui.modo === 'camera'}>
        Mover câmera na prévia
      </button>
    </div>
    <div class="studio-control-actions">
      <button
        type="button"
        class="primary"
        disabled={!ui.controle}
        onclick={() => {
          if (ui.controle) atualizar({ camera: ui.controle.camera() });
        }}
      >
        Salvar enquadramento
      </button>
      <button
        type="button"
        onclick={() => {
          atualizar({ camera: criarDadosObjeto3d().camera });
          ui.controle?.restaurar();
        }}
      >
        Redefinir câmera
      </button>
    </div>
    {@render slider('Azimute', dados.camera.azimute, -180, 180, 1, 30, '°', (v) => camera('azimute', v))}
    {@render slider('Elevação', dados.camera.elevacao, -89, 89, 1, 20, '°', (v) => camera('elevacao', v))}
    <div class="object3d-slider">
      <SettingsSlider
        id="object3d-camera-distancia"
        label="Distância"
        help="Menor distância aproxima o objeto."
        min={0}
        max={100}
        step={0.1}
        value={distanciaParaSlider(dados.camera.distancia, dados.camera.zoomMin, dados.camera.zoomMax)}
        format={(v) =>
          sliderParaDistancia(v, dados.camera.zoomMin, dados.camera.zoomMax).toLocaleString('pt-BR', {
            maximumFractionDigits: 3,
          })}
        minLabel={`Perto · ${dados.camera.zoomMin.toLocaleString('pt-BR')}`}
        maxLabel={`Longe · ${dados.camera.zoomMax.toLocaleString('pt-BR')}`}
        oninput={(v) => camera('distancia', sliderParaDistancia(v, dados.camera.zoomMin, dados.camera.zoomMax))}
        onreset={() => camera('distancia', limitar(2, dados.camera.zoomMin, dados.camera.zoomMax))}
      />
      <NumberValueInput
        id="object3d-camera-distancia-number"
        label="Distância"
        value={dados.camera.distancia}
        min={dados.camera.zoomMin}
        max={dados.camera.zoomMax}
        step={0.1}
        resetValue={2}
        oninput={(v) => camera('distancia', Number(v))}
      />
    </div>
    <SettingsDisclosure
      title="Limites na apresentação"
      summary={dados.camera.permitirGiro ? 'Giro livre' : 'Enquadramento travado'}
    >
      {@render interruptor('Travar enquadramento na apresentação', !dados.camera.permitirGiro, () =>
        camera('permitirGiro', !dados.camera.permitirGiro),
      )}
      {@render slider(
        'Distância mínima',
        dados.camera.zoomMin,
        0.1,
        10,
        0.1,
        0.5,
        '',
        (v) => camera('zoomMin', v),
        0.01,
        null,
      )}
      {@render slider(
        'Distância máxima',
        dados.camera.zoomMax,
        1,
        30,
        0.5,
        10,
        '',
        (v) => camera('zoomMax', v),
        0.01,
        null,
      )}
    </SettingsDisclosure>
    <SettingsDisclosure title="Alvo da câmera">
      {#each ['x', 'y', 'z'] as eixo (eixo)}{@const k = eixo as keyof VetorObjeto3d}{@render slider(
          `Alvo ${eixo.toUpperCase()}`,
          dados.camera.alvo[k],
          -0.5,
          0.5,
          0.01,
          0,
          '',
          (v) => atualizar({ camera: { ...dados.camera, alvo: { ...dados.camera.alvo, [k]: v } } }),
        )}{/each}
    </SettingsDisclosure>
  {:else if ferramenta === 'object3dLight'}
    <label class="studio-control-field">
      <span>Iluminação</span><select
        aria-label="Iluminação"
        class="settings-choice"
        value={dados.luz.predefinicao}
        onchange={(e) => atualizar({ luz: { ...dados.luz, predefinicao: e.currentTarget.value } })}
      >
        <option value="estudio">Estúdio</option><option value="suave">Suave</option><option value="contraste">
          Contraste
        </option>
      </select>
    </label>
    {@render slider(
      'Intensidade',
      dados.luz.intensidade,
      0,
      3,
      0.05,
      1,
      '×',
      (v) => atualizar({ luz: { ...dados.luz, intensidade: v } }),
      0,
      null,
    )}
    {@render interruptor('Sombra de contato', dados.luz.sombraContato, () =>
      atualizar({ luz: { ...dados.luz, sombraContato: !dados.luz.sombraContato } }),
    )}
    <SettingsDisclosure
      title="Fundo"
      summary={dados.fundo.tipo !== 'tema' ? 'Transparente' : dados.fundo.cor ? 'Cor sólida' : 'Cor do tema'}
    >
      <label class="studio-control-field">
        <span>Fundo do objeto</span><select
          aria-label="Fundo do objeto"
          class="settings-choice"
          value={dados.fundo.tipo}
          onchange={(e) => atualizar({ fundo: { ...dados.fundo, tipo: e.currentTarget.value } })}
        >
          <option value="transparente">Transparente</option><option value="tema">Cor do tema</option>
        </select>
      </label>
      {#if dados.fundo.tipo === 'tema'}<div class="studio-control-field">
          <span>Cor sólida</span><ColorControl
            label="Cor sólida"
            value={dados.fundo.cor || '#ffffff'}
            kind="background"
            allowAlpha={false}
            oninput={(cor) => atualizar({ fundo: { ...dados.fundo, cor } })}
          />
        </div>
        <div class="studio-control-actions">
          <button type="button" onclick={() => atualizar({ fundo: { ...dados.fundo, cor: '' } })}>
            Usar cor do tema
          </button>
        </div>{/if}
    </SettingsDisclosure>
  {:else if ferramenta === 'object3dAnimation'}
    <label class="studio-control-field">
      <span>Clipe do arquivo</span><select
        aria-label="Clipe do arquivo"
        class="settings-choice"
        value={dados.animacao.clipe}
        onchange={(e) => atualizar({ animacao: { ...dados.animacao, clipe: e.currentTarget.value } })}
      >
        <option value="">
          Sem animação
        </option>{#each [...new Set( [...ui.clipes, ...(dados.animacao.clipe ? [dados.animacao.clipe] : [])] )] as clipe (clipe)}<option
            value={clipe}
          >
            {clipe}
          </option>{/each}
      </select>
    </label>
    {@render interruptor('Repetir em laço', dados.animacao.laco, () =>
      atualizar({ animacao: { ...dados.animacao, laco: !dados.animacao.laco } }),
    )}
    {@render slider('Velocidade do clipe', dados.animacao.velocidade, 0.1, 4, 0.1, 1, '×', (v) =>
      atualizar({ animacao: { ...dados.animacao, velocidade: v } }),
    )}
    <SettingsDisclosure
      title="Rotação automática"
      summary={dados.rotacao.modo === 'automatica' ? `${dados.rotacao.velocidade}°/s` : 'Desativada'}
    >
      {@render interruptor('Rotação automática', dados.rotacao.modo === 'automatica', () =>
        atualizar({
          rotacao: { ...dados.rotacao, modo: dados.rotacao.modo === 'automatica' ? 'desligada' : 'automatica' },
        }),
      )}
      <label class="studio-control-field">
        <span>Eixo da rotação</span><select
          aria-label="Eixo da rotação"
          class="settings-choice"
          value={dados.rotacao.eixo}
          onchange={(e) => atualizar({ rotacao: { ...dados.rotacao, eixo: e.currentTarget.value } })}
        >
          {#each ['x', 'y', 'z'] as eixo (eixo)}<option value={eixo}>{eixo.toUpperCase()}</option>{/each}
        </select>
      </label>
      {@render slider('Graus por segundo', dados.rotacao.velocidade, -180, 180, 1, 15, '°/s', (v) =>
        atualizar({ rotacao: { ...dados.rotacao, velocidade: v } }),
      )}
      {@render interruptor('Pausar ao interagir', dados.rotacao.pausarAoInteragir, () =>
        atualizar({ rotacao: { ...dados.rotacao, pausarAoInteragir: !dados.rotacao.pausarAoInteragir } }),
      )}
    </SettingsDisclosure>
  {:else if ferramenta === 'object3dLabels'}
    <p class="studio-control-note">
      Escolha um rótulo para editar o texto, prender o ponto no modelo ou mover a caixa.
    </p>
    <div class="studio-control-actions">
      <button type="button" disabled={dados.rotulos.length >= LIMITES_OBJETO3D.rotulos} onclick={adicionar}>
        <Icon name="plus" />Adicionar rótulo
      </button>
    </div>
    <label class="studio-control-field">
      <span>Rótulo selecionado</span><select
        aria-label="Rótulo selecionado"
        class="settings-choice"
        bind:value={ui.selecionado}
      >
        <option value="">Selecione um rótulo</option>{#each dados.rotulos as r (r.id)}<option value={r.id}>
            {r.texto}
          </option>{/each}
      </select>
    </label>
    {#if rotulo}
      <label class="studio-control-field">
        <span>Texto do rótulo</span><textarea
          maxlength={LIMITES_OBJETO3D.textoRotulo}
          value={rotulo.texto}
          onchange={(e) => editarRotulo({ texto: e.currentTarget.value })}></textarea>
      </label>
      <div class="studio-control-choice">
        <button
          type="button"
          aria-pressed={ui.modo === 'rotulos'}
          onclick={() => (ui.modo = ui.modo === 'rotulos' ? 'camera' : 'rotulos')}
        >
          Escolher ponto no modelo
        </button>
      </div>
      <SettingsDisclosure title="Ponto no modelo">
        {#each ['x', 'y', 'z'] as eixo (eixo)}{@const k = eixo as keyof VetorObjeto3d}{@render slider(
            `Ponto ${eixo.toUpperCase()}`,
            rotulo.ponto[k],
            -0.5,
            0.5,
            0.01,
            0,
            '',
            (v) => editarRotulo({ ponto: { ...rotulo.ponto, [k]: v } }),
          )}{/each}
      </SettingsDisclosure>
      <SettingsDisclosure title="Posição da caixa">
        {#each ['x', 'y'] as eixo (eixo)}{@const k = eixo as 'x' | 'y'}{@render slider(
            `Caixa ${eixo.toUpperCase()}`,
            rotulo.caixa[k] * 100,
            0,
            100,
            1,
            k === 'x' ? 70 : 30,
            '%',
            (v) => editarRotulo({ caixa: { ...rotulo.caixa, [k]: v / 100 } }),
          )}{/each}
      </SettingsDisclosure>
      <div class="studio-control-actions">
        <button
          type="button"
          onclick={() => {
            atualizar({ rotulos: dados.rotulos.filter((r) => r.id !== ui.selecionado) });
            ui.selecionado = '';
          }}
        >
          <Icon name="trash" />Excluir rótulo
        </button>
      </div>
    {/if}
  {/if}
  {#if ui.erro}<p class="studio-control-note" role="alert">{ui.erro}</p>{/if}
  <div class="studio-control-choice object3d-test">
    <button
      type="button"
      aria-pressed={ui.testar}
      onclick={() => {
        ui.testar = !ui.testar;
        ui.modo = 'camera';
      }}
    >
      {ui.testar ? 'Voltar à edição' : 'Testar apresentação'}
    </button>
  </div>
</div>

<style>
  .object3d-controls {
    min-width: 0;
  }
  .object3d-fields {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    min-width: 0;
    border: 0;
    padding: 0;
    margin: 0;
  }
  .object3d-file-input {
    display: none;
  }
  .object3d-slider {
    min-width: 0;
    display: grid;
    gap: 4px;
  }
  .object3d-switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    background: transparent;
    border: 0;
    border-radius: 0;
    padding: 13px 0;
    margin: 0;
  }
  .settings-switch {
    position: relative;
    flex: 0 0 32px;
    width: 32px;
    min-width: 32px;
    height: 20px;
    min-height: 20px;
    padding: 0;
    border: 0;
    border-radius: 20px;
    background: var(--accent);
    cursor: pointer;
  }
  .settings-switch span {
    position: absolute;
    top: 3px;
    right: 3px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--panel);
  }
  .settings-switch[aria-checked='false'] {
    background: var(--n-400);
  }
  .settings-switch[aria-checked='false'] span {
    right: 15px;
  }
  .settings-switch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  .object3d-test {
    margin-top: 12px;
  }
</style>
