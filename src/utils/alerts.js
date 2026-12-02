export const ALERT_LEVELS = ["low", "moderate", "high"];
export const ALERT_COOLDOWN_MS = 30 * 60 * 1000;
export const DEFAULT_ALERT_SETTINGS = Object.freeze({ enabled: false, threshold: "high", sound: false });

const STORAGE_KEY = "aurora-alerts-v1";

export const levelRank = (level) => ALERT_LEVELS.indexOf(level);

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadAlertSettings(storage = defaultStorage()) {
  try {
    const saved = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null");
    if (!saved || typeof saved !== "object") return { ...DEFAULT_ALERT_SETTINGS };
    return {
      enabled: saved.enabled === true,
      threshold: ["moderate", "high"].includes(saved.threshold) ? saved.threshold : DEFAULT_ALERT_SETTINGS.threshold,
      sound: saved.sound === true,
    };
  } catch {
    return { ...DEFAULT_ALERT_SETTINGS };
  }
}

export function saveAlertSettings(settings, storage = defaultStorage()) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* O app também funciona sem armazenamento. */
  }
}

// Avisa só na SUBIDA para o nível escolhido (nada de repetir enquanto continua
// alto), nunca na primeira leitura e no máximo uma vez por janela de espera.
export function shouldNotify({ previous, current, settings, lastNotifiedAt = null, now = Date.now(), cooldownMs = ALERT_COOLDOWN_MS }) {
  if (!settings?.enabled) return false;
  if (previous === null || previous === undefined) return false;
  const threshold = levelRank(settings.threshold);
  if (levelRank(current) < threshold) return false;
  if (levelRank(previous) >= threshold) return false;
  if (lastNotifiedAt !== null && now - lastNotifiedAt < cooldownMs) return false;
  return true;
}

export function notificationSupported() {
  return typeof window !== "undefined" && "Notification" in window;
}

let audioContext = null;

// Precisa ser chamado dentro de um clique para o navegador liberar o som.
export function prepareAudio() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    audioContext ??= new AudioContextClass();
    audioContext.resume?.();
  } catch {
    /* Sem som: o aviso visual continua. */
  }
}

export function playBeep() {
  try {
    prepareAudio();
    if (!audioContext) return;
    const start = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.7);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.75);
  } catch {
    /* Sem som: o aviso visual continua. */
  }
}

export async function showAlert({ title, body, sound = false }) {
  if (sound) playBeep();
  if (!notificationSupported() || Notification.permission !== "granted") return false;

  const options = { body, icon: "/icon-192.png", badge: "/icon-192.png", tag: "aurora-alert", renotify: true };
  try {
    // Chrome no Android só aceita notificações pelo service worker.
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.showNotification) {
      await registration.showNotification(title, options);
      return true;
    }
  } catch {
    /* Cai para a API direta abaixo. */
  }
  try {
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
