"use client";

import { useEffect, useSyncExternalStore } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { captureAttribution } from "@/lib/tracking/attribution";
import { trackEvent } from "@/lib/tracking/events";

/**
 * Pixel da Meta + Google Analytics 4 nas páginas públicas.
 * - Só carrega com NEXT_PUBLIC_META_PIXEL_ID e/ou NEXT_PUBLIC_GA4_ID definidos.
 * - Só carrega depois que o visitante aceita os cookies (LGPD).
 * - Só nas páginas públicas de marketing (lista abaixo); nunca nas áreas internas.
 */
const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() ?? "";
const GA4_ID = process.env.NEXT_PUBLIC_GA4_ID?.trim() ?? "";
const CONSENT_KEY = "lkt_cookie_consent";
const PUBLIC_PREFIXES = ["/criador-png", "/diagnostico-marketing", "/diagnostico", "/pre-acesso", "/contato", "/blog", "/planos", "/plataforma", "/criar-conta"];

type Consent = "granted" | "denied" | null;

const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function readConsent(): Consent {
  try {
    const saved = window.localStorage.getItem(CONSENT_KEY);
    return saved === "granted" || saved === "denied" ? saved : null;
  } catch {
    return null;
  }
}
function writeConsent(value: "granted" | "denied") {
  try {
    window.localStorage.setItem(CONSENT_KEY, value);
  } catch {
    /* sem armazenamento: vale só nesta página */
  }
  memoryConsent = value;
  listeners.forEach((cb) => cb());
}
let memoryConsent: Consent = null;
const getSnapshot = () => readConsent() ?? memoryConsent;
// No servidor ainda não sabemos: "pending" evita mostrar o aviso antes da hora.
const getServerSnapshot = () => "pending" as const;

function isPrivate(pathname: string | null): boolean {
  if (!pathname) return true;
  if (pathname === "/") return false;
  return !PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function MarketingTracking() {
  const pathname = usePathname();
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const ready = snapshot !== "pending";
  const consent: Consent = snapshot === "pending" ? null : snapshot;
  const enabled = Boolean(PIXEL_ID || GA4_ID);
  const privateArea = isPrivate(pathname);

  useEffect(() => {
    captureAttribution();
  }, []);

  // PageView a cada troca de página (a primeira sai pelo próprio script).
  useEffect(() => {
    if (consent !== "granted" || privateArea) return;
    trackEvent("PageView");
  }, [pathname, consent, privateArea]);

  // Clique no checkout (Cakto) e no WhatsApp viram evento, sem mexer em cada página.
  useEffect(() => {
    if (consent !== "granted" || privateArea) return;
    function onClick(e: MouseEvent) {
      const link = (e.target as HTMLElement | null)?.closest?.("a");
      const href = link?.getAttribute("href") ?? "";
      if (href.includes("pay.cakto.com.br")) {
        trackEvent("InitiateCheckout", { content_name: document.title, currency: "BRL" });
      } else if (href.includes("wa.me") || href.includes("api.whatsapp.com")) {
        trackEvent("Contact", { content_name: document.title });
      }
    }
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, [consent, privateArea]);

  if (!enabled || privateArea || !ready) return null;

  const decide = writeConsent;

  return (
    <>
      {consent === "granted" && PIXEL_ID && (
        <Script id="meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${PIXEL_ID}');`}
        </Script>
      )}
      {consent === "granted" && GA4_ID && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA4_ID}`} strategy="afterInteractive" />
          <Script id="ga4" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${GA4_ID}',{send_page_view:false});`}
          </Script>
        </>
      )}
      {consent === null && (
        <div
          role="dialog"
          aria-label="Aviso de cookies"
          className="fixed inset-x-2 top-2 z-[1000] mx-auto flex max-w-xl items-center gap-2 rounded-xl border border-black/10 bg-white px-3 py-2 text-xs text-neutral-800 shadow-lg sm:inset-x-3 sm:bottom-3 sm:top-auto sm:gap-3 sm:rounded-2xl sm:p-4 sm:text-sm"
        >
          <p className="flex-1 leading-snug">
            Usamos cookies para medir visitas e melhorar anúncios.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => decide("denied")}
              className="rounded-full border border-neutral-300 px-3 py-1.5 font-medium sm:px-4 sm:py-2"
            >
              Recusar
            </button>
            <button
              type="button"
              onClick={() => decide("granted")}
              className="rounded-full bg-neutral-900 px-3 py-1.5 font-medium text-white sm:px-4 sm:py-2"
            >
              Aceitar
            </button>
          </div>
        </div>
      )}
    </>
  );
}
