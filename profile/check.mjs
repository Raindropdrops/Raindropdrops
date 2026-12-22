// Every card parses, carries no script or outside file, and every README image exists.
import { readFile, readdir } from "node:fs/promises";
import sharp from "sharp";
const dir = new URL("cards/", import.meta.url);
const names = await readdir(dir);
const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
const problems = [];
await Promise.all(names.map(async (name) => {
  const svg = await readFile(new URL(name, dir), "utf8");
  await sharp(Buffer.from(svg)).metadata().catch((e) => problems.push(`${name}: ${e.message}`));
  if (/<script|<foreignObject|\son\w+=|url\((?!data:|#)|href=/i.test(svg)) problems.push(`${name}: script or outside file`);
  if (/NaN|undefined/.test(svg.replace(/base64,[^)]*/g, ""))) problems.push(`${name}: broken value`);
}));
for (const [, file] of readme.matchAll(/profile\/cards\/([\w-]+\.svg)/g)) if (!names.includes(file)) problems.push(`README: missing ${file}`);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`${names.length} cards OK`);
