"use client";
import { useEffect, useState } from "react";
import { Bell, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { AppSidebar } from "@/components/app-sidebar";
import { MobileBottomNav } from "@/components/mobile-nav";
import { isSupabaseConfigured, createClient } from "@/lib/supabase/client";
import { performSignOut } from "@/lib/sign-out";
import { getRoleHome } from "@/lib/access-control";

interface Props {
  children: React.ReactNode;
}

export function FinanceiroLayoutShell({ children }: Props) {
  const [userName, setUserName] = useState("Financeiro");
  const [initials, setInitials] = useState("F");
  // PROMPT LKT 27 (Etapa 3) — /financeiro não tinha nenhum link de volta;
  // quem chegava aqui (admin ou papel operacional) ficava sem saída além
  // do navegador.
  const [backHome, setBackHome] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;

    (async () => {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user || cancelled) return;

        const { data: profile } = await supabase
          .from("profiles")
          .select("name, role")
          .eq("id", user.id)
          .maybeSingle();

        if (!profile || cancelled) return;

        const name = profile.name ?? user.email ?? "Financeiro";
        const ini = name
          .split(/\s+/)
          .slice(0, 2)
          .map((w: string) => w[0] ?? "")
          .join("")
          .toUpperCase() || "F";

        setUserName(name);
        setInitials(ini);

        const home = getRoleHome(profile.role as string | undefined);
        if (!home.startsWith("/financeiro")) setBackHome(home);
      } catch {}
    })();

    return () => { cancelled = true; };
  }, []);

  const handleSignOut = async () => {
    await performSignOut();
    window.location.href = "/login";
  };

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      <div className="hidden md:flex">
        <AppSidebar
          variant="financeiro"
          userName={userName}
          userRole="Financeiro"
          onSignOut={handleSignOut}
        />
      </div>
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <header className="h-14 bg-white border-b border-gray-100 flex items-center justify-between px-4 md:px-6 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {backHome && (
              <Link
                href={backHome}
                className="flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-gray-900 flex-shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Voltar
              </Link>
            )}
            <span className="text-sm font-semibold text-gray-700 truncate">FinanceOS — Gestão Financeira</span>
          </div>
          <div className="flex items-center gap-2 md:gap-3 flex-shrink-0">
            <button className="relative p-2 rounded-xl hover:bg-gray-50 transition-colors">
              <Bell className="w-4 h-4 text-gray-500" />
              <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full" />
            </button>
            <button
              onClick={handleSignOut}
              className="w-8 h-8 bg-emerald-600 rounded-xl flex items-center justify-center text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
              title={`${userName} — Clique para sair`}
            >
              {initials}
            </button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-4 md:p-6 pb-20 md:pb-6">{children}</main>
      </div>
      <MobileBottomNav variant="financeiro" />
    </div>
  );
}
