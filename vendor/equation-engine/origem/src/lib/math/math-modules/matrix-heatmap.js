import katex from 'katex';
import 'katex/dist/katex.min.css';
import { getBrowserDocument, getBrowserWindow } from '../../browser/platform.ts';
import { ensurePlotly } from '../math-engine/runtime';
import { translateRuntime } from '../runtimeI18n.ts';
import { getAccentHeatmapScale, getHeatmapPaletteScale } from '../shared/heatmap-accent-scale.js';
import { computeHeatmapLabelFontSize, formatHeatmapCellLabel } from '../heatmapChromeSize.js';

function t(key, fallback, params = {}) {
	return translateRuntime(key, fallback || key, params);
}

function parseCellNumber(text) {
	const cleaned = (text || '')
		.trim()
		.replace(/[−–—]/g, '-')
		.replace(/,/g, '.')
		.replace(/\u00a0/g, ' ')
		.replace(/[\u2000-\u200f\u202a-\u202e\u2060-\u2064]/g, '')
		.replace(/\s+/g, '');
	if (!cleaned) return null;

	const fraction = cleaned.match(/^([+-]?)\\frac\{([+-]?\d+(?:\.\d+)?)\}\{([+-]?\d+(?:\.\d+)?)\}$/);
	if (fraction) {
		const sign = fraction[1] === '-' ? -1 : 1;
		const numerator = Number(fraction[2]);
		const denominator = Number(fraction[3]);
		if (Number.isFinite(numerator) && Number.isFinite(denominator) && Math.abs(denominator) > 1e-12) {
			return (sign * numerator) / denominator;
		}
	}

	const scientific = cleaned.match(/^[+-]?\d+(?:\.\d+)?[eE][+-]?\d+$/);
	if (scientific) {
		const value = Number(cleaned);
		return Number.isFinite(value) ? value : null;
	}
	if (/[a-zA-Z\u0391-\u03C9\u{1D400}-\u{1D7FF}]/u.test(cleaned)) return null;
	const numericToken = cleaned.match(/[+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?/i);
	if (!numericToken) return null;
	const value = Number(numericToken[0]);
	return Number.isFinite(value) ? value : null;
}

function formatCellToken(token) {
	return token
		.replace(/\\,/g, ' ')
		.replace(/\\left/g, '')
		.replace(/\\right/g, '')
		.trim();
}

function splitLatexRows(body) {
	return body.split(/\\\\/).map((row) => row.trim()).filter(Boolean);
}

function splitLatexCells(rowText) {
	return rowText.split('&').map((cell) => cell.trim());
}

function normalizeArrayEnv(latex) {
	let output = String(latex || '')
		.replace(/\\underbrace\{(\\begin\{(bmatrix|pmatrix|matrix|Bmatrix|vmatrix|Vmatrix|array)\}[\s\S]*?\\end\{\2\})\}_\{[^}]*\}/g, '$1')
		.replace(/\\overbrace\{(\\begin\{(bmatrix|pmatrix|matrix|Bmatrix|vmatrix|Vmatrix|array)\}[\s\S]*?\\end\{\2\})\}\^\{[^}]*\}/g, '$1');

	return output
		.replace(/\\left\[\s*\\begin\{array\}(?:\{[^}]*\})?([\s\S]*?)\\end\{array\}\s*\\right\]/g,
			(_, body) => `\\begin{bmatrix}${body}\\end{bmatrix}`)
		.replace(/\\left\(\s*\\begin\{array\}(?:\{[^}]*\})?([\s\S]*?)\\end\{array\}\s*\\right\)/g,
			(_, body) => `\\begin{pmatrix}${body}\\end{pmatrix}`)
		.replace(/\\left\|\s*\\begin\{array\}(?:\{[^}]*\})?([\s\S]*?)\\end\{array\}\s*\\right\|/g,
			(_, body) => `\\begin{vmatrix}${body}\\end{vmatrix}`);
}

