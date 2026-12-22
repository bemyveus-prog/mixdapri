#!/usr/bin/env node
// /storyboard LINK [N]: lê o produto pela API de afiliados, o Claude escreve o roteiro em N cenas
// (método gancho → desenvolvimento → desejo → CTA) e o bot devolve UMA prancha de storyboard (imagem)
// + o texto de cada cena com um prompt em inglês para gerar o vídeo da cena em IA.
// Entrada: STORY_LINK, STORY_CENAS (vazio = o Claude decide entre 4 e 8), STORY_CHAT.
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { gql, hasShopeeApi } from "./lib/shopee.mjs";
import { normalize } from "./lib/escolha.mjs";
import { claude, hasIA } from "./lib/ia.mjs";
import { GANCHOS, CTAS } from "./lib/narracao.mjs";

const env = (k, d = "") => (process.env[k] ?? "").trim() || d;
const log = (...m) => console.log(new Date().toLocaleTimeString("pt-BR"), ...m);
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const brl = (n) => "R$ " + Number(n).toFixed(2).replace(".", ",");
const TOKEN = env("TELEGRAM_BOT_TOKEN"), CHAT = env("STORY_CHAT") || env("TELEGRAM_CHAT_ID");
const OUT = path.resolve("saida-storyboard");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tgCall(method, body, ms = 60000) {
  for (let t = 1; ; t++) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, body instanceof FormData
        ? { method: "POST", body, signal: AbortSignal.timeout(ms) }
        : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
      const j = await r.json().catch(() => ({}));
      if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
      return j.result;
    } catch (e) {
      if (t >= 4 || (/^Telegram/.test(e.message) && !/retry|Too Many|429/i.test(e.message))) throw e;
      await sleep(2000 * t);
    }
  }
}
const say = (text) => tgCall("sendMessage", { chat_id: CHAT, text: text.slice(0, 4000), parse_mode: "HTML", disable_web_page_preview: true });
async function sendFile(method, field, file, mime, caption) {
  const { readFile } = await import("fs/promises");
  const form = new FormData();
  form.append("chat_id", String(CHAT));
  form.append(field, new Blob([await readFile(file)], { type: mime }), path.basename(file));
  if (caption) { form.append("caption", caption.slice(0, 1024)); form.append("parse_mode", "HTML"); }
  return tgCall(method, form, 120000);
}

