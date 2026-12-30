"use client";
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/motion/gsap-client";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/**
 * Substitui as duas seções que diziam a mesma coisa duas vezes ("Ciclo do
 * ecossistema" e "Jornada: como a Lokat OS resolve" — ambas uma grade de
 * cards com ícone + frase curta). Em vez de repetir o conceito num grid
 * estático, conta UMA sequência contínua ligada à rolagem: conversa com
 * cliente → registro/contexto → diagnóstico → decisão vira trabalho →
 * execução acompanhada → nova oportunidade (fecha o ciclo). Cliente e
 * mensagens são ilustrativos — rotulado na tela, sem número/resultado
 * inventado.
 *
 * Com prefers-reduced-motion, não usa pin/scrub: as 6 cenas viram blocos
 * estáticos empilhados, lidos na rolagem normal — mesmo conteúdo, sem o
 * efeito de cena presa na tela.
 */

const S = {
  mono: { fontFamily: "'Space Mono', monospace" } as React.CSSProperties,
  grotesk: { fontFamily: "'Space Grotesk', sans-serif" } as React.CSSProperties,
};

type Scene = {
  id: string;
  kicker: string;
  title: string;
  color: string;
  render: () => React.ReactNode;
};

function ChatBubble({ text, align = "left" }: { text: string; align?: "left" | "right" }) {
  return (
    <div style={{ display: "flex", justifyContent: align === "right" ? "flex-end" : "flex-start" }}>
      <div
        style={{
          ...S.grotesk, fontSize: ".85rem", lineHeight: 1.5, color: "#dcdce4",
          background: align === "right" ? "#7b6ef622" : "#1a1a28",
          border: `1px solid ${align === "right" ? "#7b6ef640" : "#2a2a3a"}`,
          borderRadius: 12, padding: ".7rem 1rem", maxWidth: "min(340px, 80vw)",
        }}
      >
        {text}
      </div>
    </div>
  );
}

function FieldRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", gap: ".6rem", padding: ".4rem 0", borderBottom: "1px solid #22222f" }}>
      <span style={{ ...S.mono, fontSize: ".55rem", letterSpacing: ".08em", textTransform: "uppercase", color: "#55556a", flexShrink: 0, width: 92 }}>{label}</span>
      <span style={{ ...S.grotesk, fontSize: ".78rem", color: "#c8c8d4" }}>{value}</span>
    </div>
  );
}

function TaskChip({ label, status, color }: { label: string; status: string; color: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#16161f", border: "1px solid #22222f", borderRadius: 8, padding: ".55rem .75rem" }}>
      <span style={{ ...S.grotesk, fontSize: ".76rem", color: "#c8c8d4" }}>{label}</span>
      <span style={{ ...S.mono, fontSize: ".5rem", letterSpacing: ".06em", textTransform: "uppercase", color, background: `${color}18`, padding: ".15rem .5rem", borderRadius: 4, flexShrink: 0 }}>{status}</span>
    </div>
  );
}

