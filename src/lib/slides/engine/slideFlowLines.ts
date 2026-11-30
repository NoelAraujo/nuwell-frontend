/** Temporary visual-line copies; Svelte's original text nodes remain untouched. */
export function prepareSlideFlowLines(scene: HTMLElement): void {
  const hosts = scene.querySelectorAll<HTMLElement>(
    '.piece[data-block] h1, .piece[data-block] h2, .piece[data-block] p, ' +
      '.piece[data-block] li, .piece[data-block] strong, .piece[data-block] figcaption, ' +
      '.piece[data-block] cite, .piece[data-block].d-quote > span, ' +
      '.piece[data-block].d-equation > div > span, .piece[data-block].d-equation > b',
  );
  for (const host of hosts) {
    // MathLive's stacked glyphs are one mathematical object, not prose lines.
    if (
      host.querySelector('.latex-math') ||
      getComputedStyle(host).visibility === 'hidden' ||
      !host.textContent?.trim()
    )
      continue;
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const lines: { range: Range; rect: DOMRect }[] = [];
    let node: Node | null;
    // Measure the actual browser wrapping, including explicit line breaks.
    while ((node = walker.nextNode())) {
      for (let offset = 0; offset < (node.textContent?.length ?? 0); offset++) {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        const rect = range.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const previous = lines.at(-1);
        if (previous && Math.abs(previous.rect.top - rect.top) < rect.height * 0.45) {
          previous.range.setEnd(node, offset + 1);
          previous.rect = previous.range.getBoundingClientRect();
        } else lines.push({ range, rect });
      }
    }
    if (!lines.length) continue;
    const hostRect = host.getBoundingClientRect();
    const originalStyle = host.getAttribute('style');
    host.dataset.flowLinesHost = JSON.stringify(originalStyle);
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.style.visibility = 'hidden';
    lines.forEach(({ range, rect }, index) => {
      const line = document.createElement('span');
      line.className = 'flow-line';
      line.dataset.flowLine = String(index);
      line.setAttribute('aria-hidden', 'true');
      line.style.left = `${rect.left - hostRect.left - host.clientLeft + host.scrollLeft}px`;
      line.style.top = `${rect.top - hostRect.top - host.clientTop + host.scrollTop}px`;
      line.appendChild(range.cloneContents());
      host.appendChild(line);
    });
  }
}

export function clearSlideFlowLines(scene: HTMLElement): void {
  scene.querySelectorAll<HTMLElement>('.latex-math').forEach((formula) => {
    formula.style.removeProperty('transform');
    formula.style.removeProperty('opacity');
  });
  scene.querySelectorAll('.flow-line').forEach((line) => line.remove());
  scene.querySelectorAll<HTMLElement>('[data-flow-lines-host]').forEach((host) => {
    const originalStyle: string | null = JSON.parse(host.dataset.flowLinesHost!);
    if (originalStyle === null) host.removeAttribute('style');
    else host.setAttribute('style', originalStyle);
    delete host.dataset.flowLinesHost;
  });
}
