import type { Metadata } from "next";
import { Anton, Fraunces, Space_Grotesk } from "next/font/google";
import Image from "next/image";
import styles from "./landing.module.css";
import { LandingMotion } from "./landing-motion";
import { StickyCta } from "./sticky-cta";

// Títulos em serifa editorial; texto em Space Grotesk. Carregadas só nesta landing.
const display = Fraunces({ subsets: ["latin"], style: ["normal", "italic"], axes: ["opsz"], variable: "--font-display", display: "swap" });
const text = Space_Grotesk({ subsets: ["latin"], variable: "--font-text", display: "swap" });
// Fonte condensada só para a peça demonstrativa (linguagem de arte de cardápio).
const poster = Anton({ subsets: ["latin"], weight: "400", variable: "--font-poster", display: "swap" });

const salesHost = process.env.CRIADOR_PNG_HOST?.trim().toLowerCase();

export const metadata: Metadata = {
  ...(salesHost && { metadataBase: new URL(`https://${salesHost}`) }),
  title: { absolute: "Criador PNG | O CRIADOR" },
  description: "Guia ilustrado, prompts para ChatGPT e checklist para criar artes de divulgação para o seu negócio.",
  alternates: { canonical: salesHost ? "/" : "/criador-png" },
  icons: { icon: "/criador-png/marca.png" },
  keywords: ["Criador PNG", "direção de arte", "artes de divulgação"],
  openGraph: { siteName: "O CRIADOR", title: "Criador PNG", images: ["/criador-png/capa.png"] },
  twitter: { card: "summary_large_image", title: "Criador PNG", images: ["/criador-png/capa.png"] },
};

const button = "inline-flex min-h-12 items-center justify-center rounded-full bg-red-700 px-7 py-3 font-bold text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-700";

// Peças de clientes exibidas como referência visual. Preços e datas impressos
// nelas pertencem às próprias peças, nunca à oferta do Criador PNG.
const examples = [
  { file: "04-dia-da-consciencia-negra", label: "Data comemorativa", alt: "Cartaz do Dia da Consciência Negra com retrato de mulher de turbante", width: 720, height: 900 },
  { file: "03-natacao-gracy", label: "Aulas e horários", alt: "Story de academia com nadadora na piscina e três opções de horário", width: 506, height: 900 },
  { file: "05-caminhada-conscientizacao", label: "Evento", alt: "Story de caminhada com mulheres de camiseta rosa correndo ao ar livre", width: 506, height: 900 },
  { file: "02-dia-de-jogo-athirson", label: "Dia de jogo", alt: "Story de futebol com jogador em corrida e título Dia de Jogo", width: 507, height: 900 },
  { file: "01-aniversario-duh", label: "Promoção de lanchonete", alt: "Story amarelo de lanchonete com hambúrguer, batata e refrigerante", width: 506, height: 900 },
] as const;

function Poster({ example }: { example: (typeof examples)[number] }) {
  return (
    <figure className={styles.preview}>
      <Image
        src={`/criador-png/${example.file}.webp`}
        alt={example.alt}
        width={example.width}
        height={example.height}
        sizes={`${Math.round((352 * example.width) / example.height)}px`}
      />
      <figcaption>{example.label}</figcaption>
    </figure>
  );
}

