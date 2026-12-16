import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { resolveEffectiveUserRole } from "@/lib/access-control";
import { PAPEIS_PROSPECCAO } from "@/lib/prospeccao/acesso";
import { ProspeccaoContent } from "./_client-content";

export const dynamic = "force-dynamic";

export default async function ProspeccaoPage() {
  if (!isSupabaseConfigured) {
    return <p className="text-xs text-gray-500">Prospecção indisponível sem banco configurado.</p>;
  }
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const role = resolveEffectiveUserRole({
    profileRole: (profile as { role?: string } | null)?.role,
    userMetadataRole: user.user_metadata?.role as string | undefined,
    appMetadataRole: user.app_metadata?.role as string | undefined,
  }) ?? "";

  if (!PAPEIS_PROSPECCAO.has(role)) {
    return (
      <div className="max-w-xl rounded-2xl border border-gray-200 bg-white p-5 text-xs text-gray-600">
        A Prospecção é liberada para a equipe comercial e a administração.
      </div>
    );
  }
  return <ProspeccaoContent />;
}
