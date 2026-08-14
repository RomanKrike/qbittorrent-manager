import { humanState, isDownloading, isErrored, isSeeding, summarizeTorrents } from "./popup-utils.js";

export function createTorrentSnapshot(torrents) {
  const snapshot = {};
  for (const torrent of Array.isArray(torrents) ? torrents : []) {
    if (!torrent?.hash) continue;
    snapshot[torrent.hash] = {
      name: String(torrent.name || ""),
      state: String(torrent.state || ""),
      progress: normalizeProgress(torrent.progress),
      downloading: isDownloading(torrent.state),
      seeding: isSeeding(torrent.state),
      errored: isErrored(torrent.state),
      completed: isCompleteTorrent(torrent)
    };
  }
  return snapshot;
}

export function diffTorrentEvents(previousSnapshot, torrents) {
  const events = [];
  const previous = previousSnapshot && typeof previousSnapshot === "object" ? previousSnapshot : {};

  for (const torrent of Array.isArray(torrents) ? torrents : []) {
    if (!torrent?.hash) continue;
    const current = {
      name: String(torrent.name || ""),
      state: String(torrent.state || ""),
      progress: normalizeProgress(torrent.progress),
      downloading: isDownloading(torrent.state),
      errored: isErrored(torrent.state),
      completed: isCompleteTorrent(torrent)
    };
    const prev = previous[torrent.hash];
    if (!prev) continue;

    if (!prev.completed && current.completed) {
      events.push({ type: "completed", torrent });
    }
    if (!prev.errored && current.errored) {
      events.push({ type: "errored", torrent });
    }
    if (!prev.downloading && current.downloading) {
      events.push({ type: "started", torrent });
    }
  }

  return events;
}

export function buildBadgeModel(torrents, { pulsePhase = false, enabled = true } = {}) {
  if (!enabled) {
    return { text: "", backgroundColor: "#000000", title: "qBittorrent Manager" };
  }

  const summary = summarizeTorrents(torrents);
  const counts = summary.filters;

  if (counts.errors > 0) {
    return {
      text: "!",
      backgroundColor: pulsePhase ? "#f05f62" : "#ff7f82",
      title: `qBittorrent Manager · Ошибки: ${counts.errors}`
    };
  }

  if (counts.downloading > 0) {
    return {
      text: "•",
      backgroundColor: pulsePhase ? "#3c8dff" : "#73acff",
      title: `qBittorrent Manager · Загрузка: ${counts.downloading}`
    };
  }

  if (counts.seeding > 0) {
    return {
      text: "•",
      backgroundColor: pulsePhase ? "#55c96b" : "#7edd90",
      title: `qBittorrent Manager · Раздача: ${counts.seeding}`
    };
  }

  return {
    text: "",
    backgroundColor: "#000000",
    title: `qBittorrent Manager · Торренты: ${summary.total}`
  };
}

export function notificationMessage(type, torrent) {
  const name = String(torrent?.name || "Торрент");
  if (type === "started") {
    return { title: "Загрузка началась", message: name };
  }
  if (type === "completed") {
    return { title: "Торрент скачан", message: name };
  }
  if (type === "errored") {
    return { title: "Ошибка торрента", message: `${name} · ${humanState(torrent?.state)}` };
  }
  return { title: "qBittorrent Manager", message: name };
}

export function normalizeProgress(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(1, numeric));
}

export function isCompleteTorrent(torrent) {
  return normalizeProgress(torrent?.progress) >= 1 || isSeeding(torrent?.state);
}
