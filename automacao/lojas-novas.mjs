#!/usr/bin/env node
// Acompanha lojas da Shopee: manda no Telegram os produtos que apareceram na loja desde a última vez.
// A API de afiliados não ordena por data; comparamos com os itemId já vistos (bot_config "novos_s<shopId>",
// a mesma base do botão "🆕 Novidades da loja" do bot). Lojas seguidas: bot_config "lojas_seguidas".
//   node lojas-novas.mjs            roda tudo
//   node lojas-novas.mjs --simular  não manda nada nem grava
import { createClient } from "@supabase/supabase-js";
import { gql, hasShopeeApi, searchOffers } from "./lib/shopee.mjs";
import { normalize } from "./lib/escolha.mjs";
import { brl } from "./lib/textos.mjs";

const simular = process.argv.includes("--simular");
const PADRAO = (process.env.LOJAS_SEGUIDAS || "Lovito,Magalu,WebContinental").split(",").map((x) => x.trim()).filter(Boolean);
const MAX_POR_LOJA = Number(process.env.NOVAS_POR_LOJA || 5);
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
const log = (...m) => console.log(new Date().toLocaleTimeString("pt-BR"), ...m);

const TOKEN = process.env.TELEGRAM_BOT_TOKEN, CHAT = process.env.TELEGRAM_CHAT_ID;
async function tg(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
  return j.result;
}

async function achaLoja(nome) {
  const d = await gql(`{ shopOfferV2(keyword: ${JSON.stringify(nome)}, sortType: 2, page: 1, limit: 10) { nodes { shopId shopName } } }`);
  const nodes = d?.shopOfferV2?.nodes || [];
  const n = norm(nome);
  return nodes.find((x) => norm(x.shopName) === n) || nodes.find((x) => norm(x.shopName).includes(n)) || nodes[0] || null;
}

