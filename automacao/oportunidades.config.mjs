// Configuração do /oportunidades: edite aqui os pesos, a lista padrão e os filtros.

// Lista usada quando você manda /oportunidades sem palavra-chave
export const KEYWORDS_PADRAO = [
  "mochila escolar",
  "kit escolar",
  "lancheira",
  "estojo escolar",
  "garrafa térmica infantil",
  "material escolar",
];

// Pesos da pontuação (a soma não precisa dar 1; cada métrica é comparada com a melhor do dia)
export const PESOS = {
  vendas: 0.5,     // vendas somadas dos anúncios do grupo (peso alto)
  anuncios: 0.25,  // quantidade de anúncios/lojas (mais anúncios = mais demanda e mais brecha)
  comissao: 0.25,  // comissão média em R$ por venda
};

export const MIN_NOTA = 4.5;          // ignora anúncios com nota abaixo disso (quando a nota existe)
export const MIN_ANUNCIOS = 2;        // grupos com menos anúncios só entram se faltar para completar o top
export const TOP = 10;                // quantos grupos mostrar
export const LINKS_POR_GRUPO = 3;     // melhores links em cada mensagem
export const SIMILARIDADE = 0.55;     // 0 a 1: quão parecidos os nomes precisam ser para virar o mesmo grupo
export const CACHE_HORAS = 6;         // cache por palavra-chave
export const PAGINAS = [[2, 1], [2, 2], [2, 3], [1, 1], [1, 2]]; // [sortType, página]: 2 = vendas, 1 = relevância

// Palavras de marketing que não identificam o produto (saem do nome antes de comparar)
export const PALAVRAS_MARKETING = [
  "promocao", "promo", "oferta", "ofertas", "frete", "gratis", "gratuito", "envio", "rapido", "imediato", "full",
  "barato", "queima", "estoque", "liquidacao", "lancamento", "novo", "nova", "original", "premium", "top", "melhor",
  "mais", "vendido", "vendidos", "hoje", "super", "kit", "combo", "brinde", "qualidade", "importado", "pronta", "entrega",
  "para", "com", "sem", "de", "da", "do", "em", "e", "a", "o", "ou", "por", "no", "na", "um", "uma", "seu", "sua",
];
