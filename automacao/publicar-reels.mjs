#!/usr/bin/env node
// Posta no Instagram um Reels aprovado no Telegram (tabela reels_pendentes) e, junto, como Short no YouTube.
//   node publicar-reels.mjs --id 12                 (Instagram + YouTube)
//   node publicar-reels.mjs --id 12 --so-youtube    (botão "▶️ Postar no YouTube": só o YouTube)
// Um marcador em storage (capas/yt/reels-<id>.txt) impede postar o mesmo Reels duas vezes no YouTube.
import { createClient } from "@supabase/supabase-js";
import { postReelUrl, postFacebookReel, paginasFacebook } from "./lib/social.mjs";
import { ehModa } from "./lib/moda.mjs";
import { PERFIS } from "../lib/perfis.mjs";
import { hasTelegram, sendText } from "./lib/telegram.mjs";
import { hasYouTube, postShort, textosYouTube, regrasYouTube, registrarYouTube, lerMetaYouTube } from "./lib/youtube.mjs";
import { BRAND } from "../lib/brand.mjs";
import { hasThreads, postThreadsVideo, textoThreads } from "./lib/threads.mjs";

// o mesmo vídeo no Threads, com o link do produto clicável (falha no Threads não atrapalha o resto)
async function threads(r) {
  if (!(await hasThreads())) return;
  try {
    const link = await postThreadsVideo(r.video_url, textoThreads(r.caption, r.offer_id ? `${BRAND.site}/r/${r.offer_id}?s=th` : BRAND.site));
    if (hasTelegram()) await sendText(`🧵 Postado no Threads:\n${link}`).catch(() => {});
  } catch (e) {
    console.error("Threads:", e.message);
    if (hasTelegram()) await sendText(`⚠️ Threads: ${e.message.slice(0, 300)}`).catch(() => {});
  }
}

