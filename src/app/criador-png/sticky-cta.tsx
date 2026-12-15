"use client";

import { useEffect, useState } from "react";
import styles from "./landing.module.css";

/**
 * Barra de compra fixa no celular: aparece depois que o topo sai da tela e
 * some enquanto a seção de oferta estiver visível (lá o botão já está à mão).
 */
export function StickyCta({ href }: { href: string }) {
  const [heroGone, setHeroGone] = useState(false);
  const [offerVisible, setOfferVisible] = useState(false);

  useEffect(() => {
    const hero = document.querySelector("[data-motion-hero]");
    const offer = document.getElementById("oferta");
    if (!hero || !offer) return;
    const heroObs = new IntersectionObserver(([e]) => setHeroGone(!e.isIntersecting), { rootMargin: "0px 0px -40% 0px" });
    const offerObs = new IntersectionObserver(([e]) => setOfferVisible(e.isIntersecting), { threshold: 0.15 });
    heroObs.observe(hero);
    offerObs.observe(offer);
    return () => {
      heroObs.disconnect();
      offerObs.disconnect();
    };
  }, []);

  const show = heroGone && !offerVisible;
  return (
    <div className={styles.sticky} data-show={show} aria-hidden={!show}>
      <div>
        <strong>Criador PNG</strong>
        <span>R$ 20,89 · pagamento único</span>
      </div>
      <a href={href} tabIndex={show ? 0 : -1}>Ir para o checkout</a>
    </div>
  );
}