async function main() {
  if (!hasShopeeApi()) throw new Error("Configure SHOPEE_APP_ID e SHOPEE_APP_SECRET");
  if (!TOKEN || !CHAT) throw new Error("Configure TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID");
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const get = async (k) => (await sb.from("bot_config").select("value").eq("key", k).maybeSingle()).data?.value ?? null;
  const set = (k, v) => sb.from("bot_config").upsert({ key: k, value: JSON.stringify(v), updated_at: new Date().toISOString() });

  let lojas = [];
  try { lojas = JSON.parse((await get("lojas_seguidas")) || "[]"); } catch {}
  if (!lojas.length) lojas = PADRAO.map((nome) => ({ nome }));
  // resolve o shopId de quem ainda não tem
  for (const l of lojas) {
    if (l.shopId) continue;
    const sh = await achaLoja(l.nome).catch((e) => { log("erro ao buscar", l.nome, e.message); return null; });
    if (sh) { l.shopId = String(sh.shopId); l.nomeLoja = sh.shopName; log(`"${l.nome}" → ${sh.shopName} (${sh.shopId})`); }
    else log(`loja "${l.nome}" não encontrada na API de afiliados`);
  }
  if (!simular) await set("lojas_seguidas", lojas);

  const resumo = [];
  for (const l of lojas.filter((x) => x.shopId)) {
    const found = new Map();
    for (const [sortType, page] of [[2, 1], [2, 2], [2, 3], [1, 1], [1, 2]]) {
      try {
        const { nodes = [] } = await searchOffers({ shopId: l.shopId, sortType, page, limit: 50 });
        for (const n of nodes) { const p = normalize(n); if (!found.has(p.itemId)) found.set(p.itemId, p); }
      } catch (e) { log(l.nome, "página falhou:", e.message); }
    }
    const all = [...found.values()].filter((p) => p.imageUrl && p.price);
    if (!all.length) { resumo.push(`${l.nomeLoja || l.nome}: sem resposta`); continue; }
    const key = `novos_s${l.shopId}`;
    const raw = await get(key);
    let vistos = [];
    try { vistos = raw ? JSON.parse(raw) : []; } catch {}
    const jaVi = new Set(vistos.map(String));
    const primeira = raw === null;
    const novos = primeira ? [] : all.filter((p) => !jaVi.has(p.itemId) && (!p.rating || p.rating >= 4)).sort((a, b) => b.commission - a.commission);
    const mostrar = novos.slice(0, MAX_POR_LOJA);
    const naoMostrados = new Set(novos.slice(MAX_POR_LOJA).map((p) => p.itemId));
    const todos = [...new Set([...vistos.map(String), ...all.map((p) => p.itemId).filter((id) => !naoMostrados.has(id))])].slice(-2500);
    log(`${l.nomeLoja || l.nome}: ${all.length} produtos, ${primeira ? "base criada" : novos.length + " novos"}`);
    if (simular) continue;
    await set(key, todos);
    if (primeira) {
      // 1ª vez: cria a base e já mostra 3 produtos promissores, para você ver como funciona
      let prom = all.filter((p) => p.rating >= 4.7 && p.sales >= 5 && p.sales <= 300).sort((a, b) => b.commission - a.commission);
      if (!prom.length) prom = [...all].sort((a, b) => b.sales - a.sales);
      resumo.push(`${esc(l.nomeLoja || l.nome)}: base criada (${all.length} produtos)`);
      await tg("sendMessage", { chat_id: CHAT, parse_mode: "HTML", text: `🏬 <b>${esc(l.nomeLoja || l.nome)}</b>: base criada com ${all.length} produtos. A partir da próxima vez mando só o que for novo. Por enquanto, 3 em destaque:` });
      for (const p of prom.slice(0, 3)) {
        const cap = [`<b>${esc(p.name).slice(0, 200)}</b>`, `💰 ${brl(p.price)}`, p.commission ? `💸 Comissão ${(p.commission * 100).toFixed(1).replace(".", ",")}%` : null, `⭐ ${p.rating || "sem nota"} · ${p.sales} vendas recentes`, `📷 ${p.productLink}`].filter(Boolean).join("\n");
        const kb = { inline_keyboard: [[{ text: "➕ Colocar na vitrine", callback_data: `add:${p.shopId}:${p.itemId}` }]] };
        try { await tg("sendPhoto", { chat_id: CHAT, photo: p.imageUrl, caption: cap, parse_mode: "HTML", reply_markup: kb }); }
        catch { await tg("sendMessage", { chat_id: CHAT, text: cap, parse_mode: "HTML", reply_markup: kb }).catch(() => {}); }
      }
      continue;
    }
    if (!novos.length) { resumo.push(`${esc(l.nomeLoja || l.nome)}: nada novo`); continue; }
    resumo.push(`${esc(l.nomeLoja || l.nome)}: ${novos.length} novos`);
    await tg("sendMessage", { chat_id: CHAT, parse_mode: "HTML", text: `🆕 <b>${esc(l.nomeLoja || l.nome)}</b>: ${novos.length} produtos novos desde a última vez${novos.length > mostrar.length ? ` (mostrando ${mostrar.length}; o resto vem amanhã)` : ""}` });
    for (const p of mostrar) {
      const cap = [`<b>${esc(p.name).slice(0, 200)}</b>`, `💰 ${brl(p.price)}`, p.commission ? `💸 Comissão ${(p.commission * 100).toFixed(1).replace(".", ",")}%` : null, `⭐ ${p.rating || "sem nota"} · ${p.sales} vendas recentes`, `📷 ${p.productLink}`].filter(Boolean).join("\n");
      const kb = { inline_keyboard: [[{ text: "➕ Colocar na vitrine", callback_data: `add:${p.shopId}:${p.itemId}` }]] };
      try { await tg("sendPhoto", { chat_id: CHAT, photo: p.imageUrl, caption: cap, parse_mode: "HTML", reply_markup: kb }); }
      catch { await tg("sendMessage", { chat_id: CHAT, text: cap, parse_mode: "HTML", reply_markup: kb }).catch(() => {}); }
    }
  }
  log("Resumo:", resumo.join(" | "));
  // rodada manual (/novidades) sem nada novo: avisa, para não parecer que travou
  if (!simular && process.env.GITHUB_EVENT_NAME === "workflow_dispatch" && resumo.length && resumo.every((r) => /nada novo|sem resposta/.test(r))) await tg("sendMessage", { chat_id: CHAT, parse_mode: "HTML", text: `🔎 Lojas conferidas: ${resumo.join(" · ")}` }).catch(() => {});
}
main().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