// o mesmo vídeo na Página do Facebook, com o link direto da Shopee na legenda (o produto marcado você adiciona à mão depois)
async function facebook(r, paginas = null) {
  if (!process.env.META_PAGE_ID || (process.env.FB_REELS || "").trim() === "nao") return;
  try {
    const { data: off } = r.offer_id ? await sb.from("offers").select("link").eq("id", r.offer_id).maybeSingle() : { data: null };
    const desc = String(r.caption || "").replace(/\n+(#\S+\s*)+$/, "") + (off?.link ? `\n\n🛒 Compre aqui: ${off.link}` : "");
    for (const pg of paginas || paginasFacebook()) {
      try {
        const link = await postFacebookReel(r.video_url, desc, pg);
        if (hasTelegram()) await sendText(`📘 Reels no Facebook (${pg.nome}):\n${link}`).catch(() => {});
      } catch (e) {
        console.error("Facebook:", e.message);
        if (hasTelegram()) await sendText(`⚠️ Facebook Reels (${pg.nome}): ${e.message.slice(0, 300)}`).catch(() => {});
      }
    }
  } catch (e) { console.error("Facebook:", e.message); }
}

const VITRINE = BRAND.site;

// o mesmo vídeo também vira Short no YouTube (falha no YouTube não atrapalha o Instagram).
// Regras do canal: só vídeo com movimento, produto nunca repetido, até 3 por dia com intervalo (ver lib/youtube.mjs).
async function youtube(r) {
  if (!hasYouTube()) {
    if (soYouTube && hasTelegram()) await sendText("⚠️ YouTube não configurado: faltam os segredos YT_CLIENT_ID, YT_CLIENT_SECRET e YT_REFRESH_TOKEN no GitHub.").catch(() => {});
    return;
  }
  const { data: feito } = await sb.from("bot_config").select("value").eq("key", `yt_reels_${r.id}`).maybeSingle();
  if (feito?.value) { console.log("Já está no YouTube:", feito.value); if (soYouTube && hasTelegram()) await sendText(`▶️ Esse já está no YouTube:\n${feito.value}`).catch(() => {}); return; }
  const meta = (await lerMetaYouTube(sb, r.id)) || {};
  const regra = await regrasYouTube(sb, { offerId: meta.top ? null : r.offer_id, temVideo: Boolean(meta.temVideo), manual: soYouTube });
  if (!regra.ok) {
    console.log("YouTube pulado:", regra.motivo);
    if (hasTelegram()) await sendText(`⏭️ Não fui pro YouTube: ${regra.motivo}.${soYouTube ? "" : " (Use ▶️ Postar no YouTube se quiser mesmo assim.)"}`).catch(() => {});
    return;
  }
  try {
    const t = textosYouTube(r.caption, { link: r.offer_id ? `${VITRINE}/r/${r.offer_id}?s=yt` : VITRINE, titulo: meta.titulo || "" });
    const { url, privacy } = await postShort(meta.videoUrl || r.video_url, t);
    await sb.from("bot_config").upsert({ key: `yt_reels_${r.id}`, value: url, updated_at: new Date().toISOString() });
    await registrarYouTube(sb, { offerId: meta.top ? null : r.offer_id, url });
    if (hasTelegram()) await sendText(`▶️ Short no YouTube${privacy !== "public" ? ` (${privacy})` : ""}:\n${url}`).catch(() => {});
  } catch (e) {
    console.error("YouTube:", e.message);
    if (hasTelegram()) await sendText(`⚠️ YouTube: ${e.message.slice(0, 300)}`).catch(() => {});
  }
}

const i = process.argv.indexOf("--id");
const id = Number(i > 0 ? process.argv[i + 1] : process.env.REELS_ID);
const soYouTube = process.argv.includes("--so-youtube");
// perfis escolhidos no Telegram (moda,achadinhos,ofertas,magali); vazio = comportamento automático antigo
const perfis = (process.env.REELS_PERFIS || "").split(",").map((x) => x.trim()).filter((x) => PERFIS.some((p) => p.k === x));
// qual Página do Facebook é de cada perfil (nomes vêm de paginasFacebook: principal = META_PAGE_ID, "página 3" = META_PAGE_ID_3, Magali = META_PAGES_JSON)
const paginaDoPerfil = { ofertas: (pg) => pg.nome === "principal", achadinhos: (pg) => pg.nome === "página 3", magali: (pg) => /magali/i.test(pg.nome) };
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

// posta só nos perfis escolhidos: moda = Instagram Look da Moda; ofertas = Instagram principal + Facebook + Threads + YouTube;
// achadinhos = Facebook Achadinhos Incríveis (+ YouTube); magali = Facebook Magali
async function postarPerfis(r) {
  const nomes = perfis.map((k) => PERFIS.find((p) => p.k === k).nome).join(" + ");
  try {
    let primeiro = "";
    const feitos = [];
    if (perfis.includes("moda")) {
      const url = await postReelUrl(r.video_url, r.caption, { moda: true });
      primeiro ||= url; feitos.push(`Look da Moda: ${url}`);
    }
    if (perfis.includes("ofertas")) {
      const url = await postReelUrl(r.video_url, r.caption, { moda: false });
      primeiro ||= url; feitos.push(`Minhas Ofertas (Instagram): ${url}`);
    }
    await sb.from("reels_pendentes").update({ status: "postado", ig_url: primeiro || "facebook" }).eq("id", r.id);
    if (hasTelegram()) await sendText(`✅ Reels #${r.offer_id || r.id} postado em ${nomes}${feitos.length ? `\n${feitos.join("\n")}` : ""}`).catch(() => {});
    const paginas = paginasFacebook().filter((pg) => perfis.some((k) => paginaDoPerfil[k]?.(pg)));
    if (paginas.length) await facebook(r, paginas);
    if (perfis.includes("ofertas") || perfis.includes("achadinhos")) await youtube(r);
    if (perfis.includes("ofertas")) await threads(r);
  } catch (e) {
    await sb.from("reels_pendentes").update({ status: "erro", erro: e.message }).eq("id", r.id);
    if (hasTelegram()) await sendText(`❌ Não consegui postar o Reels #${r.offer_id || r.id} (${nomes}): ${e.message}`).catch(() => {});
    throw e;
  }
}

async function main() {
  if (!id) throw new Error("Informe --id");
  const { data: r, error } = await sb.from("reels_pendentes").select("*").eq("id", id).single();
  if (error) throw new Error(error.message);
  if (soYouTube) { await youtube(r); return; }
  if (r.status === "postado") { console.log("Já postado:", r.ig_url); return; }
  if (perfis.length) return postarPerfis(r);
  try {
    const { data: of } = r.offer_id ? await sb.from("offers").select("title").eq("id", r.offer_id).maybeSingle() : { data: null };
    const moda = ehModa(of?.title || "");
    const url = await postReelUrl(r.video_url, r.caption, { moda });
    await sb.from("reels_pendentes").update({ status: "postado", ig_url: url }).eq("id", id);
    console.log("Postado:", url);
    if (hasTelegram()) await sendText(`✅ Reels #${r.offer_id} postado no Instagram${moda ? " Look da Moda" : ""}:\n${url}`).catch(() => {});
    await facebook(r);
    await youtube(r);
    if (!moda) await threads(r); // Threads é da conta principal: moda fica só no Look da Moda
  } catch (e) {
    await sb.from("reels_pendentes").update({ status: "erro", erro: e.message }).eq("id", id);
    if (hasTelegram()) await sendText(`❌ Não consegui postar o Reels #${r.offer_id}: ${e.message}`).catch(() => {});
    throw e;
  }
}
main().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
