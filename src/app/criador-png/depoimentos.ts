// Depoimentos REAIS de compradores do Criador PNG.
//
// Regra: só entra aqui o que um cliente de verdade disse, com autorização para
// publicar (nome completo ou só o primeiro nome, como ele preferir). Nada
// inventado, editado para parecer melhor ou montado a partir de outra pessoa.
// Enquanto a lista estiver vazia, a seção não aparece na página.
//
// `mensagens`: o texto exato que o cliente mandou (uma linha por balão).
// `print` (opcional): o print original enviado, salvo em /public/criador-png/depoimentos/.

export type Depoimento = {
  nome: string;
  negocio: string;
  cidade?: string;
  mensagens: string[];
  print?: { src: string; width: number; height: number; alt: string };
};

export const depoimentos: Depoimento[] = [];

// Conteúdo de marcação para testar layout e animação (?teste=depoimentos).
// Propositalmente genérico: não se parece com depoimento real e nunca deve
// ser exibido como se fosse.
export const depoimentosDeTeste: Depoimento[] = [
  { nome: "[Nome do cliente]", negocio: "[Tipo de negócio]", cidade: "[Cidade]", mensagens: ["[Primeira mensagem real do cliente]", "[Segunda mensagem, se houver]"] },
  { nome: "[Nome do cliente]", negocio: "[Tipo de negócio]", cidade: "[Cidade]", mensagens: ["[Depoimento real aqui]"] },
  { nome: "[Nome do cliente]", negocio: "[Tipo de negócio]", mensagens: ["[Depoimento real aqui]", "[Pode ter mais de um balão]", "[Até três fica bom]"] },
];
