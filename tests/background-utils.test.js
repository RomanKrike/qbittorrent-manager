import test from "node:test";
import assert from "node:assert/strict";

import {
  buildBadgeModel,
  createTorrentSnapshot,
  diffTorrentEvents,
  notificationMessage
} from "../lib/background-utils.js";

test("background utils: builds badge model for downloading, seeding, and errors", () => {
  assert.deepEqual(buildBadgeModel([], { enabled: false }), {
    text: "",
    backgroundColor: "#000000",
    title: "qBittorrent Manager"
  });

  const downloading = buildBadgeModel([{ state: "downloading" }], { pulsePhase: false, enabled: true });
  assert.equal(downloading.text, "•");
  assert.equal(downloading.backgroundColor, "#73acff");
  assert.match(downloading.title, /Загрузка: 1/);

  const seeding = buildBadgeModel([{ state: "uploading" }], { pulsePhase: true, enabled: true });
  assert.equal(seeding.text, "•");
  assert.equal(seeding.backgroundColor, "#55c96b");
  assert.match(seeding.title, /Раздача: 1/);

  const errors = buildBadgeModel([{ state: "error" }, { state: "downloading" }], { pulsePhase: true, enabled: true });
  assert.equal(errors.text, "!");
  assert.equal(errors.backgroundColor, "#f05f62");
  assert.match(errors.title, /Ошибки: 1/);
});

test("background utils: detects torrent lifecycle transitions", () => {
  const previous = createTorrentSnapshot([
    { hash: "a", name: "Movie A", state: "pausedDL", progress: 0.2 },
    { hash: "b", name: "Movie B", state: "downloading", progress: 0.8 },
    { hash: "c", name: "Movie C", state: "pausedDL", progress: 0.4 }
  ]);

  const events = diffTorrentEvents(previous, [
    { hash: "a", name: "Movie A", state: "downloading", progress: 0.25 },
    { hash: "b", name: "Movie B", state: "uploading", progress: 1 },
    { hash: "c", name: "Movie C", state: "error", progress: 0.4 },
    { hash: "d", name: "Movie D", state: "downloading", progress: 0.1 }
  ]);

  assert.deepEqual(events.map(item => item.type), ["started", "completed", "errored"]);
  assert.deepEqual(events.map(item => item.torrent.hash), ["a", "b", "c"]);
});

test("background utils: builds notification text for lifecycle events", () => {
  assert.deepEqual(notificationMessage("started", { name: "Torrent A" }), {
    title: "Загрузка началась",
    message: "Torrent A"
  });
  assert.deepEqual(notificationMessage("completed", { name: "Torrent B" }), {
    title: "Торрент скачан",
    message: "Torrent B"
  });
  assert.deepEqual(notificationMessage("errored", { name: "Torrent C", state: "missingFiles" }), {
    title: "Ошибка торрента",
    message: "Torrent C · Нет файлов"
  });
});
