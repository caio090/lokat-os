import Image from "next/image";
import styles from "./landing.module.css";
import type { Depoimento } from "./depoimentos";

function iniciais(nome: string) {
  const letras = nome.replace(/[^\p{L}\s]/gu, "").trim().split(/\s+/).map((p) => p[0]).join("");
  return (letras.slice(0, 2) || "?").toUpperCase();
}

function Card({ d }: { d: Depoimento }) {
  return (
    <figure className={styles.proofCard}>
      {d.print ? (
        <Image src={d.print.src} alt={d.print.alt} width={d.print.width} height={d.print.height} sizes="260px" className={styles.proofPrint} />
      ) : (
        <div className={styles.proofChat}>
          <div className={styles.proofChatHead}>
            <span className={styles.proofAvatar}>{iniciais(d.nome)}</span>
            <span>
              <b>{d.nome}</b>
              <small>{d.negocio}</small>
            </span>
          </div>
          <div className={styles.proofChatBody}>
            {d.mensagens.map((m, j) => (
              <p key={j} className={styles.proofBubble}>{m}</p>
            ))}
          </div>
        </div>
      )}
      <figcaption className={styles.proofWho}>
        <b>{d.nome}</b> · {d.negocio}
        {d.cidade ? ` · ${d.cidade}` : ""}
      </figcaption>
    </figure>
  );
}

/**
 * Depoimentos reais em faixa infinita (2ª seção da página).
 * Não renderiza nada enquanto a lista estiver vazia.
 */
export function DepoimentosSection({ itens, teste }: { itens: Depoimento[]; teste: boolean }) {
  if (itens.length === 0) return null;
  // Repete a lista até ter itens suficientes para a faixa não "acabar" em telas largas.
  const base = itens.length < 6 ? Array.from({ length: Math.ceil(6 / itens.length) }, () => itens).flat() : itens;
  return (
    <section className={styles.proof} aria-labelledby="depoimentos">
      <header className={styles.proofHead}>
        {teste && <p className={styles.proofTest}>Modo de teste · conteúdo de marcação, não publicar</p>}
        <p className={styles.eyebrow}>Depoimentos</p>
        <h2 id="depoimentos" data-motion="reveal">Quem já usou</h2>
      </header>
      <div className={styles.proofRail} tabIndex={0} role="region" aria-label="Depoimentos com rolagem horizontal">
        <div className={styles.proofTrack}>
          <div className={styles.proofStrip}>{base.map((d, i) => <Card key={i} d={d} />)}</div>
          <div className={`${styles.proofStrip} ${styles.proofCopy}`} aria-hidden="true">{base.map((d, i) => <Card key={i} d={d} />)}</div>
        </div>
      </div>
    </section>
  );
}
