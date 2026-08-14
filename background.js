import {
  buildTags,
  detectCategory,
  extractTorrentUrl,
  getTorrentActionCandidates,
  isQbittorrent5OrNewer,
  normalizeBaseUrl,
  normalizeError
} from "./lib/core.js";
import {
  buildActionIndicatorModel,
  createTorrentSnapshot,
  diffTorrentEvents,
  notificationMessage
} from "./lib/background-utils.js";

const DEFAULT_SETTINGS = Object.freeze({
  baseUrl: "",
  webUiUrl: "",
  apiToken: "",
  username: "",
  password: "",
  autoTags: true,
  showActionBadge: true,
  notifyStarted: true,
  notifyCompleted: true,
  notifyErrored: true
});

let authenticatedSession = null;
const SESSION_TTL_MS = 5 * 60 * 1000;

const MENU_ROOT = "qbt_send";
const MENU_IDS = {
  auto: "qbt_send_auto",
  movie: "qbt_send_movie",
  tv: "qbt_send_tv",
  other: "qbt_send_other"
};

const CATEGORY_LABELS = {
  movie: "Movie",
  tv: "TV",
  other: "Other"
};

const DETACHED_WINDOW_ID_KEY = "detachedWindowId";
const DETACHED_WINDOW_OPTIONS = Object.freeze({
  url: "popup.html?mode=window",
  type: "popup",
  width: 1120,
  height: 760,
  focused: true
});

const HEARTBEAT_ALARM = "qbtHeartbeat";
const HEARTBEAT_INTERVAL_MINUTES = 0.5;
const TORRENT_SNAPSHOT_KEY = "torrentSnapshot";
const MONITOR_READY_KEY = "monitorReady";

chrome.runtime.onInstalled.addListener(async () => {
  await migrateLegacySettings();
  await initializeDefaults();
  await rebuildContextMenus();
  await scheduleHeartbeat();
  await refreshRuntimeIndicators({ emitNotifications: false });
});

chrome.runtime.onStartup.addListener(async () => {
  await rebuildContextMenus();
  await scheduleHeartbeat();
  await refreshRuntimeIndicators({ emitNotifications: false });
});

chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm?.name !== HEARTBEAT_ALARM) return;
  await refreshRuntimeIndicators({ emitNotifications: true });
});

chrome.windows.onRemoved.addListener(async windowId => {
  try {
    const stored = await chrome.storage.session.get(DETACHED_WINDOW_ID_KEY);
    if (stored[DETACHED_WINDOW_ID_KEY] === windowId) {
      await chrome.storage.session.remove(DETACHED_WINDOW_ID_KEY);
    }
  } catch (error) {
    console.debug("Detached window cleanup failed:", error);
  }
});


async function scheduleHeartbeat() {
  try {
    await chrome.alarms.create(HEARTBEAT_ALARM, { periodInMinutes: HEARTBEAT_INTERVAL_MINUTES });
  } catch (error) {
    console.debug("Unable to create heartbeat alarm:", error);
  }
}

async function refreshRuntimeIndicators({ emitNotifications = false } = {}) {
  let settings;
  try {
    settings = await getSettings();
    if (!settings.baseUrl || !settings.username || !settings.password) {
      await clearBadge();
      await chrome.storage.session.remove([TORRENT_SNAPSHOT_KEY, MONITOR_READY_KEY]);
      return;
    }

    const torrents = await listTorrents("all");
    await updateBadge(torrents, settings);
    await processTorrentNotifications(torrents, settings, emitNotifications);
  } catch (error) {
    console.debug("Runtime indicators refresh failed:", error);
    await clearBadge();
  }
}

let actionPulseTimer = null;
let actionPulseFrame = 0;
let actionIndicatorState = "idle";

const ACTION_ICON_PATHS = Object.freeze({
  idle: {
    16: "icons/action/idle-16.png",
    32: "icons/action/idle-32.png",
    48: "icons/action/idle-48.png"
  },
  downloading1: {
    16: "icons/action/download-1-16.png",
    32: "icons/action/download-1-32.png",
    48: "icons/action/download-1-48.png"
  },
  downloading2: {
    16: "icons/action/download-2-16.png",
    32: "icons/action/download-2-32.png",
    48: "icons/action/download-2-48.png"
  },
  seeding: {
    16: "icons/action/seeding-16.png",
    32: "icons/action/seeding-32.png",
    48: "icons/action/seeding-48.png"
  },
  error: {
    16: "icons/action/error-16.png",
    32: "icons/action/error-32.png",
    48: "icons/action/error-48.png"
  }
});

