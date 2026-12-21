#!/usr/bin/env node
// /oportunidades: produtos de alta demanda com muitos anúncios (brecha para vídeo de afiliado).
// Entrada: OPP_KEYWORDS (separadas por vírgula; vazio = lista padrão do config) e OPP_CHAT. Cache de 6 h por palavra-chave.
import { createClient } from "@supabase/supabase-js";
import { createHash } from "crypto";
import { searchOffers, hasShopeeApi } from "./lib/shopee.mjs";
import { normalize } from "./lib/escolha.mjs";
import { agrupa, pontua, top, melhoresLinks, termoBusca } from "./lib/oportunidades.mjs";
import { KEYWORDS_PADRAO, TOP, LINKS_POR_GRUPO, CACHE_HORAS, PAGINAS_POR_ORDEM, MIN_NOTA, MAX_VENDAS, MIN_VENDAS, CACHE_VENDAS_ATE } from "./oportunidades.config.mjs";

const env = (k, d = "") => (process.env[k] ?? "").trim() || d;
const log = (...m) => console.log(new Date().toLocaleTimeString("pt-BR"), ...m);
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const brl = (n) => "R$ " + Number(n).toFixed(2).replace(".", ",");
const pct = (n) => (n * 100).toFixed(1).replace(".", ",") + "%";
const CHAT = env("OPP_CHAT") || env("TELEGRAM_CHAT_ID"), TOKEN = env("TELEGRAM_BOT_TOKEN");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tg(text) {
  for (let t = 1; ; t++) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: CHAT, text: text.slice(0, 4000), parse_mode: "HTML", disable_web_page_preview: true }), signal: AbortSignal.timeout(30000) });
      const j = await r.json().catch(() => ({}));
      if (!j.ok) throw new Error(`Telegram: ${j.description || r.status}`);
      return;
    } catch (e) {
      if (t >= 4 || /Telegram:/.test(e.message) && !/retry|Too Many|429/i.test(e.message)) throw e;
      await sleep(2000 * t);
    }
  }
}

// espera e tenta de novo quando a Shopee limita a taxa de chamadas
async function buscaComRetry(args) {
  for (let t = 1; ; t++) {
    try { return await searchOffers(args); }
    catch (e) {
      if (t >= 4 || !/rate|limit|too many|1100|frequen/i.test(e.message)) throw e;
      const espera = 5000 * 2 ** (t - 1);
      log(`limite da API, esperando ${espera / 1000}s (tentativa ${t})`);
      await sleep(espera);
    }
  }
}

async function produtosDa(sb, keyword) {
  const key = "opp2_" + createHash("md5").update(keyword.toLowerCase().trim()).digest("hex").slice(0, 16);
  const { data: row } = await sb.from("bot_config").select("value").eq("key", key).maybeSingle();
  try {
    const c = row?.value ? JSON.parse(row.value) : null;
    if (c && Date.now() - c.at < CACHE_HORAS * 3600000) { log(`"${keyword}": cache (${c.ads.length} anúncios)`); return { ads: c.ads, cache: true }; }
  } catch {}
  const vistos = new Map();
  for (const [ordem, paginas] of Object.entries(PAGINAS_POR_ORDEM)) {
    for (let page = 1; page <= paginas; page++) {
      let mais = true;
      try {
        const r = await buscaComRetry({ keyword, sortType: Number(ordem), page, limit: 50 });
        for (const n of r.nodes || []) { const p = normalize(n); if (!vistos.has(p.itemId)) vistos.set(p.itemId, p); }
        mais = r.pageInfo?.hasNextPage !== false && (r.nodes || []).length > 0;
      } catch (e) { log(`"${keyword}" ordem ${ordem} página ${page} falhou: ${e.message}`); }
      await sleep(400);
      if (!mais) break;
    }
  }
  const ads = [...vistos.values()].filter((p) => p.price && p.sales <= CACHE_VENDAS_ATE).map((p) => ({
    itemId: p.itemId, name: p.name, price: p.price, sales: p.sales, rating: p.rating, rate: p.commission,
    shopName: p.shopName, offerLink: p.offerLink || p.productLink, productLink: p.productLink,
  }));
  if (ads.length) await sb.from("bot_config").upsert({ key, value: JSON.stringify({ at: Date.now(), ads }), updated_at: new Date().toISOString() });
  log(`"${keyword}": ${ads.length} anúncios`);
  return { ads, cache: false };
}

