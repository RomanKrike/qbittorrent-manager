export function isDownloading(state) {
  return ["downloading", "forcedDL", "metaDL", "stalledDL", "queuedDL", "checkingDL", "allocating"].includes(state);
}

export function isPaused(state) {
  return ["pausedDL", "pausedUP", "stoppedDL", "stoppedUP"].includes(state);
}

export function statusClass(state) {
  if (["error"].includes(state)) return "error";
  if (["missingFiles"].includes(state)) return "missing";
  if (isPaused(state)) return "paused";
  if (["checkingDL", "checkingUP", "checkingResumeData"].includes(state)) return "checking";
  if (["queuedDL", "queuedUP"].includes(state)) return "queued";
  if (["uploading", "forcedUP", "stalledUP"].includes(state)) return "uploading";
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

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
