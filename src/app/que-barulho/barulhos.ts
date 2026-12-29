// Gerado a partir de sistema-lkt/workspaces/projetos-internos/que-barulho-e-esse/04-entregaveis/conteudo.py
// Revisão do mecânico pendente.
export type Urgencia = "verde" | "amarelo" | "vermelho";
export const quando = [
  {
    "id": "frear",
    "label": "Quando eu freio"
  },
  {
    "id": "virar",
    "label": "Quando eu viro o volante"
  },
  {
    "id": "lombada",
    "label": "Em lombada ou buraco"
  },
  {
    "id": "andando",
    "label": "Andando, e muda com a velocidade"
  },
  {
    "id": "ligar",
    "label": "Quando ligo o carro"
  },
  {
    "id": "motor",
    "label": "Com o motor ligado ou acelerando"
  },
  {
    "id": "moto",
    "label": "Na moto"
  }
];
export const barulhos: { n: number; quando: string; titulo: string; som: string; urg: Urgencia; urgTxt: string; reconhecer: string; podeSer: string }[] = [
  {
    "n": 1,
    "quando": "frear",
    "titulo": "Chiado fino ao frear",
    "som": "IIIIIH",
    "urg": "amarelo",
    "urgTxt": "Marque a oficina nos próximos dias.",
    "reconhecer": "Um chiado fino, tipo apito, que aparece quando você pisa no freio e some quando solta o pedal.",
    "podeSer": "Pastilha chegando ao fim; pastilha nova assentando; poeira ou umidade."
  },
  {
    "n": 2,
    "quando": "frear",
    "titulo": "Metal raspando ao frear",
    "som": "RRRRRR",
    "urg": "vermelho",
    "urgTxt": "Não siga viagem. Vá devagar até a oficina mais perto ou chame o guincho.",
    "reconhecer": "Um ruído grosso de metal esfregando em metal, tipo lixa, quando você pisa no freio. Às vezes o pedal treme.",
    "podeSer": "A pastilha acabou e a base de metal dela está raspando no disco; uma pedrinha presa entre o disco e a chapa de proteção da roda."
  },
  {
    "n": 3,
    "quando": "virar",
    "titulo": "Estalos ao virar e acelerar",
    "som": "TEC TEC TEC",
    "urg": "amarelo",
    "urgTxt": "Marque a oficina nesta semana.",
    "reconhecer": "Estalos seguidos quando você vira o volante e acelera ao mesmo tempo, como ao sair de uma vaga. Em linha reta, some.",
    "podeSer": "Junta homocinética gasta; quase sempre começa com a coifa rasgada."
  },
  {
    "n": 4,
    "quando": "lombada",
    "titulo": "Toc seco na lombada",
    "som": "TOC!",
    "urg": "amarelo",
    "urgTxt": "Marque a oficina nas próximas semanas. Vira vermelho se a direção mudar.",
    "reconhecer": "Um toc ou cloc seco e curto, vindo de baixo do carro, em lombada, buraco ou paralelepípedo. No asfalto liso não aparece.",
    "podeSer": "Bieleta gasta, uma haste pequena da suspensão; bucha da bandeja; pivô com folga."
  },
  {
    "n": 5,
    "quando": "lombada",
    "titulo": "Batida forte e carro balançando",
    "som": "BUM",
    "urg": "amarelo",
    "urgTxt": "Marque a oficina logo. Vira vermelho se a direção ficar solta.",
    "reconhecer": "Uma batida grave na lombada, e depois o carro continua balançando, como barco. Em curva parece que o carro deita.",
    "podeSer": "Amortecedor fraco ou vazando; batente ou coxim do amortecedor gasto."
  },
  {
    "n": 6,
    "quando": "virar",
    "titulo": "Gemido ao girar o volante",
    "som": "UUUUUM",
    "urg": "amarelo",
    "urgTxt": "Marque a oficina nos próximos dias. Vira vermelho se o volante ficar pesado.",
    "reconhecer": "Um gemido ou zumbido que aparece quando você gira o volante, mais forte com o carro parado ou em manobra.",
    "podeSer": "Fluido da direção hidráulica baixo, às vezes por vazamento; bomba da direção hidráulica gasta; correia patinando (veja o barulho 9)."
  },
  {
    "n": 7,
    "quando": "andando",
    "titulo": "Ronco que aumenta com a velocidade",
    "som": "UÓÓÓÓM",
    "urg": "amarelo",
    "urgTxt": "Marque a oficina nos próximos dias.",
    "reconhecer": "Um ronco contínuo, tipo avião, que cresce conforme o carro anda mais rápido. Não muda se você acelerar parado.",
    "podeSer": "Rolamento de roda gasto; pneu com desgaste irregular, que também ronca."
  },
  {
    "n": 8,
    "quando": "andando",
    "titulo": "Tic-tic no ritmo da roda",
    "som": "TIC TIC TIC",
    "urg": "verde",
    "urgTxt": "Olhe com o carro parado. Vira vermelho se o pneu murchar.",
    "reconhecer": "Um tic-tic que acompanha a roda: devagar quando o carro anda devagar, rápido quando acelera.",
    "podeSer": "Pedra ou prego preso no pneu; calota ou enfeite da roda solto."
  },
  {
    "n": 9,
    "quando": "ligar",
    "titulo": "Grito agudo ao ligar o carro",
    "som": "IIIIIIÉ",
    "urg": "amarelo",
    "urgTxt": "Marque a oficina nos próximos dias. Vira vermelho com luz da bateria ou temperatura alta.",
    "reconhecer": "Um grito agudo no motor logo que você liga o carro, pior em dia frio ou úmido, que pode sumir depois de alguns minutos.",
    "podeSer": "Correia dos acessórios ressecada ou frouxa, patinando; tensor ou polia da correia gasto."
  },
  {
    "n": 10,
    "quando": "motor",
    "titulo": "Tec-tec rápido no motor",
    "som": "TEC-TEC-TEC",
    "urg": "amarelo",
    "urgTxt": "Olhe o óleo hoje. Vira vermelho se a luz do óleo acender.",
    "reconhecer": "Um tec-tec metálico e rápido no motor, que acompanha a aceleração. Pode aparecer mais no motor frio.",
    "podeSer": "Óleo baixo ou vencido; tuchos ou peças do cabeçote gastos."
  },
  {
    "n": 11,
    "quando": "motor",
    "titulo": "Batida grave dentro do motor",
    "som": "TÓM TÓM",
    "urg": "vermelho",
    "urgTxt": "Desligue o motor em local seguro e chame o guincho.",
    "reconhecer": "Uma batida grave e ritmada, vinda de dentro do motor, que fica mais rápida e mais forte quando você acelera.",
    "podeSer": "Desgaste interno sério, como bronzina ou biela; só o mecânico diferencia de outros ruídos do motor."
  },
  {
    "n": 12,
    "quando": "motor",
    "titulo": "Ronco alto de escapamento",
    "som": "BRRRRRUM",
    "urg": "amarelo",
    "urgTxt": "Marque a oficina nos próximos dias. Vira vermelho com cheiro de fumaça dentro do carro.",
    "reconhecer": "O carro ficou barulhento, com ronco alto que vem de baixo ou de trás, maior quando você acelera.",
    "podeSer": "Furo no escapamento ou no silencioso; junta ou abraçadeira solta."
  },
  {
    "n": 13,
    "quando": "moto",
    "titulo": "Corrente batendo",
    "som": "PLÁ-PLÁ",
    "urg": "amarelo",
    "urgTxt": "Ajuste a corrente nos próximos dias.",
    "reconhecer": "Um batido solto embaixo da moto, do lado da corrente, que piora em buraco e quando você acelera e solta.",
    "podeSer": "Corrente frouxa; coroa e pinhão gastos, que deixam a corrente folgar mais rápido."
  },
  {
    "n": 14,
    "quando": "moto",
    "titulo": "Corrente chiando ou rangendo",
    "som": "RRRIC-RRRIC",
    "urg": "verde",
    "urgTxt": "Limpe e lubrifique a corrente.",
    "reconhecer": "Um chiado ou rangido contínuo vindo da corrente, que aumenta com a velocidade. Costuma aparecer depois de chuva.",
    "podeSer": "Corrente seca ou suja; elos travados, que passam duros pela coroa."
  },
  {
    "n": 15,
    "quando": "moto",
    "titulo": "Estalo seco na transmissão",
    "som": "TÉC!",
    "urg": "vermelho",
    "urgTxt": "Leve à oficina antes de rodar mais.",
    "reconhecer": "Um estalo seco e forte, como uma batida de metal, quando você sai com a moto ou reduz a marcha.",
    "podeSer": "Folga grande na corrente; dentes da coroa ou do pinhão gastos."
  },
  {
    "n": 16,
    "quando": "moto",
    "titulo": "Tique-taque no motor",
    "som": "TIC-TIC-TIC",
    "urg": "amarelo",
    "urgTxt": "Marque a oficina nos próximos dias.",
    "reconhecer": "Um tique-taque metálico e ritmado na parte de cima do motor, que acompanha a aceleração.",
    "podeSer": "Folga nas válvulas, que precisam de regulagem; óleo abaixo do nível."
  },
  {
    "n": 17,
    "quando": "moto",
    "titulo": "Chiado constante na roda",
    "som": "ZZZIIII",
    "urg": "amarelo",
    "urgTxt": "Marque a oficina nos próximos dias.",
    "reconhecer": "Um chiado ou zunido que não para, vindo de uma das rodas, e que muda com a velocidade.",
    "podeSer": "Rolamento da roda gasto; pastilha de freio vitrificada (endurecida pelo calor)."
  },
  {
    "n": 18,
    "quando": "moto",
    "titulo": "Freio da moto chiando ou raspando",
    "som": "IIIIH / CRRRR",
    "urg": "amarelo",
    "urgTxt": "Troque a pastilha logo. Se raspar metal, é vermelho.",
    "reconhecer": "Um chiado fino quando você aperta o freio. Se virou um raspado de metal, a pastilha acabou.",
    "podeSer": "Pastilha ou lona chegando ao fim; poeira ou umidade, se só chia na primeira freada do dia."
  }
];
