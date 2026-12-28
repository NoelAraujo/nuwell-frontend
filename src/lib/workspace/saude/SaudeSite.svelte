<script lang="ts">
  import { onMount } from 'svelte';
  import { modoArmazenamento } from '../../projetos/modoArmazenamento.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { workspaceState } from '../estado.svelte';
  import {
    assistenteNoAr,
    CACHES,
    enderecoDeReinicio,
    medirServidor,
    memoriaDaAba,
    reiniciarServidor,
    testarGraficos,
    type CacheDoSite,
    type Graficos,
    type IdCache,
    type Nivel,
    type Servidor,
    type Uso,
  } from './saude';

  const local = import.meta.env.DEV;
  const pt = $derived(idioma.atual === 'pt-BR');
  const txt = (p: string, e: string) => (pt ? p : e);

  let graficos = $state<Graficos | null>(null);
  let servidor = $state<Servidor | null>(null);
  let assistente = $state(false);
  let usos = $state<Partial<Record<IdCache, Uso | null>>>({});
  let memoria = $state(memoriaDaAba());
  let medindo = $state(true);
  let ocupado = $state<IdCache | 'todos' | 'servidor' | null>(null);
  let confirmarReinicio = $state(false);
  const reinicio = enderecoDeReinicio();

  const nomes: Record<IdCache, () => { nome: string; dica: string }> = {
    figuras: () => ({
      nome: txt('Figuras TikZ prontas', 'Compiled TikZ figures'),
      dica: txt('Limpe se uma figura aparecer errada. Ela é compilada de novo.', 'Clear if a figure looks wrong.'),
    }),
    modelos: () => ({
      nome: txt('Modelos do extrator de curvas', 'Curve extractor models'),
      dica: txt('Baixados de novo no próximo uso.', 'Downloaded again on next use.'),
    }),
    linux: () => ({
      nome: txt('Imagem Linux do bloco de código', 'Code block Linux image'),
      dica: txt('Será preciso baixar ou importar de novo.', 'You will need to download or import it again.'),
    }),
    arquivos: () => ({
      nome: txt('Arquivos do site no navegador', 'Site files in the browser'),
      dica: txt('Limpe se a tela parecer uma versão antiga.', 'Clear if the page looks outdated.'),
    }),
  };

  const espaco = $derived(
    modoArmazenamento.usoBytes !== null && modoArmazenamento.cotaBytes
      ? modoArmazenamento.usoBytes / modoArmazenamento.cotaBytes
      : null,
  );
  const memoriaAlta = $derived(!!memoria && memoria.usado / memoria.limite > 0.7);
  const temCache = $derived(CACHES.some((c) => usos[c.id] === null || !!usos[c.id]?.itens));

  const resumo = $derived.by<{ nivel: Nivel; texto: string }>(() => {
    const ruins = [
      graficos?.estado === 'desligado' && txt('o 3D está desligado', '3D is off'),
      local && !servidor && txt('o servidor não responde', 'the server is not responding'),
      espaco !== null && espaco > 0.95 && txt('o espaço do navegador acabou', 'browser space is full'),
    ].filter(Boolean);
    if (ruins.length)
      return { nivel: 'ruim', texto: `${txt('Precisa de atenção', 'Needs attention')}: ${ruins.join(', ')}.` };
    const avisos = [
      graficos?.estado === 'software' && txt('o 3D está sem placa de vídeo', '3D has no graphics card'),
      local && !assistente && txt('o assistente de IA está fora do ar', 'the AI assistant is offline'),
      memoriaAlta && txt('a aba está usando muita memória', 'this tab is using a lot of memory'),
      espaco !== null && espaco > 0.8 && txt('o espaço do navegador está acabando', 'browser space is running low'),
    ].filter(Boolean);
    if (avisos.length)
      return { nivel: 'atencao', texto: `${txt('Funciona, mas', 'Working, but')} ${avisos.join(', ')}.` };
    return { nivel: 'bom', texto: txt('Tudo funcionando.', 'Everything is working.') };
  });

  function tamanho(b: number): string {
    const [valor, unidade] =
      b < 1048576 ? [b / 1024, 'KB'] : b < 1073741824 ? [b / 1048576, 'MB'] : [b / 1073741824, 'GB'];
    return `${valor.toLocaleString(idioma.atual, { maximumFractionDigits: 1 })} ${unidade}`;
  }

  function haQuanto(inicio: number): string {
    const min = Math.max(0, Math.round((Date.now() - inicio) / 60_000));
    if (min < 1) return txt('ligado agora', 'just started');
    return txt('ligado há ', 'up for ') + (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`);
  }

  async function medirCaches() {
    const lidos = await Promise.all(
      CACHES.map(async (c) => [c.id, await c.medir().catch(() => ({ itens: 0, bytes: 0 }))] as const),
    );
    usos = Object.fromEntries(lidos);
    await modoArmazenamento.atualizarCota();
  }

  async function verificar() {
    medindo = true;
    graficos = testarGraficos();
    memoria = memoriaDaAba();
    const [s, a] = await Promise.all([local ? medirServidor() : null, local ? assistenteNoAr() : false, medirCaches()]);
    servidor = s;
    assistente = a;
    medindo = false;
  }

  async function limpar(alvos: readonly CacheDoSite[], id: IdCache | 'todos') {
    ocupado = id;
    const resultados = await Promise.allSettled(alvos.map((c) => c.limpar()));
    await medirCaches();
    ocupado = null;
    const falhou = resultados.some((r) => r.status === 'rejected');
    workspaceState.notificar(
      falhou
        ? txt('Não consegui limpar tudo. Tente de novo.', 'Could not clear everything. Try again.')
        : id === 'arquivos' || id === 'todos'
          ? txt('Cache limpo. Recarregue a página para usar os arquivos novos.', 'Cache cleared. Reload the page.')
          : txt('Cache limpo', 'Cache cleared'),
    );
  }

  async function reiniciar() {
    if (!servidor) return;
    confirmarReinicio = false;
    ocupado = 'servidor';
    // O reinício recarrega a página: a volta é para este painel.
    history.replaceState(history.state, '', '/projetos?acao=saude');
    const voltou = await reiniciarServidor(servidor.inicio).catch(() => false);
    await verificar();
    ocupado = null;
    workspaceState.notificar(
      voltou
        ? txt('Servidor reiniciado', 'Server restarted')
        : txt('O servidor não voltou. Reinicie pelo terminal.', 'The server did not come back. Restart it manually.'),
    );
  }

  async function copiar(endereco: string) {
    const ok = await navigator.clipboard.writeText(endereco).then(
      () => true,
      () => false,
    );
    workspaceState.notificar(
      ok ? txt('Copiado. Cole na barra de endereço.', 'Copied. Paste it in the address bar.') : endereco,
    );
  }

  onMount(() => void verificar());
</script>

{#snippet item(nivel: Nivel, nome: string, estado: string, dica: string, acoes?: import('svelte').Snippet)}
  <div class="dash-storage-item">
    <span class="sinal {nivel}" aria-hidden="true"></span>
    <div class="dash-storage-info">
      <strong>{nome}</strong>
      <div class="estado">{estado}</div>
      {#if dica}<div class="dash-storage-sub">{dica}</div>{/if}
    </div>
    {#if acoes}<div class="dash-storage-actions">{@render acoes()}</div>{/if}
  </div>
{/snippet}

<div class="saude" aria-busy={medindo}>
  <div class="resumo {medindo ? '' : resumo.nivel}" role="status">
    <span class="sinal {medindo ? 'medindo' : resumo.nivel}" aria-hidden="true"></span>
    <strong>{medindo ? txt('Verificando…', 'Checking…') : resumo.texto}</strong>
    <button type="button" class="dash-btn sm" disabled={medindo || !!ocupado} onclick={() => void verificar()}>
      {txt('Verificar de novo', 'Check again')}
    </button>
  </div>

  <section>
    <h2>{txt('Funcionamento', 'Status')}</h2>
    <div class="dash-storage-list">
      {#if graficos}
        {@render item(
          graficos.nivel,
          txt('Gráficos 3D', '3D graphics'),
          graficos.estado === 'placa'
            ? txt('Funcionando com placa de vídeo', 'Running on the graphics card')
            : graficos.estado === 'software'
              ? txt('Funcionando sem placa de vídeo: as animações ficam lentas', 'Running without a graphics card')
              : txt('Desligado pelo navegador: as cenas 3D não abrem', 'Turned off by the browser'),
          graficos.estado === 'placa'
            ? graficos.placa
            : reinicio
              ? txt(
                  `Reiniciar o navegador costuma resolver. Copie ${reinicio}, cole na barra de endereço e tecle Enter. As abas voltam.`,
                  `Restarting the browser usually fixes this. Copy ${reinicio}, paste it in the address bar and press Enter.`,
                )
              : txt('Feche todas as janelas do navegador e abra de novo.', 'Close every browser window and reopen it.'),
          graficos.estado !== 'placa' && reinicio ? acoesGraficos : undefined,
        )}
      {/if}
      {#if local}
        {@render item(
          servidor ? 'bom' : 'ruim',
          txt('Servidor local', 'Local server'),
          ocupado === 'servidor'
            ? txt('Reiniciando…', 'Restarting…')
            : servidor
              ? `${txt('Respondendo em', 'Responding in')} ${servidor.respostaMs} ms · ${haQuanto(servidor.inicio)} · ${tamanho(servidor.memoriaBytes)}`
              : txt('Sem resposta', 'No response'),
          confirmarReinicio
            ? txt(
                'As abas abertas recarregam, e o assistente de IA reinicia junto. Conversas em andamento param.',
                'Open tabs reload and the AI assistant restarts too. Running conversations stop.',
              )
            : '',
          servidor ? acoesServidor : undefined,
        )}
        {@render item(
          assistente ? 'bom' : 'atencao',
          txt('Assistente de IA', 'AI assistant'),
          assistente ? txt('No ar', 'Online') : txt('Fora do ar', 'Offline'),
          assistente ? '' : txt('Reinicie o servidor local para ligá-lo.', 'Restart the local server to start it.'),
        )}
      {/if}
      {@render item(
        memoriaAlta ? 'atencao' : 'bom',
        txt('Esta aba', 'This tab'),
        memoria
          ? `${tamanho(memoria.usado)} ${txt('de memória em uso', 'of memory in use')}`
          : txt('O navegador não informa a memória', 'The browser does not report memory'),
        '',
        acoesAba,
      )}
    </div>
  </section>

  <section>
    <div class="titulo">
      <h2>{txt('Cache do navegador', 'Browser cache')}</h2>
      <button
        type="button"
        class="dash-btn sm"
        disabled={medindo || !!ocupado || !temCache}
        onclick={() => void limpar(CACHES, 'todos')}
      >
        {ocupado === 'todos' ? txt('Limpando…', 'Clearing…') : txt('Limpar todos', 'Clear all')}
      </button>
    </div>
    <div class="dash-storage-list">
      {#each CACHES as cache (cache.id)}
        {@const uso = usos[cache.id]}
        {@const vazio = uso !== null && !uso?.itens}
        <div class="dash-storage-item">
          <div class="dash-storage-info">
            <strong>{nomes[cache.id]().nome}</strong>
            <div class="estado">
              {#if uso === null}
                {txt('O navegador não informa o tamanho', 'The browser does not report the size')}
              {:else if vazio}
                {txt('Vazio', 'Empty')}
              {:else if uso}
                {uso.itens} {uso.itens === 1 ? 'item' : txt('itens', 'items')} · {tamanho(uso.bytes)}
              {/if}
            </div>
            <div class="dash-storage-sub">{nomes[cache.id]().dica}</div>
          </div>
          <div class="dash-storage-actions">
            <button
              type="button"
              class="dash-btn sm"
              aria-label={`${txt('Limpar', 'Clear')}: ${nomes[cache.id]().nome}`}
              disabled={medindo || !!ocupado || vazio}
              onclick={() => void limpar([cache], cache.id)}
            >
              {ocupado === cache.id ? txt('Limpando…', 'Clearing…') : txt('Limpar', 'Clear')}
            </button>
          </div>
        </div>
      {/each}
    </div>
    <p class="protegido">
      {txt(
        'Seus projetos, cópias de colaboração e preferências não são apagados por nenhum botão desta página.',
        'No button on this page deletes your projects, collaboration copies or preferences.',
      )}
      {#if modoArmazenamento.usoBytes !== null}
        {txt('Espaço total usado no navegador:', 'Total browser space used:')}
        {tamanho(modoArmazenamento.usoBytes)}.
      {/if}
    </p>
  </section>
</div>

{#snippet acoesGraficos()}
  <button type="button" class="dash-btn sm primary" onclick={() => void copiar(reinicio!)}>
    {txt('Copiar', 'Copy')}
    {reinicio}
  </button>
{/snippet}

{#snippet acoesServidor()}
  {#if confirmarReinicio}
    <button type="button" class="dash-btn sm" onclick={() => (confirmarReinicio = false)}>
      {txt('Cancelar', 'Cancel')}
    </button>
    <button type="button" class="dash-btn sm primary" onclick={() => void reiniciar()}>
      {txt('Reiniciar agora', 'Restart now')}
    </button>
  {:else}
    <button type="button" class="dash-btn sm" disabled={!!ocupado} onclick={() => (confirmarReinicio = true)}>
      {txt('Reiniciar', 'Restart')}
    </button>
  {/if}
{/snippet}

{#snippet acoesAba()}
  <button
    type="button"
    class="dash-btn sm"
    disabled={!!ocupado}
    onclick={() => location.replace('/projetos?acao=saude')}
  >
    {txt('Recarregar', 'Reload')}
  </button>
{/snippet}

<style>
  .saude {
    display: grid;
    gap: 24px;
    max-width: 860px;
  }
  .resumo {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 18px;
    border: 1px solid var(--dash-line-mid);
    border-radius: var(--dash-radius-lg);
    background: var(--dash-panel);
    color: var(--dash-ink);
    font-size: var(--dash-fs-md);
  }
  .resumo strong {
    flex: 1;
    min-width: 0;
  }
  .resumo.bom {
    background: var(--dash-success-soft);
    border-color: var(--dash-success-line);
  }
  .resumo.atencao {
    background: var(--dash-warning-soft);
    border-color: var(--dash-warning-line);
  }
  .resumo.ruim {
    background: var(--dash-danger-soft);
    border-color: var(--dash-danger-line);
  }
  .sinal {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--dash-muted);
  }
  .sinal.bom {
    background: var(--dash-success);
  }
  .sinal.atencao {
    background: var(--dash-warning);
  }
  .sinal.ruim {
    background: var(--dash-danger);
  }
  h2 {
    margin: 0 0 10px;
    font-size: var(--dash-fs-lg);
    font-weight: 600;
    color: var(--dash-ink);
  }
  .titulo {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }
  .titulo h2 {
    margin: 0;
  }
  .estado {
    margin-top: 3px;
    font-size: var(--dash-fs-sm);
    color: var(--dash-ink);
    font-variant-numeric: tabular-nums;
  }
  .protegido {
    margin: 12px 0 0;
    font-size: var(--dash-fs-sm);
    line-height: 1.5;
    color: var(--dash-muted);
  }
</style>