function extractEquationParts(latex) {
	const parts = [];
	const envRegex = /\\begin\{(bmatrix|pmatrix|matrix|Bmatrix|vmatrix|Vmatrix|array)\}(?:\{[^}]*\})?([\s\S]*?)\\end\{\1\}/g;
	let lastIndex = 0;
	let match = null;

	while ((match = envRegex.exec(latex)) !== null) {
		const start = match.index;
		const end = envRegex.lastIndex;
		if (start > lastIndex) {
			parts.push({ type: 'text', value: latex.slice(lastIndex, start) });
		}

		const envName = match[1];
		const body = match[2].trim();
		const rows = splitLatexRows(body).map((rowText) => splitLatexCells(rowText).map((token) => {
			const clean = formatCellToken(token);
			return {
				latex: clean,
				numeric: parseCellNumber(clean),
			};
		}));
		parts.push({ type: 'matrix', envName, rows });
		lastIndex = end;
	}

	if (lastIndex < latex.length) {
		parts.push({ type: 'text', value: latex.slice(lastIndex) });
	}

	return parts;
}

function isMatrixLikeLatex(latex) {
	return /\\begin\{(?:bmatrix|pmatrix|matrix|Bmatrix|vmatrix|Vmatrix|array)\}/.test(latex);
}

export function canGenerateMatrixHeatmap(latex) {
	const normalized = normalizeArrayEnv(latex);
	if (!isMatrixLikeLatex(normalized)) return false;
	const parts = extractEquationParts(normalized);
	for (const part of parts) {
		if (part.type !== 'matrix') continue;
		for (const row of part.rows) {
			for (const cell of row) {
				if (cell.numeric !== null && Number.isFinite(cell.numeric)) {
					return true;
				}
			}
		}
	}
	return false;
}

function getCssVar(name, fallback = '') {
	try {
		const root = getBrowserDocument()?.documentElement;
		if (!root) return fallback;
		const value = getComputedStyle(root).getPropertyValue(name).trim();
		return value || fallback;
	} catch {
		return fallback;
	}
}

function hexToRgb(hex) {
	const clean = String(hex || '').replace('#', '').trim();
	const full = clean.length === 3 ? clean.split('').map((char) => char + char).join('') : clean;
	if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
	const value = Number.parseInt(full, 16);
	return {
		r: (value >> 16) & 255,
		g: (value >> 8) & 255,
		b: value & 255,
	};
}

