export const NOAA_BASE_URL = "https://services.swpc.noaa.gov";
// Proxy antigo (Cloudflare Worker). Fica como reserva se /api/noaa falhar.
export const NOAA_PROXY_URL = "https://proxy-noaa.russosec.workers.dev/";

// Busca um JSON do NOAA SWPC. Primeiro tenta a API própria (com cache no CDN);
// se ela não existir, devolver erro ou HTML, cai no Worker.
export async function fetchNoaaJson(path, signal, fetchImplementation = globalThis.fetch) {
  try {
    const response = await fetchImplementation("/api/noaa?path=" + encodeURIComponent(path), { signal });
    if (response.ok) return await response.json();
  } catch (error) {
    if (error?.name === "AbortError") throw error;
  }

  const response = await fetchImplementation(
    NOAA_PROXY_URL + "?url=" + encodeURIComponent(NOAA_BASE_URL + path),
    { signal }
  );
  if (!response.ok) {
    throw new Error("NOAA respondeu com HTTP " + response.status + " para " + path);
  }
  return response.json();
}

// Equivalente a um único item de Promise.allSettled.
export function settle(promise) {
  return promise.then(
    (value) => ({ status: "fulfilled", value }),
    (reason) => ({ status: "rejected", reason })
  );
}
