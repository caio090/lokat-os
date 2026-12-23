import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const componentPath = resolve("src/app/criador-png/conversas-section.tsx");
const stylesPath = resolve("src/app/criador-png/landing.module.css");

const component = readFileSync(componentPath, "utf8");
const styles = readFileSync(stylesPath, "utf8");

const cardMatch = component.match(/function Card\\([\\s\\S]*?\\n\\}/);
if (!cardMatch) {
  throw new Error("Não foi possível localizar o componente Card das conversas do Criador PNG.");
}

const figureMatch = cardMatch[0].match(/<figure\\b[^>]*>([\\s\\S]*?)<\\/figure>/);
if (!figureMatch) {
  throw new Error("O Card das conversas precisa manter a estrutura figure.");
}

const contentWithoutImage = figureMatch[1].replace(/<Image\\b[\\s\\S]*?\\/>/g, "").trim();
if (contentWithoutImage.length > 0) {
  throw new Error(
    "Bloqueado: os cards de conversa do Criador PNG aceitam somente a imagem. Não adicione selos, etiquetas, legendas ou textos sobre os prints.",
  );
}

if (/<Image\\b/.test(contentWithoutImage)) {
  throw new Error("Estrutura inválida no card de conversa.");
}

if (/\\.convBadge\\b|\\.convCard::(?:before|after)/.test(styles)) {
  throw new Error(
    "Bloqueado: não adicione selo ou conteúdo decorativo sobre os prints na área de conversas do Criador PNG.",
  );
}

console.log("QA Criador PNG: cards de conversa sem selos, etiquetas ou textos sobrepostos.");
