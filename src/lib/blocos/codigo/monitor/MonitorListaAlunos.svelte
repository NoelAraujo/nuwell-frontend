<script lang="ts">
  import type { CodeActivityStudentProgress } from '../../../backend/codeActivity';
  import { rotuloStatusAluno, rotuloUnidadeAtividade } from '../atividades/formatacao';

  let {
    students,
    stacked = false,
  }: {
    students: CodeActivityStudentProgress[];
    stacked?: boolean;
  } = $props();
</script>

<div class="cam-students-wrap" class:is-stacked={stacked}>
  {#if students.length === 0}
    <p class="cam-empty">Nenhum aluno entrou nesta atividade ainda.</p>
  {:else}
    <!-- Nota para desenvolvedores: `tabCount` contabiliza quantas vezes o aluno pressionou a tecla
         TAB para autocompletar código na atividade de digitação (não tem relação com abas do navegador;
         "Abas" era uma tradução literal equivocada de "Tab"). -->
    <table class="cam-table" class:is-stacked={stacked}>
      <thead>
        <tr>
          <th scope="col">Aluno</th>
          <th scope="col">Progresso</th>
          <th scope="col">TAB</th>
          <th scope="col">Estado</th>
        </tr>
      </thead>
      <tbody>
        {#each students as student (student.studentId)}
          {@const completed = student.completedUnits ?? student.linesCompleted}
          {@const total = student.totalUnits ?? student.totalLines}
          {@const unit = rotuloUnidadeAtividade(student.unit)}
          <tr>
            <td class="cam-student-name">
              <span
                class="cam-online-dot"
                class:is-online={student.isOnline}
                title={student.isOnline ? 'Online' : 'Offline'}
              ></span>
              <span class="cam-student-name-text">{student.studentName}</span>
            </td>
            <td class="cam-student-progress" data-label="Progresso">
              <span>{completed}/{total} {unit}</span>
              <span class="cam-percent">({Math.round(student.progressPercent)}%)</span>
            </td>
            <td class="cam-student-tabs" data-label="TAB">{student.tabCount ?? 0}x</td>
            <td class="cam-student-status" data-label="Estado">
              <span class="cam-status-badge" data-status={student.status}>
                {rotuloStatusAluno(student.status)}
              </span>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</div>

<style>
  .cam-students-wrap {
    flex: 1 0 auto;
    min-width: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    overflow: hidden;
  }

  .cam-empty {
    margin: 0;
    color: var(--muted);
    font-size: 0.92em;
    overflow-wrap: anywhere;
    padding: 18px 12px;
    text-align: center;
  }

  .cam-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.9em;
  }

  .cam-table th,
  .cam-table td {
    padding: 8px 10px;
    border-bottom: 1px solid var(--line);
    text-align: left;
    vertical-align: middle;
  }

  .cam-table th {
    background: var(--panel);
    color: var(--muted);
    font-weight: 600;
    font-size: 0.86em;
  }

  .cam-table tbody tr:last-child td {
    border-bottom: none;
  }

  .cam-student-name {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    font-weight: 700;
  }

  .cam-student-name-text {
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .cam-online-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--muted);
    flex-shrink: 0;
    opacity: 0.45;
  }

  .cam-online-dot.is-online {
    background: #2f9e66;
    opacity: 1;
  }

  .cam-student-progress {
    white-space: nowrap;
  }

  .cam-percent {
    color: var(--muted);
    font-size: 0.9em;
  }

  .cam-student-tabs {
    text-align: center;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .cam-status-badge {
    display: inline-block;
    padding: 2px 8px;
    border-radius: var(--radius-sm);
    font-size: 0.85em;
    font-weight: 600;
    background: color-mix(in srgb, var(--ink) 7%, transparent);
    white-space: nowrap;
  }

  /* Modo cartão empilhado: ativa automaticamente quando a fonte está ampliada (.is-stacked)
     ou quando a largura da janela do monitor é estreita (@container max-width: 480px). */
  .cam-table.is-stacked,
  .cam-table.is-stacked tbody {
    display: block;
    width: 100%;
  }

  .cam-table.is-stacked thead {
    display: none;
  }

  .cam-table.is-stacked tbody tr {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 12px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--line);
  }

  .cam-table.is-stacked tbody tr:last-child {
    border-bottom: none;
  }

  .cam-table.is-stacked td {
    padding: 0;
    border: none;
  }

  .cam-table.is-stacked td.cam-student-name {
    flex: 1 1 100%;
  }

  .cam-table.is-stacked td.cam-student-name .cam-student-name-text,
  .cam-table.is-stacked td.cam-student-progress {
    white-space: normal;
    overflow-wrap: break-word;
  }

  .cam-table.is-stacked td.cam-student-tabs::before {
    content: attr(data-label) ': ';
    color: var(--muted);
    font-size: 0.88em;
  }

  @container (max-width: 480px) {
    .cam-table:not(.is-stacked),
    .cam-table:not(.is-stacked) tbody {
      display: block;
      width: 100%;
    }

    .cam-table:not(.is-stacked) thead {
      display: none;
    }

    .cam-table:not(.is-stacked) tbody tr {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px 12px;
      padding: 10px 12px;
      border-bottom: 1px solid var(--line);
    }

    .cam-table:not(.is-stacked) tbody tr:last-child {
      border-bottom: none;
    }

    .cam-table:not(.is-stacked) td {
      padding: 0;
      border: none;
    }

    .cam-table:not(.is-stacked) td.cam-student-name {
      flex: 1 1 100%;
    }

    .cam-table:not(.is-stacked) td.cam-student-name .cam-student-name-text,
    .cam-table:not(.is-stacked) td.cam-student-progress {
      white-space: normal;
      overflow-wrap: break-word;
    }

    .cam-table:not(.is-stacked) td.cam-student-tabs::before {
      content: attr(data-label) ': ';
      color: var(--muted);
      font-size: 0.88em;
    }
  }

  .cam-status-badge[data-status='done'] {
    background: color-mix(in srgb, #2f9e66 18%, transparent);
    color: #2f9e66;
  }

  .cam-status-badge[data-status='typing'] {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent);
  }

  .cam-status-badge[data-status='offline'] {
    color: var(--muted);
  }
</style>
