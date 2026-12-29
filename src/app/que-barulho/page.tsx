import type { Metadata } from "next";
import { Anton, Montserrat } from "next/font/google";
import Image from "next/image";
import styles from "./landing.module.css";
import { LandingMotion } from "../criador-png/landing-motion";
import { Simulador } from "./simulador";
import { StickyCta } from "./sticky-cta";

const text = Montserrat({ subsets: ["latin"], variable: "--font-text", display: "swap" });
const poster = Anton({ subsets: ["latin"], weight: "400", variable: "--font-poster", display: "swap" });

export const metadata: Metadata = {
  title: { absolute: "Que Barulho É Esse? | Chama a Biela" },
  description: "Guia com 18 barulhos comuns de carro e moto: o que pode ser, se é urgente e o que dizer na oficina. Com ficha da oficina e perguntas para fazer antes de pagar.",
  // Fora do Google até o lançamento.
  robots: { index: false, follow: false },
  alternates: { canonical: "/que-barulho" },
  openGraph: { title: "Que Barulho É Esse? | Chama a Biela", images: ["/que-barulho/biela-marca.webp"] },
};

const button = "inline-flex min-h-12 items-center justify-center rounded-full bg-[#e20101] px-7 py-3 font-extrabold text-white hover:bg-[#c00000] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#161616]";

