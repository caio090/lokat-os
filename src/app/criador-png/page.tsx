import type { Metadata } from "next";
import { Anton, Montserrat } from "next/font/google";
import Image from "next/image";
import styles from "./landing.module.css";
import { LandingMotion } from "./landing-motion";
import { StickyCta } from "./sticky-cta";
import { ConversasSection } from "./conversas-section";
import { DepoimentosSection } from "./depoimentos-section";
import { SimuladorSection } from "./simulador-section";
import { FluxoSection } from "./fluxo-section";
import { depoimentos, depoimentosDeTeste } from "./depoimentos";

// Títulos em serifa editorial; texto em Space Grotesk. Carregadas só nesta landing.
const display = Montserrat({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-display", display: "swap" });
const text = Montserrat({ subsets: ["latin"], variable: "--font-text", display: "swap" });
// Fonte condensada só para a peça demonstrativa (linguagem de arte de cardápio).
const poster = Anton({ subsets: ["latin"], weight: "400", variable: "--font-poster", display: "swap" });

const salesHost = process.env.CRIADOR_PNG_HOST?.trim().toLowerCase();

export const metadata: Metadata = {
  ...(salesHost && { metadataBase: new URL(`https://${salesHost}`) }),
  title: { absolute: "Criador PNG | O CRIADOR" },
  description: "Guia ilustrado, instalador para ChatGPT, Gemini e outras IAs e checklist para criar artes bonitas e profissionais para o seu negócio, quantas quiser, sem designer.",
  alternates: { canonical: salesHost ? "/" : "/criador-png" },
  icons: { icon: "/criador-png/marca.png" },
  keywords: ["Criador PNG", "direção de arte", "artes de divulgação"],
  openGraph: { siteName: "O CRIADOR", title: "Criador PNG", images: ["/criador-png/capa.png"] },
  twitter: { card: "summary_large_image", title: "Criador PNG", images: ["/criador-png/capa.png"] },
};

const button = "inline-flex min-h-12 items-center justify-center rounded-full bg-red-700 px-7 py-3 font-bold text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-700";

// Peças de clientes exibidas como referência visual. Preços e datas impressos
// nelas pertencem às próprias peças, nunca à oferta do Criador PNG.
export default async function CriadorPngPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const checkout = new URL("https://pay.cakto.com.br/qxyu3q2_1278315");
  const params = await searchParams;
  const modoTesteDepoimentos = params.teste === "depoimentos";
  for (const [key, values] of Object.entries(params)) {
    if (!/^(utm_[a-z0-9_]+|fbclid|gclid)$/i.test(key) || values === undefined) continue;
    for (const value of typeof values === "string" ? [values] : values) {
      checkout.searchParams.append(key, value);
    }
  }

  return (
    <>
    <link rel="preconnect" href="https://pay.cakto.com.br" />
    <link rel="dns-prefetch" href="https://cdn-checkout.cakto.com.br" />
    <LandingMotion className={`${styles.landing} ${display.variable} ${text.variable} ${poster.variable}`}>
      <div className={styles.topBar} role="region" aria-label="Destaques da oferta">
        <div className={styles.topTrack}>
          {[0, 1].map((k) => (
            <p key={k} aria-hidden={k === 1}>
              {["Artes ilimitadas por R$ 20,89", "Prompts para tabela de preço, agenda aberta e combos", "Acesso imediato por e-mail", "Funciona no celular", "7 dias para pedir reembolso", "Serve para qualquer nicho"].map((t) => <span key={t}>{t}</span>)}
            </p>
          ))}
        </div>
      </div>
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <span className="hidden text-sm font-black tracking-widest min-[400px]:inline">O CRIADOR</span>
          <div className="relative h-11 w-32 overflow-hidden rounded-lg">
            <Image src="/criador-png/marca.png" alt="Criador PNG" fill sizes="128px" className="object-cover" />
          </div>
        </div>
        <a href="#oferta" className="inline-flex min-h-11 items-center whitespace-nowrap font-semibold text-red-700 underline underline-offset-4">Ver oferta</a>
      </header>
      <main>
        <section className={styles.hero} data-motion-hero>
            <h1>
              <span className={styles.line} data-motion="hero-line">Pare de perder cliente com arte amadora.</span>{" "}
              <span className={`${styles.line} ${styles.accent}`} data-motion="hero-line">Faça arte de designer com IA.<span className={styles.mark} data-motion="hero-mark" aria-hidden="true" /></span>
            </h1>
            <p className="my-5 text-lg" data-motion="hero-fade">O Criador PNG é um passo a passo com <mark>textos prontos</mark>. Você cola no ChatGPT ou na IA que já usa, diz o que quer divulgar e a arte sai com <mark>foto, título, preço e chamada no lugar certo</mark>.</p>
            <div className="flex flex-wrap items-center justify-center gap-5" data-motion="hero-fade">
              <a className={button} href="#oferta">Quero o Criador PNG · R$ 19,90</a>
              <a className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href="#demonstracao">Ver demonstração</a>
            </div>
            <div className={styles.ias} data-motion="hero-fade" aria-label="Compatível com as IAs mais usadas">
              <p>Funciona nas IAs que você já usa</p>
              <ul>
                {["ChatGPT", "Gemini", "Claude", "Grok", "Copilot", "Meta AI"].map((ia) => <li key={ia}><span aria-hidden="true">✓</span>{ia}</li>)}
              </ul>
            </div>
            <ul className={styles.trust} data-motion="hero-fade">
              <li>Funciona no iPhone, Android e computador</li>
              <li>Acesso imediato por e-mail</li>
              <li>7 dias para pedir reembolso</li>
            </ul>
          <div className={styles.nicheTicker} aria-label="Serve para qualquer nicho">
            <div className={styles.nicheTrack}>
              {[0, 1].map((k) => (
                <p key={k} aria-hidden={k === 1}>
                  {["Estética", "Oficina", "Manicure", "Barbearia", "Confeitaria", "Delivery", "Salão de beleza", "Academia", "Moda", "Suplementos", "Trancista", "Lava-jato"].map((n) => <span key={n}>{n}</span>)}
                </p>
              ))}
            </div>
          </div>
          <figure className={styles.heroEntrega} data-motion="hero-cover">
            <p className={styles.heroEntregaTag}>O que você recebe</p>
            <div className={styles.heroEntregaPaginas}>
              <Image src="/criador-png/entregaveis/textos-pedidos.webp" alt="Página dos pedidos prontos do Criador PNG" width={540} height={675} sizes="(min-width: 900px) 250px, 30vw" />
              <Image src="/criador-png/entregaveis/guia-capa.webp" alt="Capa do guia ilustrado do Criador PNG" width={540} height={675} sizes="(min-width: 900px) 300px, 38vw" preload />
              <Image src="/criador-png/entregaveis/guia-passo1.webp" alt="Página do guia mostrando no celular onde tocar para instalar" width={540} height={675} sizes="(min-width: 900px) 250px, 30vw" />
            </div>
            <figcaption>
              <span>Guia ilustrado em 5 passos</span>
              <span>Instalador + pedidos prontos</span>
              <span>Checklist antes de postar</span>
            </figcaption>
          </figure>
        </section>
        <section className={styles.dor} aria-labelledby="dor">
          <p className={styles.eyebrow}>Acontece todo dia</p>
          <h2 id="dor" data-motion="reveal">Você pede uma arte para a IA e recebe isso.</h2>
          <div className={styles.dorGrid}>
            <figure className={styles.dorSem}>
              <div className={styles.dorChat}>
                <p className={styles.dorChatTopo} aria-hidden="true"><span><i /><i /></span>ChatGPT <small>›</small></p>
                <p className={styles.dorPedido}>Faz uma arte pra divulgar meu frango crocante novo.</p>
                <div className={styles.dorFoto}>
                  <span className={styles.dorX} aria-hidden="true">✕</span>
                  <Image src="/criador-png/dor-antes-generica.webp" alt="Arte genérica feita direto na IA, com cores demais, emojis e texto sem hierarquia" width={720} height={900} sizes="(min-width: 760px) 240px, 38vw" />
                </div>
                <p className={styles.dorCampo} aria-hidden="true"><em>+</em>Pergunte alguma coisa<b>↑</b></p>
              </div>
              <figcaption>Sem o Criador PNG</figcaption>
            </figure>
            <figure className={styles.dorCom}>
              <span className={styles.dorSelo}>✓ Com o Criador PNG</span>
              <div className={styles.dorFoto}>
                <Image src="/criador-png/dor-depois-duh.webp" alt="Arte profissional de lanchonete anunciando frango crocante, com foto em destaque e título grande" width={720} height={900} sizes="(min-width: 760px) 340px, 52vw" />
              </div>
            </figure>
          </div>
          <p>Arte assim <mark>espanta cliente</mark> e faz o seu produto <mark>parecer barato</mark>.</p>
        </section>
        <SimuladorSection />
        <section className={styles.metodo} aria-labelledby="o-que-e">
          <header className={styles.metodoHead}>
            <p className={styles.eyebrow}>Por que a arte sai melhor</p>
            <h2 id="o-que-e" data-motion="reveal">É como ter um designer <mark>no seu celular.</mark></h2>
          </header>
          <FluxoSection />
          <p className={styles.metodoFecho}><strong>Pague uma vez e use quantas vezes quiser.</strong></p>
        </section>
        <aside className={styles.midCta} aria-label="Comprar o Criador PNG">
          <p><strong>Nunca mais poste arte com cara de amadora.</strong><span>Menos do que se costuma pagar por uma única arte com designer.</span></p>
          <a className={button} href="#oferta">Quero o Criador PNG</a>
        </aside>
        <section className={styles.forYou} aria-labelledby="para-voce">
          <h2 id="para-voce" data-motion="reveal">O Criador PNG é para você que:</h2>
          <ul className={styles.niches} aria-label="Exemplos de negócios">
            {["Salão de beleza", "Unhas", "Estética", "Maquiagem", "Confeitaria", "Moda", "Consultório", "Lanchonete", "Prestador de serviço"].map((n) => <li key={n}>{n}</li>)}
          </ul>
          <ul>
            {[
              "Trabalha por conta própria e não tem designer",
              "Já tentou fazer arte com IA e saiu genérica",
              "Perde tempo demais montando cada post",
              "Quer que o post passe uma imagem mais profissional",
              "Posta pelo celular, no Instagram e no WhatsApp",
            ].map((item) => (
              <li key={item} data-motion="offer-item">{item}</li>
            ))}
          </ul>
          <div className={styles.evenIf}>
            <p>Mesmo que você nunca tenha mexido com design.</p>
          </div>
        </section>
        <section className={styles.steps} aria-labelledby="passos">
          <h2 id="passos" data-motion="reveal">3 passos para começar</h2>
          <ol>
            <li data-motion="offer-item"><b>1</b><h3>Faça o pagamento</h3><p>Pix ou cartão, no checkout seguro da Cakto.</p></li>
            <li data-motion="offer-item"><b>2</b><h3>Receba o link por e-mail</h3><p>Com o guia ilustrado, o instalador e o checklist.</p></li>
            <li data-motion="offer-item"><b>3</b><h3>Crie a sua arte</h3><p>Siga o guia na sua IA e revise com o checklist antes de postar.</p></li>
          </ol>
        </section>
        <section id="oferta" className={styles.offer} aria-labelledby="recebe">
          <header className={styles.offerHead}>
            <p className={styles.offerTag}>Acesso imediato</p>
            <h2 id="recebe">Comece hoje a postar arte de designer</h2>
            <p className={styles.offerSub}>Tudo o que você recebe, por um pagamento único:</p>
          </header>
          <div className={styles.receipt}>
            <ol className={styles.deliverables}>
              {[
                ["guia-passo1", "Guia ilustrado em 5 passos", "Mostra na tela do celular onde tocar, do primeiro texto colado até a arte postada."],
                ["textos-instalacao", "Instalador do Criador PNG + pedidos prontos", "Um texto que você cola uma vez na sua IA. Pronto: ela passa a criar toda arte no padrão de designer. Vem com 8 pedidos prontos e as correções mais comuns."],
                ["checklist", "Checklist de 30 segundos", "Confira nome, preço e texto antes de postar e nunca publique nada com erro."],
              ].map(([img, title, description]) => (
                <li key={title} data-motion="offer-item">
                  <Image className={styles.deliverThumb} src={`/criador-png/entregaveis/${img}.webp`} alt="" width={540} height={675} sizes="72px" />
                  <div>
                    <h3>{title}</h3>
                    <p>{description}</p>
                  </div>
                  <span className={styles.included}>Incluso</span>
                </li>
              ))}
            </ol>
            <dl className={styles.subtotal}>
              <div><dt>Criador PNG</dt><dd>R$ 19,90</dd></div>
              <div><dt>Taxa de serviço da Cakto</dt><dd>R$ 0,99</dd></div>
            </dl>
            <div className={styles.total} data-motion="offer-price">
              <div className={styles.totalRow}>
                <span className={styles.totalLabel}>Total<small>Pagamento único</small></span>
                <p className={styles.price}><small>R$</small>20,89</p>
              </div>
              <p className={styles.buySeta} aria-hidden="true">↓ Clique e receba na hora no seu e-mail</p>
              <a className={`${button} ${styles.buy} ${styles.buyForte}`} href={checkout.href}>Quero meu Criador PNG →</a>
              <ul className={styles.buyPag}><li>Pix</li><li>Cartão</li><li>🔒 Compra segura</li></ul>
              <div className={styles.seal}>
                <span className={styles.sealBadge} aria-hidden="true"><b>7</b>dias</span>
                <p><strong>Garantia de 7 dias</strong>Se não for para você, peça o reembolso em até 7 dias após a compra.</p>
              </div>
              <p className={styles.totalNote}>O link para os materiais é enviado por e-mail após a compra. O pagamento é feito no checkout da Cakto.</p>
            </div>
          </div>
        </section>
        <DepoimentosSection itens={depoimentos.length ? depoimentos : modoTesteDepoimentos ? depoimentosDeTeste : []} teste={!depoimentos.length && modoTesteDepoimentos} />
        <ConversasSection />
        <section className={styles.faq} aria-labelledby="duvidas">
          <h2 id="duvidas">Dúvidas frequentes</h2>
          {[
            ["O que é o Criador PNG?", "Um passo a passo com textos prontos para você criar as artes do seu negócio com IA, com cara de profissional."],
            ["É só um prompt?", "Não. São textos prontos, um guia ilustrado que mostra como pedir e ajustar cada arte e um checklist para revisar antes de postar. Você instala uma vez e usa para qualquer arte."],
            ["Preciso usar o ChatGPT?", "Não precisa ser o ChatGPT. Os textos funcionam nas IAs mais usadas, como ChatGPT, Gemini, Claude, Grok, Copilot e Meta AI. O acesso à IA é separado do acesso aos materiais."],
            ["Recebo artes prontas?", "Não. Você recebe materiais para criar as suas próprias artes com IA: o guia, o instalador com os pedidos prontos e o checklist. As peças mostradas nesta página são exemplos de divulgação."],
            ["Posso criar quantas artes quiser?", "Sim. O guia e o instalador ficam com você e podem ser usados quantas vezes quiser, para qualquer tipo de negócio. O que pode limitar é o seu plano do ChatGPT: a versão gratuita tem um limite diário de imagens."],
            ["Em que formato vêm os materiais?", "O guia ilustrado e o checklist de revisão são arquivos PDF. O instalador e os pedidos prontos são textos para copiar e colar na IA que você usa, em PDF e em versão fácil de copiar no celular."],
            ["Como recebo os materiais?", "Após a compra, você recebe por e-mail o link para a pasta com os materiais."],
            ["Quanto custa?", "R$ 20,89 em pagamento único: R$ 19,90 do Criador PNG mais R$ 0,99 de taxa de serviço da Cakto."],
            ["E se eu me arrepender?", "Você tem 7 dias após a compra para pedir reembolso, como garante o Código de Defesa do Consumidor para compras on-line."],
          ].map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>
      </main>
      <footer className={styles.footer}>Criador PNG · Um produto de O CRIADOR</footer>
      <StickyCta href={checkout.href} />
    </LandingMotion>
    </>
  );
}
