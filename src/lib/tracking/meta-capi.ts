import { createHash } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

/**
 * API de Conversões da Meta (servidor → Meta), grátis.
 * Envia o evento Lead quando um formulário do site é salvo com sucesso,
 * mesmo com bloqueador de anúncio no navegador. Só envia se:
 * - NEXT_PUBLIC_META_PIXEL_ID e META_CAPI_TOKEN estiverem definidos;
 * - o visitante tiver aceitado os cookies (campo lkt_consent do formulário).
 * Usa o mesmo event_id do navegador, então a Meta não conta em dobro.
 * Nome, e-mail e telefone vão em SHA-256, como a Meta exige. Nunca loga dados.
 */
const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() ?? "";
const TOKEN = process.env.META_CAPI_TOKEN?.trim() ?? "";
const API_VERSION = process.env.META_API_VERSION?.trim() || "v21.0";
const TEST_CODE = process.env.META_CAPI_TEST_CODE?.trim() || undefined;

const sha = (v: string) => createHash("sha256").update(v.trim().toLowerCase()).digest("hex");

export type LeadData = {
  email?: string | null;
  phone?: string | null;
  name?: string | null;
  contentName: string;
};

type Body = Record<string, unknown>;

async function sendLead(req: NextRequest, body: Body, data: LeadData): Promise<void> {
  if (!PIXEL_ID || !TOKEN || body.lkt_consent !== "granted") return;
  const user: Record<string, unknown> = {
    client_ip_address: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
    client_user_agent: req.headers.get("user-agent") ?? undefined,
    fbp: req.cookies.get("_fbp")?.value,
    fbc:
      req.cookies.get("_fbc")?.value ??
      (typeof body.fbclid === "string" ? `fb.1.${Date.now()}.${body.fbclid}` : undefined),
  };
  if (data.email) user.em = [sha(data.email)];
  if (data.phone) {
    const digits = data.phone.replace(/\D/g, "");
    if (digits) user.ph = [sha(digits.startsWith("55") ? digits : `55${digits}`)];
  }
  if (data.name) {
    const [first, ...rest] = data.name.trim().split(/\s+/);
    if (first) user.fn = [sha(first)];
    if (rest.length) user.ln = [sha(rest[rest.length - 1])];
  }
  const event = {
    event_name: "Lead",
    event_time: Math.floor(Date.now() / 1000),
    event_id: typeof body.lkt_event_id === "string" ? body.lkt_event_id : undefined,
    action_source: "website",
    event_source_url: req.headers.get("referer") ?? undefined,
    user_data: user,
    custom_data: {
      content_name: data.contentName,
      utm_source: body.utm_source,
      utm_medium: body.utm_medium,
      utm_campaign: body.utm_campaign,
      utm_content: body.utm_content,
    },
  };
  try {
    await fetch(`https://graph.facebook.com/${API_VERSION}/${PIXEL_ID}/events?access_token=${encodeURIComponent(TOKEN)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(1500),
      body: JSON.stringify({ data: [event], ...(TEST_CODE ? { test_event_code: TEST_CODE } : {}) }),
    });
  } catch {
    /* falha na Meta nunca derruba o formulário */
  }
}

/**
 * Envolve a rota de um formulário: se a resposta for sucesso (e não duplicado),
 * envia o Lead para a Meta (no máximo 1,5 s de espera; falha não afeta a resposta).
 */
export function withMetaLead(
  handler: (req: NextRequest) => Promise<NextResponse>,
  pick: (body: Body) => LeadData,
) {
  return async function POST(req: NextRequest): Promise<NextResponse> {
    let body: Body = {};
    try {
      body = (await req.clone().json()) as Body;
    } catch {
      /* o handler responde ao payload inválido */
    }
    const res = await handler(req);
    if (res.ok && PIXEL_ID && TOKEN && !body._hp) {
      try {
        const json = (await res.clone().json()) as { ok?: boolean; duplicate?: boolean };
        if (json.ok !== false && !json.duplicate) await sendLead(req, body, pick(body));
      } catch {
        /* resposta sem JSON: não envia */
      }
    }
    return res;
  };
}
