let pressing = false, waiting: (() => void) | null = null;
addEventListener('pointerdown', e => { pressing = !!(e.target as Element).closest?.('button, label, summary'); }, true);
addEventListener('click', () => { pressing = false; }, true);
for (const end of ['pointerup', 'pointercancel']) addEventListener(end, () => setTimeout(() => { const run = waiting; pressing = false; waiting = null; run?.(); }), true);
/**
 * Redesenha já ou, com um botão apertado, logo depois do clique.
 * Sair de um campo grava o que foi digitado: redesenhar nessa hora trocaria o botão por outro e o clique se perderia.
 */
export function redraw(run: () => void) { if (pressing) waiting = run; else run(); }
