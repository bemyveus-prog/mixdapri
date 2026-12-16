// Acha onde a fala começa e termina num clipe, para cortar o silêncio do começo e do fim.
// Usa o silencedetect do FFmpeg (ruído abaixo de SIL_DB por mais de SIL_MIN segundos = silêncio).
import { execFile } from "child_process";
import { promisify } from "util";
const run = promisify(execFile);

export async function duracao(f) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]);
  return Number(stdout.trim()) || 0;
}

// devolve { ini, fim } em segundos: ini = onde a fala começa (com folga), fim = onde a última fala acaba (com folga)
export async function limitesDaFala(f, { db = -35, min = 0.4, folgaIni = 0.12, folgaFim = 0.3 } = {}) {
  const dur = await duracao(f);
  let log = "";
  try {
    const r = await run("ffmpeg", ["-nostats", "-i", f, "-vn", "-af", `silencedetect=noise=${db}dB:d=${min}`, "-f", "null", "-"], { maxBuffer: 1 << 26 });
    log = r.stderr;
  } catch (e) { log = e.stderr || ""; }
  const ev = [];
  for (const m of log.matchAll(/silence_(start|end): (-?[\d.]+)/g)) ev.push([m[1], Math.max(0, Number(m[2]))]);
  let ini = 0, fim = dur;
  // silêncio colado no começo
  if (ev[0]?.[0] === "start" && ev[0][1] < 0.05 && ev[1]?.[0] === "end") ini = Math.max(0, ev[1][1] - folgaIni);
  // silêncio que vai até o fim: o último "start" não tem "end", ou o "end" cai no fim do clipe
  let ult = null;
  for (let i = ev.length - 1; i >= 0; i--) if (ev[i][0] === "start") { ult = { t: ev[i][1], end: ev[i + 1]?.[0] === "end" ? ev[i + 1][1] : null }; break; }
  if (ult && (ult.end === null || ult.end >= dur - 0.15) && ult.t > ini + 0.5) fim = Math.min(dur, ult.t + folgaFim);
  // clipe todo silencioso ou corte absurdo: não mexe
  if (fim - ini < 1) return { ini: 0, fim: dur, dur };
  return { ini, fim, dur };
}
