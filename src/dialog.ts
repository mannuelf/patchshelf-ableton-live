import { Buffer } from "node:buffer";
import { closeWindowScript } from "../shared/close-window.ts";
import type { Result } from "./export.ts";
import { KBPS } from "./mp3.ts";

export interface Dialog {
  url: string;
  width: number;
  height: number;
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

function page(title: string, body: string, height: number): Dialog {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(title)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%}
body{display:flex;flex-direction:column;background:hsl(0,0%,21%);color:hsl(0,0%,71%);font:500 11.5px "AbletonSansSmall",sans-serif;-webkit-font-smoothing:antialiased;padding:12px;gap:10px}
main{flex:1;overflow:auto;display:flex;flex-direction:column;gap:10px}
h1{font-size:13px;color:hsl(0,0%,85%)}
audio{width:100%;flex:none}
table{border-collapse:collapse}
td{padding:1px 12px 1px 0;vertical-align:top}
ul{padding-left:16px}
.path{user-select:all;-webkit-user-select:all;background:hsl(0,0%,12%);padding:4px 6px;word-break:break-all}
footer{display:flex;justify-content:flex-end}
button{font:inherit;min-width:80px;padding:4px 16px;border:1px solid hsl(0,0%,7%);border-radius:3px;background:hsl(31,100%,67%);color:hsl(0,0%,7%);cursor:pointer}
button:focus-visible{outline:2px solid hsl(0,0%,85%);outline-offset:1px}
</style>
</head>
<body>
<main><h1>${escapeHtml(title)}</h1>${body}</main>
<footer><button id="close" type="button" autofocus>Close</button></footer>
<script>
${closeWindowScript}
document.getElementById("close").addEventListener("click", function () { closeWindow("closed"); });
</script>
</body>
</html>`;
  return { url: `data:text/html;charset=utf-8,${encodeURIComponent(html)}`, width: 460, height };
}

export function errorDialog(sentence: string): Dialog {
  return page("PATCH SHELF Audio Test: not exported", `<p>${escapeHtml(sentence)}</p>`, 180);
}

export function resultDialog(result: Result): Dialog {
  const rows: [string, string][] = [
    ["Clip", result.kind],
    ["Length", `${result.seconds.toFixed(2)} s`],
    ["Size", `${(result.mp3.length / 1_000_000).toFixed(2)} MB`],
    ["Format", `MP3 ${KBPS} kbit/s, ${result.sampleRate} Hz, ${result.channelCount === 1 ? "mono" : "stereo"}`],
    ["Live rendered", `${result.renderedRate} Hz`],
    ...result.timings.map(([label, ms]): [string, string] => [label, `${(ms / 1000).toFixed(2)} s`]),
  ];
  const audio = Buffer.from(result.mp3.buffer, result.mp3.byteOffset, result.mp3.byteLength).toString("base64");
  const body = [
    `<audio controls src="data:audio/mpeg;base64,${audio}"></audio>`,
    `<table>${rows.map(([name, value]) => `<tr><td>${escapeHtml(name)}</td><td>${escapeHtml(value)}</td></tr>`).join("")}</table>`,
    result.notes.length ? `<ul>${result.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join("")}</ul>` : "",
    `<p class="path">${escapeHtml(result.file)}</p>`,
  ].join("");
  return page("Exported for PATCH SHELF", body, 480);
}
