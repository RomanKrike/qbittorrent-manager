import test from "node:test";
import assert from "node:assert/strict";

import {
  buildActionIndicatorModel,
  createTorrentSnapshot,
  diffTorrentEvents,
  notificationMessage
} from "../lib/background-utils.js";

test("background utils: builds action indicator state for downloading, seeding, and errors", () => {
  assert.deepEqual(buildActionIndicatorModel([], { enabled: false }), {
    state: "idle",
    title: "qBittorrent Manager"
  });

  const downloading = buildActionIndicatorModel([{ state: "downloading" }], { enabled: true });
  assert.equal(downloading.state, "downloading");
  assert.match(downloading.title, /Загрузка: 1/);

  const seeding = buildActionIndicatorModel([{ state: "uploading" }], { enabled: true });
  assert.equal(seeding.state, "seeding");
  assert.match(seeding.title, /Раздача: 1/);

  const errors = buildActionIndicatorModel([{ state: "error" }, { state: "downloading" }], { enabled: true });
  assert.equal(errors.state, "error");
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

  assert.deepEqual(events.map(item => item.type), ["started", "completed", "errored", "started"]);
  assert.deepEqual(events.map(item => item.torrent.hash), ["a", "b", "c", "d"]);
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
