"use client";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";

/**
 * PROMPT LKT 27 (Etapa 8) — troca de página dentro de admin/operacional
 * trocava o conteúdo sem nenhuma transição (corte seco). Isso entra ao
 * redor de {children} no <main> do shell: cada rota ganha uma entrada e
 * saída curtas, nunca bloqueando navegação (a troca de rota do Next não
 * espera a animação). Com prefers-reduced-motion, vira instantâneo.
 *
 * Não é o mesmo componente de src/components/page-transition.tsx: aquele
 * foi feito para o site público com Swup/CSS e foi desligado do layout
 * raiz (commit 751fcea) por travar em opacity:0 e criar stacking context
 * em alguns navegadores desktop. Este usa framer-motion (já é dependência
 * usada em app-sidebar.tsx) e só entra nos shells admin/operacional.
 */
export function ShellPageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();

  if (reduceMotion) return <>{children}</>;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={pathname}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
