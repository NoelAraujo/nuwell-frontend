// Dentro de uma sala, quem cria blocos e slides usa sufixos sorteados: duas pessoas
// criando ao mesmo tempo não podem gerar o mesmo identificador. Módulo sem dependências.
export const idsDeSala = { ativo: false };

export const sufixoDeBloco = () => `x${Math.random().toString(36).slice(2, 7).padEnd(5, '0')}`;
export const sorteioDeSlide = () => 1_000_000 + Math.floor(Math.random() * 8_999_999);
