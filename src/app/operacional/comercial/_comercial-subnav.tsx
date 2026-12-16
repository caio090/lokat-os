"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * PROMPT LKT 27 (Etapa 3/4) — achado real: os 6 módulos de Comercial
 * (Leads, Pipeline, Reuniões, Propostas, Follow-ups, Prospecção) não tinham
 * nenhum jeito de pular de um para o outro além de voltar ao painel
 * "ComercialOS" e procurar o link certo. Esta barra fica fixa no topo das
 * 7 telas do módulo, na ordem pedida pela missão: Visão geral → Prospecção
 * → Leads → Pipeline → Reuniões → Propostas → Follow-ups.
 */
const ITEMS: { href: string; label: string }[] = [
  { href: "/operacional/comercial", label: "Visão geral" },
  { href: "/operacional/comercial/prospeccao", label: "Prospecção" },
  { href: "/operacional/comercial/leads", label: "Leads" },
  { href: "/operacional/comercial/pipeline", label: "Pipeline" },
  { href: "/operacional/comercial/reunioes", label: "Reuniões" },
  { href: "/operacional/comercial/propostas", label: "Propostas" },
  { href: "/operacional/comercial/follow-ups", label: "Follow-ups" },
];

export function ComercialSubNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Módulos do Comercial"
      className="flex items-center gap-1 mb-5 overflow-x-auto -mx-1 px-1 pb-1"
    >
      {ITEMS.map(({ href, label }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex-shrink-0",
              active ? "bg-blue-500 text-white" : "text-gray-500 hover:text-gray-900 hover:bg-gray-100",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
