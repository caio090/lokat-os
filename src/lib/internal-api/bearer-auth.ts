import { createHash, timingSafeEqual } from "node:crypto";

export type InternalBearerDecision =
  | "authorized"
  | "service_not_configured"
  | "unauthorized";

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Autenticação service-to-service fail-closed para APIs internas.
 *
 * O hash deixa os buffers com tamanho fixo antes da comparação em tempo
 * constante. A função nunca devolve nem registra a credencial recebida ou a
 * configurada.
 */
export function evaluateInternalBearer(
  authorizationHeader: string | null,
  configuredToken: string | undefined,
): InternalBearerDecision {
  const expected = configuredToken?.trim() ?? "";
  if (expected.length < 32) return "service_not_configured";

  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader?.trim() ?? "");
  const received = match?.[1]?.trim() ?? "";
  if (!received) return "unauthorized";

  return timingSafeEqual(digest(received), digest(expected))
    ? "authorized"
    : "unauthorized";
}