function mixHex(left, right, weightLeft) {
	const rgbLeft = hexToRgb(left);
	const rgbRight = hexToRgb(right);
	if (!rgbLeft || !rgbRight) return left;
	const leftWeight = Math.max(0, Math.min(1, weightLeft));
	const rightWeight = 1 - leftWeight;
	const toHex = (value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
	return `#${toHex(rgbLeft.r * leftWeight + rgbRight.r * rightWeight)}${toHex(rgbLeft.g * leftWeight + rgbRight.g * rightWeight)}${toHex(rgbLeft.b * leftWeight + rgbRight.b * rightWeight)}`;
}

function getHeatmapThemeScale(paletteKey) {
		if (paletteKey && paletteKey !== 'bicolor') {
			return getHeatmapPaletteScale(paletteKey);
		}
	return getAccentHeatmapScale();
}


function colorFromScale(scale, value) {
	const normalized = Math.max(0, Math.min(1, value));
	for (let index = 0; index < scale.length - 1; index += 1) {
		const [startPosition, startColor] = scale[index];
		const [endPosition, endColor] = scale[index + 1];
		if (normalized < startPosition || normalized > endPosition) continue;
		const local = (normalized - startPosition) / (endPosition - startPosition || 1);
		return mixHex(endColor, startColor, local);
	}
	return scale[scale.length - 1][1];
}

function relativeLuminance(hex) {
	const rgb = hexToRgb(hex) || { r: 127, g: 127, b: 127 };
	const linearize = (value) => {
		const normalized = value / 255;
		return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * linearize(rgb.r) + 0.7152 * linearize(rgb.g) + 0.0722 * linearize(rgb.b);
}

function contrastRatio(left, right) {
	const [lighter, darker] = left > right ? [left, right] : [right, left];
	return (lighter + 0.05) / (darker + 0.05);
}

function bestTextColor(backgroundHex) {
	const mode = document.documentElement.getAttribute('data-theme') || 'light';
	const darkText = mode === 'dark' ? '#0b1020' : '#0f172a';
	const lightText = mode === 'dark' ? '#f8fafc' : '#ffffff';
	const backgroundLuminance = relativeLuminance(backgroundHex);
	const darkContrast = contrastRatio(backgroundLuminance, relativeLuminance(darkText));
	const lightContrast = contrastRatio(backgroundLuminance, relativeLuminance(lightText));
	return darkContrast >= lightContrast ? darkText : lightText;
}

function ensureMatrixHeatmapStyle() {
	const styleId = 'nmh-matrix-heat-plotly-style';
	if (document.getElementById(styleId)) return;
	const style = document.createElement('style');
	style.id = styleId;
	style.textContent = `
		.nmh-plotly-wrap {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: center;
			gap: 8px;
			height: 100%;
			padding: 4px;
			overflow-x: auto;
			/* Corpo do texto ao redor das grades. Sem medida da equação (overlay grande,
			   chamada legada) vale o 1,25em de sempre; no modo inline o runtime
			   sobrescreve com o tamanho REAL medido na equação substituída — senão o
			   texto sai 25% maior que o original enquanto a moldura foi dimensionada
			   pelo original, e a composição quebra de linha. */
			--nmh-text-size: 1.25em;
		}
		.nmh-math-text {
			color: var(--color-text-secondary, #334155);
			margin: 0 5px;
			font-size: var(--nmh-text-size);
		}
		/* Expoente/índice colado à matriz (o T de Aᵀ). Fica junto da grade — sem o
		   gap do flex e sem a margem do texto comum — e alinhado ao topo (ou à base,
		   para índice), que é o que o distingue de um texto solto na linha. */
		.nmh-matrix-script {
			color: var(--color-text-secondary, #334155);
			/* 0,72 do texto — o mesmo 0,9em de antes quando o corpo é o 1,25em padrão. */
			font-size: calc(var(--nmh-text-size) * 0.72);
			margin: 0 0 0 -6px;
			align-self: flex-start;
			padding-top: 2px;
		}
		.nmh-matrix-script--sub {
			align-self: flex-end;
			padding-top: 0;
			padding-bottom: 2px;
		}
		.nmh-matrix-wrapper {
			display: inline-flex;
			position: relative;
			padding: 0 8px;
			margin: 0 5px;
		}
		.nmh-matrix-wrapper.bmatrix::before,
		.nmh-matrix-wrapper.bmatrix::after {
			content: "";
			position: absolute;
			top: -4px;
			bottom: -4px;
			width: 10px;
			border: 2px solid var(--color-text-secondary, #334155);
		}
		.nmh-matrix-wrapper.bmatrix::before { left: 0; border-right: none; }
		.nmh-matrix-wrapper.bmatrix::after { right: 0; border-left: none; }
		.nmh-matrix-wrapper.pmatrix::before,
		.nmh-matrix-wrapper.pmatrix::after {
			content: "";
			position: absolute;
			top: -4px;
			bottom: -4px;
			width: 12px;
			border: 2px solid var(--color-text-secondary, #334155);
			border-radius: 50%;
		}
		.nmh-matrix-wrapper.pmatrix::before {
			left: 0;
			border-right: none;
			border-top-right-radius: 0;
			border-bottom-right-radius: 0;
		}
		.nmh-matrix-wrapper.pmatrix::after {
			right: 0;
			border-left: none;
			border-top-left-radius: 0;
			border-bottom-left-radius: 0;
		}
		.nmh-matrix-wrapper.vmatrix::before,
		.nmh-matrix-wrapper.vmatrix::after {
			content: "";
			position: absolute;
			top: -4px;
			bottom: -4px;
			width: 2px;
			border: none;
			background-color: var(--color-text-secondary, #334155);
		}
		.nmh-matrix-wrapper.vmatrix::before { left: 4px; }
		.nmh-matrix-wrapper.vmatrix::after { right: 4px; }
		.nmh-matrix-wrapper.Vmatrix::before,
		.nmh-matrix-wrapper.Vmatrix::after {
			content: "";
			position: absolute;
			top: -4px;
			bottom: -4px;
			width: 6px;
			border: 2px solid var(--color-text-secondary, #334155);
			border-top: none;
			border-bottom: none;
		}
		.nmh-matrix-wrapper.Vmatrix::before { left: 2px; }
		.nmh-matrix-wrapper.Vmatrix::after { right: 2px; }

		/* Delimitador de GRUPO: o \left( … \right) que envolve a matriz (o tr(A), o
		   det(A), o |A|). No LaTeX ele cresce até a altura do conteúdo; renderizado
		   como glifo de texto sairia do tamanho normal, do lado de uma grade muito
		   mais alta. Desenhado como os colchetes da matriz — pseudo-elemento esticado
		   pela caixa —, ele acompanha a altura do grupo por construção.
		   O -8px (contra os -4px da matriz) é o que o deixa POR FORA dos colchetes
		   dela quando o grupo tem uma matriz só. */
		.nmh-delim-group {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			gap: 8px;
			position: relative;
			margin: 0 4px;
		}
		.nmh-delim-group[data-left]::before,
		.nmh-delim-group[data-right]::after {
			content: "";
			position: absolute;
			top: -8px;
			bottom: -8px;
			border: 2px solid var(--color-text-secondary, #334155);
		}
		.nmh-delim-group[data-left]::before { left: 0; border-right: none; }
		.nmh-delim-group[data-right]::after { right: 0; border-left: none; }
		.nmh-delim-group[data-left="paren"],
		.nmh-delim-group[data-left="bracket"] { padding-left: 18px; }
		.nmh-delim-group[data-right="paren"],
		.nmh-delim-group[data-right="bracket"] { padding-right: 18px; }
		.nmh-delim-group[data-left="bar"] { padding-left: 10px; }
		.nmh-delim-group[data-right="bar"] { padding-right: 10px; }
		.nmh-delim-group[data-left="paren"]::before,
		.nmh-delim-group[data-right="paren"]::after {
			width: 14px;
			border-radius: 50%;
		}
		.nmh-delim-group[data-left="paren"]::before {
			border-top-right-radius: 0;
			border-bottom-right-radius: 0;
		}
		.nmh-delim-group[data-right="paren"]::after {
			border-top-left-radius: 0;
			border-bottom-left-radius: 0;
		}
		.nmh-delim-group[data-left="bracket"]::before,
		.nmh-delim-group[data-right="bracket"]::after { width: 10px; }
		.nmh-delim-group[data-left="bar"]::before,
		.nmh-delim-group[data-right="bar"]::after {
			width: 2px;
			border: none;
			background-color: var(--color-text-secondary, #334155);
		}
	`;
	document.head.appendChild(style);
}

export function normalizeStandaloneMathLatex(latex) {
	return String(latex || '')
		.trim()
		.replace(/\\left(?=\s*(?:\\.|[()[\]{}|]))/g, '')
		.replace(/\\right(?=\s*(?:\\.|[()[\]{}|]))/g, '');
}

async function renderMathLatexNodes(nodes) {
	if (!nodes.length) return;

	const normalizedNodes = nodes.map((entry) => ({
		...entry,
		latex: normalizeStandaloneMathLatex(entry?.latex || ''),
	}));

	const mathJax = getBrowserWindow()?.MathJax;
	const hasMathJax = !!(mathJax && typeof mathJax.typesetPromise === 'function');
	if (hasMathJax) {
		normalizedNodes.forEach((entry) => {
			entry.node.innerHTML = entry.displayMode ? `\\[${entry.latex}\\]` : `\\(${entry.latex}\\)`;
		});
		await mathJax.typesetPromise(normalizedNodes.map((entry) => entry.node));
		return;
	}

	if (typeof katex?.render === 'function') {
		normalizedNodes.forEach((entry) => {
			try {
				katex.render(entry.latex, entry.node, {
					displayMode: !!entry.displayMode,
					throwOnError: false,
					strict: 'ignore',
				});
			} catch {
				entry.node.textContent = entry.latex;
			}
		});
		return;
	}

	normalizedNodes.forEach((entry) => {
		entry.node.textContent = entry.latex;
	});
}

/**
 * Separa os sobrescritos/subscritos colados ao INÍCIO de um trecho de texto.
 *
 * `extractEquationParts` fatia a equação nos ambientes de matriz, então um `A^T`
 * vira "matriz" seguida do texto `^T = `. Renderizado como texto solto, o `^T`
 * perde o que o faz um expoente — sai do tamanho normal, na linha de base, ao lado
 * da grade em vez de colado no canto superior direito dela.
 *
 * Aqui o que estava colado à matriz é devolvido separado, para ser desenhado como
 * expoente/índice daquela matriz. Vale para qualquer conteúdo, não só `T`:
 * `^{-1}`, `^2`, `_{ij}`, `^{\top}` — e para vários seguidos (`^T_1`).
 *
 * @param {string} text
 * @returns {{ scripts: Array<{ kind: '^'|'_', content: string }>, rest: string }}
 */
export function splitLeadingScripts(text) {
	const scripts = [];
	let remaining = String(text ?? '');

	for (;;) {
		const head = remaining.replace(/^\s+/, '');
		const kind = head[0];
		if (kind !== '^' && kind !== '_') break;

		const afterMark = head.slice(1);
		let content = null;
		let consumed = 0;

		if (afterMark[0] === '{') {
			// Conteúdo entre chaves: percorre contando profundidade, porque `^{a^{b}}`
			// tem chaves aninhadas e um `indexOf('}')` pararia na errada.
			let depth = 0;
			for (let index = 0; index < afterMark.length; index += 1) {
				if (afterMark[index] === '{') depth += 1;
				else if (afterMark[index] === '}') {
					depth -= 1;
					if (depth === 0) {
						content = afterMark.slice(1, index);
						consumed = index + 1;
						break;
					}
				}
			}
			if (content === null) break; // chave sem fechamento: não é seguro consumir
		} else {
			// Token único: uma letra/dígito, ou um comando inteiro (`\top`, `\dagger`).
			const token = afterMark.match(/^(\\[a-zA-Z]+|\S)/);
			if (!token) break;
			content = token[1];
			consumed = token[1].length;
		}

		scripts.push({ kind, content });
		remaining = afterMark.slice(consumed);
	}

	return { scripts, rest: remaining };
}

/**
 * Delimitadores que sabemos DESENHAR esticados. Os demais (`\{`, `\langle`, `\|`)
 * continuam sendo apenas removidos do LaTeX, como antes — o grupo ainda é aberto e
 * fechado, só não ganha traço.
 */
const GROUP_DELIMITER_KINDS = {
	'(': 'paren',
	')': 'paren',
	'[': 'bracket',
	']': 'bracket',
	'|': 'bar',
};

// `\|` e `\{`/`\}` antes dos avulsos: a alternância é ordenada e `[(|.[]` casaria o
// `|` de `\|` deixando a barra invertida órfã no texto.
const TRAILING_OPEN_DELIMITER = /\\left\s*(\\\||\\\{|\\langle|[([|.])\s*$/;
const LEADING_CLOSE_DELIMITER = /^\s*\\right\s*(\\\||\\\}|\\rangle|[)\]|.])/;

/**
 * Separa um `\left(` pendurado no FIM de um trecho de texto.
 *
 * `extractEquationParts` corta a equação nos ambientes de matriz, então o
 * `\operatorname{tr}\left(` de `tr(A)` chega aqui como texto com a abertura solta —
 * sem o `\right)`, que ficou no trecho depois da matriz. KaTeX recusa esse par
 * quebrado, e é por isso que `normalizeStandaloneMathLatex` apaga os dois; o preço
 * é o parêntese sair no tamanho de um glifo comum ao lado de uma grade inteira.
 *
 * Reconhecido aqui, ele deixa de ser texto e vira o delimitador do grupo que contém
 * a matriz — desenhado pelo CSS, portanto esticado até a altura dela.
 *
 * @param {string} text
 * @returns {{ head: string, kind: string | null } | null}
 */
export function splitTrailingOpenDelimiter(text) {
	const match = String(text ?? '').match(TRAILING_OPEN_DELIMITER);
	if (!match) return null;
	return {
		head: String(text).slice(0, match.index),
		kind: GROUP_DELIMITER_KINDS[match[1]] || null,
	};
}

/**
 * O par de `splitTrailingOpenDelimiter`: o `\right)` no COMEÇO do texto que vem
 * depois da matriz.
 *
 * @param {string} text
 * @returns {{ tail: string, kind: string | null } | null}
 */
export function splitLeadingCloseDelimiter(text) {
	const match = String(text ?? '').match(LEADING_CLOSE_DELIMITER);
	if (!match) return null;
	return {
		tail: String(text).slice(match[0].length),
		kind: GROUP_DELIMITER_KINDS[match[1]] || null,
	};
}

function matrixPartToLatex(matrixPart) {
	const body = matrixPart.rows
		.map((row) => row.map((cell) => cell.latex).join(' & '))
		.join(' \\\\ ');
	return `\\begin{${matrixPart.envName}}${body}\\end{${matrixPart.envName}}`;
}

function renderPlotlyMatrix(plotly, target, matrix, maxAbsGlobal, scale, options) {
	const { hideLabels = false, showZero = false, labelFontSize } = options || {};
	const yLabels = matrix.map((_, index) => index);
	const xLabels = matrix[0].map((_, index) => index);
	const maxAbs = Math.max(maxAbsGlobal, 1e-12);

	const annotations = [];
	if (!hideLabels) {
		for (let row = 0; row < matrix.length; row += 1) {
			for (let column = 0; column < matrix[row].length; column += 1) {
				const value = matrix[row][column];
				const normalized = (value + maxAbs) / (2 * maxAbs);
				const backgroundHex = colorFromScale(scale, normalized);
				annotations.push({
					x: column,
					y: row,
					text: formatHeatmapCellLabel(value, { showZero }),
					showarrow: false,
					font: {
						color: bestTextColor(backgroundHex),
						// Sem cellBoxes (overlay grande / chamada legada) mantém o 18px de
						// sempre; com a geometria da equação, o rótulo acompanha a célula.
						size: labelFontSize || 18,
						family: 'Segoe UI, Tahoma, sans-serif',
					},
				});
			}
		}
	}

	const data = [{
		z: matrix,
		x: xLabels,
		y: yLabels,
		type: 'heatmap',
		colorscale: scale,
		zmin: -maxAbs,
		zmax: maxAbs,
		showscale: false,
		hoverinfo: 'none',
	}];

	const layout = {
		annotations,
		xaxis: { showticklabels: false, ticks: '', zeroline: false },
		yaxis: { autorange: 'reversed', showticklabels: false, ticks: '', zeroline: false },
		margin: { t: 0, l: 0, b: 0, r: 0 },
		paper_bgcolor: 'transparent',
		plot_bgcolor: 'transparent',
	};

	return plotly.newPlot(target, data, layout, { displayModeBar: false, staticPlot: true, responsive: true });
}

/**
 * Área que UMA matriz da equação ocupava na tela, medida no DOM do KaTeX antes da
 * troca (ver `measureEquationGeometry` em slidesMathDetectionRuntime.js). Uma entrada
 * por ambiente de matriz do LaTeX, na ordem em que aparecem — inclusive as não
 * numéricas, que não viram grade mas ocupam posição.
 * @typedef {{ width: number, height: number }} HeatmapMatrixBox
 */

/**
 * Tamanho de célula e fonte do rótulo para uma matriz.
 *
 * Com a caixa medida, a grade ocupa exatamente a área que aquela matriz ocupava —
 * sem grampo de 24-80px, sem forçar célula quadrada — e o rótulo é derivado da
 * própria célula e do maior valor daquela matriz. Sem geometria (overlay grande,
 * chamada legada, ou contagem de caixas que não bate com a de matrizes), cai na conta
 * antiga, byte a byte: célula quadrada limitada a [24, 80]px, medida pelo espaço do
 * container, e rótulo fixo em 18px.
 */
function resolveMatrixCellGeometry({ matrixValues, rows, cols, matrixBox, equationContainer, showZero }) {
	if (matrixBox && matrixBox.width > 0 && matrixBox.height > 0) {
		const cellWidth = matrixBox.width / cols;
		const cellHeight = matrixBox.height / rows;
		const maxLabelChars = matrixValues.reduce(
			(longest, row) => row.reduce(
				(rowLongest, value) => Math.max(rowLongest, formatHeatmapCellLabel(value, { showZero }).length),
				longest,
			),
			1,
		);
		const labelFontSize = Math.round(computeHeatmapLabelFontSize({ cellWidth, cellHeight, maxLabelChars }));
		return { cellWidth, cellHeight, labelFontSize };
	}

	/* Sem geometria medida:
	   - consider BOTH container width and height
	   - pick the smaller of the two so the matrix fits entirely
	   - clamp between 24px (min legibility) and 80px (comfortable max) */
	const availableWidth = (equationContainer.clientWidth || 600) - 32;
	const availableHeight = (equationContainer.clientHeight || 400) - 32;
	const cellFromWidth = Math.floor(availableWidth / cols);
	const cellFromHeight = Math.floor(availableHeight / rows);
	const dynamicCellSize = Math.max(24, Math.min(80, Math.min(cellFromWidth, cellFromHeight)));

	return { cellWidth: dynamicCellSize, cellHeight: dynamicCellSize, labelFontSize: undefined };
}

async function renderEquationWithPlotlyHeatmaps(latex, equationContainer, paletteKey, options) {
	const parts = extractEquationParts(normalizeArrayEnv(latex));
	const matrixPartCount = parts.filter((part) => part.type === 'matrix').length;
	/**
	 * O pareamento caixa↔matriz acontece aqui, e não em quem mediu, porque é aqui que
	 * se sabe quais matrizes viram grade e quais são renderizadas como KaTeX — a
	 * i-ésima caixa é da i-ésima matriz do LaTeX, numérica ou não.
	 *
	 * Se as contagens não baterem (ex.: um `\begin{cases}` produz `.mtable` no DOM mas
	 * não é matriz para `extractEquationParts`), o alinhamento posicional deixa de ser
	 * confiável e todas caem na regra antiga — melhor uma grade com tamanho antigo do
	 * que uma grade com a área da matriz errada.
	 */
	const rawMatrixBoxes = options?.matrixBoxes;
	const matrixBoxes =
		Array.isArray(rawMatrixBoxes) && rawMatrixBoxes.length === matrixPartCount
			? rawMatrixBoxes
			: null;
	const numericMatrices = parts
		.filter((part) => part.type === 'matrix')
		.map((part) => ({
			envName: part.envName,
			rows: part.rows,
			allNumeric: part.rows.every((row) => row.every((cell) => cell.numeric !== null && Number.isFinite(cell.numeric))),
		}))
		.filter((part) => part.allNumeric);

	if (!numericMatrices.length) return false;

	const maxAbsGlobal = Math.max(
		1e-12,
		...numericMatrices.flatMap((matrix) => matrix.rows.flat().map((cell) => Math.abs(Number(cell.numeric)))),
	);

	const wrap = document.createElement('div');
	wrap.className = 'nmh-plotly-wrap';
	/**
	 * O corpo do texto ao redor das grades tem que ser o da equação substituída: a
	 * moldura foi dimensionada pela largura que a equação ORIGINAL ocupava, então
	 * qualquer inflação aqui é conteúdo maior que a caixa, e o flex quebra a linha.
	 */
	const contentFontSize = Number(options?.contentFontSize);
	if (Number.isFinite(contentFontSize) && contentFontSize > 0) {
		wrap.style.setProperty('--nmh-text-size', `${contentFontSize}px`);
	}
	equationContainer.innerHTML = '';
	equationContainer.appendChild(wrap);

	const plotQueue = [];
	const mathNodes = [];
	let numericCounter = 0;
	// Índice sobre TODAS as matrizes do LaTeX — é o que alinha com `matrixBoxes`,
	// já que uma matriz simbólica não vira grade mas ocupa uma posição na medição.
	let matrixPartCounter = 0;

	/**
	 * Onde o próximo nó é pendurado. O topo é o `wrap`; um `\left(` empilha o grupo
	 * que desenha o delimitador, e o `\right)` correspondente desempilha. É isso que
	 * faz o parêntese envolver a grade (e crescer com ela) em vez de ficar do lado.
	 */
	const containerStack = [wrap];
	const openedGroups = [];
	const currentContainer = () => containerStack[containerStack.length - 1];

	const appendScripts = (scripts) => {
		scripts.forEach((script) => {
			const scriptNode = document.createElement('div');
			scriptNode.className =
				script.kind === '_' ? 'nmh-matrix-script nmh-matrix-script--sub' : 'nmh-matrix-script';
			mathNodes.push({ node: scriptNode, latex: script.content, displayMode: false });
			currentContainer().appendChild(scriptNode);
		});
	};

	parts.forEach((part, index) => {
		if (part.type === 'text') {
			let remaining = part.value;
			let allowScripts = index > 0;

			/**
			 * Expoentes e fechamentos se intercalam (`^T\right)`, `\right)^{-1}`), e de
			 * qual lado do parêntese o expoente cai muda o container — daí o laço em vez
			 * de duas checagens em sequência.
			 */
			for (;;) {
				if (allowScripts) {
					// O que vem colado no começo do texto é expoente/índice da matriz
					// anterior (o `T` de `Aᵀ`), não texto solto.
					const { scripts, rest } = splitLeadingScripts(remaining);
					if (scripts.length) {
						appendScripts(scripts);
						remaining = rest;
						continue;
					}
				}
				allowScripts = true;

				const close = splitLeadingCloseDelimiter(remaining);
				if (!close) break;
				// Um `\right` sem `\left` aberto não pode desempilhar o `wrap`.
				if (containerStack.length > 1) {
					const group = containerStack.pop();
					if (close.kind) group.dataset.right = close.kind;
				}
				remaining = close.tail;
			}

			const open = splitTrailingOpenDelimiter(remaining);
			const textLatex = open ? open.head : remaining;

			if (textLatex && textLatex.trim()) {
				const textNode = document.createElement('div');
				textNode.className = 'nmh-math-text';
				mathNodes.push({ node: textNode, latex: textLatex.trim(), displayMode: false });
				currentContainer().appendChild(textNode);
			}

			if (open) {
				const group = document.createElement('div');
				group.className = 'nmh-delim-group';
				if (open.kind) group.dataset.left = open.kind;
				currentContainer().appendChild(group);
				containerStack.push(group);
				openedGroups.push(group);
			}
			return;
		}

		const matrixPartIndex = matrixPartCounter++;
		const allNumeric = part.rows.every((row) => row.every((cell) => cell.numeric !== null && Number.isFinite(cell.numeric)));
		if (!allNumeric) {
			const matrixNode = document.createElement('div');
			matrixNode.className = 'nmh-math-text';
			mathNodes.push({ node: matrixNode, latex: matrixPartToLatex(part), displayMode: true });
			currentContainer().appendChild(matrixNode);
			return;
		}

		const numericMatrix = numericMatrices[numericCounter++];
		const matrixValues = numericMatrix.rows.map((row) => row.map((cell) => Number(cell.numeric)));
		const rows = matrixValues.length;
		const cols = matrixValues[0]?.length || 1;

		const matrixWrapper = document.createElement('div');
		matrixWrapper.className = `nmh-matrix-wrapper ${part.envName}`;

		const { cellWidth, cellHeight, labelFontSize } = resolveMatrixCellGeometry({
			matrixValues,
			rows,
			cols,
			matrixBox: matrixBoxes ? matrixBoxes[matrixPartIndex] : null,
			equationContainer,
			showZero: options?.showZero,
		});

		const plotDiv = document.createElement('div');
		plotDiv.id = `nmh_plot_${Date.now()}_${index}`;
		plotDiv.style.width = `${cols * cellWidth}px`;
		plotDiv.style.height = `${rows * cellHeight}px`;

		matrixWrapper.appendChild(plotDiv);
		currentContainer().appendChild(matrixWrapper);
		plotQueue.push({ target: plotDiv, matrixValues, labelFontSize });
	});

	// `\left(` sem nada depois deixaria um grupo vazio — um delimitador de altura zero
	// pendurado no fim da linha.
	openedGroups.forEach((group) => {
		if (!group.childNodes.length) group.remove();
	});

	await renderMathLatexNodes(mathNodes);

	const plotly = await ensurePlotly();
	const scale = getHeatmapThemeScale(paletteKey);
	for (const plot of plotQueue) {
		await renderPlotlyMatrix(plotly, plot.target, plot.matrixValues, maxAbsGlobal, scale, {
			...options,
			labelFontSize: plot.labelFontSize,
		});
	}

	return plotQueue.length > 0;
}

export async function renderMatrixHeatmapInContainer(latex, equationContainer, paletteKey, options) {
	if (!equationContainer) return false;

	ensureMatrixHeatmapStyle();

	try {
		const rendered = await renderEquationWithPlotlyHeatmaps(latex, equationContainer, paletteKey, options);
		if (!rendered) {
			equationContainer.innerHTML = `<div style="color:#64748b;font-size:14px">${t('slides.mathOverlayHeatmapNoNumeric', 'No numeric matrix was found to generate a heatmap for this expression.')}</div>`;
		}
		return rendered;
	} catch {
		equationContainer.innerHTML = `<div style="color:#64748b;font-size:14px">${t('slides.mathOverlayHeatmapRenderError', 'Could not render the expression heatmap.')}</div>`;
		return false;
	}
}

export async function openMatrixHeatOverlay(latex, equationOverlay, equationTitle, equationContainer) {
	if (!equationOverlay || !equationTitle || !equationContainer) return;

	equationTitle.dataset.nmhTitleKey = 'slides.mathOverlayHeatmapTitle';
	equationTitle.textContent = t('slides.mathOverlayHeatmapTitle', 'Matrix heatmap');
	equationOverlay.classList.add('active');
	await renderMatrixHeatmapInContainer(latex, equationContainer);
}