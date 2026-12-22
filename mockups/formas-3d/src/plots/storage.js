const largeData = new Map();
function plotText(config) {
  if (!config.dataKey) return config.data || '';
  const text = largeData.get(config.dataKey);
  if (!text) throw Error('Dados externos indisponíveis. Reimporte o JSON.');
  return text;
}
async function accessPlotData(key, value) {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open('nuwell-plot-arrays', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('arrays');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('arrays', value ? 'readwrite' : 'readonly');
      const store = tx.objectStore('arrays');
      const request = value ? store.put(value, key) : store.get(key);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
async function savePlotData(config) {
  const id = crypto.randomUUID();
  await accessPlotData(id, config.data);
  largeData.set(id, config.data);
  config.dataKey = id;
  delete config.data;
}
async function loadPlotData(key) {
  largeData.set(key, await accessPlotData(key));
}

export { loadPlotData, plotText, savePlotData };