async function updateBadge(torrents, settings = null) {
  const currentSettings = settings || await getSettings();
  const model = buildActionIndicatorModel(torrents, {
    enabled: currentSettings.showActionBadge !== false
  });

  actionIndicatorState = model.state;
  await chrome.action.setBadgeText({ text: "" });
  await chrome.action.setTitle({ title: model.title });

  if (model.state === "downloading") {
    await startDownloadPulse();
    return;
  }

  stopDownloadPulse();
  if (model.state === "error") {
    await chrome.action.setIcon({ path: ACTION_ICON_PATHS.error });
  } else if (model.state === "seeding") {
    await chrome.action.setIcon({ path: ACTION_ICON_PATHS.seeding });
  } else {
    await chrome.action.setIcon({ path: ACTION_ICON_PATHS.idle });
  }
}

async function startDownloadPulse() {
  if (actionIndicatorState !== "downloading") return;

  const paintFrame = async () => {
    if (actionIndicatorState !== "downloading") return;
    actionPulseFrame = actionPulseFrame ? 0 : 1;
    const path = actionPulseFrame ? ACTION_ICON_PATHS.downloading2 : ACTION_ICON_PATHS.downloading1;
    try {
      await chrome.action.setIcon({ path });
    } catch (error) {
      console.debug("Unable to update action pulse icon:", error);
    }
  };

  await paintFrame();
  if (!actionPulseTimer) actionPulseTimer = setInterval(paintFrame, 850);
}

function stopDownloadPulse() {
  if (actionPulseTimer) {
    clearInterval(actionPulseTimer);
    actionPulseTimer = null;
  }
  actionPulseFrame = 0;
}

async function clearBadge() {
  actionIndicatorState = "idle";
  stopDownloadPulse();
  await chrome.action.setBadgeText({ text: "" });
  await chrome.action.setIcon({ path: ACTION_ICON_PATHS.idle });
  await chrome.action.setTitle({ title: "qBittorrent Manager" });
}

async function processTorrentNotifications(torrents, settings, emitNotifications) {
  const session = await chrome.storage.session.get([TORRENT_SNAPSHOT_KEY, MONITOR_READY_KEY]);
  const previousSnapshot = session[TORRENT_SNAPSHOT_KEY] || {};
  const monitorReady = Boolean(session[MONITOR_READY_KEY]);

  if (emitNotifications && monitorReady) {
    const events = diffTorrentEvents(previousSnapshot, torrents);
    for (const event of events) {
      if (event.type === "started" && settings.notifyStarted === false) continue;
      if (event.type === "completed" && settings.notifyCompleted === false) continue;
      if (event.type === "errored" && settings.notifyErrored === false) continue;
      const { title, message } = notificationMessage(event.type, event.torrent);
      await notify(title, message);
    }
  }

  await chrome.storage.session.set({
    [TORRENT_SNAPSHOT_KEY]: createTorrentSnapshot(torrents),
    [MONITOR_READY_KEY]: true
  });
}

async function initializeDefaults() {
  const current = await chrome.storage.local.get(DEFAULT_SETTINGS);
  await chrome.storage.local.set({ ...DEFAULT_SETTINGS, ...current });
}

async function migrateLegacySettings() {
  const local = await chrome.storage.local.get(null);
  if (local.baseUrl || local.host) return;

  const legacy = await chrome.storage.sync.get(["host", "port", "username", "password"]);
  if (!legacy.host && !legacy.username && !legacy.password) return;

  const port = String(legacy.port || "").trim();
  const protocol = port === "443" ? "https" : "http";
  const authority = port && !((protocol === "https" && port === "443") || (protocol === "http" && port === "80"))
    ? `${legacy.host}:${port}`
    : legacy.host;

  await chrome.storage.local.set({
    baseUrl: authority ? `${protocol}://${authority}` : DEFAULT_SETTINGS.baseUrl,
    webUiUrl: authority ? `${protocol}://${authority}` : DEFAULT_SETTINGS.webUiUrl,
    apiToken: "",
    username: legacy.username || "",
    password: legacy.password || "",
    autoTags: true,
    showActionBadge: true,
    notifyStarted: true,
    notifyCompleted: true,
    notifyErrored: true
  });
}

