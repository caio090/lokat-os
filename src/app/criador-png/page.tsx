import type { Metadata } from "next";
import { Anton, Montserrat } from "next/font/google";
import Image from "next/image";
import Script from "next/script";
import styles from "./landing.module.css";
import { LandingMotion } from "./landing-motion";
import { StickyCta } from "./sticky-cta";
import { ConversasSection } from "./conversas-section";
import { DepoimentosSection } from "./depoimentos-section";
import { SimuladorSection } from "./simulador-section";
import { depoimentos, depoimentosDeTeste } from "./depoimentos";

// Títulos em serifa editorial; texto em Space Grotesk. Carregadas só nesta landing.
const display = Montserrat({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-display", display: "swap" });
const text = Montserrat({ subsets: ["latin"], variable: "--font-text", display: "swap" });
// Fonte condensada só para a peça demonstrativa (linguagem de arte de cardápio).
const poster = Anton({ subsets: ["latin"], weight: "400", variable: "--font-poster", display: "swap" });

const salesHost = process.env.CRIADOR_PNG_HOST?.trim().toLowerCase();

export const metadata: Metadata = {
  ...(salesHost && { metadataBase: new URL(`https://${salesHost}`) }),
  title: { absolute: "Criador PNG | Posts para o seu negócio" },
  description: "Divulgue o produto do dia, o preço e como pedir pelo WhatsApp. Use a foto do seu negócio e os textos do Criador PNG para criar posts pelo celular com IA.",
  alternates: { canonical: salesHost ? "/" : "/criador-png" },
  icons: { icon: "/criador-png/marca.png" },
  keywords: ["Criador PNG", "divulgação de pequenos negócios", "posts para lojas e delivery"],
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
    <Script src="https://api.cakto.com.br/api/product/checkout/tracker.js" strategy="afterInteractive" />
    <link rel="preconnect" href="https://pay.cakto.com.br" />
    <link rel="dns-prefetch" href="https://cdn-checkout.cakto.com.br" />
    <LandingMotion className={`${styles.landing} ${display.variable} ${text.variable} ${poster.variable}`}>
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
              <span className={styles.line} data-motion="hero-line">Cuida do balcão e do Instagram?</span>{" "}
              <span className={`${styles.line} ${styles.accent}`} data-motion="hero-line">Faça o post de hoje pelo celular.<span className={styles.mark} data-motion="hero-mark" aria-hidden="true" /></span>
            </h1>
            <p className="my-5 text-lg" data-motion="hero-fade">Com o Criador PNG, você cola um texto pronto no ChatGPT, envia <mark>a foto do seu produto</mark> e informa o preço e o WhatsApp. A IA monta a arte com o que você vende, <mark>quanto custa e como pedir</mark>.</p>
            <div className="flex flex-wrap items-center justify-center gap-5" data-motion="hero-fade">
              <a className={button} href="#oferta">Quero o Criador PNG · R$ 20,89</a>
              <a className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href="#demonstracao">Ver o exemplo do delivery</a>
            </div>
            <p className="mt-3 text-sm" data-motion="hero-fade">Pagamento único, já com a taxa da Cakto. Acesso à IA por sua conta.</p>
            <div className={styles.ias} data-motion="hero-fade" aria-label="Compatível com as IAs mais usadas">
              <p>Use com a IA que você já tem</p>
              <ul>
                {["ChatGPT", "Gemini", "Claude", "Grok", "Copilot", "Meta AI"].map((ia) => <li key={ia}><span aria-hidden="true">✓</span>{ia}</li>)}
              </ul>
            </div>
            <ul className={styles.trust} data-motion="hero-fade">
              <li>Funciona no iPhone, Android e computador</li>
              <li>Acesso imediato por e-mail</li>
              <li>7 dias para pedir reembolso</li>
            </ul>
          <div className={styles.nicheTicker} data-motion="hero-cover" aria-label="Exemplos de negócios">
            <div className={styles.nicheTrack}>
              {[0, 1].map((k) => (
                <p key={k} aria-hidden={k === 1}>
                  {["Estética", "Oficina", "Manicure", "Barbearia", "Confeitaria", "Delivery", "Salão de beleza", "Academia", "Moda", "Suplementos", "Trancista", "Lava-jato"].map((n) => <span key={n}>{n}</span>)}
                </p>
              ))}
            </div>
          </div>

        </section>
        <SimuladorSection />
        <section className={styles.dor} aria-labelledby="dor">
          <p className={styles.eyebrow}>Acontece todo dia</p>
          <h2 id="dor" data-motion="reveal">Qual desses posts mostra melhor o que você vende?</h2>
          <div className={styles.dorGrid}>
            <figure className={styles.dorSem}>
              <span className={`${styles.dorSelo} ${styles.dorSeloSem}`}>✕ Sem o Criador PNG</span>
              <div className={styles.dorChat}>
                <p className={styles.dorChatTopo} aria-hidden="true"><span><i /><i /></span>ChatGPT <small>›</small></p>
                <p className={styles.dorPedido}>Faz uma arte pra divulgar meu frango crocante novo.</p>
                <div className={styles.dorFoto}>
                  <span className={styles.dorX} aria-hidden="true">✕</span>
                  <Image src="/criador-png/dor-antes-generica.webp" alt="Arte genérica feita direto na IA, com cores demais, emojis e texto sem hierarquia" width={720} height={900} sizes="(min-width: 760px) 240px, 38vw" />
                </div>
                <p className={styles.dorCampo} aria-hidden="true"><em>+</em>Pergunte alguma coisa<b>↑</b></p>
              </div>
            </figure>
            <figure className={styles.dorCom}>
              <span className={styles.dorSelo}>✓ Com o Criador PNG</span>
              <div className={styles.dorFoto}>
                <Image src="/criador-png/dor-depois-duh.webp" alt="Arte profissional de lanchonete anunciando frango crocante, com foto em destaque e título grande" width={720} height={900} sizes="(min-width: 760px) 340px, 52vw" />
              </div>
            </figure>
          </div>
          <p>Repare no frango. Na segunda arte, <mark>a foto e o nome do produto</mark> aparecem primeiro. É isso que o cliente precisa reconhecer enquanto passa pelos stories.</p>
        </section>
        <figure className={styles.heroEntrega} data-motion="reveal">
            <p className={styles.heroEntregaTag}>O que você recebe</p>
            <div className={styles.heroEntregaPaginas}>
              <Image src="/criador-png/entregaveis/palavras-chave.webp" alt="Página das palavras-chave do Criador PNG" width={540} height={675} sizes="(min-width: 900px) 250px, 30vw" />
              <Image src="/criador-png/entregaveis/guia-capa-v2.webp" alt="Capa do guia ilustrado do Criador PNG" width={540} height={675} sizes="(min-width: 900px) 300px, 38vw" />
              <Image src="/criador-png/entregaveis/bonus-conversa.webp" alt="Página do bônus com uma conversa pronta de agenda aberta" width={540} height={675} sizes="(min-width: 900px) 250px, 30vw" />
            </div>
            <figcaption>
              <span>Instalador para a sua IA</span>
              <span>Guia ilustrado em 5 passos</span>
              <span>+25 palavras-chave</span>
              <span>Bônus: 10 conversas prontas</span>
            </figcaption>
          </figure>
        <section className={styles.steps} aria-labelledby="passos">
          <h2 id="passos">Como funciona a compra</h2>
          <ol>
            <li><b>1</b><p>Pague no Pix ou cartão</p></li>
            <li><b>2</b><p>Receba tudo no e-mail</p></li>
            <li><b>3</b><p>Crie a sua primeira arte</p></li>
          </ol>
        </section>
        <section id="oferta" className={styles.offer} aria-labelledby="recebe">
          <header className={styles.offerHead}>
            <p className={styles.offerTag}>Acesso imediato</p>
            <h2 id="recebe">O que vem no Criador PNG para divulgar seu negócio</h2>
            <p className={styles.offerSub}>Pague uma vez e reutilize os textos para divulgar o combo de hoje, a tabela de preços ou os horários livres da semana.</p>
          </header>
          <div className={styles.receipt}>
            <ol className={styles.deliverables}>
              {[
                ["instalador-v2", "Instalador do Criador PNG", "Cole ou anexe o arquivo na IA e mostre sua marca e uma arte de referência. Assim você orienta as cores e o jeito de apresentar seus produtos.", "Incluso"],
                ["guia-passo1-v2", "Guia ilustrado em 5 passos", "Mostra na tela do celular onde tocar, da instalação até a arte postada.", "Incluso"],
                ["palavras-chave", "Mais de 25 palavras-chave", "Escreva AGENDA, PROMO ou TABELA e a IA já sabe o que fazer. Com MESTRA, a arte da semana que vem sai no mesmo visual, só com as informações novas.", "Incluso"],
                ["checklist", "Checklist de 30 segundos", "Confira nome, preço e contato antes de publicar.", "Incluso"],
                ["bonus-capa", "Bônus: 10 conversas prontas", "Abertura da semana, abertura do dia, agenda, promoção de produto, combo e mais. Uma conversa para cada dia, é só copiar e trocar os dados.", "Bônus"],
              ].map(([img, title, description, selo]) => (
                <li key={title} data-motion="offer-item">
                  <Image className={styles.deliverThumb} src={`/criador-png/entregaveis/${img}.webp`} alt="" width={540} height={675} sizes="72px" />
                  <div>
                    <h3>{title}</h3>
                    <p>{description}</p>
                  </div>
                  <span className={`${styles.included} ${selo === "Bônus" ? styles.includedBonus : ""}`}>{selo}</span>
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
              <p className={styles.buySeta} aria-hidden="true">Receba o material por e-mail após a aprovação.</p>
              <a className={`${button} ${styles.buy} ${styles.buyForte}`} href={checkout.href}>Ir para o pagamento · R$ 20,89</a>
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
            ["O que é o Criador PNG?", "Um guia com textos prontos para você usar na IA e criar posts do seu negócio, como um combo, uma tabela de preços ou um aviso de agenda aberta."],
            ["É só um prompt?", "Não. É um instalador com as regras de design de um profissional: a IA pede a sua logo, as suas cores e uma arte de referência antes de criar, e confere cada arte antes de entregar. Vem com guia ilustrado, mais de 25 palavras-chave, checklist e um bônus com 10 conversas prontas."],
            ["Preciso usar o ChatGPT?", "Não precisa ser o ChatGPT. Os textos funcionam nas IAs mais usadas, como ChatGPT, Gemini, Claude, Grok, Copilot e Meta AI. O acesso à IA é separado do acesso aos materiais."],
            ["Recebo artes prontas?", "Não. Você recebe materiais para criar as suas próprias artes com IA: o instalador, o guia, as palavras-chave, o checklist e o bônus de conversas prontas. As peças mostradas nesta página são exemplos de divulgação."],
            ["Posso criar quantas artes quiser?", "Sim. O guia e o instalador ficam com você e podem ser usados quantas vezes quiser, para qualquer tipo de negócio. O que pode limitar é o seu plano do ChatGPT: a versão gratuita tem um limite diário de imagens."],
            ["Em que formato vêm os materiais?", "O guia, as palavras-chave, o checklist e o bônus são arquivos PDF. O instalador vem em arquivo para anexar na IA e em documento fácil de copiar no celular."],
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
