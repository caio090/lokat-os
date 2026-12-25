"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import styles from "./landing.module.css";

// Simulação ilustrativa de uso: o pedido é escrito do jeito que a pessoa fala
// e a arte aparece na conversa. As artes são exemplos feitos para esta página.
type Cena = { nicho: string; pedido: string; anexo?: string; resposta: string; arte: string; alt: string };

const cenas: Cena[] = [
  {
    nicho: "Estética",
    pedido: "Quero divulgar meu pacote de 4 sessões de limpeza de pele. Avulsa sai 170, no pacote fica 520.",
    resposta: "Vou usar a foto do atendimento em cima, o número de sessões em destaque e mostrar quanto sai cada sessão no pacote.",
    arte: "52-estetica-pacote",
    alt: "Arte de pacote de quatro sessões de limpeza de pele por 520",
  },
  {
    nicho: "Barbearia",
    pedido: "Terça e quinta já lotaram. Faz um post de agenda aberta pra encher segunda, quarta e sexta?",
    resposta: "Cadeira vazia na foto, ABERTA bem grande e os dias da semana mostrando o que já lotou. Isso faz o cliente correr.",
    arte: "48-barbearia-agenda",
    alt: "Arte de agenda aberta de barbearia com terça e quinta lotadas",
  },
  {
    nicho: "Manicure",
    pedido: "Faz uma tabela com os preços do meu alongamento em gel, com a minha foto, pra fixar no perfil.",
    anexo: "minha-foto.jpg",
    resposta: "Sua foto de um lado e um cartão com cada serviço e o preço em destaque do outro. Fica fácil de ler no celular.",
    arte: "47-manicure-tabela",
    alt: "Arte de tabela de preços de alongamento em gel com a foto da profissional",
  },
  {
    nicho: "Confeitaria",
    pedido: "Abri encomendas de bolo: pequeno 90, médio 140 e grande 210. Precisa pedir com 3 dias de antecedência.",
    resposta: "Bolo e fundo na mesma cor, os três tamanhos com o preço e o prazo bem visível perto do botão de pedir.",
    arte: "50-confeitaria-encomendas",
    alt: "Arte de encomendas de bolo com três tamanhos e preços",
  },
  {
    nicho: "Salão",
    pedido: "Quero postar os combos da semana do salão, com o que vem em cada um e o preço.",
    resposta: "Um cartão por combo: nome, o que inclui e o preço em destaque. Embaixo, a chamada para agendar.",
    arte: "51-salao-combos",
    alt: "Arte de combos da semana de salão de beleza com preços",
  },
  {
    nicho: "Oficina",
    pedido: "Troca de óleo com filtro por preço fechado. Quero um post que chame atenção.",
    resposta: "Produto recortado, visual de corrida e o preço fechado em tarja forte, para ler de longe.",
    arte: "31-oficina-troca-oleo",
    alt: "Arte de troca de óleo com preço fechado para oficina",
  },
  {
    nicho: "Delivery",
    pedido: "Quero divulgar o combo de hambúrguer com batata de hoje e receber pedido pelo WhatsApp.",
    resposta: "Fundo escuro, o lanche como destaque e o preço em tarja. A chamada leva direto para o WhatsApp.",
    arte: "30-delivery-burger",
    alt: "Arte de combo de hambúrguer com batata para delivery",
  },
  {
    nicho: "Moda",
    pedido: "Quero mostrar um look completo com o preço de cada peça.",
    resposta: "A modelo de corpo inteiro, o preço ao lado de cada peça e o valor do look todo em destaque.",
    arte: "34-moda-look-completo",
    alt: "Arte de look completo com preço de cada peça",
  },
];

// Etapas: 0 nada, 1 pedido, 2 digitando, 3 resposta, 4 digitando, 5 arte.
const tempos = [0, 350, 1100, 1900, 2500, 3400];

