const DOWNLOADING_STATES = new Set(["downloading", "forcedDL", "metaDL", "stalledDL", "queuedDL", "checkingDL", "allocating"]);
const PAUSED_STATES = new Set(["pausedDL", "pausedUP", "stoppedDL", "stoppedUP"]);
const SEEDING_STATES = new Set(["uploading", "forcedUP", "stalledUP", "queuedUP", "checkingUP"]);
const ERROR_STATES = new Set(["error", "missingFiles"]);

export function isDownloading(state) {
  return DOWNLOADING_STATES.has(state);
}

export function isPaused(state) {
  return PAUSED_STATES.has(state);
}

export function isSeeding(state) {
  return SEEDING_STATES.has(state);
}

export function isErrored(state) {
  return ERROR_STATES.has(state);
}

export function statusClass(state) {
  if (state === "error") return "error";
  if (state === "missingFiles") return "missing";
  if (isPaused(state)) return "paused";
  if (["checkingDL", "checkingUP", "checkingResumeData"].includes(state)) return "checking";
  if (["queuedDL", "queuedUP"].includes(state)) return "queued";
  if (isSeeding(state)) return "uploading";
  if (isDownloading(state)) return "downloading";
  return "active";
}

export function humanState(state) {
  const labels = {
    error: "Ошибка",
    missingFiles: "Нет файлов",
    uploading: "Раздача",
    pausedUP: "Раздача остановлена",
    stoppedUP: "Раздача остановлена",
    queuedUP: "Раздача в очереди",
    stalledUP: "Раздача без пиров",
    checkingUP: "Проверка",
    forcedUP: "Принудительная раздача",
    allocating: "Выделение места",
    downloading: "Загрузка",
    metaDL: "Получение метаданных",
    pausedDL: "Загрузка остановлена",
    stoppedDL: "Загрузка остановлена",
    queuedDL: "Загрузка в очереди",
    stalledDL: "Нет источников",
    checkingDL: "Проверка",
    forcedDL: "Принудительная загрузка",
    checkingResumeData: "Проверка данных",
    moving: "Перемещение",
    unknown: "Неизвестно"
  };
  return labels[state] || state || "Неизвестно";
}

export function categoryKey(category) {
  const value = String(category || "").trim().toLowerCase();
  if (value === "movie" || value === "movies") return "movie";
  if (value === "tv" || value === "series") return "tv";
  return "other";
}

export function categoryLabel(category) {
  const key = categoryKey(category);
  if (key === "movie") return "Фильм";
  if (key === "tv") return "Сериал";
  return "Другое";
}

export function matchesTorrentFilter(torrent, filter = "all") {
  if (filter === "downloading") return isDownloading(torrent?.state);
  if (filter === "seeding") return isSeeding(torrent?.state);
  if (filter === "paused") return isPaused(torrent?.state);
  if (filter === "errors") return isErrored(torrent?.state);
  return true;
}

export function filterTorrents(torrents, { filter = "all", category = "all", search = "" } = {}) {
  const query = String(search || "").trim().toLocaleLowerCase("ru");

  return (Array.isArray(torrents) ? torrents : []).filter(torrent => {
    if (!matchesTorrentFilter(torrent, filter)) return false;
    if (category !== "all" && categoryKey(torrent?.category) !== category) return false;
    if (!query) return true;

    const haystack = [
      torrent?.name,
      torrent?.category,
      torrent?.tags,
      humanState(torrent?.state)
    ].filter(Boolean).join(" ").toLocaleLowerCase("ru");

    return haystack.includes(query);
  });
}

export function summarizeTorrents(torrents) {
  const items = Array.isArray(torrents) ? torrents : [];
  const summary = {
    total: items.length,
    downloadSpeed: 0,
    uploadSpeed: 0,
    filters: {
      all: items.length,
      downloading: 0,
      seeding: 0,
      paused: 0,
      errors: 0
    },
    categories: {
      movie: 0,
      tv: 0,
      other: 0
    }
  };

  for (const torrent of items) {
    summary.downloadSpeed += Number(torrent?.dlspeed || 0);
    summary.uploadSpeed += Number(torrent?.upspeed || 0);
    if (isDownloading(torrent?.state)) summary.filters.downloading += 1;
    if (isSeeding(torrent?.state)) summary.filters.seeding += 1;
    if (isPaused(torrent?.state)) summary.filters.paused += 1;
    if (isErrored(torrent?.state)) summary.filters.errors += 1;
    summary.categories[categoryKey(torrent?.category)] += 1;
  }

  return summary;
}

export function formatSpeed(bytesPerSecond) {
  return `${formatBytes(bytesPerSecond)}/с`;
}

export function formatBytes(value) {
  let bytes = Number(value || 0);
  if (!Number.isFinite(bytes) || bytes < 0) bytes = 0;
  const units = ["Б", "КБ", "МБ", "ГБ", "ТБ"];
  let index = 0;
  while (bytes >= 1024 && index < units.length - 1) {
    bytes /= 1024;
    index += 1;
  }
  const digits = index === 0 || bytes >= 100 ? 0 : bytes >= 10 ? 1 : 2;
  return `${bytes.toFixed(digits)} ${units[index]}`;
}

export function formatEta(value) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0 || seconds >= 8640000) return "∞";
  if (seconds < 60) return `${Math.round(seconds)}с`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}м`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}ч ${Math.floor((seconds % 3600) / 60)}м`;
  return `${Math.floor(seconds / 86400)}д ${Math.floor((seconds % 86400) / 3600)}ч`;
}

export function formatRatio(value) {
  const ratio = Number(value);
  if (!Number.isFinite(ratio) || ratio < 0) return "0.00";
  return ratio.toFixed(2);
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
