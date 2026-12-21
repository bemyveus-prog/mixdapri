// Lógica do /oportunidades: agrupa anúncios do mesmo produto e pontua cada grupo.
import { PESOS, MIN_NOTA, MIN_ANUNCIOS, SIMILARIDADE, PALAVRAS_MARKETING } from "../oportunidades.config.mjs";

const STOP = new Set(PALAVRAS_MARKETING);

export function tokens(nome) {
  const t = String(nome).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w));
  return new Set(t);
}
const jaccard = (a, b) => {
  if (!a.size || !b.size) return 0;
  let i = 0; for (const x of a) if (b.has(x)) i++;
  return i / (a.size + b.size - i);
};

// ads: [{itemId, name, price, sales, rating, rate, shopName, offerLink, productLink}]
export function agrupa(ads) {
  // anúncio com 0 vendas na API não prova nada (a API chega a mostrar 0 em produto que tem centenas de vendas na página): fica de fora
  const validos = ads.filter((a) => a.price > 0 && a.sales > 0 && (!a.rating || a.rating >= MIN_NOTA));
  validos.sort((a, b) => b.sales - a.sales);
  const grupos = [];
  for (const a of validos) {
    a.comRs = a.price * (a.rate || 0);
    const tk = tokens(a.name);
    const g = grupos.find((x) => jaccard(x.tk, tk) >= SIMILARIDADE);
    if (g) g.ads.push(a); else grupos.push({ tk, rep: a, ads: [a] });
  }
  return grupos.map((g) => {
    const lojas = new Set(g.ads.map((a) => a.shopName));
    const comNota = g.ads.filter((a) => a.rating > 0);
    return {
      nome: g.rep.name,
      ads: g.ads,
      anuncios: g.ads.length,
      lojas: lojas.size,
      vendas: g.ads.reduce((s, a) => s + a.sales, 0),
      precoMin: Math.min(...g.ads.map((a) => a.price)),
      precoMax: Math.max(...g.ads.map((a) => a.price)),
      comRsMedia: g.ads.reduce((s, a) => s + a.comRs, 0) / g.ads.length,
      comPctMedia: g.ads.reduce((s, a) => s + (a.rate || 0), 0) / g.ads.length,
      notaMedia: comNota.length ? comNota.reduce((s, a) => s + a.rating, 0) / comNota.length : 0,
    };
  });
}

export function pontua(grupos) {
  const max = (f) => Math.max(1, ...grupos.map(f));
  const mV = max((g) => g.vendas), mA = max((g) => g.anuncios), mC = max((g) => g.comRsMedia);
  const soma = PESOS.vendas + PESOS.anuncios + PESOS.comissao;
  for (const g of grupos) {
    g.pontos = Math.round((100 * (PESOS.vendas * (g.vendas / mV) + PESOS.anuncios * (g.anuncios / mA) + PESOS.comissao * (g.comRsMedia / mC))) / soma);
  }
  return grupos.sort((a, b) => b.pontos - a.pontos);
}

// top N: dá preferência a grupos com vários anúncios; completa com os de 1 anúncio só se faltar
export function top(grupos, n) {
  const fortes = grupos.filter((g) => g.anuncios >= MIN_ANUNCIOS);
  const resto = grupos.filter((g) => g.anuncios < MIN_ANUNCIOS);
  return [...fortes, ...resto].slice(0, n);
}

// melhores links: maior comissão em R$ entre os de nota boa; um por loja
export function melhoresLinks(g, n) {
  const usados = new Set();
  return [...g.ads].sort((a, b) => b.comRs - a.comRs).filter((a) => (usados.has(a.shopName) ? false : usados.add(a.shopName))).slice(0, n);
}

// nome curto para a busca no Shopee Vídeo: as primeiras palavras que identificam o produto
export function termoBusca(nome, max = 6) {
  return [...tokens(nome)].slice(0, max).join(" ");
}
