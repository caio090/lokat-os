"use client";

import { useState } from "react";
import styles from "./landing.module.css";

type Estilo = {
  nome: string;
  exemplo: [string, string, string?];
  fonte: "display" | "poster" | "text";
  italico?: boolean;
  fundo: string;
  tinta: string;
  acento: string;
  como: string;
  serve: string;
};

type Nicho = { nicho: string; estilos: Estilo[] };

const nichos: Nicho[] = [
  {
    nicho: "Unhas",
    estilos: [
      { nome: "Editorial vermelho", exemplo: ["Unhas", "que duram", "3 semanas"], fonte: "display", italico: true, fundo: "#7d1418", tinta: "#fbeee6", acento: "#f2b6b0", como: "Foto de perto das unhas, título grande com letra de revista e muito espaço vazio.", serve: "Divulgar um serviço novo ou a cor da estação." },
      { nome: "Rosa elegante", exemplo: ["Agenda", "de dezembro", "aberta"], fonte: "display", fundo: "#f6d6de", tinta: "#5b1f33", acento: "#c2347a", como: "Fundo rosa claro, letra fina e um detalhe em cursiva. Visual delicado.", serve: "Abrir agenda, avisar horários e datas." },
    ],
  },
  {
    nicho: "Confeitaria",
    estilos: [
      { nome: "Pop colorido", exemplo: ["Bolo", "no pote", "R$ 12"], fonte: "poster", fundo: "#ffd23f", tinta: "#3a1d6e", acento: "#ff5c8a", como: "Cores fortes, formas geométricas e o doce grande no centro.", serve: "Promoção, lançamento de sabor e cardápio da semana." },
      { nome: "Tom sobre tom", exemplo: ["COOKIES", "feitos hoje"], fonte: "poster", fundo: "#8e1b1b", tinta: "#f3e6d3", acento: "#f3e6d3", como: "Fundo e produto na mesma cor, palavra gigante atrás do doce.", serve: "Valorizar um produto e passar ideia de qualidade." },
    ],
  },
  {
    nicho: "Salão",
    estilos: [
      { nome: "Pergunta que prende", exemplo: ["Seu cabelo", "quebra", "e você nem sabe"], fonte: "display", fundo: "#9a948e", tinta: "#ffffff", acento: "#f6c1d0", como: "Foto do cabelo, uma pergunta curta e letra branca por cima.", serve: "Post de conteúdo que faz a cliente se identificar." },
      { nome: "Pacotes dourados", exemplo: ["PACOTES", "do mês", "a partir de R$ 150"], fonte: "display", fundo: "#141210", tinta: "#f3d9a4", acento: "#f3d9a4", como: "Foto em cima e os pacotes com preço em cartões embaixo.", serve: "Mostrar preço de combos e chamar para agendar." },
    ],
  },
  {
    nicho: "Maquiagem",
    estilos: [
      { nome: "Produto na palavra", exemplo: ["gloss", "novo", "6 cores"], fonte: "text", fundo: "#c2347a", tinta: "#f7d4e6", acento: "#ffffff", como: "Uma cor só, palavra enorme e o produto passando por cima das letras.", serve: "Lançamento de produto e vitrine da loja." },
    ],
  },
  {
    nicho: "Estética",
    estilos: [
      { nome: "Autoridade", exemplo: ["Limpeza", "de pele", "por que fazer"], fonte: "display", italico: true, fundo: "#2f3538", tinta: "#8fb2e6", acento: "#ffffff", como: "Você atendendo, título grande atrás da cena e seu nome pequeno.", serve: "Explicar um procedimento e passar confiança." },
      { nome: "Lista com número", exemplo: ["4", "mitos sobre", "skincare"], fonte: "display", fundo: "#4a2e22", tinta: "#ffffff", acento: "#c9a77c", como: "Seu retrato, número grande dourado e frase em duas linhas.", serve: "Capa de carrossel com dicas." },
    ],
  },
  {
    nicho: "Ótica",
    estilos: [
      { nome: "Pergunta e produto", exemplo: ["Qual é a", "lente certa", "pra você"], fonte: "text", fundo: "#efede8", tinta: "#111111", acento: "#b8482a", como: "Óculos recortado, grande, e a pergunta com a palavra-chave em destaque.", serve: "Produto físico: ótica, joias, relógios, calçados." },
      { nome: "Dica prática", exemplo: ["Dica de", "limpeza", "água fria e sabão neutro"], fonte: "text", italico: true, fundo: "#fafafa", tinta: "#5a4636", acento: "#5a4636", como: "Mãos fazendo a dica e uma instrução curta embaixo do título.", serve: "Post que as pessoas salvam: cuidados com o produto." },
      { nome: "Curiosidade com contato", exemplo: ["O que ninguém", "te conta", "sobre lentes"], fonte: "text", fundo: "#1257b8", tinta: "#ffffff", acento: "#ffffff", como: "Título de curiosidade e rodapé com endereço e WhatsApp.", serve: "Comércio de bairro que vende pelo WhatsApp." },
    ],
  },
];

const fonteVar = { display: "var(--display)", poster: "var(--font-poster), Impact, sans-serif", text: "var(--font-text), system-ui, sans-serif" } as const;

export function EstilosSection() {
  const [ativo, setAtivo] = useState(0);
  const atual = nichos[ativo];

  return (
    <section className={styles.estilos} aria-labelledby="estilos-nicho">
      <h2 id="estilos-nicho" data-motion="reveal">Escolha o estilo do seu nicho</h2>
      <p className={styles.estilosIntro}>Cada nicho tem um jeito de postar que funciona. Veja os estilos e peça a sua arte assim.</p>
      <div className={styles.estilosTabs} role="tablist" aria-label="Nichos">
        {nichos.map((n, i) => (
          <button
            key={n.nicho}
            type="button"
            role="tab"
            id={`tab-${i}`}
            aria-selected={i === ativo}
            aria-controls="estilos-painel"
            onClick={() => setAtivo(i)}
          >
            {n.nicho}
          </button>
        ))}
      </div>
      <div id="estilos-painel" role="tabpanel" aria-labelledby={`tab-${ativo}`} className={styles.estilosGrid}>
        {atual.estilos.map(e => (
          <article key={e.nome} className={styles.estiloCard}>
            <div className={styles.estiloAmostra} style={{ background: e.fundo, color: e.tinta }} aria-hidden="true">
              <span style={{ fontFamily: fonteVar[e.fonte] }}>{e.exemplo[0]}</span>
              <strong style={{ fontFamily: fonteVar[e.fonte], fontStyle: e.italico ? "italic" : "normal", color: e.acento }}>{e.exemplo[1]}</strong>
              {e.exemplo[2] ? <small style={{ fontFamily: "var(--font-text), system-ui, sans-serif" }}>{e.exemplo[2]}</small> : null}
            </div>
            <div className={styles.estiloInfo}>
              <h3>{e.nome}</h3>
              <ul className={styles.estiloPaleta} aria-label="Cores do estilo">
                {[e.fundo, e.tinta, e.acento].filter((c, i, a) => a.indexOf(c) === i).map(c => <li key={c} style={{ background: c }} title={c} />)}
              </ul>
              <p>{e.como}</p>
              <p className={styles.estiloServe}><b>Use para:</b> {e.serve}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
