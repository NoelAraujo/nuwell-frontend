const ic = (d: string) =>
  `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const IC = {
  lixo: ic('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>'),
  olho: ic('<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>'),
  semOlho: ic(
    '<path d="M3 3l18 18M10 6.2A9 9 0 0 1 12 6c6 0 10 6 10 6a18 18 0 0 1-3 3.5M6 8a17 17 0 0 0-4 4s4 6 10 6a9 9 0 0 0 4-1"/>',
  ),
  copia: ic('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h9"/>'),
  voltar: ic('<path d="M9 7 4 12l5 5M4 12h11a5 5 0 0 1 0 10"/>'),
  desfazer: ic('<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>'),
  refazer: ic('<path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"/>'),
  frente: ic('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  tras: ic('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  ligar: ic('<path d="M4 20 19 5M9 5h10v10"/>'),
  inverter: ic('<path d="M4 8h14l-4-4M20 16H6l4 4"/>'),
  texto: ic('<path d="M5 7V5h14v2M12 5v14M9 19h6"/>'),
  lapis: ic('<path d="M4 20l4-1L20 7l-3-3L5 16ZM14 7l3 3"/>'),
  tocar: ic('<path d="m8 5 11 7-11 7Z"/>'),
  pausa: ic('<path d="M8 5v14M16 5v14"/>'),
  mais: ic('<path d="M5 12h14M12 5v14"/>'),
};
