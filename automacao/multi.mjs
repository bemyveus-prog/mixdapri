#!/usr/bin/env node
// Multiplicador de vídeos: junta clipes gravados por você (ganchos g1.., desenvolvimentos d1.., CTAs c1..)
// em combinações diferentes (sem repetir) e manda cada vídeo pronto no Telegram, com os botões de postagem.
//
// Entrada (variáveis): MULTI_OFERTA (número da vitrine), MULTI_QTD, MULTI_CLIPS (JSON {"g1":"multi/..mp4",...})
import { createClient } from "@supabase/supabase-js";
import { execFile } from "child_process";
import { promisify } from "util";
import { mkdir, writeFile, readFile } from "fs/promises";
import path from "path";
import { tecladoSugerido } from "../lib/perfis.mjs";
import { BRAND } from "../lib/brand.mjs";
import { hasTelegram, sendText, sendVideo } from "./lib/telegram.mjs";
import { uploadPublic } from "./lib/social.mjs";
import { limitesDaFala } from "./lib/silencio.mjs";

const run = promisify(execFile);
const log = (...m) => console.log(new Date().toLocaleTimeString("pt-BR"), ...m);
const env = (k, d = "") => (process.env[k] ?? "").trim() || d;
const OUT = path.resolve("saida-multi");

const oferta = Number(env("MULTI_OFERTA"));
const qtd = Math.max(1, Number(env("MULTI_QTD", "6")));
const clips = JSON.parse(env("MULTI_CLIPS", "{}"));

