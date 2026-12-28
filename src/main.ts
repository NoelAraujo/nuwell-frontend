// O CSS é carregado pelo index.html (no <head>), não por aqui: assim a página pinta antes do JS.
import './lib/ui/seletor.js';
import { mount } from 'svelte';
import App from './App.svelte';
import { installSkeletonDevHook } from './lib/actions/skeleton';
import { autossave, iniciarAutossave } from './lib/projetos/autossave.svelte';
import { diagnostico } from './lib/diagnostico/diagnostico.svelte';
import { modoArmazenamento } from './lib/projetos/modoArmazenamento.svelte';
import { crescerAbertura, encerrarAbertura } from './lib/marca/abertura';
// A cor de destaque já foi aplicada pelo coresDaAbertura.ts, carregado no <head>.
import './lib/marca/coresDaAbertura';

/**
 * Teto da espera pelo projeto do disco. A leitura é local e leva milissegundos; o
 * teto só impede que um servidor travado deixe a página presa no esqueleto.
 */
const ESPERA_MAXIMA_DO_PROJETO = 2000;

// Religa a coleta de diagnóstico (opt-in) antes de qualquer outra coisa, para pegar erros de boot.
diagnostico.iniciar();

const caminhoInicial = window.location.pathname.replace(/\/+$/, '') || '/';
const ehDashboardInicial =
  caminhoInicial === '/projetos' || new URLSearchParams(window.location.search).get('tela') === 'projetos';
/** A janela do professor não depende do projeto nem da animação de abertura do palco. */
const ehAcompanhamentoInicial = caminhoInicial === '/teacher-code';

/** Monta o app; uma falha de boot é registrada e não vira rejeição perdida. */
async function montar() {
  // No dashboard e no acompanhamento não há abertura de pêndulo (ela é exclusiva do palco de slides).
  const veu = ehDashboardInicial || ehAcompanhamentoInicial ? null : await encerrarAbertura().catch(() => null);
  try {
    // O esqueleto estático do index.html sai no mesmo instante em que o app entra.
    for (const node of document.querySelectorAll('[data-shell]')) node.remove();
    delete document.documentElement.dataset.boot;
    delete document.documentElement.dataset.bootTheme;
    mount(App, { target: document.body });
  } catch (erro) {
    console.error('[nuwell] Falha ao montar o editor:', erro);
  }
  // Depois: o contorno cresce até o slide do editor e vira o slide.
  if (veu) await crescerAbertura(veu).catch(() => {});
}

function esperarProjeto() {
  if (ehDashboardInicial || ehAcompanhamentoInicial) return Promise.resolve();
  return Promise.race([
    autossave.primeiraLeitura,
    new Promise((resolve) => setTimeout(resolve, ESPERA_MAXIMA_DO_PROJETO)),
  ]);
}

if (import.meta.env.DEV) {
  installSkeletonDevHook();
  modoArmazenamento.definirModo('servidor');
  // O autosave fala com a API de `projetos/`, que é um plugin do Vite (só no dev).
  iniciarAutossave();
  // Monta só depois que o projeto chegou: senão a tela desenha o deck de exemplo e
  // pula para o projeto (e para o último slide) um instante depois. Até lá, o
  // esqueleto do index.html segura a página.
  void esperarProjeto().then(montar);
} else {
  // Build estático: detecta serviço local; sem ele, ativa persistência no navegador (IndexedDB).
  void (async () => {
    let temServidor: boolean;
    try {
      const response = await fetch('/api/status');
      const status = (await response.json().catch(() => null)) as { servico?: unknown } | null;
      temServidor = status?.servico === 'nuwell';
    } catch {
      temServidor = false;
    }
    modoArmazenamento.definirModo(temServidor ? 'servidor' : 'navegador');
    iniciarAutossave();
    await esperarProjeto();
  })().finally(montar);
}