async function rebuildContextMenus() {
  await chrome.contextMenus.removeAll();

  chrome.contextMenus.create({
    id: MENU_ROOT,
    title: "Отправить в qBittorrent",
    contexts: ["link", "selection"]
  });

  chrome.contextMenus.create({
    id: MENU_IDS.auto,
    parentId: MENU_ROOT,
    title: "✨ Определить автоматически",
    contexts: ["link", "selection"]
  });

  chrome.contextMenus.create({
    id: MENU_IDS.movie,
    parentId: MENU_ROOT,
    title: "🎬 Movie",
    contexts: ["link", "selection"]
  });

  chrome.contextMenus.create({
    id: MENU_IDS.tv,
    parentId: MENU_ROOT,
    title: "📺 TV",
    contexts: ["link", "selection"]
  });

  chrome.contextMenus.create({
    id: MENU_IDS.other,
    parentId: MENU_ROOT,
    title: "📦 Other",
    contexts: ["link", "selection"]
  });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!Object.values(MENU_IDS).includes(String(info.menuItemId))) return;

  try {
    const torrentUrl = extractTorrentUrl(info);
    if (!torrentUrl) {
      throw new Error("Не найдена magnet- или torrent-ссылка.");
    }

    const pageContext = await collectPageContext(tab?.id, torrentUrl, info.selectionText || "");
    const requestedCategory = getRequestedCategory(String(info.menuItemId));
    const category = requestedCategory === "auto"
      ? detectCategory([torrentUrl, pageContext.title, pageContext.linkText, pageContext.nearbyText, pageContext.description].join("\n"))
      : requestedCategory;

    const settings = await getSettings();
    const tags = settings.autoTags
      ? buildTags(pageContext.pageUrl || tab?.url || "", requestedCategory === "auto")
      : [];

    await addTorrent(torrentUrl, category, tags);
    if ((await getSettings()).notifyStarted !== false) {
      await notify(
        "Загрузка началась",
        `${pageContext.title || pageContext.linkText || torrentUrl}${tags.length ? ` · ${tags.join(", ")}` : ""}`
      );
    }
    await refreshRuntimeIndicators({ emitNotifications: false });
  } catch (error) {
    console.error("qBittorrent add error:", error);
    await notify("Не удалось добавить торрент", normalizeError(error));
  }
});

function getRequestedCategory(menuItemId) {
  if (menuItemId === MENU_IDS.movie) return "movie";
  if (menuItemId === MENU_IDS.tv) return "tv";
  if (menuItemId === MENU_IDS.other) return "other";
  return "auto";
}

async function collectPageContext(tabId, torrentUrl, selectionText) {
  const fallback = {
    title: "",
    description: "",
    linkText: selectionText || "",
    nearbyText: "",
    pageUrl: ""
  };

  if (!tabId) return fallback;

  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      args: [torrentUrl, selectionText],
      func: (targetUrl, selectedText) => {
        const normalizeUrl = value => {
          try {
            return new URL(value, document.baseURI).href;
          } catch {
            return value || "";
          }
        };

        const normalizedTarget = normalizeUrl(targetUrl);
        const links = Array.from(document.querySelectorAll("a[href]"));
        const anchor = links.find(item => normalizeUrl(item.href) === normalizedTarget);
        const nearby = anchor?.closest("article, li, tr, .torrent, .card, .item, .row, div");
        const description = document.querySelector('meta[name="description"], meta[property="og:description"]')?.content || "";

        return {
          title: document.title || "",
          description: description.slice(0, 1000),
          linkText: (anchor?.innerText || selectedText || "").trim().slice(0, 500),
          nearbyText: (nearby?.innerText || "").trim().slice(0, 1500),
          pageUrl: location.href
        };
      }
    });

    return { ...fallback, ...(result || {}) };
  } catch (error) {
    // chrome:// pages and some protected pages cannot be inspected.
    console.debug("Page context is unavailable:", error);
    return fallback;
  }
}

async function getSettings() {
  const settings = await chrome.storage.local.get(DEFAULT_SETTINGS);
  return {
    ...DEFAULT_SETTINGS,
    ...settings,
    baseUrl: settings.baseUrl ? normalizeBaseUrl(settings.baseUrl) : "",
    webUiUrl: settings.webUiUrl ? normalizeBaseUrl(settings.webUiUrl) : ""
  };
}

function buildHeaders(settings, headers = {}) {
  const result = new Headers(headers || {});
  if (settings.apiToken) result.set("X-QBT-Client-Token", settings.apiToken);
  return result;
}

function sessionKey(settings) {
  return [settings.baseUrl, settings.username, settings.password, settings.apiToken].join("\u0000");
}

function invalidateSession() {
  authenticatedSession = null;
}