async function ffmpeg(args) { return run("ffmpeg", ["-v", "error", "-y", ...args], { maxBuffer: 1 << 26 }); }
async function temAudio(f) {
  try { const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", f]); return stdout.trim().length > 0; }
  catch { return false; }
}

// mesmo formato para todos os clipes: 1080x1920, 30 fps, AAC estéreo 44,1 kHz (assim emenda sem recodificar)
async function normaliza(src, dst) {
  const audio = await temAudio(src);
  // corta o silêncio do começo e do fim (a próxima parte entra logo depois da última fala)
  let corte = null;
  if (audio && env("MULTI_CORTAR_SILENCIO", "sim") !== "nao") {
    const l = await limitesDaFala(src, { db: Number(env("MULTI_SIL_DB", "-35")), folgaFim: Number(env("MULTI_FOLGA_FIM", "0.3")) });
    if (l.dur - (l.fim - l.ini) > 0.15) { corte = l; log(`  ${path.basename(src)}: ${l.dur.toFixed(1)} s → ${(l.fim - l.ini).toFixed(1)} s (cortei ${(l.dur - (l.fim - l.ini)).toFixed(1)} s de silêncio)`); }
  }
  const vf = "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p";
  const args = ["-i", src];
  if (!audio) args.push("-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo");
  args.push("-vf", vf, "-map", "0:v:0", "-map", audio ? "0:a:0" : "1:a:0", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
    "-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "160k", "-shortest");
  if (corte) args.push("-ss", corte.ini.toFixed(3), "-t", (corte.fim - corte.ini).toFixed(3));
  args.push("-movflags", "+faststart", dst);
  await ffmpeg(args);
}

// escolhe N combinações diferentes, espalhando o uso de cada clipe (nenhum fica sobrando nem repetido demais)
function combinacoes(g, d, c, n) {
  const todas = [];
  for (const a of g) for (const b of d) for (const x of c) todas.push([a, b, x]);
  const uso = {};
  const escolhidas = [];
  const pool = [...todas];
  while (escolhidas.length < Math.min(n, todas.length)) {
    let melhor = null, menor = Infinity;
    for (const t of pool.sort(() => Math.random() - 0.5)) {
      const custo = t.reduce((s, k) => s + (uso[k] || 0), 0);
      if (custo < menor) { menor = custo; melhor = t; }
    }
    pool.splice(pool.indexOf(melhor), 1);
    melhor.forEach((k) => (uso[k] = (uso[k] || 0) + 1));
    escolhidas.push(melhor);
  }
  return escolhidas;
}

async function main() {
  if (!oferta) throw new Error("Falta MULTI_OFERTA");
  const labels = Object.keys(clips).sort();
  const g = labels.filter((l) => l[0] === "g"), d = labels.filter((l) => l[0] === "d"), c = labels.filter((l) => l[0] === "c");
  if (!g.length || !d.length || !c.length) throw new Error("Preciso de pelo menos 1 gancho (g1), 1 desenvolvimento (d1) e 1 CTA (c1)");
  const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const { data: off } = await sb.from("offers").select("id,title").eq("id", oferta).maybeSingle();
  const titulo = off?.title || `Produto #${oferta}`;
  await mkdir(OUT, { recursive: true });

  log(`Baixando e padronizando ${labels.length} clipes…`);
  const norm = {};
  for (const l of labels) {
    const { data, error } = await sb.storage.from("reels-videos").download(clips[l]);
    if (error) throw new Error(`Clipe ${l}: ${error.message}`);
    const src = path.join(OUT, `${l}-orig.mp4`), dst = path.join(OUT, `${l}.mp4`);
    await writeFile(src, Buffer.from(await data.arrayBuffer()));
    await normaliza(src, dst);
    norm[l] = dst;
  }

  const combos = combinacoes(g, d, c, qtd);
  log(`${combos.length} combinações (de ${g.length * d.length * c.length} possíveis)`);
  if (hasTelegram()) await sendText(`🎬 Montando ${combos.length} vídeos do produto #${oferta}… chegam aqui em sequência.`).catch(() => {});

  const legenda = [
    `${String(titulo).replace(/\*/g, "").slice(0, 120)} 👀`,
    "",
    env("EU_QUERO") === "ligado" ? "💬 Comenta EU QUERO que eu te mando o link no direct!" : "Você usaria? Comenta aqui 👇",
    "",
    "🔖 Salva pra não perder e manda pra quem precisa!",
    `🔎 Link na bio! Procura o #${oferta} na busca da vitrine.`,
    `➕ Me segue pra ver um achado novo todo dia${BRAND.canalTelegram ? "\n🎟️ Tem cupom pra resgatar no grupo VIP do Telegram, com ofertas que só saem lá: o link tá na bio" : ""}`,
    "",
    "#achadinhos #achadinhosshopee #shopee #achadosdashopee #comprinhas",
  ].join("\n");

  let k = 0;
  for (const combo of combos) {
    k++;
    const nome = combo.join("+").toUpperCase();
    const list = path.join(OUT, `lista-${k}.txt`);
    const out = path.join(OUT, `var-${oferta}-${k}-${combo.join("")}.mp4`);
    await writeFile(list, combo.map((l) => `file '${norm[l]}'`).join("\n"));
    await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", out]);
    log(`Variação ${k}/${combos.length}: ${nome}`);

    let markup = null;
    try {
      const [video_url] = await uploadPublic([out], `multi-${oferta}-${Date.now()}-${k}`, "video/mp4");
      const { data, error } = await sb.from("reels_pendentes").insert({ offer_id: oferta, video_url, caption: legenda }).select("id").single();
      if (error) throw new Error(error.message);
      markup = tecladoSugerido(data.id, titulo);
    } catch (e) { log(`  aprovação: ${e.message}`); }
    if (hasTelegram()) await sendVideo(out, `🎬 Variação ${k}/${combos.length} · #${oferta}\n🧩 ${nome.replace(/\+/g, " + ")}\n\nLegenda:\n\n${legenda}`.slice(0, 1024), markup);
  }
  log("Pronto.");
}
main().catch(async (e) => { console.error("ERRO:", e.message); if (hasTelegram()) await sendText(`⚠️ Multiplicador: ${e.message}`).catch(() => {}); process.exit(1); });
