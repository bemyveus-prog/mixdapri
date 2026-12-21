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
  vendas: 0.4,     // vendas somadas do grupo (dentro da faixa MIN_VENDAS..MAX_VENDAS, mais vendas = demanda mais provada)
  anuncios: 0.35,  // quantidade de anúncios/lojas (mais anúncios = mais demanda e mais brecha)
  comissao: 0.25,  // comissão média em R$ por venda
};

export const MIN_NOTA = 4.5;          // ignora anúncios com nota abaixo disso (quando a nota existe)
export const MIN_ANUNCIOS = 2;        // grupos com menos anúncios só entram se faltar para completar o top
export const TOP = 10;                // quantos grupos mostrar
export const LINKS_POR_GRUPO = 3;     // melhores links em cada mensagem
export const SIMILARIDADE = 0.55;     // 0 a 1: quão parecidos os nomes precisam ser para virar o mesmo grupo
export const CACHE_HORAS = 6;         // cache por palavra-chave
// Produtos com poucas vendas (pouca concorrência de vídeo de afiliado). Vale para o grupo inteiro (soma dos anúncios).
// No bot dá para mudar na hora: /oportunidades mochila escolar até 200 vendas
export const MAX_VENDAS = 100;
export const MIN_VENDAS = 10;         // abaixo disso quase não há demanda comprovada
// Quantas páginas (de 50 anúncios) buscar em cada ordenação. Produto com poucas vendas não aparece no topo
// da ordenação por vendas, então varremos a relevância mais fundo e também comissão e menor preço.
// sortType: 1 = relevância, 2 = vendas, 4 = menor preço, 5 = maior comissão
export const PAGINAS_POR_ORDEM = { 1: 8, 5: 4, 4: 3 };
export const CACHE_VENDAS_ATE = 1000; // no cache guardamos só anúncios até esse nº de vendas (economiza espaço)

// Palavras de marketing que não identificam o produto (saem do nome antes de comparar)
export const PALAVRAS_MARKETING = [
  "promocao", "promo", "oferta", "ofertas", "frete", "gratis", "gratuito", "envio", "rapido", "imediato", "full",
  "barato", "queima", "estoque", "liquidacao", "lancamento", "novo", "nova", "original", "premium", "top", "melhor",
  "mais", "vendido", "vendidos", "hoje", "super", "kit", "combo", "brinde", "qualidade", "importado", "pronta", "entrega",
  "para", "com", "sem", "de", "da", "do", "em", "e", "a", "o", "ou", "por", "no", "na", "um", "uma", "seu", "sua",
];
