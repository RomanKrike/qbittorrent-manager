import test from "node:test";
import assert from "node:assert/strict";

import {
  buildTags,
  collectHostPermissionPatterns,
  detectCategory,
  extractTorrentUrl,
  getTorrentActionCandidates,
  hostPermissionPattern,
  isQbittorrent5OrNewer,
  normalizeBaseUrl,
  normalizeError,
  parseQbittorrentVersion
} from "../lib/core.js";

test("detectCategory: распознаёт SxxExx как сериал", () => {
  assert.equal(detectCategory("Silo.S03E01.1080p.WEB-DL"), "tv");
});

test("detectCategory: распознаёт формат 1x09 как сериал", () => {
  assert.equal(detectCategory("Some Show 1x09 WEBRip"), "tv");
});

test("detectCategory: распознаёт русское слово сезон", () => {
  assert.equal(detectCategory("Укрытие сезон 3 серия 1"), "tv");
});

test("detectCategory: декодирует URL-encoded строку", () => {
  assert.equal(detectCategory("Silo%20Season%203%20Episode%201"), "tv");
});

test("detectCategory: год + release marker распознаётся как фильм", () => {
  assert.equal(detectCategory("Dune.Part.Two.2024.2160p.BluRay.Remux"), "movie");
});

test("detectCategory: слово фильм распознаётся как movie", () => {
  assert.equal(detectCategory("Фильм Дюна 2024"), "movie");
});

test("detectCategory: неизвестный контент уходит в other", () => {
  assert.equal(detectCategory("Ubuntu Linux ISO"), "other");
});

test("buildTags: добавляет browser, auto и домен источника", () => {
  assert.deepEqual(
    buildTags("https://www.rutracker.org/forum/viewtopic.php?t=123", true),
    ["browser", "auto", "source-rutracker.org"]
  );
});

test("buildTags: при ручной категории не добавляет auto", () => {
  assert.deepEqual(buildTags("https://example.com/a", false), ["browser", "source-example.com"]);
});

test("buildTags: не падает на некорректном URL", () => {
  assert.deepEqual(buildTags("not a url", true), ["browser", "auto"]);
});

test("normalizeBaseUrl: убирает завершающие слэши", () => {
  assert.equal(normalizeBaseUrl("https://qbt.example.com///"), "https://qbt.example.com");
});

test("normalizeBaseUrl: сохраняет path prefix", () => {
  assert.equal(normalizeBaseUrl("https://example.com/qbt/"), "https://example.com/qbt");
});

test("normalizeBaseUrl: отклоняет пустое значение", () => {
  assert.throws(() => normalizeBaseUrl(""), /Не указан адрес/);
});

test("normalizeBaseUrl: отклоняет неподдерживаемый протокол", () => {
  assert.throws(() => normalizeBaseUrl("ftp://example.com"), /HTTP и HTTPS/);
});

test("extractTorrentUrl: берёт magnet из linkUrl", () => {
  const url = "magnet:?xt=urn:btih:ABC123&dn=test";
  assert.equal(extractTorrentUrl({ linkUrl: url }), url);
});

test("extractTorrentUrl: извлекает magnet из выделенного текста", () => {
  assert.equal(
    extractTorrentUrl({ selectionText: "скачать magnet:?xt=urn:btih:ABC123&dn=Silo сейчас" }),
    "magnet:?xt=urn:btih:ABC123&dn=Silo"
  );
});

test("extractTorrentUrl: принимает HTTPS torrent URL", () => {
  const url = "https://tracker.example/file.torrent";
  assert.equal(extractTorrentUrl({ linkUrl: url }), url);
});

test("extractTorrentUrl: возвращает пустую строку без подходящей ссылки", () => {
  assert.equal(extractTorrentUrl({ selectionText: "просто текст" }), "");
});

test("hostPermissionPattern: выдаёт origin wildcard без path prefix", () => {
  assert.equal(
    hostPermissionPattern("https://qbt.example.com/api/"),
    "https://qbt.example.com/*"
  );
});

test("hostPermissionPattern: пустой адрес не требует разрешения", () => {
  assert.equal(hostPermissionPattern(""), "");
});

test("collectHostPermissionPatterns: убирает дубликаты origin", () => {
  assert.deepEqual(
    collectHostPermissionPatterns([
      "https://qbt.example.com/api",
      "https://qbt.example.com/ui",
      "http://192.0.2.10:8080"
    ]),
    ["https://qbt.example.com/*", "http://192.0.2.10:8080/*"]
  );
});


test("parseQbittorrentVersion: понимает upstream и Debian backports версии", () => {
  assert.deepEqual(parseQbittorrentVersion("v5.1.4"), { major: 5, minor: 1, patch: 4 });
  assert.deepEqual(parseQbittorrentVersion("5.1.4-1~bpo13+1"), { major: 5, minor: 1, patch: 4 });
  assert.equal(parseQbittorrentVersion("unknown"), null);
});

test("isQbittorrent5OrNewer: распознаёт qBittorrent 5.x", () => {
  assert.equal(isQbittorrent5OrNewer("v5.1.4"), true);
  assert.equal(isQbittorrent5OrNewer("4.6.7"), false);
});

test("getTorrentActionCandidates: pause поддерживает новые и старые qB API", () => {
  assert.deepEqual(getTorrentActionCandidates("pause"), [
    "/api/v2/torrents/stop",
    "/api/v2/torrents/pause"
  ]);
});

test("getTorrentActionCandidates: resume поддерживает новые и старые qB API", () => {
  assert.deepEqual(getTorrentActionCandidates("resume"), [
    "/api/v2/torrents/start",
    "/api/v2/torrents/resume"
  ]);
});

test("getTorrentActionCandidates: qBittorrent 5.x предпочитает stop/start", () => {
  assert.deepEqual(getTorrentActionCandidates("pause", "v5.1.4"), [
    "/api/v2/torrents/stop",
    "/api/v2/torrents/pause"
  ]);
  assert.deepEqual(getTorrentActionCandidates("resume", "5.1.4-1~bpo13+1"), [
    "/api/v2/torrents/start",
    "/api/v2/torrents/resume"
  ]);
});

test("getTorrentActionCandidates: qBittorrent 4.x предпочитает pause/resume", () => {
  assert.deepEqual(getTorrentActionCandidates("pause", "v4.6.7"), [
    "/api/v2/torrents/pause",
    "/api/v2/torrents/stop"
  ]);
  assert.deepEqual(getTorrentActionCandidates("resume", "v4.6.7"), [
    "/api/v2/torrents/resume",
    "/api/v2/torrents/start"
  ]);
});

test("getTorrentActionCandidates: неизвестное действие не имеет endpoint", () => {
  assert.deepEqual(getTorrentActionCandidates("delete"), []);
});

test("normalizeError: Error преобразуется в message", () => {
  assert.equal(normalizeError(new Error("boom")), "boom");
});
