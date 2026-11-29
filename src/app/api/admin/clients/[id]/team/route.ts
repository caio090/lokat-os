import { NextResponse } from "next/server";
import { authorizeClientWrite } from "@/lib/client-admin-write/authorize";
import { createSupabaseAdminClient, hasSupabaseServiceRoleKey } from "@/lib/supabase/server";

/**
 * PROMPT LKT 21 (seção 7) — assigned_to já era aceito pelo backend desde
 * o PROMPT LKT 18, mas não existia NENHUM jeito de listar quem pode ser
 * responsável: confirmado que não há /api/admin/team nem equivalente.
 * Mesma autorização Company-scoped das rotas irmãs -- a listagem só
 * acontece pra quem já tem acesso de escrita a algum cliente, nunca pra
 * um cliente puro. Retorna só id/name/role -- nunca email, telefone ou
 * qualquer outro dado de contato.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await authorizeClientWrite(id);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const db = hasSupabaseServiceRoleKey() ? createSupabaseAdminClient() : null;
  if (!db) return NextResponse.json({ error: "server_not_configured" }, { status: 503 });

  const { data, error } = await db
    .from("profiles")
    .select("id, name, role")
    .neq("role", "cliente")
    .is("deleted_at", null)
    .is("archived_at", null)
    .order("name", { ascending: true });

  if (error) return NextResponse.json({ error: "Não foi possível listar a equipe agora." }, { status: 500 });
  return NextResponse.json({ ok: true, members: data ?? [] });
}
