/**
 * Origem da visita (UTM e ids de clique), guardada no próprio navegador.
 * Não manda nada a terceiros: só é lida pelos formulários do site e pelo
 * link de checkout, para saber de qual campanha veio cada lead ou venda.
 */
export const ATTRIBUTION_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "fbclid",
  "gclid",
] as const;

export type AttributionKey = (typeof ATTRIBUTION_KEYS)[number];
export type Attribution = Partial<Record<AttributionKey, string>>;

const STORAGE_KEY = "lkt_attribution";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function readParams(search: string): Attribution {
  const params = new URLSearchParams(search);
  const found: Attribution = {};
  for (const key of ATTRIBUTION_KEYS) {
    const value = params.get(key)?.trim();
    if (value) found[key] = value.slice(0, 200);
  }
  return found;
}

/** Guarda a origem da visita atual. Um link novo com UTM substitui o anterior (último clique). */
export function captureAttribution(): void {
  if (typeof window === "undefined") return;
  const current = readParams(window.location.search);
  if (Object.keys(current).length === 0) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ at: Date.now(), data: current }));
  } catch {
    /* navegador sem armazenamento: segue sem origem */
  }
}

export function getAttribution(): Attribution {
  if (typeof window === "undefined") return {};
  const fromUrl = readParams(window.location.search);
  if (Object.keys(fromUrl).length > 0) return fromUrl;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { at?: number; data?: Attribution };
    if (!parsed.at || Date.now() - parsed.at > MAX_AGE_MS) return {};
    return parsed.data ?? {};
  } catch {
    return {};
  }
}

let lastLeadEventId: string | undefined;

/** Id do último Lead enviado pelo formulário, para o navegador e o servidor não contarem em dobro. */
export function takeLeadEventId(): string | undefined {
  const id = lastLeadEventId;
  lastLeadEventId = undefined;
  return id;
}

function consent(): string | undefined {
  try {
    return window.localStorage.getItem("lkt_cookie_consent") ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Junta ao corpo de um formulário a origem da visita, o consentimento de cookies
 * e um id de evento (deduplicação com a API de Conversões). Não sobrescreve campos.
 */
export function withAttribution<T extends object>(
  body: T,
): T & Attribution & { lkt_consent?: string; lkt_event_id?: string } {
  if (typeof window === "undefined") return body;
  lastLeadEventId =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return { ...getAttribution(), lkt_consent: consent(), lkt_event_id: lastLeadEventId, ...body };
}
