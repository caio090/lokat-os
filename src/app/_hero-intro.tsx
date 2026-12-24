"use client";
import { useRef, type RefObject } from "react";
import { gsap, useGSAP } from "@/lib/motion/gsap-client";

/**
 * Abertura cinematográfica da Home pública — tela cheia, fundo escuro,
 * a marca "LOKAT.OS" centralizada (mesmo wordmark do header:
 * src/components/public-header.tsx — "LOKAT" + "." roxo + "OS", Space
 * Mono bold, caixa alta, tracking .15em). Uma gota pinga sobre o nome e,
 * no mesmo gesto, o líquido sobe preenchendo as letras — nunca uma bolinha
 * caindo solta enquanto a marca aparece por conta própria. Sem título,
 * subtítulo, lista ou botão: só a marca. O cabeçalho continua renderizado
 * pelo _home-client (sempre no DOM, para leitores de tela/SEO) e fica
 * visualmente oculto até o fim desta cena — ver `introRef` abaixo.
 */

const WORDMARK_STYLE: React.CSSProperties = {
  fontFamily: "'Space Mono', monospace",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: ".15em",
  fontSize: "clamp(2.4rem, 9vw, 5.5rem)",
  lineHeight: 1,
  whiteSpace: "nowrap",
};

export function HeroIntro({ introRef }: { introRef: RefObject<HTMLElement | null> }) {
  const scopeRef   = useRef<HTMLElement>(null);
  const ghostRef   = useRef<HTMLDivElement>(null);
  const fillRef    = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const drop1Ref   = useRef<HTMLDivElement>(null);
  const drop2Ref   = useRef<HTMLDivElement>(null);
  const ring1Ref   = useRef<HTMLDivElement>(null);
  const ring2Ref   = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const fill = fillRef.current;
    if (!fill) return;

    // Lido ao vivo (não via prop) -- mesmo padrão do RecHero: evita que a
    // correção de hidratação do matchMedia dispare um segundo setup.
    const reducedMotionNow = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotionNow) {
      // Sem movimento: a marca já aparece preenchida e visível, cena limpa.
      gsap.set(fill, { clipPath: "inset(0% 0% 0% 0%)" });
      return;
    }

    gsap.set(fill, { clipPath: "inset(100% 0% 0% 0%)" });
    gsap.set([drop1Ref.current, drop2Ref.current], { opacity: 0 });
    gsap.set([ring1Ref.current, ring2Ref.current], { opacity: 0, scale: 0.3 });
    gsap.set(surfaceRef.current, { opacity: 0 });

    const tl = gsap.timeline({ delay: 0.35, paused: false });

    // Gota 1 — cai no "copo" ainda vazio (queda longa, aceleração de
    // gravidade via ease power2.in). No impacto: achatamento rápido
    // (peso), splash e a MESMA ação levanta o nível do líquido -- preenchimento
    // e impacto fazem parte do mesmo tween, nunca animações soltas.
    tl.set(drop1Ref.current, { opacity: 1, y: -120, x: 0, scale: 1 })
      .to(drop1Ref.current, { y: 6, duration: 0.62, ease: "power2.in" })
      .to(drop1Ref.current, { scaleX: 1.7, scaleY: 0.4, duration: 0.09, ease: "power1.out" })
      .to(drop1Ref.current, { opacity: 0, duration: 0.16, ease: "power1.out" }, "<")
      .fromTo(ring1Ref.current, { opacity: 0.5, scale: 0.25 }, { opacity: 0, scale: 2.1, duration: 0.55, ease: "power2.out", immediateRender: false }, "<")
      .to(fill, { clipPath: "inset(52% 0% 0% 0%)", duration: 0.52, ease: "power3.out" }, "<0.02")

      // Gota 2 — queda mais curta (o nível já subiu, menos distância até a
      // superfície) e um pouco maior, termina de preencher o nome.
      .set(drop2Ref.current, { opacity: 1, y: -62, x: 4, scale: 1.18 }, "+=0.18")
      .to(drop2Ref.current, { y: 6, duration: 0.42, ease: "power2.in" })
      .to(drop2Ref.current, { scaleX: 1.9, scaleY: 0.36, duration: 0.09, ease: "power1.out" })
      .to(drop2Ref.current, { opacity: 0, duration: 0.16, ease: "power1.out" }, "<")
      .fromTo(ring2Ref.current, { opacity: 0.55, scale: 0.25 }, { opacity: 0, scale: 2.35, duration: 0.6, ease: "power2.out", immediateRender: false }, "<")
      .to(fill, { clipPath: "inset(0% 0% 0% 0%)", duration: 0.56, ease: "power3.out" }, "<0.02")

      // Acomodação da superfície -- uma faixa de luz sobe e esmaece rápido,
      // sem bounce elástico: o líquido "assenta", não quica.
      .fromTo(surfaceRef.current, { opacity: 0.55, y: 0 }, { opacity: 0, y: -10, duration: 0.4, ease: "power2.out", immediateRender: false }, "-=0.18")
      .to(ghostRef.current, { opacity: 0, duration: 0.5, ease: "power1.out" }, "<");

    const onVisibility = () => {
      if (document.hidden) tl.pause();
      else if (tl.progress() < 1) tl.resume();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      tl.kill();
    };
  }, { scope: scopeRef });

  return (
    <section
      ref={(el) => {
        scopeRef.current = el;
        introRef.current = el;
      }}
      aria-label="LOKAT OS"
      style={{
        height: "100vh",
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0a0a0c",
        overflow: "hidden",
      }}
    >
      {/* Vinheta discreta -- mesma linguagem do resto do site (sem gradiente roxo forte, sem brilho exagerado). */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute", inset: 0, pointerEvents: "none",
          background: "radial-gradient(ellipse 60% 45% at 50% 42%, rgba(123,110,246,.09) 0%, transparent 70%)",
        }}
      />

      <div style={{ position: "relative", display: "inline-block" }}>
        {/* Marca "vazia" -- sempre visível, bem fraca, para a pessoa já
            reconhecer a forma do nome antes do líquido chegar. */}
        <div ref={ghostRef} aria-hidden="true" style={{ ...WORDMARK_STYLE, color: "rgba(232,232,232,.1)" }}>
          LOKAT<span style={{ color: "rgba(123,110,246,.18)" }}>.</span>OS
        </div>

        {/* Marca preenchida -- revelada de baixo pra cima via clip-path
            (inset no topo). Cores idênticas às do header (fonte da
            verdade do wordmark oficial). */}
        <div
          ref={fillRef}
          style={{ ...WORDMARK_STYLE, position: "absolute", inset: 0, color: "#e8e8e8" }}
        >
          LOKAT<span style={{ color: "#7b6ef6" }}>.</span>OS
        </div>

        {/* Linha de luz na superfície do líquido no instante em que assenta. */}
        <div
          ref={surfaceRef}
          aria-hidden="true"
          style={{
            position: "absolute", left: "-4%", right: "-4%", bottom: 0, height: "2px",
            background: "linear-gradient(90deg, transparent, rgba(255,255,255,.65), transparent)",
          }}
        />

        {/* Gotas -- mesma forma/gradiente da gota usada no resto do site
            (ver seção seguinte), só em escala pequena. */}
        <DropGlyph dropRef={drop1Ref} />
        <DropGlyph dropRef={drop2Ref} />

        {/* Splash -- anéis que expandem e somem no instante do impacto. */}
        <Ring ringRef={ring1Ref} />
        <Ring ringRef={ring2Ref} />
      </div>

      <p
        aria-hidden="true"
        className="lk-scroll-hint"
        style={{
          position: "absolute", bottom: "2.4rem", left: "50%", transform: "translateX(-50%)",
          width: 14, height: 22, border: "1px solid rgba(232,232,232,.22)", borderRadius: 8,
        }}
      >
        <span style={{ position: "absolute", top: 4, left: "50%", transform: "translateX(-50%)", width: 3, height: 6, borderRadius: 2, background: "rgba(232,232,232,.45)" }} />
      </p>
    </section>
  );
}

