"use client";

import { useEffect, useRef } from "react";
import styles from "./landing.module.css";

// Fluxo animado: os pontos se ligam um ao outro quando a seção entra na tela.
const passos = [
  ["Você conta do seu negócio", "Cores, preços e estilo. Uma vez só."],
  ["A IA pensa como designer", "Decide o destaque, a ordem e as cores."],
  ["A arte sai pronta", "Foto, título, preço e chamada no lugar certo."],
  ["Você confere e posta", "Checklist de 30 segundos e pronto."],
];

export function FluxoSection() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) {
      el.dataset.on = "";
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          el.dataset.on = "";
          io.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className={styles.fluxo}>
      <ol className={styles.fluxoLista}>
        <li className={styles.fluxoTrilho} aria-hidden="true"><span /><i /></li>
        {passos.map(([titulo, texto], i) => (
          <li key={titulo} className={styles.fluxoPasso} style={{ "--i": i } as React.CSSProperties}>
            <b className={styles.fluxoNo}>{i + 1}</b>
            <div>
              <h3>{titulo}</h3>
              <p>{texto}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className={styles.fluxoFim}><span aria-hidden="true">✓</span> Arte com cara de profissional, pronta para postar.</p>
    </div>
  );
}
