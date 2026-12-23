// main.js + page.html + d.json -> ../index.html (one self-contained file), and main.js alone -> the transfer app
import { build } from "esbuild"; import { readFileSync as r, writeFileSync as w } from "node:fs";
const o = await build({ entryPoints: ["main.js"], bundle: true, minify: true, format: "esm", charset: "utf8", write: false });
w("../index.html", r("page.html", "utf8").replace("__D__", () => r("d.json", "utf8")).replace("__J__", () => o.outputFiles[0].text.replace(/<\/script/g, "<\\/script")));
w("../../transfer/public/cat.js", o.outputFiles[0].text);
