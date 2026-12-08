// Perfis/páginas de destino dos vídeos e o que cada um publica.
// Usado pelos scripts de vídeo (teclado no Telegram), pelo bot (botões) e pelo publicar-reels.
import { ehModa } from "../automacao/lib/moda.mjs";
import { MARCA } from "./brand.mjs";

export const PERFIS = [
  { k: "moda", nome: "Look da Moda", emoji: "👗" },
  { k: "achadinhos", nome: "Achadinhos Incríveis", emoji: "🍳" },
  { k: "ofertas", nome: "Minhas Ofertas", emoji: "🎮" },
  { k: "magali", nome: "Magali Silva", emoji: "💄" },
];

const BELEZA = /\b(cabelo|capilar|shampoo|condicionador|m[aá]scara\s+(?:capilar|facial)|chapinha|secador|babyliss|maquiagem|batom|base|corretivo|r[ií]mel|paleta|sombra|blush|pincel|esponja|skincare|s[eé]rum|hidratante|protetor\s+solar|perfume|unha|esmalte|suplemento|whey|col[aá]geno|creatina|vitamina|emagrec|termog[eê]nico|prote[ií]na)\b/i;
const CASA = /\b(capa\s+protetora|cabide|sapateira|guarda[- ]?roupa|cozinha|panela|frigideira|faca|talher|prato|copo|garrafa|pote|marmita|t[aá]bua|utens[ií]lio|forma|assadeira|air\s*fryer|fritadeira|liquidificador|batedeira|ralador|escorredor|organizador|banheiro|chuveiro|toalha|tapete|vaso|lixeira|limpeza|rodo|vassoura|mop|esponja\s+de\s+limpeza|cortina|lavanderia|varal|cesto|gaveta|pia|torneira|prateleira|decora[cç][aã]o|casa)\b/i;

// sugere o perfil pelo título do produto (a ordem importa: moda, beleza, casa; o resto vai pra Minhas Ofertas)
export function sugerirPerfil(titulo = "") {
  const t = String(titulo || "");
  if (!t.trim()) return null;
  if (ehModa(t)) return "moda";
  if (BELEZA.test(t)) return "magali";
  if (CASA.test(t)) return "achadinhos";
  return "ofertas";
}

export const keysDeMascara = (mask) => PERFIS.filter((_, i) => (Number(mask) >> i) & 1).map((p) => p.k);
export const mascaraDe = (keys) => PERFIS.reduce((m, p, i) => (keys.includes(p.k) ? m | (1 << i) : m), 0);

// teclado do vídeo pronto: marca/desmarca os perfis, posta e descarta
export function tecladoPostagem(id, mask = 0, { youtube = true } = {}) {
  const sel = keysDeMascara(mask);
  const rows = [];
  for (let i = 0; i < PERFIS.length; i += 2) {
    rows.push(PERFIS.slice(i, i + 2).map((p, j) => ({
      text: `${sel.includes(p.k) ? "✅" : "⬜"} ${p.emoji} ${p.nome}`,
      callback_data: `pd:${id}:${i + j}:${mask}`,
    })));
  }
  rows.push([{ text: sel.length ? `📤 Postar (${sel.length})` : "📤 Postar (escolha onde)", callback_data: `pgo:${id}:${mask}` }]);
  if (youtube) rows.push([{ text: "▶️ Postar no YouTube", callback_data: `yt:${id}` }]);
  rows.push([{ text: "🗑️ Descartar", callback_data: `nopub:${id}` }]);
  return { inline_keyboard: rows };
}

export const tecladoSugerido = (id, titulo, opts) => {
  // outras marcas (mixdapri) têm um perfil só: botão simples de postar, como antes
  if (MARCA !== "minhasofertas") {
    const rows = [[{ text: "📤 Postar no Instagram", callback_data: `pub:${id}` }]];
    if (opts?.youtube !== false) rows.push([{ text: "▶️ Postar no YouTube", callback_data: `yt:${id}` }]);
    rows.push([{ text: "🗑️ Descartar", callback_data: `nopub:${id}` }]);
    return { inline_keyboard: rows };
  }
  const s = sugerirPerfil(titulo);
  return tecladoPostagem(id, s ? mascaraDe([s]) : 0, opts);
};
