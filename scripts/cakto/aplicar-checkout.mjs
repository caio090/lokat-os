#!/usr/bin/env node
// Aplica o visual do checkout do Criador PNG na Cakto pela API pública.
//
// Uso:
//   node scripts/cakto/aplicar-checkout.mjs            -> só mostra o que vai mudar
//   node scripts/cakto/aplicar-checkout.mjs --aplicar  -> aplica e confere
//
// Credenciais (Chave de API com escopos read + write + products), no .env.local:
//   CAKTO_CLIENT_ID=...
//   CAKTO_CLIENT_SECRET=...
// Crie a chave em app.cakto.com.br > Integrações > Cakto API. Nunca commitar o .env.local.

import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "..", "..");
const PRODUTO = "60094297-3ecf-481b-94cf-8337a5f0fe43"; // Criador PNG
const CHECKOUT = 1278315; // Checkout Principal (oferta qxyu3q2)
const API = "https://api.cakto.com.br/public_api";

function lerEnv() {
  const arq = join(raiz, ".env.local");
  const env = { ...process.env };
  if (existsSync(arq)) {
    for (const linha of readFileSync(arq, "utf8").split("\n")) {
      const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return env;
}

const env = lerEnv();
const id = env.CAKTO_CLIENT_ID;
const secret = env.CAKTO_CLIENT_SECRET;
if (!id || !secret) {
  console.error("Faltam CAKTO_CLIENT_ID e/ou CAKTO_CLIENT_SECRET no .env.local.");
  process.exit(1);
}

const corpo = JSON.parse(readFileSync(join(aqui, "checkout-criador-png.json"), "utf8"));
const aplicar = process.argv.includes("--aplicar");

const tokenRes = await fetch(`${API}/token/`, {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ client_id: id, client_secret: secret }),
});
const token = await tokenRes.json();
if (!tokenRes.ok || !token.access_token) {
  console.error("Não consegui o token da Cakto:", tokenRes.status, token.error ?? "");
  process.exit(1);
}
const escopos = (token.scope ?? "").split(" ");
console.log("Escopos da chave:", token.scope);
if (!escopos.includes("write") || !escopos.includes("products")) {
  console.error("A chave precisa dos escopos write e products. Crie outra chave marcando os dois.");
  process.exit(1);
}
const auth = { Authorization: `Bearer ${token.access_token}`, "Content-Type": "application/json" };
const url = `${API}/products/${PRODUTO}/checkouts/${CHECKOUT}/`;

const atual = await (await fetch(url, { headers: auth })).json();
const comps = corpo.config.mobile.rows[0].columns[0].components;
console.log(`Checkout: ${atual.name} (ofertas: ${(atual.offers ?? []).join(", ")})`);
console.log(`Hoje: ${atual.config ? "personalizado" : "visual padrão (sem personalização)"}`);
console.log("Vai ficar:");
console.log("  - fundo creme, destaques em vermelho, botão verde:", corpo.config.mobile.settings.payButton.text.text);
for (const c of comps.filter((c) => c.type === "advantage")) console.log(`  - bloco: ${c.attributes.title} — ${c.attributes.subtitle}`);
console.log("  - vídeo do topo: continua (é configurado no produto, não aqui)");

if (!aplicar) {
  console.log("\nNada foi alterado. Rode de novo com --aplicar para gravar.");
  process.exit(0);
}

const res = await fetch(url, { method: "PATCH", headers: auth, body: JSON.stringify(corpo) });
const txt = await res.text();
if (!res.ok) {
  console.error("A Cakto recusou:", res.status, txt.slice(0, 800));
  process.exit(1);
}
const depois = await (await fetch(url, { headers: auth })).json();
const ok = depois.config?.mobile?.settings?.payButton?.text?.text === corpo.config.mobile.settings.payButton.text.text;
console.log(ok ? "\nCheckout atualizado e conferido." : "\nA Cakto respondeu OK, mas a leitura não bateu. Confira no painel.");
console.log("Ver: https://pay.cakto.com.br/qxyu3q2_1278315");
