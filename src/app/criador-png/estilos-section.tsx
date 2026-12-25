"use client";

import Image from "next/image";
import { useState } from "react";
import styles from "./landing.module.css";

type Tag = "Preço" | "Agenda" | "Combo" | "Promoção";

type Estilo = { img: string; story?: boolean; tag?: Tag; nome: string; como: string; serve: string };

type Nicho = { nicho: string; dor: string; estilos: Estilo[] };

const nichos: Nicho[] = [
  {
    nicho: "Estética",
    dor: "Procedimento caro assusta. Pacote em sessões com o valor total mostra que cabe no bolso.",
    estilos: [
      { img: "17-estetica-peeling-day", tag: "Promoção", nome: "Dia do procedimento", como: "Close da pele, nome do procedimento + Day e uma frase em tarja.", serve: "Campanha com data e vagas limitadas." },
      { img: "41-estetica-pacote", tag: "Preço", nome: "Pacote em sessões", como: "Foto do atendimento e um cartão com o que inclui e o preço do pacote.", serve: "Vender pacote fechado em vez de sessão avulsa." },
      { img: "08-estetica-autoridade", nome: "Autoridade", como: "Você atendendo, título grande atrás da cena.", serve: "Explicar um procedimento e passar confiança." },
      { img: "09-estetica-lista", nome: "Lista com número", como: "Seu retrato, número grande dourado e frase em duas linhas.", serve: "Capa de carrossel com dicas." },
      { img: "18-estetica-maos-verde", nome: "Verde e creme", como: "Duas cores fixas, serifa clássica e a foto como protagonista.", serve: "Clínica com visual sofisticado." },
    ],
  },
  {
    nicho: "Oficina e motos",
    dor: "Cliente só aparece quando quebra? Preço de revisão no feed faz ele vir antes.",
    estilos: [
      { img: "31-oficina-troca-oleo", tag: "Preço", nome: "Troca de óleo", como: "Produto recortado, quadriculado de corrida e preço em tarja vermelha.", serve: "Serviço rápido com preço fechado." },
      { img: "32-oficina-revisao", tag: "Preço", nome: "Revisão completa", como: "Foto do mecânico, o que inclui e o preço com parcelamento.", serve: "Pacote de revisão e férias." },
      { img: "19-oficina-corrente", nome: "Peça em destaque", como: "Peça recortada, nome gigante atrás e quadriculado de corrida.", serve: "Troca de peças e lembretes." },
    ],
  },
  {
    nicho: "Manicure",
    dor: "Cliente pergunta preço no direct e some? Tabela no feed responde antes e já leva para o agendamento.",
    estilos: [
      { img: "43-manicure-tabela-retrato", tag: "Preço", nome: "Tabela com a sua foto", como: "Você na foto, ao lado de um cartão com cada serviço e o preço em destaque.", serve: "Fixar no perfil e mandar quando perguntarem valor." },
      { img: "36-manicure-agenda", tag: "Agenda", nome: "Agenda aberta", como: "Mãos prontas, título delicado e os dias da semana com o que já lotou.", serve: "Encher os horários vagos da semana." },
      { img: "37-manicure-tabela", tag: "Preço", nome: "Tabela rosa", como: "Fundo rosa, serviços em lista e o valor em negrito do lado.", serve: "Tabela simples para stories e destaques." },
      { img: "02-unhas-rosa", tag: "Agenda", nome: "Rosa elegante", como: "Fundo rosa claro, letra fina e um detalhe em cursiva.", serve: "Abrir agenda do mês." },
      { img: "01-unhas-editorial", nome: "Editorial vermelho", como: "Foto de perto das unhas, título grande com letra de revista.", serve: "Divulgar um serviço novo ou a cor da estação." },
      { img: "25-unhas-pelucia", nome: "Pelúcia e rosa antigo", como: "Mãos sobre pelúcia branca, degradê rosa e título fino embaixo.", serve: "Mostrar trabalhos prontos." },
    ],
  },
  {
    nicho: "Barbearia",
    dor: "Cadeira vazia no meio da semana? Agenda aberta e tabela no feed trazem o cliente de volta.",
    estilos: [
      { img: "27-barbearia-agenda", tag: "Agenda", nome: "Agenda aberta", como: "Cadeira vazia, título enorme e os dias da semana com o que lotou.", serve: "Encher os horários vagos." },
      { img: "45-barbearia-tabela", tag: "Preço", nome: "Tabela de cortes", como: "Foto do corte, tons de café e a tabela com cada serviço e o preço alinhado.", serve: "Fixar no perfil e mandar quando perguntarem valor." },
    ],
  },
  {
    nicho: "Confeitaria",
    dor: "Encomenda chega em cima da hora? Post de encomendas com preço e prazo organiza a sua semana.",
    estilos: [
      { img: "46-confeitaria-encomendas", tag: "Preço", nome: "Encomendas abertas", como: "Bolo e fundo na mesma cor, palavra gigante atrás e os tamanhos com preço.", serve: "Organizar pedidos e responder valor de uma vez." },
      { img: "04-confeitaria-tom", nome: "Tom sobre tom", como: "Fundo e produto na mesma cor, palavra gigante atrás do doce.", serve: "Valorizar um produto e passar ideia de qualidade." },
      { img: "03-confeitaria-pop", tag: "Promoção", nome: "Pop colorido", como: "Cores fortes, formas geométricas e o doce grande no centro.", serve: "Promoção, lançamento de sabor e cardápio da semana." },
    ],
  },
  {
    nicho: "Salão de beleza",
    dor: "Semana fraca no salão? Combo com preço fechado faz a cliente decidir mais rápido.",
    estilos: [
      { img: "24-salao-combos", tag: "Combo", nome: "Combos da semana", como: "Dois cartões com o nome do combo, o que inclui e o preço em destaque.", serve: "O post mais usado: pacotes e combos com preço." },
      { img: "06-salao-pacotes", tag: "Preço", nome: "Pacotes dourados", como: "Foto em cima e os pacotes com preço em cartões embaixo.", serve: "Mostrar preço de pacotes e chamar para agendar." },
      { img: "05-salao-pergunta", nome: "Pergunta que prende", como: "Foto do cabelo, uma pergunta curta e letra branca por cima.", serve: "Post de conteúdo que faz a cliente se identificar." },
    ],
  },
  {
    nicho: "Delivery",
    dor: "Dia parado no delivery? Combo com preço grande e botão de pedir dá fome na hora.",
    estilos: [
      { img: "28-delivery-pizza", tag: "Combo", nome: "Combo pizza", como: "Pizza de cima, preço num selo amarelo e botão de pedir.", serve: "Pizzaria e combo do fim de semana." },
      { img: "30-delivery-burger", tag: "Combo", nome: "Combo burger", como: "Fundo escuro, lanche suculento e preço em tarja laranja.", serve: "Hamburgueria e promoção do dia." },
      { img: "29-delivery-marmita", tag: "Preço", nome: "Cardápio da semana", como: "Marmita em cima, prato de cada dia embaixo e o preço fixo.", serve: "Marmitaria e almoço por encomenda." },
      { img: "13-delivery-acai", tag: "Promoção", nome: "Promoção que dá fome", como: "Foto do produto bem de perto, nome gigante e botão de pedir.", serve: "Açaí, sorvete e promoção relâmpago." },
      { img: "/criador-png/01-aniversario-duh.webp", story: true, nome: "Story de lanchonete", como: "Story vertical com o combo em destaque e cores fortes.", serve: "Combos e cardápio nos Stories." },
    ],
  },
  {
    nicho: "Moda",
    dor: "Seguidora curte o look e não pergunta? Preço na peça tira a dúvida e manda direto para o WhatsApp.",
    estilos: [
      { img: "34-moda-look-completo", tag: "Preço", nome: "Look completo", como: "Modelo com o preço de cada peça e o valor do look todo em destaque.", serve: "Vender o conjunto, não só uma peça." },
      { img: "33-moda-novidades", tag: "Preço", nome: "Chegou novidade", como: "Peças em flat lay com etiqueta de preço do lado de cada uma.", serve: "Reposição e peças novas da semana." },
      { img: "15-moda-promocao", tag: "Promoção", nome: "Liquidação", como: "Peças dobradas no centro, fundo de cor forte e desconto bem grande.", serve: "Promoção de fim de semana e queima de estoque." },
      { img: "14-moda-colecao", nome: "Nova coleção", como: "Modelo de corpo inteiro, fundo liso e título com letra de revista.", serve: "Lançar coleção e mostrar looks." },
    ],
  },
  {
    nicho: "Trancista",
    dor: "Trança toma o dia inteiro: cada horário vago é dinheiro perdido. Agenda aberta e tabela fecham a semana.",
    estilos: [
      { img: "42-trancista-agenda", tag: "Agenda", nome: "Agenda aberta premium", como: "Seu retrato, preto e prata, e o ABERTA enorme embaixo.", serve: "Abrir agenda com cara de estúdio caro." },
      { img: "44-trancista-tabela", tag: "Preço", nome: "Tabela preto e dourado", como: "Foto das tranças prontas e a lista de estilos com preço.", serve: "Responder valor sem precisar digitar toda vez." },
    ],
  },
  {
    nicho: "Estética automotiva",
    dor: "Resultado que não aparece não vende. Antes e depois mostra o brilho sem precisar explicar.",
    estilos: [
      { img: "22-automotiva-brilho", nome: "Antes e depois do brilho", como: "Metade fosca, metade espelhada: o resultado aparece na foto.", serve: "Lava-jato, polimento e vitrificação." },
    ],
  },
  {
    nicho: "Maquiagem e cosméticos",
    dor: "Produto parado na prateleira? Kit com preço fechado vira presente fácil de comprar.",
    estilos: [
      { img: "40-maquiagem-kit", tag: "Combo", nome: "Kit presente", como: "Produtos juntos, preço em selo e o que vem no kit escrito embaixo.", serve: "Datas comemorativas e ticket maior." },
      { img: "07-maquiagem-gloss", nome: "Produto na palavra", como: "Uma cor só, palavra enorme e o produto passando por cima das letras.", serve: "Lançamento de produto e vitrine da loja." },
    ],
  },
  {
    nicho: "Suplementos",
    dor: "Cliente compara preço com a internet? Combo com frete grátis na cidade ganha na hora.",
    estilos: [
      { img: "35-suplementos-combo", tag: "Combo", nome: "Combo com frete", como: "Produtos juntos, preço em tarja e frete grátis embaixo.", serve: "Vender mais de um item por pedido." },
      { img: "23-suplementos-whey", nome: "Produto explosivo", como: "Pote no centro, palavra gigante atrás e pó voando.", serve: "Chegada de estoque." },
    ],
  },
  {
    nicho: "Academia",
    dor: "Aluno novo quer saber quanto custa antes de visitar. Mostre o plano e a aula experimental.",
    estilos: [
      { img: "16-academia-treino", nome: "Treino impactante", como: "Foto de treino com luz forte, palavra enorme atrás e uma cor de destaque.", serve: "Personal trainer, aulas e desafios." },
      { img: "/criador-png/03-natacao-gracy.webp", story: true, tag: "Agenda", nome: "Horários de aula", como: "Story com a foto da aula e os horários organizados em blocos.", serve: "Grade de horários e matrícula." },
    ],
  },
  {
    nicho: "Ferramentas",
    dor: "Loja cheia de produto e ninguém sabe? Um item por post, com benefício claro, vende mais.",
    estilos: [
      { img: "20-ferramentas-furadeira", nome: "Papel rasgado", como: "Ferramenta grande, papel rasgado na diagonal e um benefício só.", serve: "Loja de ferramentas e material de construção." },
    ],
  },
  {
    nicho: "Ótica",
    dor: "Pouca gente entra na ótica só para olhar. Conteúdo útil faz lembrarem de você na hora de trocar.",
    estilos: [
      { img: "10-otica-pergunta", nome: "Pergunta e produto", como: "Óculos recortado, grande, e a pergunta com a palavra-chave em destaque.", serve: "Produto físico: ótica, joias, relógios, calçados." },
      { img: "11-otica-dica", nome: "Dica prática", como: "Mãos fazendo a dica e uma instrução curta embaixo do título.", serve: "Post que as pessoas salvam." },
      { img: "12-otica-curiosidade", nome: "Curiosidade com contato", como: "Título de curiosidade e rodapé com endereço e WhatsApp.", serve: "Comércio de bairro que vende pelo WhatsApp." },
    ],
  },
  {
    nicho: "Datas e eventos",
    dor: "Data comemorativa é a chance de aparecer sem parecer propaganda.",
    estilos: [
      { img: "/criador-png/04-dia-da-consciencia-negra.webp", nome: "Data comemorativa", como: "Retrato forte e o nome da data em destaque.", serve: "Datas do calendário que o seu público comemora." },
      { img: "/criador-png/05-caminhada-conscientizacao.webp", story: true, nome: "Convite para evento", como: "Story com foto do evento, data, horário e local bem visíveis.", serve: "Eventos, encontros e inaugurações." },
    ],
  },
];

