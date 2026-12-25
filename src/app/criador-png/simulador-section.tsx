"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import styles from "./landing.module.css";

// Simulação ilustrativa de uso: o pedido é escrito do jeito que a pessoa fala
// e a arte aparece na conversa. As artes são exemplos feitos para esta página.
type Cena = { nicho: string; pedido: string; anexo?: string; resposta: string; arte: string; alt: string };

const cenas: Cena[] = [
  {
    nicho: "Delivery",
    pedido: "Quero divulgar o combo de dois burgers artesanais com maionese temperada. Tenho a foto da tábua.",
    anexo: "foto-combo.jpg",
    resposta: "Sua foto como protagonista, o nome do combo em letra grande e setas apontando o que tem de especial. Dá fome só de olhar.",
    arte: "53-delivery-duh-combo",
    alt: "Arte de combo com dois hambúrgueres artesanais e maionese temperada numa tábua",
  },
  {
    nicho: "Manicure",
    pedido: "Quero um post falando dos benefícios da esmaltação em gel, com a foto de uma cliente. Coloca meu nome e meu @ embaixo.",
    anexo: "unhas-cliente.jpg",
    resposta: "A foto das unhas como protagonista, \"Esmaltação\" em letra elegante, \"benefícios\" em destaque rosa e um convite para ler a legenda. Seu nome e @ no rodapé, discretos.",
    arte: "55-manicure-esmaltacao-gel",
    alt: "Arte sobre os benefícios da esmaltação em gel com foto de unhas rosa",
  },
  {
    nicho: "Estética",
    pedido: "Quero um post de harmonização orofacial perguntando quais procedimentos são indispensáveis pro verão. Coloca meu nome em cima.",
    resposta: "Foto de pele bem de perto como fundo, \"harmonização orofacial\" em letra fina e elegante, a pergunta em caixa alta ao lado e seu nome discreto no topo. Visual de clínica premium.",
    arte: "56-estetica-harmonizacao",
    alt: "Arte de harmonização orofacial com foto de rosto em close e título em letra fina",
  },
  {
    nicho: "Oficina e construção",
    pedido: "Fio flexível em promoção: 1,5 mm a 1,92, 2,5 mm a 2,92 e 4 mm a 3,92 o metro. Quero um post pro saldão.",
    resposta: "Os rolos coloridos de um lado e um cartão amarelo com cada bitola e o preço grande do outro. Embaixo, o WhatsApp para pedir.",
    arte: "54-construcao-fios",
    alt: "Arte de saldão de loja de material de construção com preços de fio elétrico por bitola",
  },
  {
    nicho: "Skincare e cosméticos",
    pedido: "Quero um post de skincare dizendo que a pele merece o melhor, com uma frase sobre pele mais jovem e radiante.",
    resposta: "Rosto iluminado de um lado, \"Merece\" bem grande em letra elegante do outro, a frase curta embaixo e um selo de \"cuidar de si\". Tons de café e creme para passar sofisticação.",
    arte: "57-skincare-pele",
    alt: "Arte de skincare com rosto iluminado e título Sua pele merece o melhor",
  },
  {
    nicho: "Moda",
    pedido: "Quero mostrar um look completo com o preço de cada peça.",
    resposta: "A modelo de corpo inteiro, o preço ao lado de cada peça e o valor do look todo em destaque.",
    arte: "34-moda-look-completo",
    alt: "Arte de look completo com preço de cada peça",
  },
  {
    nicho: "Salão",
    pedido: "Quero postar os combos da semana do salão, com o que vem em cada um e o preço.",
    resposta: "Um cartão por combo: nome, o que inclui e o preço em destaque. Embaixo, a chamada para agendar.",
    arte: "51-salao-combos",
    alt: "Arte de combos da semana de salão de beleza com preços",
  },
  {
    nicho: "Barbearia",
    pedido: "Terça e quinta já lotaram. Faz um post de agenda aberta pra encher segunda, quarta e sexta?",
    resposta: "Cadeira vazia na foto, ABERTA bem grande e os dias da semana mostrando o que já lotou. Isso faz o cliente correr.",
    arte: "48-barbearia-agenda",
    alt: "Arte de agenda aberta de barbearia com terça e quinta lotadas",
  },
  {
    nicho: "Confeitaria",
    pedido: "Fiz cookies hoje. Quero um post pra vender nos Stories, com cara de feito na hora.",
    resposta: "Fundo na cor do cookie, a pilha como destaque e \"feitos hoje\" em letra cursiva. Simples e com vontade de comer.",
    arte: "04-confeitaria-tom",
    alt: "Arte de cookies feitos hoje com fundo vermelho",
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
        <p className={styles.simSelo}><span aria-hidden="true">↓</span> Como funciona depois de instalar</p>
        <h2 id="simulador">Você pede. <mark>A arte sai pronta.</mark></h2>
        <p>Você instala o Criador PNG <mark>uma vez</mark> na sua IA. Depois, é só pedir do seu jeito: ele monta a arte <mark>com o processo de um designer</mark>.</p>
      </header>

      <p className={styles.simEscolha}><span aria-hidden="true">👆</span> Toque no seu nicho e veja a simulação pronta para o seu negócio</p>
      <div className={styles.simNichos} role="tablist" aria-label="Escolha o seu negócio">
        {cenas.map((c, i) => (
          <button key={c.nicho} type="button" role="tab" aria-selected={i === ativo} aria-controls="simulador-conversa" onClick={() => setAtivo(i)}>
            {c.nicho}
          </button>
        ))}
      </div>
      <p className={styles.simMais}><span className={styles.simArraste}>Arraste para ver mais nichos →</span> Funciona também para qualquer outro nicho.</p>

      <div className={styles.simPalco}>
        <div className={styles.simJanela} id="simulador-conversa" role="tabpanel" aria-live="polite">
          <div className={styles.simTopo} aria-hidden="true"><span className={styles.simMenu}><i /><i /></span><span className={styles.simTitulo}>ChatGPT <small>›</small></span><span className={styles.simProjeto}>Criador PNG</span></div>
          <div className={styles.simCorpo}>
            <p className={styles.simSistema}><span aria-hidden="true">✓</span> Conversa da sua empresa, só para artes</p>
            {etapa >= 1 && (
              <div className={styles.simVoce} key={`p-${ativo}-${rodada}`}>
                {cena.anexo ? <span className={styles.simAnexo}>Foto anexada: {cena.anexo}</span> : null}
                <p>{cena.pedido}</p>
              </div>
            )}
            {(etapa === 2 || etapa === 4) && (
              <p className={styles.simDigitando} aria-label="Digitando"><i /><i /><i /></p>
            )}
            {etapa >= 3 && (
              <div className={styles.simIaBloco} key={`r-${ativo}-${rodada}`}>
                <p className={styles.simIa}><strong className={styles.simPadrao}>Usando o padrão Criador PNG:</strong> <b>{cena.resposta}</b></p>
                <p className={styles.simSeta}><span aria-hidden="true">↑</span> Aqui está a diferença: a IA segue o passo a passo de um designer antes de criar.</p>
              </div>
            )}
            {etapa >= 5 && (
              <figure className={styles.simArte} key={`a-${ativo}-${rodada}`}>
                <Image src={`/criador-png/estilos/${cena.arte}.webp`} alt={cena.alt} width={720} height={900} sizes="(max-width: 640px) 70vw, 300px" />
                <figcaption>Pronto! Quer ajustar alguma coisa?<span className={styles.simAcoesIa} aria-hidden="true"><i>⧉</i><i>👍</i><i>↻</i><i>⤓</i></span></figcaption>
              </figure>
            )}
          </div>
          <div className={styles.simCampo} aria-hidden="true"><em>+</em><span>Pergunte alguma coisa</span><b>↑</b></div>
        </div>

        <ol className={styles.simPassos}>
          <li data-on=""><b>1</b><span><strong>Copie e cole</strong>Cole o nosso texto no ChatGPT ou na sua IA. Só uma vez.</span></li>
          <li data-on={etapa >= 1 ? "" : undefined}><b>2</b><span><strong>Peça a arte</strong>Escreva o que quer divulgar, do seu jeito.</span></li>
          <li data-on={etapa >= 5 ? "" : undefined}><b>3</b><span><strong>Baixe e poste</strong>Salve a imagem e poste no Instagram, nos Stories ou no WhatsApp. <em>Pronto, cliente vendo.</em></span></li>
          <li className={styles.simAcoes}>
            <button type="button" className={styles.simReplay} onClick={() => setRodada((r) => r + 1)}>Ver de novo</button>
          </li>
        </ol>
      </div>
      <p className={styles.simNota}>Simulação ilustrativa utilizando o Criador PNG. As artes são exemplos.</p>
    </section>
  );
}
