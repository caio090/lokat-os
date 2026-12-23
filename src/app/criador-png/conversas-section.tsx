import Image from "next/image";
import styles from "./landing.module.css";

// Conversas ILUSTRATIVAS (simulações de uso), não depoimentos de compradores.
// Devem sempre aparecer identificadas como exemplo. Depoimentos reais ficam em depoimentos.ts.
const exemplos = Array.from({ length: 9 }, (_, i) => `/criador-png/conversas/exemplo-${String(i + 1).padStart(2, "0")}.webp`);

function Card({ src, i }: { src: string; i: number }) {
  return (
    <figure className={styles.convCard}>
      <span className={styles.convBadge}>Exemplo ilustrativo</span>
      <Image src={src} alt={`Conversa ilustrativa de WhatsApp sobre o uso do Criador PNG, exemplo ${i + 1}`} width={560} height={1213} sizes="250px" className={styles.convImg} />
    </figure>
  );
}

export function ConversasSection() {
  return (
    <section className={styles.conv} aria-labelledby="conversas">
      <header className={styles.convHead}>
        <p className={styles.eyebrow}>Na prática</p>
        <h2 id="conversas" data-motion="reveal">Veja como a conversa acontece</h2>
        <p className={styles.convIntro}>
          Situações em que o Criador PNG ajuda a criar artes para negócios. <strong>As conversas são simulações ilustrativas, não avaliações de compradores.</strong>
        </p>
      </header>
      <div className={styles.convRail} tabIndex={0} role="region" aria-label="Exemplos ilustrativos de conversas, com rolagem horizontal">
        <div className={styles.convTrack}>
          <div className={styles.convStrip}>{exemplos.map((src, i) => <Card key={src} src={src} i={i} />)}</div>
          <div className={`${styles.convStrip} ${styles.convCopy}`} aria-hidden="true">{exemplos.map((src, i) => <Card key={src} src={src} i={i} />)}</div>
        </div>
      </div>
    </section>
  );
}