async function main() {
  if (!hasShopeeApi()) throw new Error("Configure SHOPEE_APP_ID e SHOPEE_APP_SECRET");
  if (!TOKEN || !CHAT) throw new Error("Configure TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID");
  const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const maxVendas = Number(env("OPP_MAX_VENDAS")) || MAX_VENDAS;
  const lista = env("OPP_KEYWORDS") ? env("OPP_KEYWORDS").split(",").map((x) => x.trim()).filter(Boolean) : KEYWORDS_PADRAO;

  const todos = new Map();
  let cacheCount = 0;
  for (const kw of lista) {
    const { ads, cache } = await produtosDa(sb, kw);
    if (cache) cacheCount++;
    for (const a of ads) if (!todos.has(a.itemId)) todos.set(a.itemId, a);
  }
  const todosGrupos = agrupa([...todos.values()].filter((a) => a.sales <= maxVendas));
  const grupos = pontua(todosGrupos.filter((g) => g.vendas >= MIN_VENDAS && g.vendas <= maxVendas));
  log(`${todos.size} anúncios; ${todosGrupos.length} grupos com anúncios ≤ ${maxVendas} vendas; ${grupos.length} grupos com soma entre ${MIN_VENDAS} e ${maxVendas}`);
  const escolhidos = top(grupos, TOP);
  if (!escolhidos.length) { await tg(`🔎 Nenhum produto de <b>${esc(lista.join(", "))}</b> com ${MIN_VENDAS} a ${maxVendas} vendas somadas (nota mínima ${String(MIN_NOTA).replace(".", ",")}). Tente aumentar o limite: /oportunidades ${esc(lista[0])} até ${maxVendas * 3} vendas`); return; }

  await tg(`🎯 <b>Oportunidades</b>: ${esc(lista.join(" · "))}\n${todos.size} anúncios analisados, ${grupos.length} produtos com <b>${MIN_VENDAS} a ${maxVendas} vendas</b> no total (pouca concorrência de vídeo). Nota mínima ${String(MIN_NOTA).replace(".", ",")}.\n${cacheCount ? `(${cacheCount} de ${lista.length} buscas vieram do cache de ${CACHE_HORAS} h)\n` : ""}Top ${escolhidos.length}, do maior potencial ao menor:`);
  let i = 0;
  for (const g of escolhidos) {
    i++;
    const links = melhoresLinks(g, LINKS_POR_GRUPO);
    const txt = [
      `🏆 <b>#${i}</b> · ${esc(g.nome).slice(0, 110)}`,
      `📢 ${g.anuncios} anúncios · 🏪 ${g.lojas} lojas`,
      `🔥 ${g.vendas.toLocaleString("pt-BR")} vendas somadas`,
      `💰 ${g.precoMin === g.precoMax ? brl(g.precoMin) : `${brl(g.precoMin)} a ${brl(g.precoMax)}`}`,
      `💸 Comissão média: ${pct(g.comPctMedia)} (~${brl(g.comRsMedia)} por venda)`,
      g.notaMedia ? `⭐ Nota média: ${g.notaMedia.toFixed(1).replace(".", ",")}` : null,
      `📊 Pontuação: ${g.pontos}`,
      "",
      "🔗 Melhores links (comissão com nota boa):",
      ...links.map((a, k) => `${k + 1}) ${brl(a.comRs)} · ${pct(a.rate)} · ${a.rating ? "⭐" + a.rating.toFixed(1).replace(".", ",") : "sem nota"} · ${esc(a.shopName).slice(0, 28)}\n   ${a.offerLink}`),
      "",
      `🎬 Conferir vídeos: https://shopee.com.br/search?keyword=${encodeURIComponent(termoBusca(g.nome))}`,
    ].filter((x) => x !== null).join("\n");
    await tg(txt);
    await sleep(300);
  }
  await tg("ℹ️ Confira cada produto antes de gravar: a API da Shopee não informa vídeos nem afiliados, e às vezes mostra menos vendas do que a página do produto. Use o link 🎬 e olhe vendas e afiliados na página. Pesos e lista padrão ficam em automacao/oportunidades.config.mjs");
}
main().catch(async (e) => { console.error("ERRO:", e.message); await tg(`⚠️ Oportunidades: ${esc(e.message)}`).catch(() => {}); process.exit(1); });
