"use client";

import { useRef, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/**
 * Coreografia da landing. O HTML chega completo e legível do servidor; o GSAP
 * só anima por cima. Com "reduzir movimento" nada roda e tudo fica visível.
 * Alvos são marcados com data-motion="..." no page.tsx (componente de servidor).
 */
export function LandingMotion({ className, children }: { className: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const q = (sel: string) => gsap.utils.toArray<HTMLElement>(`[data-motion="${sel}"]`, root.current);
      const mm = gsap.matchMedia();

      mm.add(
        { motion: "(prefers-reduced-motion: no-preference)", desktop: "(min-width: 900px)" },
        (ctx) => {
          const { motion, desktop } = ctx.conditions as { motion: boolean; desktop: boolean };
          if (!motion) return;

          // 1. Topo: promessa em até ~1s.
          const intro = gsap.timeline({ defaults: { ease: "power3.out" } });
          intro
            .from(q("hero-line"), { yPercent: 60, opacity: 0, duration: 0.9, stagger: 0.12 })
            .from(q("hero-mark"), { scaleX: 0, transformOrigin: "left center", duration: 0.7, ease: "power2.inOut" }, "-=0.35")
            .from(q("hero-fade"), { y: 18, opacity: 0, duration: 0.6, stagger: 0.08 }, "-=0.5")
            .from(q("hero-cover"), { y: 48, opacity: 0, scale: 0.97, duration: 1 }, "-=0.45");

          // 2. Demonstração: a peça se monta conforme a conversa avança.
          const steps = q("demo-step");
          const media = q("demo-media")[0];
          const caption = q("demo-caption")[0];
          const headline = q("demo-headline")[0];
          const bg = q("demo-bg")[0];
          const cta = q("demo-cta")[0];
          const demo = q("demo")[0];
          if (demo && steps.length && media && caption && headline && bg && cta) {
            if (desktop) {
              // Estado inicial: só a foto crua. O estado final (sem JS) é a arte pronta.
              gsap.set(steps, { opacity: 0.28 });
              gsap.set(bg, { opacity: 0 });
              gsap.set(media, { scale: 1.14, filter: "blur(10px) saturate(0.15)" });
              gsap.set(caption, { opacity: 0, y: 28 });
              gsap.set(headline, { scale: 0.86 });
              gsap.set(cta, { opacity: 0, y: 14, scale: 0.92 });
              const tl = gsap.timeline({
                defaults: { ease: "none" },
                scrollTrigger: { trigger: demo, start: "top top", end: "+=1900", scrub: 0.6, pin: true, anticipatePin: 1 },
              });
              // 1. Briefing: a foto aparece crua.
              tl.to(steps[0], { opacity: 1, duration: 1 })
                // 2. Contexto: a foto entra em foco.
                .to(steps[1], { opacity: 1, duration: 1 })
                .to(media, { scale: 1.04, filter: "blur(0px) saturate(0.7)", duration: 1 }, "<")
                // 3. Direção visual: fundo vermelho, foto em cor e nome em destaque.
                .to(steps[2], { opacity: 1, duration: 1 })
                .to(bg, { opacity: 1, duration: 1 }, "<")
                .to(media, { scale: 1, filter: "blur(0px) saturate(1.05)", duration: 1 }, "<")
                .to(caption, { opacity: 1, y: 0, duration: 1 }, "<")
                // 4. Refinamento: o nome cresce e a chamada de pedido aparece.
                .to(steps[3], { opacity: 1, duration: 1 })
                .to(headline, { scale: 1, duration: 1 }, "<")
                .to(cta, { opacity: 1, y: 0, scale: 1, duration: 1 }, "<")
                // 5. ChatGPT resume o que a peça ganhou.
                .to(steps[4] ?? {}, { opacity: 1, duration: 1 })
                .to({}, { duration: 0.5 });
            } else {
              steps.forEach((step) =>
                gsap.from(step, { y: 24, opacity: 0, duration: 0.6, ease: "power2.out", scrollTrigger: { trigger: step, start: "top 88%" } }),
              );
              gsap.from(caption, { y: 24, opacity: 0, duration: 0.7, ease: "power2.out", scrollTrigger: { trigger: caption, start: "top 90%" } });
            }
          }

          // Por que usar: cards em sequência, cada ilustração com seu gesto.
          q("why-card").forEach((card, i) => {
            const tl = gsap.timeline({ scrollTrigger: { trigger: card, start: "top 85%" }, defaults: { ease: "power2.out" } });
            tl.from(card, { y: 32, opacity: 0, duration: 0.7, delay: (i % 2) * 0.12 });
            const pop = card.querySelector('[data-motion="why-pop"]');
            if (pop) tl.from(pop, { scale: 0.7, opacity: 0, rotate: -6, duration: 0.6, ease: "back.out(1.7)" }, "-=0.2");
            const tags = card.querySelectorAll('[data-motion="why-tag"]');
            if (tags.length) tl.from(tags, { x: -10, opacity: 0, duration: 0.4, stagger: 0.18 }, "-=0.1");
            const chats = card.querySelectorAll('[data-motion="why-chat"]');
            const typing = card.querySelector('[data-motion="why-typing"]');
            if (chats.length === 2 && typing) {
              tl.from(chats[0], { y: 10, opacity: 0, duration: 0.4 }, "-=0.1")
                .fromTo(typing, { display: "flex", opacity: 0 }, { opacity: 1, duration: 0.25 })
                .to(typing, { opacity: 0, display: "none", duration: 0.2, delay: 0.9 })
                .from(chats[1], { y: 12, scale: 0.94, opacity: 0, transformOrigin: "left bottom", duration: 0.5, ease: "back.out(1.6)" });
            }
            const ticks = card.querySelectorAll('[data-motion="why-tick"]');
            if (ticks.length) tl.from(ticks, { x: -8, opacity: 0.15, duration: 0.35, stagger: 0.22 }, "-=0.1");
          });

          // 3. Oferta: valor antes do preço.
          const items = q("offer-item");
          if (items.length) {
            gsap.from(items, { y: 28, opacity: 0, duration: 0.7, stagger: 0.12, ease: "power2.out", scrollTrigger: { trigger: items[0], start: "top 85%" } });
          }
          const price = q("offer-price")[0];
          if (price) {
            gsap.from(price, { y: 32, opacity: 0, duration: 0.8, ease: "power3.out", scrollTrigger: { trigger: price, start: "top 88%" } });
          }

          // Faixa de exemplos: entrada suave do título.
          q("reveal").forEach((el) =>
            gsap.from(el, { y: 24, opacity: 0, duration: 0.7, ease: "power2.out", scrollTrigger: { trigger: el, start: "top 88%" } }),
          );
        },
      );

      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <div ref={root} className={className}>
      {children}
    </div>
  );
}
