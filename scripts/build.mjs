import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { deflateRawSync } from "node:zlib";

const root = process.cwd();
const dist = path.join(root, "dist");
const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
const output = path.join(dist, `qbittorrent-manager-v${manifest.version}.zip`);

const runtimeRoots = ["manifest.json", "background.js", "popup.html", "popup.css", "popup.js", "icon.png", "icons", "lib"];

async function collect(entry, base = "") {
  const absolute = path.join(root, entry);
  const info = await stat(absolute);
  if (info.isFile()) return [{ absolute, name: path.posix.join(base, path.basename(entry)) }];

  const items = await readdir(absolute);
  const result = [];
  for (const item of items.sort()) {
    result.push(...await collect(path.join(entry, item), path.posix.join(base, path.basename(entry))));
  }
  return result;
}

const files = [];
for (const entry of runtimeRoots) files.push(...await collect(entry));

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[n] = c >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(value) {
  const b = Buffer.allocUnsafe(2);
  b.writeUInt16LE(value >>> 0);
  return b;
}

function u32(value) {
  const b = Buffer.allocUnsafe(4);
  b.writeUInt32LE(value >>> 0);
  return b;
}

const localParts = [];
const centralParts = [];
let offset = 0;

for (const file of files) {
  const data = await readFile(file.absolute);
  const compressed = deflateRawSync(data, { level: 9 });
  const name = Buffer.from(file.name.replaceAll("\\", "/"), "utf8");
  const crc = crc32(data);
  const flags = 0x0800;
  const method = 8;
  const dosTime = 0;
  const dosDate = 0x0021; // 1980-01-01, deterministic archive timestamp.

  const localHeader = Buffer.concat([
    u32(0x04034b50), u16(20), u16(flags), u16(method), u16(dosTime), u16(dosDate),
    u32(crc), u32(compressed.length), u32(data.length), u16(name.length), u16(0), name
  ]);
  localParts.push(localHeader, compressed);

  const centralHeader = Buffer.concat([
    u32(0x02014b50), u16(20), u16(20), u16(flags), u16(method), u16(dosTime), u16(dosDate),
    u32(crc), u32(compressed.length), u32(data.length), u16(name.length), u16(0), u16(0),
    u16(0), u16(0), u32(0), u32(offset), name
  ]);
  centralParts.push(centralHeader);
  offset += localHeader.length + compressed.length;
}

const centralDirectory = Buffer.concat(centralParts);
const end = Buffer.concat([
  u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
  u32(centralDirectory.length), u32(offset), u16(0)
]);

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await writeFile(output, Buffer.concat([...localParts, centralDirectory, end]));
console.log(`Built ${path.relative(root, output)} (${files.length} files)`);
