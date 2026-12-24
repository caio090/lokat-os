/**
 * Eventos de marketing. Só disparam se o visitante aceitou os cookies e se
 * o pixel/GA4 estiver configurado; caso contrário não fazem nada.
 */
import { takeLeadEventId } from "./attribution";

type Params = Record<string, string | number | undefined>;

type TrackingWindow = Window & {
  fbq?: (...args: unknown[]) => void;
  gtag?: (...args: unknown[]) => void;
};

const GA4_NAMES: Record<string, string> = {
  PageView: "page_view",
  ViewContent: "view_item",
  Lead: "generate_lead",
  InitiateCheckout: "begin_checkout",
  Contact: "contact",
};

export function trackEvent(name: keyof typeof GA4_NAMES, params: Params = {}): void {
  if (typeof window === "undefined") return;
  const w = window as TrackingWindow;
  const eventID = name === "Lead" ? takeLeadEventId() : undefined;
  if (eventID) w.fbq?.("track", name, params, { eventID });
  else w.fbq?.("track", name, params);
  w.gtag?.("event", GA4_NAMES[name], params);
}
