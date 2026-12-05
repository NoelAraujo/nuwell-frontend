<script lang="ts">
  import { chaveAutor, rotuloAutor, type AutorCodigo } from './autoriaCodigo';

  interface Props {
    id: string;
  }

  let { id }: Props = $props();

  const autores: AutorCodigo[] = ['teacher', 'student'];
</script>

<div {id} class="legenda-autoria" role="group" aria-label="Legenda de autoria do código">
  <span class="legenda-titulo">Autoria</span>
  {#each autores as autor (autor)}
    <span class="legenda-item" data-autor={chaveAutor(autor)}>
      <span class="legenda-chave" aria-hidden="true">{autor === 'teacher' ? 'P' : 'A'}</span>
      {rotuloAutor(autor)}
      <span class="visually-hidden">
        {autor === 'teacher' ? '— destaque azul' : '— destaque verde'}
      </span>
    </span>
  {/each}
</div>

<style>
  .legenda-autoria {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    min-width: 0;
    color: var(--muted);
    font-size: var(--font-size-2xs, 11px);
    line-height: 1.3;
  }

  .legenda-titulo {
    color: var(--ink);
    font-weight: 700;
  }

  .legenda-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
  }

  .legenda-chave {
    display: inline-grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 3px;
    font: 700 10px/1 var(--font-mono);
  }

  .legenda-item[data-autor='professor'] .legenda-chave {
    background: var(--autoria-professor-fundo);
    color: var(--autoria-professor-tinta);
  }

  .legenda-item[data-autor='aluno'] .legenda-chave {
    background: var(--autoria-aluno-fundo);
    color: var(--autoria-aluno-tinta);
  }
</style>