async function login(settings = null, force = false) {
  const currentSettings = settings || await getSettings();
  settings = currentSettings;

  if (!settings.baseUrl) {
    throw new Error("Укажи адрес API qBittorrent в настройках расширения.");
  }

  if (!settings.username || !settings.password) {
    throw new Error("Укажи логин и пароль qBittorrent в настройках расширения.");
  }

  const key = sessionKey(settings);
  if (!force && authenticatedSession?.key === key && authenticatedSession.expiresAt > Date.now()) {
    return;
  }

  const response = await fetch(`${settings.baseUrl}/api/v2/auth/login`, {
    method: "POST",
    headers: buildHeaders(settings, {
      "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
    }),
    body: new URLSearchParams({
      username: settings.username,
      password: settings.password
    }).toString(),
    credentials: "include",
    cache: "no-store"
  });

  const text = (await response.text()).trim();
  if (response.ok && text === "Ok.") {
    authenticatedSession = { key, expiresAt: Date.now() + SESSION_TTL_MS };
    return;
  }

  invalidateSession();
  if (response.status === 403) {
    throw new Error("Доступ запрещён: проверь токен API-шлюза. Также IP мог быть временно заблокирован qBittorrent после неудачных входов.");
  }
  if (response.status === 401) {
    throw new Error("Запрос отклонён защитой qBittorrent: проверь Host/Origin/Referer в reverse proxy.");
  }
  if (/fails/i.test(text)) {
    throw new Error("qBittorrent отклонил логин или пароль.");
  }
  throw new Error(`Ошибка авторизации qBittorrent: HTTP ${response.status}${text ? ` (${text})` : ""}`);
}

async function apiRequest(path, options = {}, settings = null) {
  const currentSettings = settings || await getSettings();
  await login(currentSettings);

  const response = await fetch(`${currentSettings.baseUrl}${path}`, {
    ...options,
    headers: buildHeaders(currentSettings, options.headers),
    credentials: "include",
    cache: "no-store"
  });

  if (!response.ok) {
    const details = (await response.text()).trim();
    if (response.status === 401) {
      invalidateSession();
      throw new Error("qBittorrent отклонил запрос из-за Host/Origin/Referer или истёкшей сессии.");
    }
    if (response.status === 403) {
      invalidateSession();
      throw new Error("API-шлюз отклонил токен либо qBittorrent временно заблокировал IP.");
    }
    throw new Error(`qBittorrent API: HTTP ${response.status}${details ? ` — ${details}` : ""}`);
  }

  return response;
}

async function getServerInfo(settings = null, force = false) {
  const currentSettings = settings || await getSettings();
  await login(currentSettings, force);

  const key = sessionKey(currentSettings);
  if (!force && authenticatedSession?.key === key && authenticatedSession.serverInfo) {
    return authenticatedSession.serverInfo;
  }

  const requestText = async path => {
    const response = await fetch(`${currentSettings.baseUrl}${path}`, {
      headers: buildHeaders(currentSettings),
      credentials: "include",
      cache: "no-store"
    });
    if (!response.ok) throw new Error(`qBittorrent API: HTTP ${response.status} (${path})`);
    return (await response.text()).trim();
  };

  const [version, webapiVersion] = await Promise.all([
    requestText("/api/v2/app/version"),
    requestText("/api/v2/app/webapiVersion")
  ]);

  const serverInfo = {
    version,
    webapiVersion,
    apiGeneration: isQbittorrent5OrNewer(version) ? "5.x" : "legacy"
  };

  if (authenticatedSession?.key === key) {
    authenticatedSession.serverInfo = serverInfo;
  }

  return serverInfo;
}

async function ensureTags(tags, settings) {
  if (!tags.length) return;

  const body = new URLSearchParams({ tags: tags.join(",") }).toString();
  try {
    await apiRequest("/api/v2/torrents/createTags", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body
    }, settings);
  } catch (error) {
    // Some versions return 409 when all tags already exist.
    if (!/HTTP 409/.test(String(error?.message || error))) throw error;
  }
}

async function addTorrent(url, category, tags = []) {
  if (!/^(magnet:\?|https?:\/\/)/i.test(url)) {
    throw new Error("Поддерживаются magnet-ссылки и HTTP(S)-ссылки на torrent-файлы.");
  }

  const settings = await getSettings();
  await ensureTags(tags, settings);

  const body = new URLSearchParams({
    urls: url,
    category,
    tags: tags.join(",")
  }).toString();

  const response = await apiRequest("/api/v2/torrents/add", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body
  }, settings);

  const text = (await response.text()).trim();
  if (text && text !== "Ok.") {
    throw new Error(`qBittorrent не добавил торрент: ${text}`);
  }
}

async function listTorrents(filter = "all") {
  const query = filter && filter !== "all" ? `?filter=${encodeURIComponent(filter)}` : "";
  const response = await apiRequest(`/api/v2/torrents/info${query}`);
  return response.json();
}