export default async function QueBarulhoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Checkout ainda não criado na Cakto: sem a variável, os botões levam à oferta.
  const base = process.env.QUE_BARULHO_CHECKOUT_URL?.trim();
  let checkout = "#oferta";
  if (base) {
    const url = new URL(base);
    const params = await searchParams;
    for (const [key, values] of Object.entries(params)) {
      if (!/^(utm_[a-z0-9_]+|fbclid|gclid)$/i.test(key) || values === undefined) continue;
      for (const value of typeof values === "string" ? [values] : values) url.searchParams.append(key, value);
    }
    checkout = url.href;
  }

  return (
    <LandingMotion className={`${styles.landing} ${text.variable} ${poster.variable}`}>
      <div className={styles.topBar} role="region" aria-label="Destaques da oferta">
        <div className={styles.topTrack}>
          {[0, 1].map((k) => (
            <p key={k} aria-hidden={k === 1}>
              {["18 barulhos de carro e moto", "Verde, amarelo ou vermelho", "Ficha pronta para a oficina", "Acesso imediato por e-mail", "7 dias para pedir reembolso", "Feito para quem não entende de mecânica"].map((t) => <span key={t}>{t}</span>)}
            </p>
          ))}
        </div>
      </div>
      <header className={styles.header}>
        <span className={styles.logo}><Image src="/que-barulho/biela-logo.webp" alt="Chama a Biela" width={1040} height={545} sizes="96px" preload /></span>
        <a href="#oferta">Ver oferta</a>
      </header>
      <main>
        <section className={styles.hero} data-motion-hero>
          <p className={styles.bielaFala} data-motion="hero-fade">
            <Image src="/que-barulho/biela-avatar.webp" alt="" width={400} height={400} sizes="56px" />
            <span><b>Oi, eu sou a Biela.</b> Me conta o barulho que eu te ajudo a saber se dá para esperar.</span>
          </p>
          <h1>
            <span className={styles.line} data-motion="hero-line">Seu carro ou sua moto começou a fazer barulho?</span>{" "}
            <span className={`${styles.line} ${styles.accent}`} data-motion="hero-line">Saiba se é grave antes de chegar à oficina.</span>
          </h1>
          <p data-motion="hero-fade">Um guia direto para quem não entende de mecânica. Você vê <mark>quando o barulho aparece</mark>, descobre <mark>se pode esperar ou se tem que parar</mark> e leva a frase pronta para explicar ao mecânico.</p>
          <div className={styles.heroCtas} data-motion="hero-fade">
            <a className={button} href="#oferta">Quero o guia · R$ 19,90</a>
            <a className={styles.linkCta} href="#teste">Testar com o meu barulho</a>
          </div>
          <ul className={styles.trust} data-motion="hero-fade">
            <li>Lê no celular, sem zoom</li>
            <li>Acesso imediato por e-mail</li>
            <li>7 dias para pedir reembolso</li>
          </ul>
          <div className={styles.ticker} aria-label="Barulhos do guia">
            <div className={styles.tickerTrack}>
              {[0, 1].map((k) => (
                <p key={k} aria-hidden={k === 1}>
                  {["Chiado no freio", "Metal raspando", "Estalo ao virar", "Toc na lombada", "Carro balançando", "Gemido no volante", "Ronco nas rodas", "Tic-tic no pneu", "Grito ao ligar", "Tec-tec no motor", "Batida no motor", "Escapamento roncando", "Corrente da moto batendo", "Freio da moto raspando"].map((n) => <span key={n}>{n}</span>)}
                </p>
              ))}
            </div>
          </div>
          <figure className={styles.heroEntrega} data-motion="hero-cover">
            <div className={styles.heroPaginas}>
              <Image src="/que-barulho/guia-pare.webp" alt="Página do guia: quando parar o carro agora" width={540} height={675} sizes="(min-width: 900px) 250px, 30vw" />
              <Image src="/que-barulho/guia-capa.webp" alt="Capa do guia Que Barulho É Esse?" width={540} height={675} sizes="(min-width: 900px) 300px, 38vw" preload />
              <Image src="/que-barulho/guia-barulho.webp" alt="Página do guia sobre chiado fino ao frear" width={540} height={675} sizes="(min-width: 900px) 250px, 30vw" />
            </div>
            <figcaption>
              <span>12 barulhos de carro e 6 de moto</span>
              <span>Ficha da oficina</span>
              <span>Bônus: mensagens de WhatsApp</span>
              <span>8 perguntas antes de pagar</span>
            </figcaption>
          </figure>
        </section>

        <section className={styles.dor} aria-labelledby="dor">
          <p className={styles.eyebrow}>Na oficina</p>
          <h2 id="dor" data-motion="reveal">Quem não sabe explicar o barulho fica na mão.</h2>
          <div className={styles.dorGrid}>
            <figure className={styles.dorSem}>
              <span className={styles.dorSelo}>✕ Sem o guia</span>
              <p className={styles.balaoVoce}>Moço, tá fazendo um barulho estranho… sei lá, acho que embaixo.</p>
              <p className={styles.balaoMec}>Deixa o carro aí que a gente vê. Pode ser muita coisa.</p>
              <figcaption>Você deixa o carro sem saber o que está acontecendo, nem quanto vai custar.</figcaption>
            </figure>
            <figure className={styles.dorCom}>
              <span className={styles.dorSelo}>✓ Com o guia</span>
              <p className={styles.balaoVoce}>Chia quando eu freio, na roda da frente do lado direito, desde segunda. Pode medir a pastilha e me mostrar?</p>
              <p className={styles.balaoMec}>Pode deixar, vou levantar o carro e te mostro.</p>
              <figcaption>Você explica em uma frase, pede para ver a peça e acompanha o orçamento.</figcaption>
            </figure>
          </div>
          <p className={styles.dorNota}>Conversa de exemplo.</p>
        </section>

        <section className={styles.dados} aria-labelledby="dados">
          <h2 id="dados" data-motion="reveal">Isso acontece com muita gente</h2>
          <ul>
            <li data-motion="why-card"><b>11 anos e 5 meses</b><p>é a idade média dos carros no Brasil. Com o tempo, peças como pastilha, bucha e correia gastam, e o barulho costuma ser o primeiro sinal.</p><small>Sindipeças, Relatório da Frota Circulante 2026</small></li>
            <li data-motion="why-card"><b>Orçamento por escrito</b><p>antes do serviço é seu direito, com peças, mão de obra e prazo. O guia mostra como pedir sem constrangimento.</p><small>Código de Defesa do Consumidor, art. 40</small></li>
            <li data-motion="why-card"><b>90 dias</b><p>é o prazo para reclamar de defeito em serviço feito no carro. A mensagem pronta do guia ajuda nessa hora.</p><small>Código de Defesa do Consumidor, art. 26</small></li>
          </ul>
        </section>

        <Simulador />

        <section className={styles.dentro} aria-labelledby="dentro">
          <p className={styles.eyebrow}>Por dentro do guia</p>
          <h2 id="dentro" data-motion="reveal">Tudo em cores, para entender de cara.</h2>
          <ul className={styles.dentroGrid}>
            {[
              ["guia-pare", "Quando parar o carro agora", "Os 7 sinais em que não dá para seguir viagem, logo na primeira página."],
              ["guia-mapa", "Mapa do carro", "De onde vem cada barulho: rodas, freios, suspensão, motor e escapamento."],
              ["guia-barulho", "Uma página por barulho", "Como reconhecer, o que pode ser, a cor de urgência, o que olhar com o veículo parado e o que não fazer. No carro e na moto."],
              ["guia-perguntas", "8 perguntas antes de pagar", "O que perguntar ao mecânico antes de autorizar, com os seus direitos pelo Código de Defesa do Consumidor."],
            ].map(([img, t, d]) => (
              <li key={t} data-motion="why-card">
                <Image src={`/que-barulho/${img}.webp`} alt="" width={540} height={675} sizes="(min-width: 900px) 260px, 45vw" />
                <h3>{t}</h3>
                <p>{d}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.biela} aria-labelledby="biela">
          <Image src="/que-barulho/biela-corpo.webp" alt="Biela, a mascote do Chama a Biela, apontando" width={622} height={941} sizes="(min-width: 900px) 300px, 60vw" />
          <div>
            <p className={styles.eyebrow}>Quem explica</p>
            <h2 id="biela" data-motion="reveal">Prazer, Biela.</h2>
            <p>Sou a mecânica de bolso do Chama a Biela. Explico barulho de carro e de moto sem palavra difícil, digo quando dá para esperar e quando é para parar, e te ajudo a chegar na oficina sabendo o que pedir.</p>
            <p className={styles.bielaNota}>Eu oriento. Quem confirma o defeito é o mecânico, com o veículo na frente dele.</p>
          </div>
        </section>

        <section className={styles.steps} aria-labelledby="passos">
          <h2 id="passos">Como funciona a compra</h2>
          <ol>
            <li><b>1</b><p>Pague no Pix ou no cartão</p></li>
            <li><b>2</b><p>Receba o link no e-mail</p></li>
            <li><b>3</b><p>Abra o guia no celular</p></li>
          </ol>
        </section>

        <section id="oferta" className={styles.offer} aria-labelledby="recebe">
          <header className={styles.offerHead}>
            <p className={styles.eyebrow}>Acesso imediato</p>
            <h2 id="recebe">Saiba o que fazer quando o carro ou a moto fizer barulho</h2>
            <p>Tudo o que você recebe, por um pagamento único.</p>
          </header>
          <div className={styles.receipt}>
            <ol className={styles.deliverables}>
              {[
                ["guia-capa", "Guia Que Barulho É Esse?", "30 páginas para ler no celular. 12 barulhos de carro e 6 de moto, cada um com o que pode ser, a cor de urgência e a frase para a oficina."],
                ["guia-pare", "Quando parar o carro agora", "Os sinais que pedem parada imediata e como parar com segurança."],
                ["ficha", "Ficha da oficina", "Uma folha para marcar quando, onde e que som. O mecânico entende só de ler. Imprima ou mostre no celular."],
                ["guia-whatsapp", "Bônus: 5 mensagens de WhatsApp", "Para marcar a avaliação, pedir orçamento por escrito, ver a peça trocada e acionar a garantia."],
                ["guia-perguntas", "8 perguntas antes de autorizar", "O que perguntar para não pagar por serviço que não precisava."],
              ].map(([img, title, description]) => (
                <li key={title} data-motion="offer-item">
                  <Image className={styles.thumb} src={`/que-barulho/${img}.webp`} alt="" width={540} height={675} sizes="72px" />
                  <div><h3>{title}</h3><p>{description}</p></div>
                  <span className={styles.included}>Incluso</span>
                </li>
              ))}
            </ol>
            <dl className={styles.subtotal}>
              <div><dt>Que Barulho É Esse?</dt><dd>R$ 19,90</dd></div>
              <div><dt>Taxa de serviço da Cakto</dt><dd>R$ 0,99</dd></div>
            </dl>
            <div className={styles.total} data-motion="offer-price">
              <div className={styles.totalRow}>
                <span className={styles.totalLabel}>Total<small>Pagamento único</small></span>
                <p className={styles.price}><small>R$</small>20,89</p>
              </div>
              <a className={`${button} ${styles.buy}`} href={checkout}>Quero o guia →</a>
              <ul className={styles.buyPag}><li>Pix</li><li>Cartão</li><li>🔒 Compra segura</li></ul>
              <div className={styles.seal}>
                <span className={styles.sealBadge} aria-hidden="true"><b>7</b>dias</span>
                <p><strong>Garantia de 7 dias</strong>Se não for para você, peça o reembolso em até 7 dias após a compra.</p>
              </div>
              <p className={styles.totalNote}>No checkout, você pode adicionar o Calendário de Revisão do Carro e da Moto por R$ 9,90. É opcional.</p>
              <p className={styles.totalNote}>O link para os materiais é enviado por e-mail após a compra. O pagamento é feito no checkout da Cakto.</p>
            </div>
          </div>
        </section>

        <section className={styles.faq} aria-labelledby="duvidas">
          <h2 id="duvidas">Dúvidas frequentes</h2>
          {[
            ["O guia diz qual é o defeito do meu carro ou da minha moto?", "Não. Ele orienta: mostra o que o barulho pode ser, se é urgente e como explicar na oficina. Quem confirma o defeito é o mecânico, com o veículo na frente dele."],
            ["Preciso entender de mecânica?", "Não. O guia foi escrito para quem nunca abriu o capô. Cada barulho é descrito com palavras do dia a dia."],
            ["Serve para o meu carro ou a minha moto?", "Os barulhos são comuns em carros de passeio e em motos de rua, principalmente as com mais tempo de uso. Algumas dicas mudam conforme o modelo, e o guia avisa quando isso acontece. Os prazos de revisão do seu manual sempre valem mais que os do guia."],
            ["Tem os sons dos barulhos?", "O guia descreve cada som com palavras e exemplos para você comparar. Para o mecânico, a dica é gravar 10 segundos do barulho com o celular e mostrar na oficina."],
            ["Em que formato vem?", "O guia e a ficha vêm em PDF, feitos para ler no celular. As mensagens de WhatsApp vêm em um arquivo fácil de copiar."],
            ["Como recebo?", "Depois do pagamento, você recebe por e-mail o link para a pasta com os materiais."],
            ["O que é o Calendário de Revisão?", "É um adicional opcional que aparece no checkout por R$ 9,90: uma tabela para o carro e outra para a moto, com as peças principais e quando revisar cada uma, mais um checklist para anotar os serviços."],
            ["Quanto custa?", "R$ 20,89 em pagamento único: R$ 19,90 do guia mais R$ 0,99 de taxa de serviço da Cakto."],
            ["E se eu me arrepender?", "Você tem 7 dias após a compra para pedir reembolso, como garante o Código de Defesa do Consumidor para compras on-line."],
          ].map(([q, a]) => (
            <details key={q}><summary>{q}</summary><p>{a}</p></details>
          ))}
        </section>
      </main>
      <footer className={styles.footer}><Image src="/que-barulho/biela-logo.webp" alt="Chama a Biela" width={1040} height={545} sizes="88px" className={styles.footerLogo} />Que Barulho É Esse? · Este guia orienta e não substitui a avaliação de um mecânico.</footer>
      <StickyCta href={checkout} />
    </LandingMotion>
  );
}
