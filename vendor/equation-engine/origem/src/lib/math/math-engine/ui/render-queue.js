let queue = Promise.resolve();

export function enqueueRender(job) {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}

export function resetRenderQueue() {
  queue = Promise.resolve();
}