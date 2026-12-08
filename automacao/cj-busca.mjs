#!/usr/bin/env node
// /cj: acha produtos da CJ com vídeo grátis a partir de uma foto (ou de palavras) e manda as opções no Telegram.
//   env: CJ_FILE_ID (foto do Telegram) e/ou CJ_TERMO (busca em português ou inglês), CJ_CHAT (chat que pediu)
import { hasCJ, searchVideoProducts, productVideos, bestFreeVideo, ladoMenor } from "./lib/cj.mjs";

// só vídeo HD ou melhor (menor lado >= 720 px); troque com a variável CJ_MIN_LADO
const MIN_LADO = Number(process.env.CJ_MIN_LADO) || 720;
import { claude } from "./lib/ia.mjs";

const env = (k, d = "") => (process.env[k] ?? "").trim() || d;
const TOKEN = env("TELEGRAM_BOT_TOKEN");
const CHAT = env("CJ_CHAT") || env("TELEGRAM_CHAT_ID");
const log = (...m) => console.log(new Date().toLocaleTimeString("pt-BR"), ...m);
const tg = async (method, body) => {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
  return j.result;
};
const say = (text, extra = {}) => tg("sendMessage", { chat_id: CHAT, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra });
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

async function termosDaFoto(fileId) {
  const f = await tg("getFile", { file_id: fileId });
  const res = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${f.file_path}`);
  if (!res.ok) throw new Error("não consegui baixar a foto do Telegram");
  const b64 = Buffer.from(await res.arrayBuffer()).toString("base64");
  const media = /\.png$/i.test(f.file_path) ? "image/png" : /\.webp$/i.test(f.file_path) ? "image/webp" : "image/jpeg";
  const t = await claude({
    model: env("ANTHROPIC_MODEL_VISAO", "claude-haiku-5-5"), max: 300,
    content: [
      { type: "image", source: { type: "base64", media_type: media, data: b64 } },
      { type: "text", text: 'Que produto aparece nesta foto? Responda SOMENTE com JSON: {"nome":"nome curto em português","buscas":["3 buscas curtas em INGLÊS, de 2 a 4 palavras, da mais específica para a mais geral, para achar este produto num catálogo de dropshipping"]}' },
    ],
  });
  const j = JSON.parse((t.match(/\{[\s\S]*\}/) || [t])[0]);
  return { nome: j.nome || "", buscas: (j.buscas || []).map(String).filter(Boolean).slice(0, 3) };
}

async function termosDoTexto(termo) {
  if (!env("ANTHROPIC_API_KEY") || /^[\x00-\x7F]+$/.test(termo)) return { nome: termo, buscas: [termo] };
  const t = await claude({ model: env("ANTHROPIC_MODEL_VISAO", "claude-haiku-5-5"), max: 200, content: `Traduza para 3 buscas curtas em INGLÊS (2 a 4 palavras cada) para achar "${termo}" num catálogo de dropshipping. Responda SOMENTE com JSON: {"buscas":["...","...","..."]}` });
  const j = JSON.parse((t.match(/\{[\s\S]*\}/) || [t])[0]);
  return { nome: termo, buscas: (j.buscas || [termo]).map(String).slice(0, 3) };
}

async function main() {
  if (!hasCJ()) throw new Error("Falta o secret CJ_API_KEY");
  if (!CHAT) throw new Error("Sem chat para responder");
  const fileId = env("CJ_FILE_ID"), termo = env("CJ_TERMO");
  if (!fileId && !termo) throw new Error("Mande uma foto com /cj ou /cj busca: palavras");
  const { nome, buscas } = fileId ? await termosDaFoto(fileId) : await termosDoTexto(termo);
  if (termo && fileId) buscas.unshift(...(await termosDoTexto(termo)).buscas);
  log(`produto: ${nome} | buscas: ${buscas.join(" | ")}`);
  if (!buscas.length) throw new Error("não consegui descobrir o produto");

  const vistos = new Map();
  for (const b of buscas) {
    try { for (const p of await searchVideoProducts(b, 10)) if (p.videos > 0 && !vistos.has(p.id)) vistos.set(p.id, { ...p, busca: b }); }
    catch (e) { log(`busca "${b}": ${e.message}`); }
    if (vistos.size >= 8) break;
  }
  const ok = [];
  for (const p of vistos.values()) {
    if (ok.length >= 5) break;
    try {
      const vids = await productVideos(p.id);
      const best = bestFreeVideo(vids, { minLado: MIN_LADO });
      if (best) ok.push({ ...p, best });
      else log(`  ${p.id}: sem vídeo grátis HD (${vids.filter((v) => v.free).map((v) => `${v.w}x${v.h}`).join(", ") || "nenhum grátis"})`);
    } catch (e) { log(`vídeos de ${p.id}: ${e.message}`); }
  }
  if (!ok.length) {
    await say(`🔎 Procurei "${esc(nome || termo)}" no CJ (${esc(buscas.join(", "))}), mas não achei produto com <b>vídeo grátis em HD ou melhor</b> (mínimo ${MIN_LADO}p).\nTente outras palavras: <b>/cj busca: kitchen organizer</b>`);
    return;
  }
  await say(`🔎 Achei ${ok.length} produto(s) no CJ com vídeo grátis <b>em HD ou melhor</b> para <b>${esc(nome || termo)}</b>. Veja a foto de cada um: só use se for o <b>mesmo produto</b> do seu.`);
  for (const [i, p] of ok.entries()) {
    const cap = `${i + 1}. ${esc(String(p.name).slice(0, 120))}\n🎞️ vídeo grátis ${ladoMenor(p.best) >= 1080 ? "Full HD" : "HD"} (${p.best.w}x${p.best.h}) de ${Math.round(p.best.duration)} s${Number(p.best.h) > Number(p.best.w) ? " (vertical)" : ""}${p.price ? ` · US$ ${p.price}` : ""}`;
    const extra = { parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: "🎬 Usar o vídeo deste", callback_data: `cjv:${p.id}` }]] } };
    await tg("sendPhoto", { chat_id: CHAT, photo: p.image, caption: cap, ...extra }).catch(() => say(cap, extra));
  }
}
main().catch(async (e) => {
  console.error("ERRO:", e.message);
  if (TOKEN && CHAT) await say(`❌ /cj: ${esc(e.message).slice(0, 300)}`).catch(() => {});
  process.exit(1);
});
