"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import styles from "./landing.module.css";

/** Barra de compra fixa no celular: aparece depois do topo e some na oferta. */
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
      <Image className={styles.stickyAvatar} src="/que-barulho/biela-avatar.webp" alt="" width={400} height={400} sizes="40px" />
      <div>
        <strong>Que Barulho É Esse?</strong>
        <span>R$ 20,89 · pagamento único</span>
      </div>
      <a href={href} tabIndex={show ? 0 : -1}>Quero o guia</a>
    </div>
  );
}
