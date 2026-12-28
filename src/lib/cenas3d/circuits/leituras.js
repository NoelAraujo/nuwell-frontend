// Leituras em alternada: o que vem do circuito é o valor do instante, e a potência é a média do último ciclo.
// Puro. O estado traz `ac` (há um ciclo) e `pm` (potência média por elemento, com sinal).

/** Grandezas medidas no instante; as nominais e os limites do componente ficam como estão. */
const AO_VIVO = /^(Tensão|Corrente|Entrada|Saída|Primário|Secundário|Maior corrente|Ib\b|V(BE|CE|EB|EC|gs|ds|sg|sd)$)/;
const FIXA = /máx|nominal|em aberto|zener$/i;

function emAlternada(readings) {
  return (v, state) => {
    const rows = readings(v, state);
    if (!state?.ac) return rows;
    const means = state.pm ? new Map(readings(v, { ...state, p: state.pm })) : null;
    return rows.map(([label, value]) => {
      if (label.startsWith('Potência') && !FIXA.test(label)) {
        if (!means) return [label.replace(/( instantânea)?$/, ' instantânea'), value];
        return [
          label.replace('Potência instantânea', 'Potência').replace('Potência', 'Potência média'),
          means.get(label),
        ];
      }
      return AO_VIVO.test(label) && !FIXA.test(label)
        ? [`${label.replace(/ \(instantânea\)$/, '')} (instantânea)`, value]
        : [label, value];
    });
  };
}

/** Aplica às peças de um arquivo do catálogo. */
function comLeiturasCA(catalog) {
  for (const { parts } of catalog.groups)
    for (const part of parts) if (part.readings) part.readings = emAlternada(part.readings);
  return catalog;
}

export { comLeiturasCA };
