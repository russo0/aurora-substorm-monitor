import { useEffect } from "react";

// Executa `callback` agora e a cada `intervalMs`, mas só com a aba visível.
// Ao voltar para a aba depois de um tempo, atualiza na hora. Quando `callback`
// muda (ex.: outra localização), a rotina recomeça e já busca de novo.
export function usePolling(callback, intervalMs) {
  useEffect(() => {
    let lastRun = 0;
    const run = () => {
      lastRun = Date.now();
      callback();
    };

    run();
    const intervalId = window.setInterval(() => {
      if (!document.hidden) run();
    }, intervalMs);
    const onVisibilityChange = () => {
      if (!document.hidden && Date.now() - lastRun >= intervalMs / 2) run();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [callback, intervalMs]);
}
