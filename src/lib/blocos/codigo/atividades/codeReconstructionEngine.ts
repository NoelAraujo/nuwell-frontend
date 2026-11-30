export interface CodeReconstructionEntry {
  lineId: number;
  originalIndex: number;
  position: number;
  text: string;
  locked: boolean;
}

export interface CodeReconstructionProgress {
  hits: number;
  totalLines: number;
  percent: number;
  completed: boolean;
}

export interface CodeReconstructionVerifyResult extends CodeReconstructionProgress {
  wrong: number;
  order: number[];
  lockedLineIds: number[];
}

export interface CodeReconstructionState {
  sourceLines: string[];
  order: number[];
  lockedLineIds: number[];
  entries: CodeReconstructionEntry[];
  progress: CodeReconstructionProgress;
}

export interface CodeReconstructionEngine {
  reset: () => CodeReconstructionProgress;
  move: (fromPosition: number, toPosition: number) => CodeReconstructionEntry[];
  verify: () => CodeReconstructionVerifyResult;
  getState: () => CodeReconstructionState;
  getProgress: () => CodeReconstructionProgress;
  getOrderedEntries: () => CodeReconstructionEntry[];
  getSourceLines: () => string[];
}

type RandomFn = () => number;

export function splitSourceLines(sourceText: string) {
  const normalized = String(sourceText || '').replace(/\r\n/g, '\n');
  if (!normalized) return [];
  return normalized.split('\n');
}

function cloneOrder(order: number[]) {
  return Array.isArray(order) ? order.slice() : [];
}

function cloneLockedSet(lockedLineIds: Set<number> | number[]) {
  return new Set(Array.isArray(lockedLineIds) ? lockedLineIds : Array.from(lockedLineIds || []));
}

function createShuffledOrder(totalLines: number, randomFn: RandomFn) {
  const order = Array.from({ length: totalLines }, (_, index) => index);
  if (totalLines <= 1) return order;

  let attempts = 0;
  do {
    for (let index = order.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(randomFn() * (index + 1));
      const currentValue = order[index];
      order[index] = order[swapIndex];
      order[swapIndex] = currentValue;
    }
    attempts += 1;
  } while (attempts < 8 && order.every((value, index) => value === index));

  return order;
}

export function calculateHits(order: number[], lockedLineIds: Set<number> | number[]) {
  const locked = cloneLockedSet(lockedLineIds);

  return Math.min(locked.size, Array.isArray(order) ? order.length : 0);
}

export function calculateProgress(order: number[], lockedLineIds: Set<number> | number[]): CodeReconstructionProgress {
  const totalLines = Array.isArray(order) ? order.length : 0;
  const hits = calculateHits(order, lockedLineIds);
  const percent = totalLines > 0 ? Math.round((hits / totalLines) * 100) : 0;

  return {
    hits,
    totalLines,
    percent,
    completed: totalLines > 0 && hits === totalLines,
  };
}

export interface MoveUnlockedPoolOptions {
  order: number[];
  lockedLineIds: Set<number> | number[];
  fromPosition: number;
  toPosition: number;
}

export function moveWithinUnlockedPool(options: MoveUnlockedPoolOptions): number[];
export function moveWithinUnlockedPool(
  order: number[],
  lockedLineIds: Set<number> | number[],
  fromPosition: number,
  toPosition: number,
): number[];
export function moveWithinUnlockedPool(
  optionsOrOrder: MoveUnlockedPoolOptions | number[],
  maybeLockedLineIds?: Set<number> | number[],
  maybeFromPosition?: number,
  maybeToPosition?: number,
): number[] {
  const options: MoveUnlockedPoolOptions = Array.isArray(optionsOrOrder)
    ? {
        order: optionsOrOrder,
        lockedLineIds: maybeLockedLineIds ?? [],
        fromPosition: maybeFromPosition ?? 0,
        toPosition: maybeToPosition ?? 0,
      }
    : optionsOrOrder;

  const { order, lockedLineIds, fromPosition, toPosition } = options;
  const safeOrder = cloneOrder(order);
  const locked = cloneLockedSet(lockedLineIds);
  const from = Number(fromPosition);
  const to = Number(toPosition);

  if (!Number.isInteger(from) || !Number.isInteger(to)) return safeOrder;
  if (from < 0 || to < 0 || from >= safeOrder.length || to >= safeOrder.length) return safeOrder;
  if (from === to) return safeOrder;
  if (locked.has(safeOrder[from])) return safeOrder;

  const freePositions: number[] = [];
  safeOrder.forEach((originalIndex, position) => {
    if (!locked.has(originalIndex)) freePositions.push(position);
  });

  const fromFreeIndex = freePositions.indexOf(from);
  if (fromFreeIndex === -1) return safeOrder;

  let toFreeIndex = -1;
  if (from < to) {
    for (let index = 0; index < freePositions.length; index += 1) {
      if (freePositions[index] <= to) toFreeIndex = index;
    }
  } else {
    for (let index = 0; index < freePositions.length; index += 1) {
      if (freePositions[index] >= to) {
        toFreeIndex = index;
        break;
      }
    }
  }

  if (toFreeIndex === -1 || toFreeIndex === fromFreeIndex) return safeOrder;

  const freeValues = freePositions.map((position) => safeOrder[position]);
  const extracted = freeValues.splice(fromFreeIndex, 1)[0];
  freeValues.splice(toFreeIndex, 0, extracted);

  let freeValueIndex = 0;
  return safeOrder.map((originalIndex) => {
    if (locked.has(originalIndex)) return originalIndex;
    const nextValue = freeValues[freeValueIndex];
    freeValueIndex += 1;
    return nextValue;
  });
}

export function createCodeReconstructionEngine(
  sourceText: string,
  options: { random?: RandomFn } = {},
): CodeReconstructionEngine {
  const sourceLines = splitSourceLines(sourceText);
  const randomFn = typeof options.random === 'function' ? options.random : Math.random;
  let order = createShuffledOrder(sourceLines.length, randomFn);
  let lockedLineIds = new Set<number>();

  function getOrderedEntries() {
    return order.map((originalIndex, position) => ({
      lineId: originalIndex,
      originalIndex,
      position,
      text: sourceLines[originalIndex] || '',
      locked: lockedLineIds.has(originalIndex),
    }));
  }

  function getProgress() {
    return calculateProgress(order, lockedLineIds);
  }

  function reset() {
    lockedLineIds = new Set();
    order = createShuffledOrder(sourceLines.length, randomFn);
    return getProgress();
  }

  function move(fromPosition: number, toPosition: number) {
    order = moveWithinUnlockedPool(order, lockedLineIds, fromPosition, toPosition);
    return getOrderedEntries();
  }

  function verify() {
    order.forEach((originalIndex, position) => {
      if (originalIndex === position) {
        lockedLineIds.add(originalIndex);
      }
    });

    const progress = getProgress();
    return {
      ...progress,
      wrong: Math.max(0, progress.totalLines - progress.hits),
      order: cloneOrder(order),
      lockedLineIds: Array.from(lockedLineIds),
    };
  }

  function getState() {
    return {
      sourceLines: sourceLines.slice(),
      order: cloneOrder(order),
      lockedLineIds: Array.from(lockedLineIds),
      entries: getOrderedEntries(),
      progress: getProgress(),
    };
  }

  return {
    reset,
    move,
    verify,
    getState,
    getProgress,
    getOrderedEntries,
    getSourceLines: () => sourceLines.slice(),
  };
}
