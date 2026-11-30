/**
 * Thin frontend deserializer.
 *
 * The backend classifies LaTeX equations via the registry and stores the
 * results as a SerializedDetection[] JSON array in each slide's metadata.
 * This module reconstructs lightweight DetectionResult-like objects from
 * that payload WITHOUT importing any type classes — keeping all
 * classification logic server-side.
 */

export function deserializeDetections(serialized) {
  if (!Array.isArray(serialized)) return [];
  const results = [];
  for (const item of serialized) {
    const { typeId, family, label, confidence, params } = item ?? {};
    if (!typeId || typeof typeId !== 'string') continue;
    results.push({
      type: {
        id: typeId,
        family: family ?? 'unknown',
        buttonLabel: () => label ?? typeId,
      },
      confidence: confidence ?? 1,
      params: params ?? {},
    });
  }
  return results;
}