export function SimuladorSection() {
  const [ativo, setAtivo] = useState(0);
  const [etapa, setEtapa] = useState(5);
  const [rodada, setRodada] = useState(0);
  const [visto, setVisto] = useState(false);
  const raiz = useRef<HTMLElement>(null);
  const cena = cenas[ativo];

  // Começa a encenar só quando a seção aparece na tela.
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        setVisto(true);
        io.disconnect();
      }
    }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visto) return;
    // Com "reduzir movimento" a conversa fica inteira na tela (etapa 5), sem encenação.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ids = tempos.map((t, i) => window.setTimeout(() => setEtapa(i), t));
    return () => ids.forEach(clearTimeout);
  }, [ativo, rodada, visto]);

  return (
    <section ref={raiz} id="demonstracao" className={styles.sim} aria-labelledby="simulador">
      <header className={styles.simHead}>
        <p className={styles.eyebrow}>Depois de instalar o Criador PNG</p>
        <h2 id="simulador">Você conta a ideia. A arte sai assim.</h2>
        <p>Você instala uma vez: cola o prompt do Criador PNG no ChatGPT e pronto. Daí em diante é só pedir do seu jeito. Escolha o seu negócio e veja:</p>
      </header>

      <div className={styles.simNichos} role="tablist" aria-label="Escolha o seu negócio">
        {cenas.map((c, i) => (
          <button key={c.nicho} type="button" role="tab" aria-selected={i === ativo} aria-controls="simulador-conversa" onClick={() => setAtivo(i)}>
            {c.nicho}
          </button>
        ))}
      </div>

      <div className={styles.simPalco}>
        <div className={styles.simJanela} id="simulador-conversa" role="tabpanel" aria-live="polite">
          <div className={styles.simTopo} aria-hidden="true"><i /><i /><i /><span>ChatGPT · Criador PNG</span></div>
          <div className={styles.simCorpo}>
            <p className={styles.simSistema}><span aria-hidden="true">✓</span> Criador PNG instalado nesta conversa</p>
            {etapa >= 1 && (
              <div className={styles.simVoce} key={`p-${ativo}-${rodada}`}>
                {cena.anexo ? <span className={styles.simAnexo}>Foto anexada: {cena.anexo}</span> : null}
                <p>{cena.pedido}</p>
              </div>
            )}
            {(etapa === 2 || etapa === 4) && (
              <p className={styles.simDigitando} aria-label="Digitando"><i /><i /><i /></p>
            )}
            {etapa >= 3 && <p className={styles.simIa} key={`r-${ativo}-${rodada}`}>{cena.resposta}</p>}
            {etapa >= 5 && (
              <figure className={styles.simArte} key={`a-${ativo}-${rodada}`}>
                <Image src={`/criador-png/estilos/${cena.arte}.webp`} alt={cena.alt} width={720} height={900} sizes="(max-width: 640px) 70vw, 300px" />
                <figcaption>Pronto. Quer ajustar alguma coisa?</figcaption>
              </figure>
            )}
          </div>
          <div className={styles.simCampo} aria-hidden="true"><span>Descreva a arte que você quer…</span><b>↑</b></div>
        </div>

        <ol className={styles.simPassos}>
          <li data-on=""><b>1</b><span><strong>Instala uma vez</strong>Cola o prompt do Criador PNG no ChatGPT. É só copiar e colar.</span></li>
          <li data-on={etapa >= 1 ? "" : undefined}><b>2</b><span><strong>Você pede do seu jeito</strong>Escreve o que quer divulgar, com preço e dias, como falaria com alguém.</span></li>
          <li data-on={etapa >= 3 ? "" : undefined}><b>3</b><span><strong>O guia dá a direção</strong>O prompt do Criador PNG organiza foto, título, preço e chamada.</span></li>
          <li data-on={etapa >= 5 ? "" : undefined}><b>4</b><span><strong>A arte sai pronta</strong>Você revisa com o checklist e posta.</span></li>
          <li className={styles.simAcoes}>
            <button type="button" className={styles.simReplay} onClick={() => setRodada((r) => r + 1)}>Ver de novo</button>
          </li>
        </ol>
      </div>
      <p className={styles.simNota}>Simulação ilustrativa. As artes são exemplos feitos para esta página.</p>
    </section>
  );
}
