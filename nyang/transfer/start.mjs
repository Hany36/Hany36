// One double click: start the mailbox, open a temporary address, show the QR page. Closing the window stops everything.
import { spawn, execFileSync } from "node:child_process";
import { existsSync, copyFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), PORT = +process.env.NYANG_PORT || 8787, local = `http://127.0.0.1:${PORT}`, kids = [];
// tray.ps1 reads this file to learn the QR page or what went wrong
const statusFile = process.argv.find(a => a.startsWith("--status="))?.slice(9), tell = o => { if (statusFile) writeFileSync(statusFile, JSON.stringify(o)); };
process.chdir(here);
const stop = (msg, code = 0) => { for (const k of kids) try { execFileSync("taskkill", ["/pid", k.pid, "/t", "/f"], { stdio: "ignore" }); } catch {} if (msg) { console.log("\n" + msg); if (code) tell({ error: msg.slice(0, 200) }); } process.exit(code); };
process.on("SIGINT", () => stop("껐어요.")); process.on("SIGHUP", () => stop());
const up = async (url, tries) => { for (let i = 0; i < tries; i++) { try { if ((await fetch(url, { signal: AbortSignal.timeout(4000) })).ok) return true; } catch {} await new Promise(r => setTimeout(r, 1000)); } return false; };
const run = (cmd, args) => { const k = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true }); let log = ""; const keep = d => { log = (log + d).slice(-20000); }; k.stdout.on("data", keep); k.stderr.on("data", keep); k.on("error", e => { log += e.message; }); kids.push(k); return { k, log: () => log }; };

const exe = [join(here, "cloudflared.exe"), join(homedir(), "Downloads", "cloudflared-windows-amd64.exe"), join(homedir(), "Downloads", "cloudflared.exe")].find(existsSync);
if (!exe) stop("cloudflared 파일이 없어요. 아래에서 cloudflared-windows-amd64.exe를 받아 다운로드 폴더에 두고 다시 켜 주세요.\nhttps://github.com/cloudflare/cloudflared/releases/latest", 1);
if (!existsSync("node_modules/wrangler/bin/wrangler.js")) stop("처음 한 번은 이 폴더에서 npm install을 해야 해요.\n" + here, 1);
if (!existsSync("public/cat.json")) copyFileSync("../cat/src/d.json", "public/cat.json");

console.log("냥배달을 켜는 중이에요. 10~20초쯤 걸려요.");
if (await up(local + "/pc", 1)) console.log("이미 켜진 서버를 그대로 써요.");
else {
  const w = run(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--ip", "127.0.0.1", "--port", String(PORT), ...(PORT === 8787 ? [] : ["--persist-to", `.wrangler/state-${PORT}`])]);
  if (!await up(local + "/pc", 40)) stop("서버가 켜지지 않았어요.\n" + w.log().slice(-1500), 1);
}
const t = run(exe, ["tunnel", "--no-autoupdate", "--url", local]);
let url;
for (let i = 0; i < 40 && !url; i++) { await new Promise(r => setTimeout(r, 500)); if (/Registered tunnel/.test(t.log())) url = t.log().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0]; }
if (!url || !await up(url + "/", 30)) stop("인터넷 주소를 열지 못했어요. 잠시 뒤 다시 켜 주세요.\n" + t.log().slice(-1500), 1);
const page = `${local}/pc#host=${url}`;
tell({ page });
if (!process.argv.includes("--no-open")) spawn("rundll32", ["url.dll,FileProtocolHandler", page], { stdio: "ignore" });
console.log(`\n준비됐어요! 브라우저의 QR을 폰으로 찍어 주세요.\n${page}\n\n쓰는 동안 이 창을 켜 두고, 다 쓰면 창을 닫아 주세요.`);
t.k.on("exit", () => stop("인터넷 연결이 끊겼어요. 다시 켜 주세요.", 1));
