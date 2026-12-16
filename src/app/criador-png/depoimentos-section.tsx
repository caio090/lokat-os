import Image from "next/image";
import styles from "./landing.module.css";
import type { Depoimento } from "./depoimentos";

function iniciais(nome: string) {
  const letras = nome.replace(/[^\p{L}\s]/gu, "").trim().split(/\s+/).map((p) => p[0]).join("");
  return (letras.slice(0, 2) || "?").toUpperCase();
}

/** Seção de depoimentos reais. Recebe a lista pronta; não renderiza nada se estiver vazia. */
export function DepoimentosSection({ itens, teste }: { itens: Depoimento[]; teste: boolean }) {
  if (itens.length === 0) return null;
  return (
    <section className={styles.proof} aria-labelledby="depoimentos">
      <header className={styles.proofHead}>
        {teste && <p className={styles.proofTest}>Modo de teste · conteúdo de marcação, não publicar</p>}
        <p className={styles.eyebrow}>Depoimentos</p>
        <h2 id="depoimentos" data-motion="reveal">Quem já usou</h2>
      </header>
      <ul className={styles.proofGrid}>
        {itens.map((d, i) => (
          <li key={i} className={styles.proofCard} data-motion="proof-card">
            {d.print ? (
              <Image src={d.print.src} alt={d.print.alt} width={d.print.width} height={d.print.height} sizes="(min-width: 900px) 320px, 90vw" className={styles.proofPrint} />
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
                    <p key={j} className={styles.proofBubble} data-motion="proof-bubble">{m}</p>
                  ))}
                </div>
              </div>
            )}
            <p className={styles.proofWho}>
              <b>{d.nome}</b> · {d.negocio}
              {d.cidade ? ` · ${d.cidade}` : ""}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