async function torrentAction(action, hashes) {
  if (!Array.isArray(hashes) || hashes.length === 0) {
    throw new Error("Не выбран торрент.");
  }

  const hashList = hashes.join("|");
  const settings = await getSettings();
  const serverInfo = await getServerInfo(settings);
  const candidates = getTorrentActionCandidates(action, serverInfo.version);

  if (!candidates.length) throw new Error("Неизвестное действие.");

  await login(settings);
  const body = new URLSearchParams({ hashes: hashList }).toString();
  let lastError = null;

  for (const path of candidates) {
    try {
      const response = await fetch(`${settings.baseUrl}${path}`, {
        method: "POST",
        headers: buildHeaders(settings, { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" }),
        body,
        credentials: "include",
        cache: "no-store"
      });

      if (response.ok) {
        await refreshRuntimeIndicators({ emitNotifications: false });
        return;
      }
      if (response.status !== 404) {
        const details = (await response.text()).trim();
        throw new Error(`HTTP ${response.status}${details ? ` — ${details}` : ""}`);
      }
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("qBittorrent не поддерживает это действие.");
}

async function openDetachedWindow() {
  const stored = await chrome.storage.session.get(DETACHED_WINDOW_ID_KEY);
  const existingWindowId = stored[DETACHED_WINDOW_ID_KEY];

  if (Number.isInteger(existingWindowId)) {
    try {
      const existingWindow = await chrome.windows.get(existingWindowId);
      if (existingWindow?.id === existingWindowId) {
        await chrome.windows.update(existingWindowId, { focused: true });
        return { windowId: existingWindowId, reused: true };
      }
    } catch {
      await chrome.storage.session.remove(DETACHED_WINDOW_ID_KEY);
    }
  }

  const createdWindow = await chrome.windows.create({
    ...DETACHED_WINDOW_OPTIONS,
    url: chrome.runtime.getURL(DETACHED_WINDOW_OPTIONS.url)
  });

  if (!Number.isInteger(createdWindow?.id)) {
    throw new Error("Chrome не смог открыть отдельное окно расширения.");
  }

  await chrome.storage.session.set({ [DETACHED_WINDOW_ID_KEY]: createdWindow.id });
  return { windowId: createdWindow.id, reused: false };
}

async function testConnection(settingsInput) {
  const settings = {
    ...DEFAULT_SETTINGS,
    ...settingsInput,
    baseUrl: normalizeBaseUrl(settingsInput.baseUrl)
  };

  const serverInfo = await getServerInfo(settings, true);
  return {
    version: serverInfo.version,
    webapiVersion: serverInfo.webapiVersion,
    apiGeneration: serverInfo.apiGeneration
  };
}

async function saveSettings(settingsInput) {
  const settings = {
    baseUrl: normalizeBaseUrl(settingsInput.baseUrl),
    webUiUrl: normalizeBaseUrl(settingsInput.webUiUrl || settingsInput.baseUrl),
    apiToken: String(settingsInput.apiToken || "").trim(),
    username: String(settingsInput.username || "").trim(),
    password: String(settingsInput.password || ""),
    autoTags: Boolean(settingsInput.autoTags),
    showActionBadge: settingsInput.showActionBadge !== false,
    notifyStarted: settingsInput.notifyStarted !== false,
    notifyCompleted: settingsInput.notifyCompleted !== false,
    notifyErrored: settingsInput.notifyErrored !== false
  };

  invalidateSession();
  await chrome.storage.local.set(settings);
  await refreshRuntimeIndicators({ emitNotifications: false });
  return settings;
}

async function notify(title, message) {
  try {
    await chrome.notifications.create({
      type: "basic",
      iconUrl: "icon.png",
      title,
      message: String(message || "")
    });
  } catch (error) {
    console.debug("Notification failed:", error);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case "getSettings":
        return { ok: true, data: await getSettings() };
      case "saveSettings":
        return { ok: true, data: await saveSettings(message.settings || {}) };
      case "testConnection":
        return { ok: true, data: await testConnection(message.settings || {}) };
      case "listTorrents":
        return { ok: true, data: await listTorrents(message.filter || "all") };
      case "torrentAction":
        await torrentAction(message.action, message.hashes || []);
        return { ok: true };
      case "openDetachedWindow":
        return { ok: true, data: await openDetachedWindow() };
      default:
        throw new Error("Неизвестная команда расширения.");
    }
  })()
    .then(sendResponse)
    .catch(error => sendResponse({ ok: false, error: normalizeError(error) }));

  return true;
});