export function EstilosSection() {
  const [ativo, setAtivo] = useState(0);
  const atual = nichos[ativo];

  return (
    <section className={styles.estilos} aria-labelledby="estilos-nicho">
      <h2 id="estilos-nicho" data-motion="reveal">Escolha o estilo do seu nicho</h2>
      <p className={styles.estilosIntro}>Cada nicho tem um jeito de postar que funciona. Escolha o seu, veja um exemplo de cada estilo e peça a sua arte assim.</p>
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
      <p className={styles.estilosDor} aria-live="polite">{atual.dor}</p>
      <div id="estilos-painel" role="tabpanel" aria-labelledby={`tab-${ativo}`} className={styles.estilosGrid}>
        {atual.estilos.map(e => (
          <article key={e.nome} className={styles.estiloCard}>
            <div className={styles.estiloAmostra} data-story={e.story ? "" : undefined}>
              {e.tag ? <span className={styles.estiloTag} data-tag={e.tag}>{e.tag}</span> : null}
              <Image src={e.img.startsWith("/") ? e.img : `/criador-png/estilos/${e.img}.webp`} alt={`Arte de exemplo do estilo ${e.nome}, nicho ${atual.nicho}`} width={e.story ? 506 : 720} height={900} sizes="(max-width: 640px) 92vw, 320px" />
            </div>
            <div className={styles.estiloInfo}>
              <h3>{e.nome}</h3>
              <p>{e.como}</p>
              <p className={styles.estiloServe}><b>Use para:</b> {e.serve}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
