import { access, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const readJson = async file => JSON.parse(await readFile(path.join(root, file), "utf8"));

const [manifest, pkg, lock] = await Promise.all([
  readJson("manifest.json"),
  readJson("package.json"),
  readJson("package-lock.json")
]);
const errors = [];

const requireField = (condition, message) => {
  if (!condition) errors.push(message);
};

requireField(manifest.manifest_version === 3, "manifest_version должен быть 3.");
requireField(Boolean(manifest.name), "В manifest.json отсутствует name.");
requireField(Boolean(manifest.version), "В manifest.json отсутствует version.");
requireField(manifest.version === pkg.version, "Версии manifest.json и package.json должны совпадать.");
requireField(lock.version === pkg.version && lock.packages?.[""]?.version === pkg.version, "Версия package-lock.json должна совпадать с package.json.");
requireField(Boolean(manifest.background?.service_worker), "Не указан background.service_worker.");
requireField(manifest.background?.type === "module", "background.type должен быть module.");
requireField(Boolean(manifest.action?.default_popup), "Не указан action.default_popup.");
requireField(!Array.isArray(manifest.host_permissions) || manifest.host_permissions.length === 0, "Постоянные host_permissions не должны использоваться: используй optional_host_permissions.");
requireField(Array.isArray(manifest.optional_host_permissions), "В manifest.json отсутствует optional_host_permissions.");
requireField(manifest.optional_host_permissions?.includes("http://*/*"), "optional_host_permissions должен разрешать настраиваемые HTTP origin.");
requireField(manifest.optional_host_permissions?.includes("https://*/*"), "optional_host_permissions должен разрешать настраиваемые HTTPS origin.");

const referencedFiles = new Set([
  manifest.background?.service_worker,
  manifest.action?.default_popup,
  ...Object.values(manifest.icons || {}),
  ...Object.values(manifest.action?.default_icon || {})
].filter(Boolean));

const runtimeIndicatorIcons = [
  "icons/action/idle-16.png",
  "icons/action/idle-32.png",
  "icons/action/idle-48.png",
  "icons/action/download-1-16.png",
  "icons/action/download-1-32.png",
  "icons/action/download-1-48.png",
  "icons/action/download-2-16.png",
  "icons/action/download-2-32.png",
  "icons/action/download-2-48.png",
  "icons/action/seeding-16.png",
  "icons/action/seeding-32.png",
  "icons/action/seeding-48.png",
  "icons/action/error-16.png",
  "icons/action/error-32.png",
  "icons/action/error-48.png"
];
for (const file of runtimeIndicatorIcons) referencedFiles.add(file);

for (const file of referencedFiles) {
  try {
    await access(path.join(root, file));
  } catch {
    errors.push(`Manifest ссылается на отсутствующий файл: ${file}`);
  }
}

const popupHtml = await readFile(path.join(root, manifest.action.default_popup), "utf8");
for (const file of ["popup.css", "popup.js"]) {
  if (!popupHtml.includes(file)) errors.push(`Popup не подключает ${file}.`);
}
if (!/type=["']module["'][^>]*src=["']popup\.js["']|src=["']popup\.js["'][^>]*type=["']module["']/.test(popupHtml)) {
  errors.push("popup.js должен подключаться как ES module.");
}

const popupJs = await readFile(path.join(root, "popup.js"), "utf8");
const popupElementIds = [...popupJs.matchAll(/getElementById\(["']([^"']+)["']\)/g)].map(match => match[1]);
for (const id of popupElementIds) {
  const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!new RegExp(`id=["']${escapedId}["']`).test(popupHtml)) {
    errors.push(`popup.js ожидает отсутствующий DOM-элемент #${id}.`);
  }
}

if (errors.length) {
  console.error("Validation failed:\n- " + errors.join("\n- "));
  process.exit(1);
}

console.log(`Validation OK: ${manifest.name} v${manifest.version}`);
