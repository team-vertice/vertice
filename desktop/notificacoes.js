// Notificação própria do Vértice (estilo Steam): janelas pequenas empilhadas no
// canto inferior direito da tela. Matemática pura, sem Electron, para testar.

export const MAXIMO_NA_PILHA = 4;
const MARGEM = 16;
const ESPACAMENTO = 10;

/**
 * Onde pôr a notificação de número `indice` (0 é a mais recente, embaixo).
 * `area` é a área útil do monitor (sem a barra de tarefas), em coordenadas da tela.
 */
export function posicaoDaPilha({ indice, area, largura, altura }) {
  const x = area.x + area.largura - largura - MARGEM;
  const y = area.y + area.altura - MARGEM - (indice + 1) * altura - indice * ESPACAMENTO;
  return { x, y };
}
