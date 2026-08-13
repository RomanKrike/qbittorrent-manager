import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { nextReleaseVersion } from "./release-version.mjs";

const bump = process.argv[2];
const shouldPush = process.argv.includes("--push");
if (!bump) {
  console.error("Использование: node scripts/release.mjs <patch|minor|major|x.y.z> [--push]");
  process.exit(1);
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
}

function run(command, args) {
  execFileSync(command, args, { stdio: "inherit" });
}

const dirty = git("status", "--porcelain");
if (dirty) {
  console.error("Рабочее дерево Git не чистое. Сначала закоммить или отмени изменения.");
  process.exit(1);
}

const manifest = JSON.parse(await readFile("manifest.json", "utf8"));
const pkg = JSON.parse(await readFile("package.json", "utf8"));
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
const tags = git("tag", "--list", "v[0-9]*.[0-9]*.[0-9]*").split(/\r?\n/).filter(Boolean);
const version = nextReleaseVersion(manifest.version, bump, tags);

manifest.version = version;
pkg.version = version;
lock.version = version;
if (lock.packages?.[""]) lock.packages[""].version = version;
await writeFile("manifest.json", JSON.stringify(manifest, null, 2) + "\n");
await writeFile("package.json", JSON.stringify(pkg, null, 2) + "\n");
await writeFile("package-lock.json", JSON.stringify(lock, null, 2) + "\n");

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
run(npmCommand, ["run", "check"]);
run(npmCommand, ["run", "build"]);

git("add", "manifest.json", "package.json", "package-lock.json");
git("commit", "-m", `chore(release): v${version}`);
git("tag", "-a", `v${version}`, "-m", `qBittorrent Manager v${version}`);

console.log(`Созданы commit и tag v${version}.`);
if (shouldPush) {
  const branch = git("branch", "--show-current");
  run("git", ["push", "origin", branch, "--follow-tags"]);
  console.log("Push выполнен. GitHub Actions создаст Release автоматически.");
} else {
  console.log("Для публикации: git push origin <branch> --follow-tags");
  console.log("Или в следующий раз: npm run release:patch -- --push");
}
