import { useCallback, useEffect, useRef, useState } from "react";
import {
  loadAlertSettings,
  notificationSupported,
  prepareAudio,
  saveAlertSettings,
  shouldNotify,
  showAlert,
} from "../utils/alerts";

// Avisos de atividade enquanto a página está aberta. `chance` é "low" |
// "moderate" | "high" (ou null quando os avisos não se aplicam à página atual).
// Avisos com o app fechado exigiriam push de servidor e não estão incluídos.
export function useAuroraAlerts(chance, message) {
  const [settings, setSettings] = useState(() => loadAlertSettings());
  const [permission, setPermission] = useState(() => (notificationSupported() ? Notification.permission : "unsupported"));
  const previousRef = useRef(null);
  const lastNotifiedRef = useRef(null);
  const messageRef = useRef(message);

  useEffect(() => {
    messageRef.current = message;
  });

  useEffect(() => {
    if (chance === null || chance === undefined) {
      previousRef.current = null;
      return;
    }
    const now = Date.now();
    if (shouldNotify({ previous: previousRef.current, current: chance, settings, lastNotifiedAt: lastNotifiedRef.current, now })) {
      lastNotifiedRef.current = now;
      showAlert({ ...messageRef.current, sound: settings.sound });
    }
    previousRef.current = chance;
  }, [chance, settings]);

  const update = useCallback((patch) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      saveAlertSettings(next);
      return next;
    });
  }, []);

  // Ligar os avisos pede a permissão do navegador (só depois do clique).
  const enable = useCallback(async () => {
    prepareAudio();
    let current = notificationSupported() ? Notification.permission : "unsupported";
    if (current === "default") {
      try {
        current = await Notification.requestPermission();
      } catch {
        current = "denied";
      }
    }
    setPermission(current);
    // Sem permissão de notificação ainda dá para avisar por som.
    update({ enabled: true });
    return current;
  }, [update]);

  const disable = useCallback(() => update({ enabled: false }), [update]);

  return { settings, permission, update, enable, disable };
}
