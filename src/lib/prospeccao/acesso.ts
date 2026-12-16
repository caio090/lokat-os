/**
 * Quem pode usar a Prospecção: equipe comercial e administração.
 * O proxy deixa papéis desconhecidos passarem, então cada rota confere aqui.
 */
import { NextResponse } from "next/server";
import { resolveEffectiveUserRole } from "@/lib/access-control";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const PAPEIS_PROSPECCAO: ReadonlySet<string> = new Set(["admin", "super_admin", "comercial", "sdr", "closer"]);

export interface UsuarioProspeccao {
  id: string;
  email: string | null;
  role: string;
}

export async function exigirUsuarioProspeccao(): Promise<{ usuario: UsuarioProspeccao } | { resposta: NextResponse }> {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { resposta: NextResponse.json({ ok: false, error: "Sessão necessária." }, { status: 401 }) };
  }
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const role = resolveEffectiveUserRole({
    profileRole: (profile as { role?: string } | null)?.role,
    userMetadataRole: user.user_metadata?.role as string | undefined,
    appMetadataRole: user.app_metadata?.role as string | undefined,
  }) ?? "";
  if (!PAPEIS_PROSPECCAO.has(role)) {
    return { resposta: NextResponse.json({ ok: false, error: "Sem permissão para a Prospecção." }, { status: 403 }) };
  }
  return { usuario: { id: user.id, email: user.email ?? null, role } };
}

/** Rate limit simples em memória por usuário (mesmo padrão de /api/studio). */
const janelas = new Map<string, { count: number; resetAt: number }>();

export function dentroDoLimite(chave: string, max: number, janelaMs: number, agora = Date.now()): boolean {
  const atual = janelas.get(chave);
  if (atual && atual.resetAt > agora) {
    if (atual.count >= max) return false;
    atual.count += 1;
    return true;
  }
  janelas.set(chave, { count: 1, resetAt: agora + janelaMs });
  return true;
}
