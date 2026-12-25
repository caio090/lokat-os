import type { Metadata } from "next";
import { Anton, Fraunces, Space_Grotesk } from "next/font/google";
import Image from "next/image";
import styles from "./landing.module.css";
import { LandingMotion } from "./landing-motion";
import { StickyCta } from "./sticky-cta";
import { DepoimentosSection } from "./depoimentos-section";
import { ConversasSection } from "./conversas-section";
import { EstilosSection } from "./estilos-section";
import { depoimentos, depoimentosDeTeste } from "./depoimentos";

// Títulos em serifa editorial; texto em Space Grotesk. Carregadas só nesta landing.
const display = Fraunces({ subsets: ["latin"], style: ["normal", "italic"], axes: ["opsz"], variable: "--font-display", display: "swap" });
const text = Space_Grotesk({ subsets: ["latin"], variable: "--font-text", display: "swap" });
// Fonte condensada só para a peça demonstrativa (linguagem de arte de cardápio).
const poster = Anton({ subsets: ["latin"], weight: "400", variable: "--font-poster", display: "swap" });

const salesHost = process.env.CRIADOR_PNG_HOST?.trim().toLowerCase();

export const metadata: Metadata = {
  ...(salesHost && { metadataBase: new URL(`https://${salesHost}`) }),
  title: { absolute: "Criador PNG | O CRIADOR" },
  description: "Guia ilustrado, prompts para ChatGPT e checklist para criar artes bonitas e profissionais para o seu negócio, quantas quiser, sem designer.",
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
              <span className={styles.line} data-motion="hero-line">Artes profissionais para o seu negócio,</span>{" "}
              <span className={`${styles.line} ${styles.accent}`} data-motion="hero-line">quantas você quiser.<span className={styles.mark} data-motion="hero-mark" aria-hidden="true" /></span>
            </h1>
            <p className="my-5 text-lg" data-motion="hero-fade">Para quem trabalha por conta própria e não tem designer. Siga o nosso passo a passo e crie artes bonitas para divulgar o seu trabalho, direto do celular.</p>
            <div className="flex flex-wrap items-center justify-center gap-5" data-motion="hero-fade">
              <a className={button} href="#oferta">Quero o Criador PNG · R$ 20,89</a>
              <a className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href="#demonstracao">Ver demonstração</a>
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
          <figure className={styles.cover} data-motion="hero-cover">
            <Image src="/criador-png/capa.png" alt="Capa do Criador PNG com artes de alimentação, esporte e eventos ao redor de um notebook" width={1200} height={1000} sizes="(min-width: 900px) 840px, 95vw" preload />
          </figure>
        </section>
        <ConversasSection />
        <section className={styles.know} aria-label="Para quem é">
          <p className={styles.knowMark} aria-hidden="true">✦</p>
          <p className={styles.knowLead} data-motion="reveal">Eu sei…</p>
          <p className={styles.knowText} data-motion="reveal">Você cuida de tudo no seu negócio e ainda precisa postar. Mas, quando tenta fazer a arte, ela sai sem graça ou leva horas.</p>
          <p className={styles.knowAsk} data-motion="reveal">Estou certo?</p>
          <p className={styles.knowClose} data-motion="reveal">Se esse é o seu caso, o Criador PNG foi feito para você.</p>
        </section>
        <section className={styles.vende} aria-labelledby="posts-que-vendem">
          <div className={styles.alerta} role="note" data-motion="reveal">
            <span className={styles.alertaIcone} aria-hidden="true">!</span>
            <p><b>Atenção:</b> post bonito sem preço e sem horário quase nunca vira cliente. A pessoa curte, pensa em perguntar e esquece.</p>
          </div>
          <h2 id="posts-que-vendem" data-motion="reveal">Os 3 posts que mais trazem cliente</h2>
          <p className={styles.vendeIntro}>Quem vende pelo Instagram posta estes três toda semana. No Criador PNG você tem o passo a passo e o prompt pronto para fazer cada um.</p>
          <ol className={styles.vendeLista}>
            <li data-motion="reveal">
              <div className={styles.igPost}>
                <div className={styles.igTopo}><span className={styles.igAvatar} aria-hidden="true" /><b>seu.negocio</b><span aria-hidden="true">•••</span></div>
                <Image src="/criador-png/estilos/43-manicure-tabela-retrato.webp" alt="Exemplo de post com tabela de preços de manicure" width={720} height={900} sizes="(max-width: 640px) 92vw, 340px" />
                <div className={styles.igAcoes} aria-hidden="true"><span>♡</span><span>◯</span><span>➤</span><span className={styles.igSalvar}>⌑</span></div>
              </div>
              <span className={styles.vendeNum}>1</span>
              <h3>Tabela de preço</h3>
              <p><b>A dor:</b> todo dia alguém pergunta “quanto é?” e some quando você responde.</p>
              <p><b>O post:</b> deixa o valor à vista e já chama para agendar. Quem chega no seu direct já sabe o preço.</p>
            </li>
            <li data-motion="reveal">
              <div className={styles.igPost}>
                <div className={styles.igTopo}><span className={styles.igAvatar} aria-hidden="true" /><b>seu.negocio</b><span aria-hidden="true">•••</span></div>
                <Image src="/criador-png/estilos/27-barbearia-agenda.webp" alt="Exemplo de post de agenda aberta para barbearia" width={720} height={900} sizes="(max-width: 640px) 92vw, 340px" />
                <div className={styles.igAcoes} aria-hidden="true"><span>♡</span><span>◯</span><span>➤</span><span className={styles.igSalvar}>⌑</span></div>
              </div>
              <span className={styles.vendeNum}>2</span>
              <h3>Agenda aberta</h3>
              <p><b>A dor:</b> horário vago é dinheiro que não volta.</p>
              <p><b>O post:</b> mostra os dias livres e os que já lotaram. Ver a agenda enchendo faz o cliente correr para garantir o horário dele.</p>
            </li>
            <li data-motion="reveal">
              <div className={styles.igPost}>
                <div className={styles.igTopo}><span className={styles.igAvatar} aria-hidden="true" /><b>seu.negocio</b><span aria-hidden="true">•••</span></div>
                <Image src="/criador-png/estilos/24-salao-combos.webp" alt="Exemplo de post de combos da semana para salão de beleza" width={720} height={900} sizes="(max-width: 640px) 92vw, 340px" />
                <div className={styles.igAcoes} aria-hidden="true"><span>♡</span><span>◯</span><span>➤</span><span className={styles.igSalvar}>⌑</span></div>
              </div>
              <span className={styles.vendeNum}>3</span>
              <h3>Combo com preço</h3>
              <p><b>A dor:</b> semana fraca e ninguém pedindo.</p>
              <p><b>O post:</b> junta dois ou três itens num preço fechado. Fica mais fácil decidir e cada venda rende mais.</p>
            </li>
          </ol>
          <p className={styles.vendeDica} aria-hidden="true">Arraste para o lado →</p>
          <a className={button} href="#oferta">Quero fazer os meus</a>
        </section>
        <EstilosSection />
        <section id="demonstracao" className={styles.demo} data-motion="demo">
          <div className="mx-auto max-w-6xl">
            <header>
              <h2>Você conta a ideia. A arte sai assim.</h2>
              <p>Exemplo de uma conversa no ChatGPT, do pedido à peça pronta.</p>
            </header>
            <div className={styles.demoGrid}>
              <ol className={styles.conversation}>
                <li data-motion="demo-step" data-from="voce"><span className={styles.sender}>Você</span><p>Quero divulgar meu combo de hambúrguer com batata hoje nos Stories.</p></li>
                <li data-motion="demo-step" data-from="chatgpt"><span className={styles.sender}>ChatGPT</span><p>Combinado. Vou fazer um story vertical, para celular, que leve o cliente a pedir pelo WhatsApp.</p></li>
                <li data-motion="demo-step" data-from="chatgpt"><span className={styles.sender}>ChatGPT</span><p>A ideia: foto do combo em destaque, fundo vermelho de lanchonete e o nome bem grande.</p></li>
                <li data-motion="demo-step" data-from="voce"><span className={styles.sender}>Você</span><p>Gostei! Aumenta o nome e coloca o pedido pelo WhatsApp.</p></li>
                <li data-motion="demo-step" data-from="chatgpt"><span className={styles.sender}>ChatGPT</span><p>Pronto. Título que se lê de longe, foto como destaque, cor que chama atenção e um jeito claro de pedir.</p></li>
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
        <aside className={styles.midCta} aria-label="Comprar o Criador PNG">
          <p><strong>Faça a sua primeira arte hoje.</strong><span>R$ 20,89 · pagamento único · 7 dias para pedir reembolso</span></p>
          <a className={button} href="#oferta">Quero o Criador PNG</a>
        </aside>
        <section className={styles.why} aria-labelledby="por-que">
          <header className={styles.whyHead}>
            <p className={styles.eyebrow}>Por que usar</p>
            <h2 id="por-que" data-motion="reveal">Arte feita no improviso passa a imagem errada.</h2>
            <p>Muitas vezes o post é o primeiro contato do cliente com o seu negócio. Se ele parece improvisado, é essa a impressão que fica.</p>
          </header>
          <ul className={styles.whyGrid}>
            <li data-motion="why-card">
              <div className={`${styles.illo} ${styles.illoCompare}`}>
                <figure className={styles.artBefore}>
                  <Image src="/criador-png/porque-antes-improviso.webp" alt="Arte poluída de promoção, com muitas fontes, cores, emojis e preço gritando" width={720} height={900} sizes="200px" />
                  <figcaption>Antes</figcaption>
                </figure>
                <span className={styles.illoArrow} aria-hidden="true">→</span>
                <figure className={styles.artAfter} data-motion="why-pop">
                  <Image src="/criador-png/porque-depois-combo.webp" alt="Arte organizada do Combo da casa, com foto em destaque, nome grande e chamada para o WhatsApp" width={720} height={900} sizes="200px" />
                  <figcaption>Depois</figcaption>
                </figure>
              </div>
              <h3>Chega de arte com cara de improviso</h3>
              <p>Letras tortas, cores brigando e informação demais fazem o negócio parecer amador, mesmo quando o produto é bom.</p>
            </li>
            <li data-motion="why-card">
              <div className={`${styles.illo} ${styles.illoOrder}`}>
                <Image src="/criador-png/porque-2-celular.webp" alt="Mão segurando um celular com um perfil de comida no Instagram" fill sizes="(min-width: 760px) 520px, 92vw" className={styles.illoPhoto} />
                <div className={`${styles.illoFloat} ${styles.miniTags}`} aria-hidden="true">
                  <span data-motion="why-tag"><b>1</b>Produto</span>
                  <span data-motion="why-tag"><b>2</b>Nome</span>
                  <span data-motion="why-tag"><b>3</b>Como pedir</span>
                </div>
              </div>
              <h3>O cliente entende a oferta na hora</h3>
              <p>Os prompts organizam o que aparece primeiro: o produto, o nome e como pedir.</p>
            </li>
            <li data-motion="why-card">
              <div className={`${styles.illo} ${styles.illoChat}`} aria-hidden="true">
                <div className={styles.chatWindow}>
                  <div className={styles.chatTop}><i /><i /><i /><span>ChatGPT</span></div>
                  <div className={styles.chatBody}>
                    <p className={styles.chatUser} data-motion="why-chat">Quero divulgar meu combo hoje nos Stories. Usa o guia do Criador PNG.</p>
                    <p className={styles.chatTyping} data-motion="why-typing"><i /><i /><i /></p>
                    <div className={styles.chatReply} data-motion="why-chat">
                      <Image src="/criador-png/porque-depois-combo.webp" alt="" width={720} height={900} sizes="90px" />
                      <span>Aqui está o seu story: foto em destaque, nome grande e chamada para o WhatsApp.</span>
                    </div>
                  </div>
                </div>
              </div>
              <h3>Você não precisa saber design</h3>
              <p>Você descreve o que quer divulgar e segue o guia. O ChatGPT monta a peça seguindo uma direção de arte.</p>
            </li>
            <li data-motion="why-card">
              <div className={`${styles.illo} ${styles.illoCheck}`} aria-hidden="true">
                <div className={styles.reviewPhone}>
                  <Image src="/criador-png/porque-depois-combo.webp" alt="" width={720} height={900} sizes="140px" />
                </div>
                <ul className={styles.reviewNotes}>
                  <li data-motion="why-tick" style={{ top: "22%" }}>Texto sem erro</li>
                  <li data-motion="why-tick" style={{ top: "47%" }}>Legível no celular</li>
                  <li data-motion="why-tick" style={{ top: "72%" }}>Chamada clara</li>
                </ul>
              </div>
              <h3>Revise antes de postar</h3>
              <p>O checklist ajuda a conferir preço, texto e leitura no celular antes de publicar.</p>
            </li>
          </ul>
        </section>
        <section className={styles.forYou} aria-labelledby="para-voce">
          <h2 id="para-voce" data-motion="reveal">O Criador PNG é para você que:</h2>
          <ul className={styles.niches} aria-label="Exemplos de negócios">
            {["Salão de beleza", "Unhas", "Estética", "Maquiagem", "Confeitaria", "Moda", "Consultório", "Lanchonete", "Prestador de serviço"].map((n) => <li key={n}>{n}</li>)}
          </ul>
          <ul>
            {[
              "Trabalha por conta própria e não tem designer",
              "Já tentou fazer arte no ChatGPT e saiu genérica",
              "Perde tempo demais montando cada post",
              "Quer que o post passe uma imagem mais profissional",
              "Posta pelo celular, no Instagram e no WhatsApp",
            ].map((item) => (
              <li key={item} data-motion="offer-item">{item}</li>
            ))}
          </ul>
          <div className={styles.evenIf}>
            <p>Mesmo que você nunca tenha mexido com design.</p>
            <p>Mesmo que tenha pouco tempo para postar.</p>
            <p>Mesmo que faça tudo pelo celular.</p>
          </div>
          <p>Se você se identificou com algum item, o Criador PNG é para você.</p>
        </section>
        <section className={styles.steps} aria-labelledby="passos">
          <h2 id="passos" data-motion="reveal">3 passos para começar</h2>
          <ol>
            <li data-motion="offer-item"><b>1</b><h3>Faça o pagamento</h3><p>Pix ou cartão, no checkout seguro da Cakto.</p></li>
            <li data-motion="offer-item"><b>2</b><h3>Receba o link por e-mail</h3><p>Com o guia ilustrado, os prompts e o checklist.</p></li>
            <li data-motion="offer-item"><b>3</b><h3>Crie a sua arte</h3><p>Siga o guia no ChatGPT e revise com o checklist antes de postar.</p></li>
          </ol>
        </section>
        <section id="oferta" className={styles.offer} aria-labelledby="recebe">
          <header className={styles.offerHead}>
            <p className={styles.eyebrow}>Acesse o Criador PNG</p>
            <h2 id="recebe">O que você recebe</h2>
          </header>
          <div className={styles.receipt}>
            <ol className={styles.deliverables}>
              {[
                ["Guia ilustrado passo a passo", "Um PDF com imagens que mostra, do começo ao fim, como pedir e ajustar cada arte até ficar do seu jeito."],
                ["Textos prontos para copiar e colar", "Você troca pelos dados do seu negócio e cola no ChatGPT. Use quantas vezes quiser, para qualquer arte."],
                ["Checklist de revisão", "Uma lista rápida para conferir texto, preço e leitura no celular antes de postar, e não publicar nada com erro."],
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
              <div className={styles.seal}>
                <span className={styles.sealBadge} aria-hidden="true"><b>7</b>dias</span>
                <p><strong>Garantia de 7 dias</strong>Se não for para você, peça o reembolso em até 7 dias após a compra.</p>
              </div>
              <p className={styles.totalNote}>O link para os materiais é enviado por e-mail após a compra. O pagamento é feito no checkout da Cakto.</p>
            </div>
          </div>
        </section>
        <section className={styles.choice} aria-labelledby="opcoes">
          <h2 id="opcoes" data-motion="reveal">Agora você tem duas opções</h2>
          <div className={styles.choiceGrid}>
            <div className={styles.choiceBad}>
              <span>Opção 1</span>
              <p>Continuar improvisando cada post e torcer para a arte não sair com cara de amadora.</p>
            </div>
            <div className={styles.choiceGood}>
              <span>Opção 2</span>
              <p>Seguir um método pronto e criar artes bonitas e profissionais, quantas vezes quiser.</p>
            </div>
          </div>
          <p className={styles.choiceClose}>Você já sabe qual das duas faz mais sentido para o seu negócio.</p>
          <div className={styles.choicePrice}>
            <p className={styles.price}><small>R$</small>20,89</p>
            <p className={styles.choiceNote}>Pagamento único · Pix ou cartão</p>
            <a className={`${button} ${styles.buy}`} href={checkout.href}>Quero o Criador PNG</a>
            <p className={styles.choiceSafe}>🔒 Pagamento seguro pela Cakto · 7 dias para pedir reembolso</p>
          </div>
        </section>
        <DepoimentosSection itens={depoimentos.length ? depoimentos : modoTesteDepoimentos ? depoimentosDeTeste : []} teste={!depoimentos.length && modoTesteDepoimentos} />
        <section className={styles.faq} aria-labelledby="duvidas">
          <h2 id="duvidas">Dúvidas frequentes</h2>
          {[
            ["O que é o Criador PNG?", "É um produto da plataforma O CRIADOR com materiais para orientar a criação e a revisão de artes no ChatGPT."],
            ["Preciso usar o ChatGPT?", "Sim. Os prompts foram preparados para uso no ChatGPT. O acesso à ferramenta é separado do acesso aos materiais."],
            ["Recebo artes prontas?", "Não. Você recebe materiais para criar as suas próprias artes no ChatGPT: o guia, os prompts e o checklist. As peças mostradas nesta página são exemplos de divulgação."],
            ["Posso criar quantas artes quiser?", "Sim. O guia e os prompts ficam com você e podem ser usados quantas vezes quiser, para qualquer tipo de negócio. O que pode limitar é o seu plano do ChatGPT: a versão gratuita tem um limite diário de imagens."],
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
    </>
  );
}
