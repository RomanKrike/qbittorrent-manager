export function extractTorrentUrl(info = {}) {
  const candidates = [info.linkUrl, info.selectionText]
    .filter(Boolean)
    .map(value => String(value).trim());

  for (const value of candidates) {
    const magnetMatch = value.match(/magnet:\?[^\s"'<>]+/i);
    if (magnetMatch) return magnetMatch[0];

    if (/^https?:\/\//i.test(value)) return value;
  }

  return "";
}

export function detectCategory(rawText) {
  let text = String(rawText || "");
  try {
    text = decodeURIComponent(text);
  } catch {
    // Keep original text if URL decoding fails.
  }

  const normalized = text
    .replace(/[._+\-]+/g, " ")
    .replace(/\s+/g, " ")
    .toLowerCase();

  const tvPatterns = [
    /\bs\d{1,2}\s*e\d{1,3}\b/i,
    /\b\d{1,2}\s*x\s*\d{1,3}\b/i,
    /\bseason\s*\d{1,2}\b/i,
    /\bepisode\s*\d{1,3}\b/i,
    /\b(?:tv\s*series|series|serial)\b/i,
    /(?:^|\s)(?:сезон|серия|сериал)(?=\s|$)/i
  ];

  if (tvPatterns.some(pattern => pattern.test(normalized))) return "tv";

  const movieWords = /(?:\b(?:movie|film|cinema)\b|(?:^|\s)(?:фильм|кино)(?=\s|$))/i;
  const releaseMarkers = /\b(?:2160p|1080p|720p|bluray|bdrip|bdremux|remux|web\s*dl|webrip|hdrip|dvdrip|uhd)\b/i;
  const year = /\b(?:19\d{2}|20\d{2})\b/;

  if (movieWords.test(normalized) || (year.test(normalized) && releaseMarkers.test(normalized))) {
    return "movie";
  }

  return "other";
}

export function buildTags(pageUrl, wasAutoDetected) {
  const tags = ["browser"];
  if (wasAutoDetected) tags.push("auto");

  try {
    const hostname = new URL(pageUrl).hostname
      .replace(/^www\./i, "")
      .toLowerCase()
      .replace(/[^a-z0-9.-]+/g, "-")
      .slice(0, 60);

    if (hostname) tags.push(`source-${hostname}`);
  } catch {
    // No source tag when the page URL is unavailable.
  }

  return [...new Set(tags)];
}

export function normalizeBaseUrl(value) {
  const raw = String(value || "").trim().replace(/\/+$/, "");
  if (!raw) throw new Error("Не указан адрес qBittorrent.");

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Адрес qBittorrent должен начинаться с http:// или https://.");
  }

  if (!/^https?:$/.test(url.protocol)) {
    throw new Error("Поддерживаются только HTTP и HTTPS.");
  }

  return url.origin + url.pathname.replace(/\/$/, "");
}

export function hostPermissionPattern(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";

  const normalized = normalizeBaseUrl(raw);
  return `${new URL(normalized).origin}/*`;
}

export function collectHostPermissionPatterns(values = []) {
  return [...new Set(
    values
      .map(hostPermissionPattern)
      .filter(Boolean)
  )];
}

export function parseQbittorrentVersion(value) {
  const match = String(value || "").trim().match(/v?(\d+)\.(\d+)(?:\.(\d+))?/i);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3] || 0)
  };
}

export function isQbittorrent5OrNewer(value) {
  const version = parseQbittorrentVersion(value);
  return Boolean(version && version.major >= 5);
}

export function getTorrentActionCandidates(action, appVersion = "") {
  const parsedVersion = parseQbittorrentVersion(appVersion);
  const modern = !parsedVersion || parsedVersion.major >= 5;

  if (action === "pause") {
    return modern
      ? ["/api/v2/torrents/stop", "/api/v2/torrents/pause"]
      : ["/api/v2/torrents/pause", "/api/v2/torrents/stop"];
  }

  if (action === "resume") {
    return modern
      ? ["/api/v2/torrents/start", "/api/v2/torrents/resume"]
      : ["/api/v2/torrents/resume", "/api/v2/torrents/start"];
  }

  return [];
}

export function normalizeError(error) {
  return error instanceof Error ? error.message : String(error || "Неизвестная ошибка");
}