// ---------- link → shopId/itemId ----------
async function acharIds(link) {
  const padroes = [/\/product\/(\d+)\/(\d+)/, /-i\.(\d+)\.(\d+)/, /^\/[^/]+\/(\d+)\/(\d+)\/?$/, /\/opaanlp\/(\d+)\/(\d+)/];
  const tenta = (u) => { for (const p of padroes) { const m = u.pathname.match(p); if (m) return { shopId: m[1], itemId: m[2] }; } return null; };
  let u = new URL(link);
  let ids = tenta(u);
  if (ids) return ids;
  const res = await fetch(link, { redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (compatible; MinhasOfertasPreview/1.0)" }, signal: AbortSignal.timeout(25000) });
  u = new URL(res.url);
  return tenta(u);
}

// ---------- roteiro (Claude) ----------
const jsonDe = (t) => { const a = t.indexOf("{"), b = t.lastIndexOf("}"); return JSON.parse(t.slice(a, b + 1)); };
async function roteiro(p, cenas) {
  const gancho = GANCHOS[Math.floor(Math.random() * GANCHOS.length)];
  const cta = CTAS[Math.floor(Math.random() * CTAS.length)];
  const qtd = cenas ? `EXATAMENTE ${cenas} cenas` : "entre 4 e 8 cenas (você decide quantas o produto pede)";
  const prompt = `Você cria storyboards de vídeos curtos (vertical 9:16, 20 a 25 s) para afiliados da Shopee no Brasil.

PRODUTO (única fonte de fatos): ${p.name} | preço ${brl(p.price)}${p.discount ? ` | desconto ${p.discount}%` : ""} | nota ${p.rating || "sem nota"} | loja ${p.shopName}.

Faça ${qtd}. Estrutura do método: GANCHO (0 a 3 s, prende a atenção) → DESENVOLVIMENTO (mostra o produto em uso e o benefício) → DESEJO (por que querer agora) → CTA (chamada para ver o link, dentro da fala).
Inspiração do gancho (adapte ao produto, não copie): "${gancho.modelo}". Estilo do CTA: ${cta.nome} (${cta.como}).

REGRAS: português do Brasil, fala curta e natural. Use SÓ o que dá para saber pelo nome do produto e pelo preço. Não invente medidas, materiais, certificações, resultados, avaliações de clientes, depoimentos nem "antes e depois" de saúde. Não cite concorrentes nem prometa efeito garantido. Preço só se for o dado acima.

Responda SOMENTE um JSON válido:
{"titulo":"nome curto do vídeo","cenas":[{"fase":"GANCHO|DESENVOLVIMENTO|DESEJO|CTA","titulo":"2 a 4 palavras","visual":"o que aparece na tela, em 1 frase","camera":"enquadramento e movimento, em poucas palavras","fala":"até 18 palavras","texto_tela":"até 6 palavras","prompt_en":"prompt em inglês para gerar o clipe de 5 s em IA: vertical 9:16, descreva o produto exatamente como no nome, a ação, a luz e o movimento de câmera, sem texto escrito na imagem"}]}`;
  const out = await claude({ model: env("ANTHROPIC_MODEL_ROTEIRO", "claude-sonnet-5-5"), content: prompt, max: 3500 });
  const j = jsonDe(out);
  if (!Array.isArray(j.cenas) || j.cenas.length < 2) throw new Error("o roteiro veio sem cenas");
  if (cenas && j.cenas.length > cenas) j.cenas = j.cenas.slice(0, cenas);
  return j;
}

// ---------- prancha (imagem) ----------
const CORTES = [
  { z: 1.0, o: "50% 50%", nome: "plano aberto" },
  { z: 1.9, o: "50% 45%", nome: "close no centro" },
  { z: 1.6, o: "15% 15%", nome: "detalhe superior" },
  { z: 0.0, o: "50% 50%", nome: "produto inteiro" },
  { z: 2.2, o: "85% 85%", nome: "detalhe inferior" },
  { z: 1.45, o: "80% 35%", nome: "lateral" },
];
const FASE_COR = { GANCHO: "#ff4d4d", DESENVOLVIMENTO: "#2f80ed", DESEJO: "#f2994a", CTA: "#27ae60" };

function html(p, j, imgData) {
  const n = j.cenas.length;
  const cols = n <= 3 ? n : n === 4 ? 2 : Math.min(4, Math.ceil(n / 2));
  const PW = 330, gap = 22, W = cols * PW + (cols + 1) * gap;
  const paineis = j.cenas.map((c, i) => {
    const cor = FASE_COR[String(c.fase).toUpperCase()] || "#888";
    const k = CORTES[i % CORTES.length];
    const imagem = k.z === 0
      ? `<img class="bg" src="${imgData}"><img class="fit" src="${imgData}">`
      : `<img class="cut" src="${imgData}" style="transform:scale(${k.z});transform-origin:${k.o}">`;
    return `<div class="painel">
      <div class="quadro">${imagem}
        <div class="num">${i + 1}</div><div class="fase" style="background:${cor}">${esc(c.fase)}</div>
        ${c.texto_tela ? `<div class="tela">${esc(c.texto_tela)}</div>` : ""}
      </div>
      <div class="info"><div class="tit">${esc(c.titulo)}</div>
        <div class="lin"><b>👁 Cena:</b> ${esc(c.visual)}</div>
        <div class="lin"><b>🎥 Câmera:</b> ${esc(c.camera)}</div>
        <div class="fala">🗣 “${esc(c.fala)}”</div></div></div>`;
  }).join("");
  return `<html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box} body{margin:0;width:${W}px;background:#14161c;font-family:"Liberation Sans",Arial,"Noto Color Emoji",sans-serif;color:#eee;padding:${gap}px}
  .topo{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:${gap}px;border-bottom:2px solid #2b2f3a;padding-bottom:14px}
  .topo h1{margin:0;font-size:30px} .topo .sub{color:#9aa3b5;font-size:17px;margin-top:6px} .topo .sel{font-size:15px;color:#9aa3b5;text-align:right}
  .grade{display:grid;grid-template-columns:repeat(${cols},${PW}px);gap:${gap}px}
  .painel{background:#1d2029;border-radius:14px;overflow:hidden;border:1px solid #2b2f3a}
  .quadro{position:relative;width:${PW}px;height:${Math.round(PW * 16 / 9)}px;overflow:hidden;background:#000}
  .cut{width:100%;height:100%;object-fit:cover;display:block}
  .bg{position:absolute;inset:-20px;width:calc(100% + 40px);height:calc(100% + 40px);object-fit:cover;filter:blur(22px) brightness(.55)}
  .fit{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
  .num{position:absolute;left:10px;top:10px;width:38px;height:38px;border-radius:50%;background:#fff;color:#111;font-weight:700;font-size:22px;display:flex;align-items:center;justify-content:center}
  .fase{position:absolute;right:10px;top:14px;font-size:12px;font-weight:700;padding:5px 9px;border-radius:999px;color:#fff;letter-spacing:.5px}
  .tela{position:absolute;left:12px;right:12px;bottom:26px;text-align:center;font-weight:800;font-size:25px;line-height:1.15;color:#fff;text-shadow:0 2px 6px #000,0 0 3px #000;background:rgba(0,0,0,.35);padding:8px;border-radius:8px}
  .info{padding:12px 13px 14px;font-size:14px;line-height:1.35}
  .tit{font-size:18px;font-weight:700;margin-bottom:7px} .lin{color:#c7cdda;margin-bottom:5px} .lin b{color:#fff}
  .fala{margin-top:8px;padding:9px;background:#272b37;border-radius:8px;font-size:15px;color:#fff}
  .rodape{margin-top:${gap}px;color:#7d869a;font-size:13px;text-align:center}
  </style></head><body>
  <div class="topo"><div><h1>🎞️ ${esc(j.titulo || p.name).slice(0, 80)}</h1><div class="sub">${esc(p.name).slice(0, 110)}</div></div>
  <div class="sel">${brl(p.price)} · ${n} cenas<br>${esc(p.shopName)}</div></div>
  <div class="grade">${paineis}</div>
  <div class="rodape">Storyboard gerado pelo bot · os quadros usam a foto do produto em cortes diferentes (não são cenas reais)</div>
  </body></html>`;
}

async function renderiza(p, j, imgData, arq) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.setContent(html(p, j, imgData), { waitUntil: "load" });
    await page.waitForTimeout(500);
    await page.screenshot({ path: arq + ".png", fullPage: true, type: "png" });
    await page.screenshot({ path: arq + ".jpg", fullPage: true, type: "jpeg", quality: 90 });
  } finally { await browser.close(); }
}