const SCENES: Scene[] = [
  {
    id: "conversa", kicker: "01 · Conversa", title: "O cliente traz uma necessidade", color: "#7b6ef6",
    render: () => (
      <div style={{ display: "flex", flexDirection: "column", gap: ".6rem" }}>
        <ChatBubble text="Nossas vendas de fim de semana caíram e não sei por quê." />
        <ChatBubble align="right" text="Vamos levantar o contexto antes de decidir qualquer coisa." />
      </div>
    ),
  },
  {
    id: "registro", kicker: "02 · Registro", title: "A equipe registra o contexto e o que precisa investigar", color: "#6366f1",
    render: () => (
      <div style={{ background: "#0f0f1c", border: "1px solid #1e1e30", borderRadius: 10, padding: "1rem" }}>
        <FieldRow label="Cliente" value="Loja de roupas de bairro" />
        <FieldRow label="Contexto" value="Queda nas vendas de sábado e domingo" />
        <FieldRow label="A investigar" value="Posts recentes, tráfego da loja, concorrência" />
      </div>
    ),
  },
  {
    id: "diagnostico", kicker: "03 · Diagnóstico", title: "O diagnóstico aponta uma direção", color: "#a855f7",
    render: () => (
      <div style={{ background: "#7b6ef612", border: "1px solid #7b6ef630", borderRadius: 10, padding: "1rem" }}>
        <span style={{ ...S.mono, fontSize: ".55rem", letterSpacing: ".1em", textTransform: "uppercase", color: "#a855f7" }}>Achado</span>
        <p style={{ ...S.grotesk, fontSize: ".82rem", color: "#d8d4ff", lineHeight: 1.6, marginTop: ".4rem" }}>
          Os posts de fim de semana pararam de sair há três semanas — é o ponto mais provável pra começar.
        </p>
      </div>
    ),
  },
  {
    id: "decisao", kicker: "04 · Decisão", title: "A decisão chega à equipe como trabalho organizado", color: "#3b82f6",
    render: () => (
      <div style={{ display: "flex", flexDirection: "column", gap: ".5rem" }}>
        <TaskChip label="Calendário de conteúdo de sábado" status="A fazer" color="#f59e0b" />
        <TaskChip label="Revisão da campanha paga" status="Em andamento" color="#3b82f6" />
      </div>
    ),
  },
  {
    id: "execucao", kicker: "05 · Execução", title: "A operação roda e o histórico fica registrado", color: "#10b981",
    render: () => (
      <div style={{ background: "#0f0f1c", border: "1px solid #1e1e30", borderRadius: 10, padding: "1rem", display: "flex", alignItems: "center", gap: ".75rem" }}>
        <div style={{ width: 28, height: 28, borderRadius: "50%", background: "#10b98122", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <div style={{ width: 9, height: 9, borderRadius: 2, background: "#10b981" }} />
        </div>
        <span style={{ ...S.grotesk, fontSize: ".8rem", color: "#c8c8d4" }}>Post de sábado publicado — registrado no histórico da conta</span>
      </div>
    ),
  },
  {
    id: "oportunidade", kicker: "06 · Nova oportunidade", title: "O histórico vira a próxima pergunta do cliente", color: "#059669",
    render: () => (
      <div style={{ display: "flex", flexDirection: "column", gap: ".6rem" }}>
        <ChatBubble text="O movimento de sábado melhorou. E se testarmos entrega no mesmo dia?" />
      </div>
    ),
  },
];

function bump(p: number, inStart: number, inEnd: number, outStart: number, outEnd: number) {
  if (p <= inStart) return 0;
  if (p < inEnd) return (p - inStart) / (inEnd - inStart);
  if (p < outStart) return 1;
  if (p < outEnd) return 1 - (p - outStart) / (outEnd - outStart);
  return 0;
}

export function Storytelling() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const sceneRefs = useRef<(HTMLDivElement | null)[]>([]);
  const progressBarRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const reducedMotionNow = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotionNow) return; // sem pin/scrub -- o JSX abaixo já renderiza tudo empilhado e estático.

    const mobileNow = typeof window !== "undefined" && (window.innerWidth < 768 || navigator.maxTouchPoints > 0);
    const n = SCENES.length;
    const slice = 1 / n;
    // Margem de crossfade entre cenas -- cada cena "segura" no centro da
    // sua fatia e funde com a vizinha nas bordas, sem hiato nem choque.
    const fade = slice * 0.32;

    gsap.set(sceneRefs.current, { opacity: 0, y: 14 });

    const st = ScrollTrigger.create({
      trigger: sectionRef.current,
      start: "top top",
      end: () => `+=${window.innerHeight * (mobileNow ? n * 0.9 : n * 1.15)}`,
      pin: true,
      scrub: 0.5,
      onUpdate: (self) => {
        const p = self.progress;
        if (progressBarRef.current) gsap.set(progressBarRef.current, { scaleX: p, transformOrigin: "left center" });
        SCENES.forEach((_, i) => {
          const start = i * slice;
          const end = start + slice;
          const v = bump(p, start, start + fade, end - fade, end);
          const el = sceneRefs.current[i];
          if (el) gsap.set(el, { opacity: v, y: (1 - v) * 14, pointerEvents: v > 0.5 ? "auto" : "none" });
        });
      },
    });

    return () => st.kill();
  }, { scope: sectionRef });

  return (
    <section ref={sectionRef} style={{ position: "relative", background: "#111", overflow: "hidden" }}>
      {/* ── Versão com movimento: cenas empilhadas no mesmo lugar, uma
          por vez, controladas pelo scroll (JS acima). ── */}
      <div
        className="motion-safe-only"
        style={{ height: "100vh", alignItems: "center", justifyContent: "center", padding: "0 1.25rem" }}
      >
        <div style={{ position: "relative", width: "100%", maxWidth: 560 }}>
          <div style={{ textAlign: "center", marginBottom: "1.75rem" }}>
            <span style={{ ...S.mono, fontSize: ".58rem", letterSpacing: ".18em", textTransform: "uppercase", color: "#55556a" }}>
              Como a LOKAT OS acompanha um cliente — exemplo ilustrativo
            </span>
          </div>

          <div style={{ position: "relative", minHeight: 170 }}>
            {SCENES.map((scene, i) => (
              <div
                key={scene.id}
                ref={(el) => { sceneRefs.current[i] = el; }}
                style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", gap: ".9rem" }}
              >
                <div>
                  <span style={{ ...S.mono, fontSize: ".58rem", letterSpacing: ".12em", textTransform: "uppercase", color: scene.color, fontWeight: 700 }}>{scene.kicker}</span>
                  <h3 style={{ ...S.grotesk, fontSize: "clamp(1rem, 2.6vw, 1.35rem)", fontWeight: 700, color: "#f0f0f0", marginTop: ".35rem", lineHeight: 1.3 }}>{scene.title}</h3>
                </div>
                {scene.render()}
              </div>
            ))}
          </div>

          <div style={{ marginTop: "2.5rem", height: 2, background: "#222230", borderRadius: 2, overflow: "hidden" }}>
            <div ref={progressBarRef} style={{ height: "100%", width: "100%", background: "#7b6ef6", transform: "scaleX(0)" }} />
          </div>
        </div>
      </div>

      {/* ── Versão sem movimento (prefers-reduced-motion ou JS desabilitado):
          as mesmas 6 cenas, uma embaixo da outra, leitura normal. Fica
          visualmente escondida via CSS quando o movimento roda (acima). ── */}
      <noscript />
      <div className="lk-storytelling-static" style={{ maxWidth: 560, margin: "0 auto", padding: "4rem 1.25rem" }}>
        <div style={{ textAlign: "center", marginBottom: "2.5rem" }}>
          <span style={{ ...S.mono, fontSize: ".58rem", letterSpacing: ".18em", textTransform: "uppercase", color: "#55556a" }}>
            Como a LOKAT OS acompanha um cliente — exemplo ilustrativo
          </span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "2.5rem" }}>
          {SCENES.map((scene) => (
            <div key={scene.id} style={{ display: "flex", flexDirection: "column", gap: ".9rem" }}>
              <div>
                <span style={{ ...S.mono, fontSize: ".58rem", letterSpacing: ".12em", textTransform: "uppercase", color: scene.color, fontWeight: 700 }}>{scene.kicker}</span>
                <h3 style={{ ...S.grotesk, fontSize: "clamp(1rem, 2.6vw, 1.35rem)", fontWeight: 700, color: "#f0f0f0", marginTop: ".35rem", lineHeight: 1.3 }}>{scene.title}</h3>
              </div>
              {scene.render()}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
