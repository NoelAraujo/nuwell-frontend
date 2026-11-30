/**
 * @module ode-field/palette
 * @description Amostragem de cor contínua a partir do catálogo de paletas do
 * projeto.
 *
 * O mockup carregava sua própria tabela de paletas, chave por chave idêntica à
 * de `heatmap-palettes` — então aqui não há tabela nenhuma: as paradas saem do
 * catálogo que a região factível e o heatmap já usam, e o que este módulo
 * acrescenta é só interpolar entre elas.
 */

import { HEATMAP_PALETTES } from '../shared/heatmap-palettes'

const REVERSED_SUFFIX = '_reversed'

/** '#rrggbb' → [r, g, b]; aceita a forma curta '#rgb'. */
function hexToRgb(hex) {
  const clean = String(hex || '').replace('#', '').trim()
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean
  const value = parseInt(full, 16)
  if (!Number.isFinite(value)) return [0, 0, 0]
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

/**
 * Cor em t ∈ [0, 1] ao longo de uma lista de paradas RGB.
 *
 * Devolve um TRIO [r, g, b], não uma string: quem consome escreve direto num
 * Uint8ClampedArray de ImageData, byte a byte. Uma string `rgb(...)` desestrutura
 * em caracteres e vira preto puro sem erro nenhum — foi exatamente esse o bug.
 *
 * @returns {[number, number, number]}
 */
function multiStopColor(stops, t) {
  if (!stops.length) return [0, 0, 0]
  if (stops.length === 1) return stops[0]

  const clamped = Math.max(0, Math.min(1, t))
  const scaled = clamped * (stops.length - 1)
  const index = Math.min(stops.length - 2, Math.floor(scaled))
  const frac = scaled - index
  const a = stops[index]
  const b = stops[index + 1]

  return [
    Math.round(a[0] + (b[0] - a[0]) * frac),
    Math.round(a[1] + (b[1] - a[1]) * frac),
    Math.round(a[2] + (b[2] - a[2]) * frac),
  ]
}

const stopsCache = new Map()

function stopsFor(paletteKey) {
  const reversed = String(paletteKey || '').endsWith(REVERSED_SUFFIX)
  const baseKey = reversed
    ? String(paletteKey).slice(0, -REVERSED_SUFFIX.length)
    : String(paletteKey || '')

  const cacheKey = `${baseKey}|${reversed}`
  const cached = stopsCache.get(cacheKey)
  if (cached) return cached

  const entry =
    HEATMAP_PALETTES.find((p) => p.key === baseKey) ||
    HEATMAP_PALETTES.find((p) => p.key === 'bicolor') ||
    HEATMAP_PALETTES[0]

  const stops = (entry?.colors || ['#000000']).map(hexToRgb)
  if (reversed) stops.reverse()

  stopsCache.set(cacheKey, stops)
  return stops
}

/**
 * Cor da paleta em t ∈ [0, 1], como trio [r, g, b]. Aceita o sufixo
 * `_reversed` do seletor.
 *
 * @param {string} paletteKey
 * @param {number} t
 * @returns {[number, number, number]}
 */
export function getPaletteColor(paletteKey, t) {
  return multiStopColor(stopsFor(paletteKey), t)
}

/** '#rrggbb' + alfa → `rgba(...)`. */
export function hexA(hex, alpha) {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