async function main() {
  if (!hasShopeeApi()) throw new Error("Configure SHOPEE_APP_ID e SHOPEE_APP_SECRET");
  if (!hasIA()) throw new Error("Configure ANTHROPIC_API_KEY");
  if (!TOKEN || !CHAT) throw new Error("Configure TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID");
  const link = env("STORY_LINK");
  const cenas = Math.min(12, Math.max(2, Number(env("STORY_CENAS")) || 0)) || null;
  if (!/^https?:\/\//i.test(link)) throw new Error("Manda o link do produto da Shopee: /storyboard LINK 6");

  const ids = await acharIds(link);
  if (!ids) throw new Error("Não consegui achar o produto nesse link. Use o link do produto (shopee.com.br/... ou o s.shopee.com.br do app).");
  log("produto", ids);
  const d = await gql(`{ productOfferV2(itemId: ${Number(ids.itemId)}, shopId: ${Number(ids.shopId)}, limit: 1) { nodes { itemId shopId productName imageUrl price priceMin priceMax priceDiscountRate sales ratingStar commissionRate shopName offerLink productLink } } }`);
  const node = d?.productOfferV2?.nodes?.[0];
  if (!node) throw new Error("A API de afiliados não retornou esse produto (ele pode não estar no programa de afiliados).");
  const p = normalize(node);
  log("produto:", p.name.slice(0, 80));

  const j = await roteiro(p, cenas);
  log(`${j.cenas.length} cenas no roteiro`);

  await mkdir(OUT, { recursive: true });
  const img = await fetch(p.imageUrl, { signal: AbortSignal.timeout(30000) });
  if (!img.ok) throw new Error(`Não consegui baixar a foto do produto (${img.status})`);
  const buf = Buffer.from(await img.arrayBuffer());
  const imgData = `data:${img.headers.get("content-type") || "image/jpeg"};base64,${buf.toString("base64")}`;
  const arq = path.join(OUT, `storyboard-${ids.itemId}`);
  await renderiza(p, j, imgData, arq);

  await sendFile("sendPhoto", "photo", arq + ".jpg", "image/jpeg", `🎞️ <b>${esc(j.titulo || p.name).slice(0, 120)}</b>\n${j.cenas.length} cenas · ${brl(p.price)}\n🔗 ${p.offerLink || p.productLink}`);
  await sendFile("sendDocument", "document", arq + ".png", "image/png", "Prancha em alta resolução");
  const linhas = j.cenas.map((c, i) => `<b>Cena ${i + 1} · ${esc(c.fase)}</b> (${esc(c.titulo)})\n🗣 ${esc(c.fala)}\n🎬 Prompt: <code>${esc(c.prompt_en)}</code>`);
  let bloco = "";
  for (const l of linhas) {
    if ((bloco + "\n\n" + l).length > 3500) { await say(bloco); bloco = l; } else bloco = bloco ? bloco + "\n\n" + l : l;
  }
  if (bloco) await say(bloco);
  await say("ℹ️ Os prompts em inglês são para gerar o clipe de cada cena em IA (ex.: Muse). Confira se o produto gerado fica igual ao real antes de postar.");
  log("Pronto.");
}
main().catch(async (e) => { console.error("ERRO:", e.message); await say(`⚠️ Storyboard: ${esc(e.message)}`).catch(() => {}); process.exit(1); });
