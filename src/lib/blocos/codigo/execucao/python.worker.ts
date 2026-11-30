/// <reference lib="webworker" />
import { MAX_OUTPUT_CHARS } from './workerRunner.ts';

const PYODIDE_VERSION = '0.28.3';
const PYODIDE_BASE = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

interface PyodideApi {
  setStdout: (options: { batched?: (text: string) => void }) => void;
  setStderr: (options: { batched?: (text: string) => void }) => void;
  runPythonAsync: (code: string) => Promise<unknown>;
}

let instance: PyodideApi | null = null;
let loading: Promise<PyodideApi> | null = null;

async function ensurePyodide(): Promise<PyodideApi> {
  if (instance) return instance;
  if (!loading) {
    loading = import(/* @vite-ignore */ `${PYODIDE_BASE}pyodide.mjs`)
      .then((module) => module.loadPyodide({ indexURL: PYODIDE_BASE }))
      .then((pyodide: PyodideApi) => {
        instance = pyodide;
        return pyodide;
      })
      .catch((error) => {
        loading = null;
        throw error;
      });
  }
  return loading;
}

self.onmessage = async (event: MessageEvent<{ id: number; code: string }>) => {
  const { id, code } = event.data;
  const stdoutChunks: string[] = [];
  const stderrChunks: string[] = [];
  let outputSize = 0;

  const appendChunk = (target: string[], text: string) => {
    if (outputSize >= MAX_OUTPUT_CHARS) return;
    const remaining = MAX_OUTPUT_CHARS - outputSize;
    const slice = text.length > remaining ? text.slice(0, remaining) : text;
    target.push(slice);
    outputSize += slice.length;
  };

  try {
    const pyodide = await ensurePyodide();
    pyodide.setStdout({ batched: (text) => appendChunk(stdoutChunks, `${text}\n`) });
    pyodide.setStderr({ batched: (text) => appendChunk(stderrChunks, `${text}\n`) });
    try {
      await pyodide.runPythonAsync(code);
    } catch (error) {
      appendChunk(stderrChunks, error instanceof Error ? error.message : String(error));
    } finally {
      pyodide.setStdout({});
      pyodide.setStderr({});
    }
    const output = stdoutChunks.join('').trimEnd();
    const stderr = stderrChunks.join('').trimEnd();
    self.postMessage({
      id,
      ok: !stderr,
      output,
      ...(stderr ? { error: stderr } : {}),
    });
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      output: '',
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
