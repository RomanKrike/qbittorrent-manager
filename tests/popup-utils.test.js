import test from "node:test";
import assert from "node:assert/strict";

import {
  clamp,
  formatBytes,
  formatEta,
  formatSpeed,
  humanState,
  isDownloading,
  isPaused,
  statusClass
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

test("clamp: ограничивает число заданным диапазоном", () => {
  assert.equal(clamp(-1, 0, 1), 0);
  assert.equal(clamp(0.5, 0, 1), 0.5);
  assert.equal(clamp(2, 0, 1), 1);
});
