<script lang="ts" module>
  const PATHS = {
    robot: 'M6 8h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z M12 8V4 M9 13v1 M15 13v1 M2 12v3 M22 12v3',
    summation: 'M18 4H6l6 8-6 8h12',
    settings: 'M9 4h6l1 3 3 1 1 5-3 2-1 4H8l-1-4-3-2 1-5 3-1Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    play: 'm8 5 11 7-11 7Z',
    pause: 'M7 5h3v14H7z M14 5h3v14h-3z',
    folder: 'M3 6h7l2 2h9v11H3z M3 9h18',
    'folder-open': 'M3 7V5h7l2 2h9v12H4z M4 19l4-8h13l-3 8z',
    presentation: 'M3 4h18v12H3z M12 16v4m-4 0h8',
    'presentation-plus': 'M3 4h18v12H3z M12 16v4m-4 0h8 M12 7v6m-3-3h6',
    upload: 'M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4',
    download: 'M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4',
    file: 'M6 3h8l4 4v14H6z M14 3v5h5 M9 13h6 M9 17h6',
    swap: 'M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4',
    down: 'm6 9 6 6 6-6',
    'chevron-left': 'm15 18-6-6 6-6',
    'chevron-right': 'm9 18 6-6-6-6',
    'slide-size': 'M4 4h16v16H4z M8 8h8v8H8z',
    clock: 'M12 8v4l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
    reset: 'M3 12a9 9 0 1 0 2.64-6.36L3 8m0-5v5h5',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    close: 'M6 6l12 12M18 6 6 18',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    highlight: 'M7 3H3v4 M17 3h4v4 M21 17v4h-4 M7 21H3v-4 M7 8h10v8H7Z',
    compare: 'M3 4h6v16H3z M15 4h6v16h-6z',
    steps: 'M3 12h18 M17 8l4 4-4 4 M4 9h5v6H4z M12 9h5v6h-5z',
    organize: 'M4 4h16v16H4z M14 4v16 M4 14h16',
    layers: 'M3 8l9-5 9 5-9 5-9-5z M3 13l9 5 9-5 M3 18l9 5 9-5',
    search: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z M15 15l6 6',
    sliders: 'M4 7h7m4 0h5M4 17h3m4 0h9 M15 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
    bookmark: 'M6 3h12v18l-6-4-6 4V3Z',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    'eye-off':
      'm3 3 18 18M10 5a11 11 0 0 1 12 7 17 17 0 0 1-4 4M6 6a20 20 0 0 0-4 6s4 7 10 7a11 11 0 0 0 5-1M10 10a3 3 0 0 0 4 4',
    brace: 'M15 3h-2a3 3 0 0 0-3 3v3a3 3 0 0 1-3 3 3 3 0 0 1 3 3v3a3 3 0 0 0 3 3h2',
    notes: 'M5 3h14v14l-4 4H5V3Zm10 18v-4h4M8 7h8M8 11h8M8 15h4',
    'arrow-up': 'M12 20V4m-6 6 6-6 6 6',
    'arrow-down': 'M12 4v16m-6-6 6 6 6-6',
    grip: 'M8 6h.01M16 6h.01M8 12h.01M16 12h.01M8 18h.01M16 18h.01',
    undo: 'm9 5-6 6 6 6M3 11h11a6 6 0 0 1 6 6',
    redo: 'm15 5 6 6-6 6M21 11H10a6 6 0 0 0-6 6',
    select: 'M4 4h16v16H4V4Z m4 8 3 3 5-6',
    fit: 'M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5',
    check: 'm5 12 4 4L19 6',
    copy: 'M9 9h11v11H9zM4 15V4h11',
    trash: 'M4 7h16M10 4h4M6.4 7l.8 13h9.6l.8-13M10.4 11v5M13.6 11v5',
    tree: 'M4 5h5M4 12h5M4 19h5M13 5h7M13 12h7M13 19h7M6.5 5v14',
    heading: 'M5 5v14M19 5v14M5 12h14',
    cutoutText: 'M4 5h16v14H4z M7 9h10M7 15h10 M10 12h4',
    paragraph: 'M5 6h14M5 10h14M5 14h10M5 18h10',
    edit: 'm15 5 4 4M4 20l4.5-1 11-11a2.12 2.12 0 0 0-4-4l-11 11L4 20Z',
    chart: 'M4 19V5M4 19h17M8 15l4-4 3 3 5-7',
    image: 'M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M9 9h.01',
    list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
    equation: 'M18 5H8l-2 7 7 1-2 6',
    calculator:
      'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M8 7h8 M8 12h.01 M12 12h.01 M16 12h.01 M8 16h.01 M12 16h.01 M16 16h.01',
    quote: 'M10 11H5V6h6v5l-3 5M20 11h-5V6h6v5l-3 5',
    collapse: 'M15 6l-6 6 6 6',
    pin: 'M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z',
    'zoom-in': 'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z M21 21l-4.35-4.35 M11 8v6 M8 11h6',
    'zoom-out': 'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z M21 21l-4.35-4.35 M8 11h6',
    keyboard:
      'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm2 4h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9 14h6',
    'arrow-up-down': 'm7 15 5 5 5-5M7 9l5-5 5 5',
    'wrap-text': 'M3 6h18M3 12h15a3 3 0 1 1 0 6h-4m0 0 2-2m-2 2 2 2M3 18h7',
    code: 'm8 8-4 4 4 4m8-8 4 4-4 4m-5-10-2 12',
    'split-cols': 'M4 4h16v16H4z M12 4v16',
    'split-rows': 'M4 4h16v16H4z M4 12h16',
    palette:
      'M12 3a9 9 0 1 0 0 18h1.6a2.4 2.4 0 0 0 0-4.8H12a2.2 2.2 0 0 1 0-4.4h4a5 5 0 0 0 0-10Z M7.5 8h.01 M10 5.5h.01 M14 5.5h.01 M16.5 8h.01',
  } as const;
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, strokeWidth = 1.5 }: { name: IconName; strokeWidth?: number } = $props();
</script>

<svg
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={strokeWidth}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={PATHS[name]} />
</svg>
