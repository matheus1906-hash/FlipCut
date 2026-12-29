import type { App, BrowserWindow } from 'electron';

/** Se a página travar, a janela fecha do mesmo jeito depois deste tempo. */
const PATIENCE = 4000;

/** Pergunta à página se deve ficar aberta. Ela salva o projeto antes de responder. */
async function stays(window: BrowserWindow, quitting: boolean): Promise<boolean> {
  const ask = window.webContents.executeJavaScript(`(() => { const e = new CustomEvent('flipcut-fechar', { detail: { quitting: ${quitting}, answer: false } }); dispatchEvent(e); return e.detail.answer; })()`) as Promise<unknown>;
  const late = new Promise<boolean>(done => { setTimeout(done, PATIENCE, false); });
  try { return await Promise.race([ask, late]) === true; } catch { return false; }
}

/** O X na edição volta para a tela inicial; na tela inicial, fecha. Sair do programa e desligar o computador sempre fecham. */
export function closeInSteps(app: App) {
  let quitting = false;
  app.on('before-quit', () => { quitting = true; });
  return (window: BrowserWindow) => {
    let asking = false, leaving = false;
    window.on('query-session-end', () => { leaving = true; });
    window.on('close', event => {
      if (leaving || window.webContents.isCrashed()) return;
      event.preventDefault();
      if (asking) return;
      asking = true;
      const wantsOut = quitting;
      void stays(window, wantsOut).then(stay => {
        asking = false;
        if (stay) { quitting = false; return; }
        leaving = true;
        if (quitting) app.quit(); else window.close();
      });
    });
  };
}
