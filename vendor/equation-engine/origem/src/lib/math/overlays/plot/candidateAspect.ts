/**
 * candidateAspect.ts
 *
 * Política de escala igual (1:1) do overlay de figura.
 *
 * O `enforce1to1` liga `xaxis.scaleanchor: 'y'` (Plotly), ou seja: 1 unidade de
 * X mede o mesmo que 1 unidade de Y. Isso é o PONTO da figura em cônicas — um
 * círculo precisa parecer redondo.
 *
 * Em funções explícitas é o contrário: o eixo X é o domínio amostrado (-10..10)
 * e o Y é a imagem. Forçar 1:1 estoura o X para caber a altura (`f(x)=e^{-x/2}`
 * com y até 166 ia a X = ±184,5) e esmaga a curva num risco no centro.
 *
 * CENAS 3D ENTRAM AQUI pelo padrão (1:1:1 ligado): `aspectmode: 'data'` é o que
 * mantém a esfera redonda na ABERTURA do overlay. Desligar é escolha explícita do
 * professor e estica a figura no formato do painel — ver
 * `math-engine/plots/scene-aspect.js`. Sem esta entrada o overlay abria já
 * esticado, contradizendo o rótulo do menu.
 *
 * Quem produz o candidato pode declarar a intenção com `equalScale: true`
 * (é o que o solver de cônicas implícitas faz). Os tipos abaixo já pedem escala
 * igual por natureza. O usuário continua podendo inverter no menu de
 * configuração da figura — isto é só o PADRÃO.
 */
const EQUAL_SCALE_TYPES = new Set([
  // Cena 3D: o padrão é 1:1:1 (`data`); desligar estica no formato do painel.
  'surface_3d',
  'surface_3d_pm',
  'parametric_3d',
  'parametric_surface_3d',
  'vector_field_3d',
  // 2D geométrico: a forma da curva/região importa.
  'parametric_2d',
  'contour_map',
  'pde_heat',
])

/** O candidato (ou o tipo dele) pede escala igual entre os eixos? */
export function candidateNeedsEqualScale(candidate: unknown): boolean {
  if (!candidate || typeof candidate !== 'object') return false
  const record = candidate as Record<string, unknown>
  if (record.equalScale === true) return true
  return EQUAL_SCALE_TYPES.has(String(record.type || ''))
}