export default async function CriadorPngPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const checkout = new URL("https://pay.cakto.com.br/qxyu3q2_1278315");
  for (const [key, values] of Object.entries(await searchParams)) {
    if (!/^utm_[a-z0-9_]+$/i.test(key) || values === undefined) continue;
    for (const value of typeof values === "string" ? [values] : values) {
      checkout.searchParams.append(key, value);
    }
  }

  return (
    <LandingMotion className={`${styles.landing} ${display.variable} ${text.variable} ${poster.variable}`}>
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-black tracking-widest">O CRIADOR</span>
          <div className="relative h-11 w-32 overflow-hidden rounded-lg">
            <Image src="/criador-png/marca.png" alt="Criador PNG" fill sizes="128px" className="object-cover" />
          </div>
        </div>
        <a href="#oferta" className="inline-flex min-h-11 items-center font-semibold text-red-700 underline underline-offset-4">Ver oferta</a>
      </header>
      <main>
        <section className={styles.hero} data-motion-hero>
            <h1>
              <span className={styles.line} data-motion="hero-line">Sua ideia vira</span>{" "}
              <span className={`${styles.line} ${styles.accent}`} data-motion="hero-line">direção de arte.<span className={styles.mark} data-motion="hero-mark" aria-hidden="true" /></span>
            </h1>
            <p className="my-5 text-lg" data-motion="hero-fade">Um guia ilustrado, prompts e um checklist para você criar artes de divulgação no ChatGPT. Da oferta, do evento ou da ideia até a peça pronta para revisar e publicar.</p>
            <div className="flex flex-wrap items-center justify-center gap-5" data-motion="hero-fade">
              <a className={button} href="#oferta">Quero o Criador PNG · R$ 20,89</a>
              <a className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href="#demonstracao">Ver demonstração</a>
            </div>
          <figure className={styles.cover} data-motion="hero-cover">
            <Image src="/criador-png/capa.png" alt="Capa do Criador PNG com artes de alimentação, esporte e eventos ao redor de um notebook" width={1200} height={1000} sizes="(min-width: 900px) 840px, 95vw" preload />
          </figure>
        </section>
        <section className={styles.gallery} aria-labelledby="exemplos-png">
          <h2 id="exemplos-png" data-motion="reveal">O que você precisa divulgar?</h2>
          <p>Peças de divulgação feitas para negócios diferentes.</p>
          <div className={styles.rail} tabIndex={0} role="region" aria-label="Exemplos visuais com rolagem horizontal">
            <div className={styles.track}>
              <div className={styles.strip}>{examples.map(example => <Poster key={example.file} example={example} />)}</div>
              <div className={`${styles.strip} ${styles.copy}`} aria-hidden="true">{examples.map(example => <Poster key={example.file} example={example} />)}</div>
            </div>
          </div>
        </section>
        <section id="demonstracao" className={styles.demo} data-motion="demo">
          <div className="mx-auto max-w-6xl">
            <header>
              <h2>Do “tenho uma ideia” à peça.</h2>
              <p>Simulação do processo de criação no ChatGPT.</p>
            </header>
            <div className={styles.demoGrid}>
              <ol className={styles.conversation}>
                <li data-motion="demo-step" data-from="voce"><span className={styles.sender}>Você</span><b>Seu briefing</b><p>Tenho um combo de hambúrguer e batata para divulgar hoje nos Stories.</p></li>
                <li data-motion="demo-step" data-from="chatgpt"><span className={styles.sender}>ChatGPT</span><b>Contexto organizado</b><p>Oferta de cardápio para celular. O objetivo é receber pedidos pelo WhatsApp.</p></li>
                <li data-motion="demo-step" data-from="chatgpt"><span className={styles.sender}>ChatGPT</span><b>Direção visual</b><p>Use a foto do combo como foco. No fundo vermelho, destaque o nome e a chamada para pedidos.</p></li>
                <li data-motion="demo-step" data-from="voce"><span className={styles.sender}>Você</span><b>Refinamento</b><p>Aumente “Combo da casa” e dê mais espaço para a chamada de pedido.</p></li>
              </ol>
              <figure className={styles.finalPiece} aria-label="Exemplo de peça: Combo da casa, peça pelo WhatsApp">
                <div className={styles.poster}>
                  <div className={styles.posterBg} data-motion="demo-bg" aria-hidden="true" />
                  <div className={styles.media} data-motion="demo-media">
                    <Image src="/criador-png/combo.webp" alt="Hambúrguer com batatas fritas" fill sizes="(min-width: 700px) 420px, 90vw" />
                  </div>
                  <figcaption className={styles.posterText} data-motion="demo-caption">
                    <strong data-motion="demo-headline">
                      <span className={styles.posterWord}>Combo</span>
                      <span className={styles.posterScript}>da casa</span>
                    </strong>
                    <span className={styles.posterCta} data-motion="demo-cta">Peça pelo WhatsApp</span>
                  </figcaption>
                </div>
              </figure>
            </div>
          </div>
        </section>
        <section id="oferta" className={styles.offer} aria-labelledby="recebe">
          <header className={styles.offerHead}>
            <p className={styles.eyebrow}>Acesse o Criador PNG</p>
            <h2 id="recebe">O que você recebe</h2>
          </header>
          <div className={styles.receipt}>
            <ol className={styles.deliverables}>
              {[
                ["Guia ilustrado", "Um PDF para acompanhar o processo de criação."],
                ["Prompts para ChatGPT", "Textos para copiar e colar no ChatGPT e adaptar ao seu negócio e à sua oferta."],
                ["Checklist de revisão", "Um PDF para conferir texto, preço e legibilidade antes de publicar."],
              ].map(([title, description]) => (
                <li key={title} data-motion="offer-item">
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
              <a className={`${button} ${styles.buy}`} href={checkout.href}>Ir para o checkout</a>
              <p className={styles.guarantee}>Você tem 7 dias após a compra para pedir reembolso.</p>
              <p className={styles.totalNote}>O link para os materiais é enviado por e-mail após a compra. O pagamento é feito no checkout da Cakto.</p>
            </div>
          </div>
        </section>
        <section className={styles.faq} aria-labelledby="duvidas">
          <h2 id="duvidas">Dúvidas frequentes</h2>
          {[
            ["O que é o Criador PNG?", "É um produto da plataforma O CRIADOR com materiais para orientar a criação e a revisão de artes no ChatGPT."],
            ["Preciso usar o ChatGPT?", "Sim. Os prompts foram preparados para uso no ChatGPT. O acesso à ferramenta é separado do acesso aos materiais."],
            ["Recebo artes prontas?", "Não. Você recebe materiais para criar as suas próprias artes no ChatGPT: o guia, os prompts e o checklist. As peças mostradas nesta página são exemplos de divulgação."],
            ["Em que formato vêm os materiais?", "O guia ilustrado e o checklist de revisão são arquivos PDF. Os prompts são textos para copiar e colar no ChatGPT."],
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
  );
}
