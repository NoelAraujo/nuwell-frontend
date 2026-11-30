/* Flow Engine public entry point. The implementation types are exported here
   so consumers use the same contracts as the implementation. */
export { createFlowEngine } from './core.ts';
export type {
  FlowEngine,
  FlowEngineLayers,
  FlowEngineOptions,
  FlowPreset,
  FlowPresetContext,
  FlowPresetTiming,
} from './core.ts';
import { PRESETS as presetRegistry } from './presets/index.ts';
import type { FlowPreset } from './core.ts';

/** Preset catalog exposed using the same checked contract accepted by the engine. */
export const PRESETS: Record<string, FlowPreset> = presetRegistry;