function DropGlyph({ dropRef }: { dropRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div
      ref={dropRef}
      aria-hidden="true"
      style={{
        position: "absolute", top: "-78px", left: "50%", marginLeft: "-11px",
        width: 22, height: 29, opacity: 0,
      }}
    >
      <svg viewBox="0 0 200 260" style={{ width: "100%", height: "100%" }}>
        <defs>
          <linearGradient id="introDropGrad" x1="0.3" y1="0" x2="0.7" y2="1">
            <stop offset="0%" stopColor="#c4baff" />
            <stop offset="45%" stopColor="#7b6ef6" />
            <stop offset="100%" stopColor="#3a2a9a" />
          </linearGradient>
        </defs>
        <path d="M100 22 C146 80 174 123 174 164 C174 215 141 247 100 247 C59 247 26 215 26 164 C26 123 54 80 100 22Z" fill="url(#introDropGrad)" />
      </svg>
    </div>
  );
}

function Ring({ ringRef }: { ringRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div
      ref={ringRef}
      aria-hidden="true"
      style={{
        position: "absolute", bottom: "-6px", left: "50%", width: 40, height: 12,
        marginLeft: "-20px", borderRadius: "50%", border: "1px solid rgba(196,186,255,.55)",
        opacity: 0,
      }}
    />
  );
}
