// Narração curta (até ~300 caracteres) a partir dos dados do produto e do texto que veio no grupo.
// Com ANTHROPIC_API_KEY usa o Claude (padrão: Haiku, barato); sem a chave, usa um modelo de texto.
import { brl, salesLabel, shortName } from "./textos.mjs";
import { claude } from "./ia.mjs";

const env = (k, d = "") => (process.env[k] ?? "").trim() || d;

function modelo(p) {
  const nome = shortName(p.name, 6);
  const ganchos = [`Para tudo e olha esse achadinho: ${nome}!`, `Sabe aquele achado que facilita a vida? ${nome}!`, `Eu não sabia que precisava disso até ver: ${nome}!`];
  const g = ganchos[Math.floor(Date.now() / 3600000) % ganchos.length];
  return `${g} ${p.price ? "Tá com um preço ótimo, aproveita enquanto dura." : "Corre pra ver."}`;
}

// Biblioteca de ganchos do Jonas (15): prender a atenção nos primeiros segundos. Adaptar ao produto, nunca copiar literal.
export const GANCHOS = [
  { nome: "criatividade", modelo: "Tragam um prêmio para quem inventou isto aqui!" },
  { nome: "surpresa", modelo: "Estou me sentindo até meio bobo, achava que precisava ser rico para ter um desses!" },
  { nome: "estética", modelo: "Me diga se este produto não parece que saiu do Pinterest!" },
  { nome: "arrependimento", modelo: "Comprei isto e me arrependi... de não ter comprado antes!" },
  { nome: "curiosidade", modelo: "Não acredito que ainda não tem um desses!" },
  { nome: "comparação", modelo: "Este barato é bom, mas este outro me surpreendeu!" },
  { nome: "detalhe", modelo: "Deixe-me mostrar o detalhe mais interessante deste produto!" },
  { nome: "surpresa com preço", modelo: "Eu não esperava isso de um produto tão barato!" },
  { nome: "tendência", modelo: "Agora finalmente entendi o sucesso deste produto!" },
  { nome: "desejo", modelo: "Consegui encontrar o produto que todo mundo está procurando!" },
  { nome: "simplicidade", modelo: "Como uma coisa tão simples consegue resolver tantos problemas?" },
  { nome: "alternativa", modelo: "Não compre este produto mais caro antes de conhecer este!" },
  { nome: "quebra de expectativa", modelo: "Parece algo simples até você começar a usar!" },
  { nome: "oportunidade", modelo: "Se já estava barato antes, olha o preço agora!" },
  { nome: "transformação", modelo: "Olha a diferença quando eu uso este produto!" },
];
// Biblioteca de formatos (15): como desenvolver o vídeo
export const FORMATOS = [
  { nome: "Antes e depois", como: "mostrar a situação anterior e a transformação" },
  { nome: "Demonstração noturna", como: "mostrar como o produto funciona em condições reais" },
  { nome: "Vale a pena?", como: "avaliar os pontos positivos e o custo-benefício" },
  { nome: "Comparação", como: "comparar dois produtos, modelos ou preços" },
  { nome: "Identificação", como: "apresentar um problema que o produto pode ajudar a resolver" },
  { nome: "Três motivos", como: "apresentar três características ou vantagens" },
  { nome: "O que ninguém conta", como: "revelar um detalhe importante antes da compra" },
  { nome: "Erros comuns", como: "mostrar o que não fazer durante o uso ou instalação" },
  { nome: "POV", como: "criar uma situação cotidiana em que o produto aparece" },
  { nome: "Unboxing", como: "abrir a embalagem e apresentar o produto" },
  { nome: "Teste real", como: "testar o funcionamento e mostrar o resultado" },
  { nome: "Detalhes de perto", como: "mostrar acabamento, textura, componentes e características" },
  { nome: "Comparação de opções", como: "comparar cores, tamanhos ou modelos disponíveis" },
  { nome: "Ranking", como: "comparar e classificar diferentes modelos" },
  { nome: "Experiência de uso", como: "mostrar como o produto está depois de determinado período de utilização" },
];
// Biblioteca de CTAs (10): como terminar convidando ao clique
export const CTAS = [
  { nome: "Valor percebido", como: "mostrar por que vale o preço" },
  { nome: "Oferta", como: "destacar uma promoção real (só se houver dado real nas informações)" },
  { nome: "Quebra de objeção", como: "responder à dúvida que impede a compra" },
  { nome: "Demonstração", como: "reforçar o resultado que acabou de mostrar" },
  { nome: "Detalhe irresistível", como: "destacar o diferencial mais interessante" },
  { nome: "Identificação", como: "falar diretamente com quem precisa do produto" },
  { nome: "Alternativa inteligente", como: "mostrar por que o produto pode facilitar a rotina" },
  { nome: "Experiência pessoal", como: "contar o que mais gostou (sem dizer que comprou/usou)" },
  { nome: "Conexão com o problema", como: "retomar o problema apresentado no início" },
  { nome: "Convite natural", como: "convidar a pessoa a conferir o produto" },
];
const sorteia = (l) => l[Math.floor(Math.random() * l.length)];
const FECHOS_ANTIGOS = [
  "convite curto para conferir o preço de hoje, sem mencionar valor",
  "frase de efeito curta e original sobre como a rotina fica melhor (crie uma frase nova, não use clichês)",
  "urgência leve e honesta sobre o preço poder mudar, sem prometer estoque acabando",
  "chamada para mandar para alguém que precisa disso",
  "frase direta de recomendação, curta e confiante",
];

