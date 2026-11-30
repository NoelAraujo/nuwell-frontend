<script lang="ts">
  import { skeleton } from '../actions/skeleton';
  import { idioma } from '../state/idioma.svelte';
  import { armazenamentoLocal } from '../windows/armazenamento';

  const pt = $derived(idioma.atual === 'pt-BR');
  const dark = armazenamentoLocal().ler('nuwell-dashboard:theme') === 'dark';
  const cards = [0, 1, 2, 3, 4, 5];
</script>

<div
  class="dash-boot-shell"
  data-boot-theme={dark ? 'dark' : 'light'}
  role="status"
  aria-busy="true"
  aria-label={pt ? 'Carregando projetos…' : 'Loading projects…'}
>
  <aside class="dash-boot-sidebar" aria-hidden="true">
    <div class="dash-boot-side-top">
      <span class="dash-boot-bar" style="width:94px;height:22px" use:skeleton={true}></span>
      <span class="dash-boot-bar" style="width:68px;height:22px" use:skeleton={true}></span>
    </div>
    <div class="dash-boot-side-group">
      <span class="dash-boot-bar" style="width:76%;height:30px" use:skeleton={true}></span>
      <span class="dash-boot-bar" style="width:88%;height:30px" use:skeleton={true}></span>
      <span class="dash-boot-bar" style="width:68%;height:30px" use:skeleton={true}></span>
    </div>
    <div class="dash-boot-side-group">
      <span class="dash-boot-bar" style="width:42%;height:12px;margin-bottom:4px" use:skeleton={true}></span>
      <span class="dash-boot-bar" style="width:82%;height:28px" use:skeleton={true}></span>
      <span class="dash-boot-bar" style="width:72%;height:28px" use:skeleton={true}></span>
      <span class="dash-boot-bar" style="width:79%;height:28px" use:skeleton={true}></span>
    </div>
    <div class="dash-boot-side-foot">
      <span class="dash-boot-bar" style="width:100%;height:34px" use:skeleton={true}></span>
    </div>
  </aside>

  <main class="dash-boot-main" aria-hidden="true">
    <header class="dash-boot-topbar">
      <div class="dash-boot-title-stack">
        <span class="dash-boot-bar" style="width:190px;height:22px" use:skeleton={true}></span>
        <span class="dash-boot-bar" style="width:270px;height:13px" use:skeleton={true}></span>
      </div>
      <div class="dash-boot-actions">
        <span class="dash-boot-bar" style="width:104px;height:36px;border-radius:8px" use:skeleton={true}></span>
        <span class="dash-boot-bar" style="width:146px;height:36px;border-radius:8px" use:skeleton={true}></span>
      </div>
    </header>

    <div class="dash-boot-toolbar">
      <span class="dash-boot-bar" style="width:260px;height:36px;border-radius:8px" use:skeleton={true}></span>
      <span class="dash-boot-bar" style="width:136px;height:36px;border-radius:8px" use:skeleton={true}></span>
      <span class="dash-boot-bar" style="width:116px;height:36px;border-radius:8px;margin-left:auto" use:skeleton={true}
      ></span>
    </div>

    <div class="dash-boot-grid">
      {#each cards as id (id)}
        <div class="dash-boot-card">
          <div class="dash-boot-thumb" use:skeleton={true}></div>
          <div class="dash-boot-card-body">
            <span class="dash-boot-bar" style="width:78%;height:14px" use:skeleton={true}></span>
            <span class="dash-boot-bar" style="width:52%;height:12px" use:skeleton={true}></span>
          </div>
        </div>
      {/each}
    </div>
  </main>
</div>

<style>
  .dash-boot-shell {
    --boot-panel: #ffffff;
    --boot-sidebar: #f8fafb;
    --boot-line-soft: #edf0f1;
    --boot-line-mid: #dfe5e8;
    --skeleton-base: #e5eaed;
    --skeleton-highlight: #f4f6f7;
    display: grid;
    grid-template-columns: 268px minmax(0, 1fr);
    width: 100%;
    height: 100vh;
    overflow: hidden;
    background: var(--boot-panel);
  }
  .dash-boot-shell[data-boot-theme='dark'] {
    --boot-panel: #171b20;
    --boot-sidebar: #121519;
    --boot-line-soft: rgba(255, 255, 255, 0.06);
    --boot-line-mid: rgba(255, 255, 255, 0.1);
    --skeleton-base: #1e232a;
    --skeleton-highlight: #282f39;
  }
  .dash-boot-bar {
    display: block;
    border-radius: 6px;
  }
  .dash-boot-sidebar {
    display: flex;
    flex-direction: column;
    background: var(--boot-sidebar);
    border-right: 1px solid var(--boot-line-mid);
    min-height: 0;
  }
  .dash-boot-side-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px;
    border-bottom: 1px solid var(--boot-line-soft);
  }
  .dash-boot-side-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 16px 14px 4px;
  }
  .dash-boot-side-foot {
    margin-top: auto;
    padding: 14px;
    border-top: 1px solid var(--boot-line-soft);
  }
  .dash-boot-main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--boot-panel);
  }
  .dash-boot-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 16px 24px;
    border-bottom: 1px solid var(--boot-line-soft);
  }
  .dash-boot-title-stack {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .dash-boot-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .dash-boot-toolbar {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px 24px;
    border-bottom: 1px solid var(--boot-line-soft);
  }
  .dash-boot-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(236px, 1fr));
    gap: 16px;
    padding: 20px 24px;
    overflow: hidden;
  }
  .dash-boot-card {
    border: 1px solid var(--boot-line-mid);
    border-radius: 12px;
    overflow: hidden;
    background: var(--boot-panel);
  }
  .dash-boot-thumb {
    width: 100%;
    aspect-ratio: 16 / 9;
  }
  .dash-boot-card-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
  }
  @media (max-width: 1080px) {
    .dash-boot-shell {
      grid-template-columns: 242px minmax(0, 1fr);
    }
  }
  @media (max-width: 780px) {
    .dash-boot-shell {
      grid-template-columns: minmax(0, 1fr);
    }
    .dash-boot-sidebar {
      display: none;
    }
  }
</style>
