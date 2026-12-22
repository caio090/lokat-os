"use client";

import { useCallback, useRef, useState } from "react";
import styles from "./landing.module.css";

const total = 9;

export function DepoimentosSection() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const irPara = useCallback((index: number) => {
    const track = trackRef.current;
    const card = track?.querySelector<HTMLElement>(`[data-slide="${index}"]`);
    if (!track || !card) return;
    track.scrollTo({
      left: card.offsetLeft - (track.clientWidth - card.clientWidth) / 2,
      behavior: "smooth",
    });
    setActive(index);
  }, []);

  const atualizarAtivo = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const centro = track.getBoundingClientRect().left + track.clientWidth / 2;
    const cards = Array.from(track.querySelectorAll<HTMLElement>("[data-slide]"));
    let maisProximo = 0;
    let menorDistancia = Number.POSITIVE_INFINITY;
    cards.forEach((card, index) => {
      const rect = card.getBoundingClientRect();
      const distancia = Math.abs(rect.left + rect.width / 2 - centro);
      if (distancia < menorDistancia) {
        menorDistancia = distancia;
        maisProximo = index;
      }
    });
    setActive(maisProximo);
  }, []);

  return (
    <section className={styles.proof} aria-labelledby="depoimentos">
      <header className={styles.proofHead}>
        <p className={styles.eyebrow}>Na prática</p>
        <h2 id="depoimentos" data-motion="reveal">Veja como a conversa acontece</h2>
        <p className={styles.proofIntro}>Exemplos de situações em que o Criador PNG pode ajudar na criação de artes para negócios.</p>
      </header>

      <div className={styles.proofCarousel}>
        <div
          ref={trackRef}
          className={styles.proofTrack}
          onScroll={atualizarAtivo}
          aria-label="Exemplos ilustrativos de conversas"
        >
          {Array.from({ length: total }, (_, index) => (
            <article
              key={index}
              data-slide={index}
              className={`${styles.proofSlide} ${active === index ? styles.proofSlideActive : ""}`}
              aria-label={`Exemplo ilustrativo ${index + 1} de ${total}`}
            >
              <div
                className={styles.proofScreenshot}
                role="img"
                aria-label={`Captura ilustrativa de conversa no WhatsApp, exemplo ${index + 1}`}
                style={{
                  backgroundImage: "url('/criador-png/conversas/conversas-sprite.png')",
                  backgroundPosition: `center ${index * 12.5}%`,
                }}
              />
              <span className={styles.proofNumber}>{String(index + 1).padStart(2, "0")} / 09</span>
            </article>
          ))}
        </div>

        <div className={styles.proofControls}>
          <button type="button" onClick={() => irPara(Math.max(0, active - 1))} disabled={active === 0} aria-label="Ver exemplo anterior" className={styles.proofArrow}>←</button>
          <div className={styles.proofProgress} aria-label={`Exemplo ${active + 1} de ${total}`}>
            <span>{String(active + 1).padStart(2, "0")}</span>
            <div className={styles.proofProgressTrack}><i style={{ width: `${((active + 1) / total) * 100}%` }} /></div>
            <span>{String(total).padStart(2, "0")}</span>
          </div>
          <button type="button" onClick={() => irPara(Math.min(total - 1, active + 1))} disabled={active === total - 1} aria-label="Ver próximo exemplo" className={styles.proofArrow}>→</button>
        </div>
      </div>

      <p className={styles.proofDisclaimer}>As conversas exibidas são simulações ilustrativas, criadas para demonstrar possibilidades de uso. Não representam avaliações verificadas de compradores.</p>
    </section>
  );
}
