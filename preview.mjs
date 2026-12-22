import { readFileSync, writeFileSync } from "node:fs";
const md = readFileSync("README.md", "utf8");
for (const theme of ["dark", "light"]) {
  const body = theme === "dark" ? md.replace(/-light\.svg/g, "-dark.svg") : md;
  const html = body.replace(/<source[^>]*>/g, "");
  writeFileSync(`preview-${theme}.html`, `<!doctype html><meta charset=utf8><meta name=viewport content="width=device-width"><title>${theme}</title><style>body{margin:0;background:${theme === "dark" ? "#0d1117" : "#fff"}}main{max-width:846px;margin:auto;padding:24px 12px}p{margin:0 0 16px}img{max-width:100%;vertical-align:middle}</style><main>${html}</main>`);
}
