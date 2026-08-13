import test from "node:test";
import assert from "node:assert/strict";

import {
  categoryKey,
  categoryLabel,
  clamp,
  filterTorrents,
  formatBytes,
  formatEta,
  formatRatio,
  formatSpeed,
  humanState,
  isDownloading,
  isErrored,
  isPaused,
  isSeeding,
  matchesTorrentFilter,
  statusClass,
  summarizeTorrents
} from "../lib/popup-utils.js";

test("formatBytes: форматирует байты", () => {
  assert.equal(formatBytes(0), "0 Б");
  assert.equal(formatBytes(1024), "1.00 КБ");
  assert.equal(formatBytes(1536), "1.50 КБ");
  assert.equal(formatBytes(10 * 1024 * 1024), "10.0 МБ");
});

test("formatBytes: отрицательные и NaN значения нормализуются в ноль", () => {
  assert.equal(formatBytes(-1), "0 Б");
  assert.equal(formatBytes(Number.NaN), "0 Б");
});

test("formatSpeed: добавляет единицу в секунду", () => {
  assert.equal(formatSpeed(1024), "1.00 КБ/с");
});

test("formatEta: секунды, минуты, часы и дни", () => {
  assert.equal(formatEta(45), "45с");
  assert.equal(formatEta(125), "2м");
  assert.equal(formatEta(3660), "1ч 1м");
  assert.equal(formatEta(90000), "1д 1ч");
});

test("formatEta: некорректные и огромные значения отображаются как бесконечность", () => {
  assert.equal(formatEta(-1), "∞");
  assert.equal(formatEta(Number.POSITIVE_INFINITY), "∞");
  assert.equal(formatEta(8640000), "∞");
});

test("formatRatio: форматирует ratio с двумя знаками", () => {
  assert.equal(formatRatio(1.473), "1.47");
  assert.equal(formatRatio(-1), "0.00");
  assert.equal(formatRatio(Number.NaN), "0.00");
});

test("isDownloading: учитывает активные download-состояния", () => {
  assert.equal(isDownloading("downloading"), true);
  assert.equal(isDownloading("stalledDL"), true);
  assert.equal(isDownloading("uploading"), false);
});

test("isPaused: учитывает старые и новые stopped/paused состояния", () => {
  assert.equal(isPaused("pausedDL"), true);
  assert.equal(isPaused("stoppedUP"), true);
  assert.equal(isPaused("downloading"), false);
});

test("isSeeding: учитывает upload и stalled UP состояния", () => {
  assert.equal(isSeeding("uploading"), true);
  assert.equal(isSeeding("stalledUP"), true);
  assert.equal(isSeeding("downloading"), false);
});

test("isErrored: учитывает error и missingFiles", () => {
  assert.equal(isErrored("error"), true);
  assert.equal(isErrored("missingFiles"), true);
  assert.equal(isErrored("pausedDL"), false);
});

test("statusClass: выдаёт CSS-классы по состоянию", () => {
  assert.equal(statusClass("error"), "error");
  assert.equal(statusClass("missingFiles"), "missing");
  assert.equal(statusClass("pausedDL"), "paused");
  assert.equal(statusClass("checkingDL"), "checking");
  assert.equal(statusClass("queuedUP"), "queued");
  assert.equal(statusClass("uploading"), "uploading");
  assert.equal(statusClass("downloading"), "downloading");
  assert.equal(statusClass("moving"), "active");
});

test("humanState: переводит известные состояния", () => {
  assert.equal(humanState("downloading"), "Загрузка");
  assert.equal(humanState("stalledDL"), "Нет источников");
  assert.equal(humanState("pausedUP"), "Раздача остановлена");
});

test("humanState: неизвестное состояние не теряется", () => {
  assert.equal(humanState("customState"), "customState");
  assert.equal(humanState(""), "Неизвестно");
});

test("categoryKey/categoryLabel: нормализует категории UI", () => {
  assert.equal(categoryKey("Movie"), "movie");
  assert.equal(categoryKey("series"), "tv");
  assert.equal(categoryKey(""), "other");
  assert.equal(categoryLabel("movie"), "Фильм");
  assert.equal(categoryLabel("tv"), "Сериал");
  assert.equal(categoryLabel("linux"), "Другое");
});

test("matchesTorrentFilter: фильтрует основные UI-группы", () => {
  assert.equal(matchesTorrentFilter({ state: "downloading" }, "downloading"), true);
  assert.equal(matchesTorrentFilter({ state: "uploading" }, "seeding"), true);
  assert.equal(matchesTorrentFilter({ state: "pausedUP" }, "paused"), true);
  assert.equal(matchesTorrentFilter({ state: "missingFiles" }, "errors"), true);
  assert.equal(matchesTorrentFilter({ state: "uploading" }, "downloading"), false);
});

test("filterTorrents: объединяет status, category и search", () => {
  const torrents = [
    { name: "Dune Part Two", category: "movie", state: "downloading", tags: "browser" },
    { name: "Shogun", category: "tv", state: "uploading", tags: "source-tracker" },
    { name: "Ubuntu ISO", category: "other", state: "pausedDL", tags: "linux" }
  ];

  assert.deepEqual(filterTorrents(torrents, { filter: "downloading" }).map(item => item.name), ["Dune Part Two"]);
  assert.deepEqual(filterTorrents(torrents, { category: "tv" }).map(item => item.name), ["Shogun"]);
  assert.deepEqual(filterTorrents(torrents, { search: "ubuntu" }).map(item => item.name), ["Ubuntu ISO"]);
  assert.deepEqual(filterTorrents(torrents, { filter: "seeding", category: "tv", search: "tracker" }).map(item => item.name), ["Shogun"]);
});

test("summarizeTorrents: считает скорости, статусы и категории", () => {
  const summary = summarizeTorrents([
    { category: "movie", state: "downloading", dlspeed: 1000, upspeed: 10 },
    { category: "tv", state: "uploading", dlspeed: 0, upspeed: 500 },
    { category: "other", state: "pausedDL", dlspeed: 0, upspeed: 0 },
    { category: "movie", state: "error", dlspeed: 0, upspeed: 0 }
  ]);

  assert.equal(summary.total, 4);
  assert.equal(summary.downloadSpeed, 1000);
  assert.equal(summary.uploadSpeed, 510);
  assert.deepEqual(summary.filters, { all: 4, downloading: 1, seeding: 1, paused: 1, errors: 1 });
  assert.deepEqual(summary.categories, { movie: 2, tv: 1, other: 1 });
});

test("clamp: ограничивает число заданным диапазоном", () => {
  assert.equal(clamp(-1, 0, 1), 0);
  assert.equal(clamp(0.5, 0, 1), 0.5);
  assert.equal(clamp(2, 0, 1), 1);
});
