/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs src/lib/commercial-leads/__tests__/normalize-prospect-payload.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeProspectPayload, normalizePhoneDigits, normalizeEmailLower } from "../normalize-prospect-payload.ts";

test("normalizePhoneDigits: remove formatação, mantém só dígitos", () => {
  assert.equal(normalizePhoneDigits("(89) 99421-7181"), "89994217181");
  assert.equal(normalizePhoneDigits("89994217181"), "89994217181");
});

test("normalizePhoneDigits: telefone curto demais (menos de 8 dígitos) -- null, nunca lixo", () => {
  assert.equal(normalizePhoneDigits("123"), null);
  assert.equal(normalizePhoneDigits(null), null);
});

test("normalizeEmailLower: trim + lowercase", () => {
  assert.equal(normalizeEmailLower("  Contato@PadariaX.com  "), "contato@padariax.com");
  assert.equal(normalizeEmailLower(null), null);
  assert.equal(normalizeEmailLower(""), null);
});

test("normalizeProspectPayload: campos do scraper (name/phone/category/address/rating/instagram) mapeiam pro schema real de commercial_leads", () => {
  const lead = normalizeProspectPayload({
    name: "Padaria X", phone: "(11) 99999-9999", category: "padaria",
    address: "Rua A, 123", rating: "4.5", review_count: "80", instagram: "@padariax",
  });
  assert.equal(lead.company_name, "Padaria X");
  assert.equal(lead.contact_phone, "11999999999");
  assert.equal(lead.contact_email, null);
  assert.equal(lead.origin, "google_maps_scraper");
  assert.equal(lead.interest, "padaria");
  assert.match(lead.notes ?? "", /Categoria: padaria/);
  assert.match(lead.notes ?? "", /Rua A, 123/);
  assert.match(lead.notes ?? "", /4.5/);
  assert.match(lead.notes ?? "", /@padariax|padariax/);
});

test("normalizeProspectPayload: sem company_name/name/business_name/title -- company_name vazio, nunca inventado", () => {
  const lead = normalizeProspectPayload({ phone: "11999999999" });
  assert.equal(lead.company_name, "");
});

test("normalizeProspectPayload: sem nenhum dado extra (categoria/endereço/etc) -- notes é null, nunca string vazia", () => {
  const lead = normalizeProspectPayload({ company_name: "Padaria X", phone: "11999999999" });
  assert.equal(lead.notes, null);
});

test("normalizeProspectPayload: payload.origin sobrescreve o default -- permite distinguir scraper de outras fontes futuras", () => {
  const lead = normalizeProspectPayload({ company_name: "Padaria X", email: "x@x.com", origin: "openbot_prospeccao" });
  assert.equal(lead.origin, "openbot_prospeccao");
});

test("normalizeProspectPayload: chaves estendidas do adaptador (pixel, WhatsApp, Maps) vão para notes", () => {
  const lead = normalizeProspectPayload({
    company_name: "Padaria Y", phone: "(11) 99492-6112",
    whatsapp: "https://wa.me/5511994926112", linkedin: "https://linkedin.com/company/y",
    meta_pixel: "não", google_ads: "sim", site_platform: "wordpress",
    google_maps: "https://www.google.com/maps/place/y",
  });
  assert.ok(lead.notes?.includes("WhatsApp: https://wa.me/5511994926112"));
  assert.ok(lead.notes?.includes("LinkedIn: https://linkedin.com/company/y"));
  assert.ok(lead.notes?.includes("Anúncios no site: Pixel Meta não · Google Ads sim"));
  assert.ok(lead.notes?.includes("Plataforma do site: wordpress"));
  assert.ok(lead.notes?.includes("Google Maps: https://www.google.com/maps/place/y"));
});

test("normalizeProspectPayload: sem chaves estendidas, notes não ganha linha de anúncios", () => {
  const lead = normalizeProspectPayload({ company_name: "Z", phone: "11999999999", category: "padaria" });
  assert.ok(!lead.notes?.includes("Anúncios no site"));
});
