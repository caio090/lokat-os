/**
 * normalize-prospect-payload.ts
 *
 * MISSÃO: INTEGRAÇÃO COMERCIAL AUTÔNOMA LOKAT — normaliza um lead vindo de
 * uma fonte externa de PROSPECÇÃO (hoje: o Google Maps Scraper Kit,
 * ~/google-maps-scraper-kit, chamado de "LKT Scraper" na missão; depois,
 * qualquer outra fonte que produza o mesmo formato) para o schema real de
 * `commercial_leads` (docs/supabase/15-comercial-os.sql).
 *
 * Nunca confundir com normalize-lead-payload.ts (src/lib/leads/): aquele é
 * pro funil de captação da PRÓPRIA LOKAT (launch_waitlist -- alguém se
 * cadastrando por interesse no produto Lokat). Este é pro funil comercial
 * de PROSPECÇÃO DE CLIENTES (empresas encontradas pelo scraper que a LOKAT
 * pode querer abordar) -- tabela, campos e significado diferentes.
 *
 * `commercial_leads` não tem coluna própria para endereço, categoria,
 * nota, nº de avaliações, Instagram, Facebook ou site (confirmado lendo o
 * schema real) -- nunca inventamos uma coluna nova aqui (migrations
 * bloqueadas). Esses dados vão para `notes`, como texto legível, nunca
 * silenciosamente descartados.
 */

export interface NormalizedProspect {
  company_name: string;
  contact_phone: string | null;
  contact_email: string | null;
  origin: string;
  interest: string | null;
  notes: string | null;
}

type RawPayload = Record<string, unknown>;

function pickOrNull(obj: RawPayload, ...keys: string[]): string | null {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return null;
}

/**
 * Dígitos puros, igual ao dedup usado em convert-to-client.ts -- "(89)
 * 99421-7181" e "89994217181" precisam contar como o MESMO telefone pra
 * deduplicação funcionar de verdade.
 */
export function normalizePhoneDigits(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 8 ? digits : null;
}

export function normalizeEmailLower(email: string | null): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed || null;
}

function buildNotes(flat: RawPayload): string | null {
  const parts: string[] = [];
  const address  = pickOrNull(flat, "address", "endereco", "endereço");
  const category = pickOrNull(flat, "category", "categoria", "categories");
  const rating   = pickOrNull(flat, "rating", "nota");
  const reviews  = pickOrNull(flat, "review_count", "reviews", "avaliacoes");
  const website  = pickOrNull(flat, "website", "site");
  const instagram = pickOrNull(flat, "instagram");
  const facebook  = pickOrNull(flat, "facebook");
  // Chaves estendidas do adaptador de prospecção (PROSPECCAO.md §9.4).
  const linkedin  = pickOrNull(flat, "linkedin");
  const tiktok    = pickOrNull(flat, "tiktok");
  const whatsapp  = pickOrNull(flat, "whatsapp");
  const googleMaps = pickOrNull(flat, "google_maps");
  const metaPixel = pickOrNull(flat, "meta_pixel");
  const googleAds = pickOrNull(flat, "google_ads");
  const platform  = pickOrNull(flat, "site_platform");

  if (category)  parts.push(`Categoria: ${category}`);
  if (address)   parts.push(`Endereço: ${address}`);
  if (rating)    parts.push(`Avaliação: ${rating}${reviews ? ` (${reviews} avaliações)` : ""}`);
  if (website)   parts.push(`Site: ${website}`);
  if (instagram) parts.push(`Instagram: ${instagram}`);
  if (facebook)  parts.push(`Facebook: ${facebook}`);
  if (linkedin)  parts.push(`LinkedIn: ${linkedin}`);
  if (tiktok)    parts.push(`TikTok: ${tiktok}`);
  if (whatsapp)  parts.push(`WhatsApp: ${whatsapp}`);
  if (metaPixel || googleAds) {
    parts.push(`Anúncios no site: Pixel Meta ${metaPixel ?? "?"} · Google Ads ${googleAds ?? "?"}`);
  }
  if (platform)  parts.push(`Plataforma do site: ${platform}`);
  if (googleMaps) parts.push(`Google Maps: ${googleMaps}`);

  if (parts.length === 0) return null;
  return `[Dado coletado pelo scraper, nunca verificado manualmente]\n${parts.join("\n")}`;
}

export function normalizeProspectPayload(
  raw: RawPayload,
  overrides: Partial<Pick<NormalizedProspect, "origin">> = {},
): NormalizedProspect {
  const company_name = pickOrNull(raw, "company_name", "name", "business_name", "title") ?? "";
  const contact_phone = normalizePhoneDigits(pickOrNull(raw, "phone", "contact_phone", "telefone"));
  const contact_email = normalizeEmailLower(pickOrNull(raw, "email", "contact_email"));
  const interest = pickOrNull(raw, "interest", "category", "categoria");
  const origin = pickOrNull(raw, "origin") ?? overrides.origin ?? "google_maps_scraper";
  const notes = buildNotes(raw);

  return { company_name, contact_phone, contact_email, origin, interest, notes };
}
