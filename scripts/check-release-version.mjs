import { readFile } from "node:fs/promises";

const manifest = JSON.parse(await readFile("manifest.json", "utf8"));
const tag = String(process.env.GITHUB_REF_NAME || process.argv[2] || "").replace(/^v/, "");

if (!tag) {
  console.error("Не передан release tag.");
  process.exit(1);
}

if (tag !== manifest.version) {
  console.error(`Tag v${tag} не совпадает с manifest version ${manifest.version}.`);
  process.exit(1);
}

console.log(`Release tag v${tag} matches manifest.`);
