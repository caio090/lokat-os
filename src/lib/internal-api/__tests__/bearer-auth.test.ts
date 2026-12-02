import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateInternalBearer } from "../bearer-auth.ts";

const TOKEN = "read-only-token-with-at-least-32-characters";

test("internal bearer: falha fechado quando a variável não está configurada", () => {
  assert.equal(evaluateInternalBearer(`Bearer ${TOKEN}`, undefined), "service_not_configured");
  assert.equal(evaluateInternalBearer(`Bearer ${TOKEN}`, "curta"), "service_not_configured");
});

test("internal bearer: exige esquema Bearer e credencial exata", () => {
  assert.equal(evaluateInternalBearer(null, TOKEN), "unauthorized");
  assert.equal(evaluateInternalBearer(TOKEN, TOKEN), "unauthorized");
  assert.equal(evaluateInternalBearer("Bearer incorreta", TOKEN), "unauthorized");
  assert.equal(evaluateInternalBearer(`Bearer ${TOKEN}`, TOKEN), "authorized");
});