// ---------- Estrategista de vendas (prompt mestre do Jonas): análise psicológica + 3 a 5 gatilhos por produto ----------
export const GATILHOS = ["Curiosidade", "FOMO", "Prova social", "Identificação", "Aversão à perda", "Ancoragem", "Antecipação", "Demonstração",
  "Especificidade", "Efeito manada", "Reciprocidade", "Redução de risco", "Efeito Zeigarnik", "Linguagem sensorial", "Transformação"];
// a última análise feita (para mostrar no Telegram junto do vídeo)
export let ultimaAnalise = null;

export async function gerarNarracao(p, { contexto = "", max = 380, generico = false, tiktok = false, log = console.log } = {}) {
  const key = env("ANTHROPIC_API_KEY");
  if (!key) { log("  narração: modelo de texto (sem ANTHROPIC_API_KEY)"); return modelo(p); }
  // variedade: um estilo de abertura e um gatilho "sugerido" sorteados (a IA usa se combinar com o produto)
  const gancho = sorteia(GANCHOS), formato = sorteia(FORMATOS), cta = sorteia(CTAS);
  const sugerido = GATILHOS[Math.floor(Math.random() * GATILHOS.length)];
  const prompt = `Você é um estrategista profissional de marketing, copywriting, comportamento do consumidor e vendas online. Sua especialidade é transformar produtos comuns em ofertas desejáveis com psicologia de consumo, storytelling, persuasão ÉTICA e retenção de vídeos curtos.

PRODUTO: "${p.name}"
INFORMAÇÕES QUE VIERAM JUNTO (podem trazer descrição ou o que aparece nas fotos/vídeo): """${String(contexto).slice(0, 900)}"""

1) ANÁLISE (antes de escrever): categoria, público provável, principal dor/problema que resolve, desejo oculto, benefício mais desejável, diferencial, principal objeção de compra e por que alguém compraria.

2) GATILHOS: escolha de 3 a 5 desta lista, os que MAIS combinam com a categoria: ${GATILHOS.join(", ")}.
Se fizer sentido para este produto, inclua "${sugerido}" (se não combinar, ignore). Os gatilhos devem soar naturais na fala.
Por categoria: BELEZA E MODA → identificação, autoestima, desejo, linguagem sensorial, transformação realista. CASA E COZINHA → praticidade, demonstração, economia de tempo, solução de problema do dia a dia. ELETRÔNICOS → curiosidade, especificidade, demonstração, redução de risco. SAÚDE E BEM-ESTAR → informação responsável, confiança, características verificáveis, NUNCA prometa cura ou resultado médico. ACESSÓRIOS → identificação, estilo, praticidade, custo-benefício. INFANTIS → praticidade para os responsáveis, utilidade e segurança só se comprovada.
PROIBIDO: inventar escassez, estoque acabando, avaliações, números de vendas, preços, resultados ou características que não estejam no nome/informações acima. FOMO, prova social, efeito manada e ancoragem só se houver dado real nas informações (se não houver, não use).

3) HOOK (primeiros 3 segundos): interrompa a rolagem com um dos gatilhos escolhidos, começando direto pelo desejo, dor ou curiosidade. Gancho sorteado (adapte ao produto, não copie literal e não use se ficar forçado): ${gancho.nome}, "${gancho.modelo}". Nunca comece com "Olá", "Hoje vim mostrar", "Você conhece esse produto?".${tiktok ? "\nFORMATO TIKTOK SHOP: abra pelo PROBLEMA ou pelo RESULTADO que a pessoa vê (nunca pelo nome do produto), mostre o produto em uso, responda UMA objeção comum e termine pedindo para tocar no produto marcado no vídeo. Sem citar Shopee, Instagram, TikTok, link na bio, Telegram ou cupom." : ""}

4) NARRAÇÃO (texto que a voz vai ler), no método Jonas: GANCHO (0 a 3 s) → DESENVOLVIMENTO (3 a 15 s: produto, detalhes, benefícios e demonstração) → DESEJO (15 a 20 s: a pessoa percebe o valor e se imagina com o produto na rotina) → CTA (últimos segundos).
Formato de vídeo sorteado: "${formato.nome}" (${formato.como}); use se combinar com o produto, senão escolha o formato que melhor mostra este produto.
CTA sorteado: "${cta.nome}" (${cta.como}); termine com um convite natural para conferir o produto${tiktok ? " tocando no produto marcado no vídeo" : " aqui embaixo"}. Sem pressão, sem urgência falsa.
Deve parecer uma recomendação espontânea de uma pessoa, não propaganda tradicional. Cada frase precisa ajudar na decisão; sem repetir benefício; venda o benefício, não só descreva o objeto. Apresente só características reais do produto.
Não fale de cupom, seguir ou comentar${generico || tiktok ? ", nem cite loja ou plataforma (Amazon, Shopee etc.)" : ""}.
- No máximo ${max} caracteres (${max <= 160 ? "1 ou 2 frases curtas" : "vídeo de 20 a 25 s"}), linguagem falada do Brasil, frases curtas, ritmo rápido.
- Não diga que você comprou ou usa o produto. Não fale de nota, avaliações, vendas nem preço exato.
- Expressões proibidas (gastas): "para tudo", "olha isso", "cansada de", "cansado de", "cansou de", "aproveita enquanto", "garante o seu", "você não vai acreditar", "achadinho incrível", "como vivia sem", "vale cada centavo".
- Sem emojis, hashtags, travessão, aspas ou indicações técnicas (nada de [pausa], cena, etc.).

Responda SOMENTE com um JSON válido, sem nada antes ou depois:
{"categoria":"...","publico":"...","dor":"...","desejo":"...","objecao":"...","gatilhos":[{"nome":"...","como":"como foi usado, em poucas palavras"}],"hook":"...","narracao":"texto completo para a voz, começando pelo hook"}`;
  try {
    const raw = await claude({ model: env("ANTHROPIC_MODEL_NARRACAO", "claude-haiku-5-5"), content: prompt, max: 900 });
    let j = null;
    try { j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch {}
    let t = String(j?.narracao || (j ? "" : raw)).replace(/\s+/g, " ").replace(/[—–]/g, ",").replace(/^["']|["']$/g, "").trim();
    if (t.length > max + 30) t = t.slice(0, max + 20).replace(/[^.!?]*$/, "").trim() || t.slice(0, max + 20);
    if (!t) throw new Error("resposta vazia");
    ultimaAnalise = j ? { categoria: j.categoria, publico: j.publico, dor: j.dor, desejo: j.desejo, objecao: j.objecao, gatilhos: (j.gatilhos || []).map((g) => g.nome || g).filter(Boolean).slice(0, 5), hook: j.hook } : null;
    log(`  análise: ${j ? `${j.categoria} | público: ${j.publico} | dor: ${j.dor} | desejo: ${j.desejo} | objeção: ${j.objecao}` : "(sem JSON)"}`);
    log(`  gatilhos: ${ultimaAnalise?.gatilhos?.join(", ") || "?"}`);
    log(`  narração (IA): "${t}"`);
    return t;
  } catch (e) {
    log(`  narração: IA falhou (${e.message}); usando modelo de texto`);
    return modelo(p);
  }
}

// linha curta para a mensagem do Telegram
export function resumoAnalise() {
  const a = ultimaAnalise;
  if (!a) return "";
  return `🧠 Gatilhos: ${a.gatilhos.join(", ")}${a.publico ? `\n🎯 Público: ${String(a.publico).slice(0, 90)}` : ""}${a.objecao ? `\n🛡️ Objeção tratada: ${String(a.objecao).slice(0, 90)}` : ""}`;
}

// ---------- legenda do Shopee Vídeo: no máximo 150 caracteres, com hashtags do produto ----------
const tirarAcento = (t) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const PARADAS = new Set("de da do das dos para pra com sem e em um uma kit par pares und unidades unidade cor cores novo nova original premium promocao oferta envio imediato pronta entrega frete gratis tamanho p m g gg x ml l cm mm 1 2 3 4 5 6 10 12 16 20 24 30 48 50 100".split(" "));

export function hashtagsDoNome(name, n = 4) {
  const ws = tirarAcento(name).toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !PARADAS.has(w) && !/^\d+$/.test(w));
  const tags = [];
  if (ws[0] && ws[1]) tags.push(ws[0] + ws[1]);
  if (ws[0]) tags.push(ws[0]);
  if (ws[0] && ws[2]) tags.push(ws[0] + ws[2]);
  if (ws[1]) tags.push(ws[1]);
  tags.push("achadosshopee");
  return [...new Set(tags)].slice(0, n).map((t) => "#" + t.slice(0, 30));
}

function cortar150(frase, tags) {
  let ts = [...tags];
  const montar = () => `${frase} ${ts.join(" ")}`.trim();
  while (montar().length > 150 && ts.length > 3) ts.pop();
  let f = frase;
  while (`${f} ${ts.join(" ")}`.length > 150 && f.length > 10) f = f.replace(/\s*\S+$/, "");
  return `${f} ${ts.join(" ")}`.trim().slice(0, 150);
}

export async function gerarLegendaShopee(p, { fala = "", generico = false, log = console.log } = {}) {
  const fallback = () => cortar150("Achado que facilita a rotina 👇", hashtagsDoNome(p.name).filter((t) => !generico || t !== "#achadosshopee"));
  if (!env("ANTHROPIC_API_KEY")) return fallback();
  const prompt = `Crie a legenda de um vídeo curto${generico ? "" : " do Shopee Vídeo"} para este produto: "${p.name}".
Narração do vídeo (para combinar o tom): """${String(fala).slice(0, 300)}"""
Regras:
- TOTAL com as hashtags: no máximo 140 caracteres (conte espaços e #).
- 1 frase curta e chamativa (pode ter 1 emoji) + de 3 a 5 hashtags.
- Hashtags em PORTUGUÊS DO BRASIL = palavras-chave que um cliente digitaria na busca${generico ? "" : " da Shopee Brasil"} para achar ESTE produto (ex.: para um escorredor de louça: #escorredordelouca #escorredorinox #organizacaocozinha). Tudo minúsculo, sem acento, sem espaço. No máximo 1 hashtag genérica.
- Não fale de preço, nota, vendas, link ou bio${generico ? ", nem cite loja ou plataforma (Amazon, Shopee etc.)" : ""}.
Responda só com a legenda pronta.`;
  try {
    const t = (await claude({ model: env("ANTHROPIC_MODEL_NARRACAO", "claude-haiku-5-5"), content: prompt, max: 200 })).replace(/\s+/g, " ").replace(/[—–]/g, ",").trim();
    let tags = (t.match(/#[\p{L}\p{N}_]+/gu) || []).map((h) => "#" + tirarAcento(h.slice(1)).toLowerCase());
    const frase = t.replace(/#[\p{L}\p{N}_]+/gu, "").replace(/\s+/g, " ").trim();
    if (generico) tags = tags.filter((h) => !/shopee|amazon/.test(h));
    if (tags.length < 3) tags = [...new Set([...tags, ...hashtagsDoNome(p.name).filter((t) => !generico || t !== "#achadosshopee")])];
    const leg = cortar150(frase, [...new Set(tags)].slice(0, 5));
    log(`  legenda Shopee (${leg.length}): ${leg}`);
    return leg;
  } catch (e) {
    log(`  legenda Shopee: IA falhou (${e.message}); usando modelo`);
    return fallback();
  }
}


// ---------- headline curta para o topo do formato "máscara" ----------
export async function gerarHeadline(p, { fala = "", log = console.log } = {}) {
  if (!env("ANTHROPIC_API_KEY")) return "";
  const prompt = `Escreva a HEADLINE (título no topo de um vídeo curto) para este produto: "${p.name}".
Narração do vídeo: """${String(fala).slice(0, 300)}"""
Regras:
- No máximo 42 caracteres, em português do Brasil, tom de achadinho que desperta curiosidade ou toca numa dor do dia a dia.
- Coloque UMA ou DUAS palavras-chave entre asteriscos para destacar (ex.: "A pia *nunca mais* ficou bagunçada").
- Sem preço, sem nome de loja ou plataforma, sem hashtags, sem aspas, no máximo 1 emoji.
Responda só com a headline.`;
  try {
    const raw = await claude({ model: env("ANTHROPIC_MODEL_NARRACAO", "claude-haiku-5-5"), content: prompt, max: 100 });
    // às vezes vem com opções ou explicação: fica só com a primeira linha que pareça a headline
    const linhas = raw.split(/\n+/).map((l) => l.replace(/^[-*\d.)\s]+(?=\S)/, "").replace(/^\*\*|\*\*$/g, "").replace(/^(headline|título)\s*:\s*/i, "").trim()).filter(Boolean);
    const t = (linhas.find((l) => !/:$/.test(l) && l.replace(/\*/g, "").length >= 10 && l.replace(/\*/g, "").length <= 60) || "").replace(/^["']|["']$/g, "").replace(/[—–]/g, ",").trim();
    const limpo = t.replace(/\*/g, "");
    if (!limpo || limpo.length > 60) throw new Error(`headline fora do tamanho: ${raw.replace(/\s+/g, " ").slice(0, 160)}`);
    log(`  headline: ${t}`);
    return t;
  } catch (e) { log(`  headline: ${e.message}`); return ""; }
}
