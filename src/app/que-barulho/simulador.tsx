"use client";

import { useState } from "react";
import styles from "./landing.module.css";
import { barulhos, quando } from "./barulhos";

const ROTULO = { verde: "Verde", amarelo: "Amarelo", vermelho: "Vermelho" } as const;

/** Mostra, por situação, os barulhos do guia com a cor de urgência. */
export function Simulador() {
  const [ativo, setAtivo] = useState<string>("frear");
  const lista = barulhos.filter((b) => b.quando === ativo);

  return (
    <section id="teste" className={styles.teste} aria-labelledby="teste-titulo">
      <p className={styles.eyebrow}>Teste agora, de graça</p>
      <h2 id="teste-titulo">Quando o barulho aparece?</h2>
      <p className={styles.testeSub}>Toque na situação e veja o que o guia diz.</p>
      <div className={styles.chips} role="tablist" aria-label="Situações">
        {quando.map((q) => (
          <button key={q.id} type="button" role="tab" aria-selected={ativo === q.id} className={styles.chip} onClick={() => setAtivo(q.id)}>
            {q.label}
          </button>
        ))}
      </div>
      <ul className={styles.resultados} role="tabpanel" aria-live="polite">
        {lista.map((b) => (
          <li key={b.n} className={styles.resultado} data-urg={b.urg}>
            <div className={styles.resTopo}>
              <span className={styles.resSom} aria-hidden="true">{b.som}</span>
              <span className={styles.resUrg}>{ROTULO[b.urg]}</span>
            </div>
            <h3>{b.titulo}</h3>
            <p>{b.reconhecer}</p>
            <p className={styles.resPode}><b>Pode ser:</b> {b.podeSer}</p>
            <p className={styles.resFazer}>{b.urgTxt}</p>
          </li>
        ))}
      </ul>
      <p className={styles.testeNota}>No guia completo, cada barulho tem também o que olhar com o veículo parado, o que não fazer e a frase pronta para a oficina.</p>
    </section>
  );
}
