import { uiEquacao } from './ui.svelte';
const termos: Record<string, string> = {
  latex:
    'modo escrita fórmula texto latex expressão legenda tamanho fonte alinhamento vertical topo base centro esquerda centralizado direita cor teclado copiar restaurar gauss newton limite determinante matriz multiplicação somatório produtório simplex',
  annotate: 'anotação comentário símbolo cor artístico seta chave rótulo marca destacar selecionar',
  plot: 'posição legenda superior inferior direita esquerda fora curvas espessura tracejada pontilhada marcadores unidade logarítmica linear hover coordenadas precisão casas decimais interação câmera isométrica frontal lateral restaurar vista resolução transparente descrição ativar gráfico figura ajuste conter preencher bloco zoom título eixo x eixo y eixo z mínimo máximo automático domínio janela escala horizontal vertical abscissa ordenada grid background grade legenda paleta cor exportar svg png proporção partículas fluxo trajetórias campo vetorial EDO integral superfície polar paramétrica',
  deducao:
    'dedução derivação passo anotação alvo regra cartão conta à parte pilha mapa sabemos queremos transformar',
  steps: 'linhas visíveis revelação etapas aligned animação',
};
export function uiEquacaoBusca(id: string): string {
  return [
    termos[id] ?? '',
    ...(id === 'plot'
      ? (uiEquacao.schema?.fields ?? []).flatMap((field) => [
          field.label,
          field.hint ?? '',
          ...(field.choices ?? []).map((c) => c.label),
        ])
      : []),
  ].join(' ');
}
