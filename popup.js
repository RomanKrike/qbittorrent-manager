import { collectHostPermissionPatterns } from "./lib/core.js";

import {
  clamp,
  formatBytes,
  formatEta,
  formatSpeed,
  humanState,
  isDownloading,
  isPaused,
  statusClass
} from "./lib/popup-utils.js";

document.addEventListener("DOMContentLoaded", () => {
  const elements = {
    mainView: document.getElementById("main-view"),
    settingsView: document.getElementById("settings-view"),
    list: document.getElementById("torrent-list"),
    summary: document.getElementById("summary"),
    connectionState: document.getElementById("connection-state"),
    refresh: document.getElementById("refresh"),
    openSettings: document.getElementById("open-settings"),
    detachWindow: document.getElementById("detach-window"),
    openWebUi: document.getElementById("open-webui"),
    back: document.getElementById("back-button"),
    filter: document.getElementById("filter"),
    form: document.getElementById("settings-form"),
    baseUrl: document.getElementById("base-url"),
    webUiUrl: document.getElementById("web-ui-url"),
    apiToken: document.getElementById("api-token"),
    username: document.getElementById("username"),
    password: document.getElementById("password"),
    autoTags: document.getElementById("auto-tags"),
    test: document.getElementById("test"),
    save: document.getElementById("save"),
    settingsStatus: document.getElementById("settings-status")
  };

  let currentSettings = null;
  const isDetachedWindow = new URLSearchParams(window.location.search).get("mode") === "window";

  document.body.classList.toggle("detached-window", isDetachedWindow);
  elements.detachWindow.classList.toggle("hidden", isDetachedWindow);

  elements.openSettings.addEventListener("click", showSettings);
  elements.back.addEventListener("click", showMain);
  elements.refresh.addEventListener("click", loadTorrents);
  elements.filter.addEventListener("change", loadTorrents);
  elements.test.addEventListener("click", testConnection);
  elements.form.addEventListener("submit", saveSettings);
  elements.detachWindow.addEventListener("click", openDetachedWindow);
  elements.openWebUi.addEventListener("click", async () => {
    const url = currentSettings?.webUiUrl || elements.webUiUrl.value.trim();
    if (url) await chrome.tabs.create({ url });
  });

  init().catch(showFatalError);

  async function openDetachedWindow() {
    try {
      await sendMessage({ type: "openDetachedWindow" });
      window.close();
    } catch (error) {
      showFatalError(error);
    }
  }

  async function init() {
    const response = await sendMessage({ type: "getSettings" });
    currentSettings = response.data;
    populateSettings(currentSettings);

    if (!currentSettings.baseUrl) {
      elements.connectionState.textContent = "Не настроено";
      elements.summary.replaceChildren();
      elements.list.replaceChildren(createState("Укажи адрес qBittorrent в настройках.", "empty-state"));
      showSettings();
      return;
    }

    if (!await hasHostPermissions(currentSettings)) {
      elements.connectionState.textContent = "Нужно разрешение";
      elements.summary.replaceChildren();
      elements.list.replaceChildren(createState("Открой настройки и нажми «Проверить» или «Сохранить», чтобы разрешить доступ к серверу.", "empty-state"));
      showSettings();
      setSettingsStatus("Для сохранённого адреса нужно заново разрешить доступ.");
      return;
    }

    await loadTorrents();
  }

  function showMain() {
    elements.mainView.classList.remove("hidden");
    elements.settingsView.classList.add("hidden");
  }

  function showSettings() {
    elements.mainView.classList.add("hidden");
    elements.settingsView.classList.remove("hidden");
    elements.settingsStatus.textContent = "";
    elements.settingsStatus.className = "settings-status";
  }

  function populateSettings(settings) {
    elements.baseUrl.value = settings.baseUrl || "";
    elements.webUiUrl.value = settings.webUiUrl || "";
    elements.apiToken.value = settings.apiToken || "";
    elements.username.value = settings.username || "";
    elements.password.value = settings.password || "";
    elements.autoTags.checked = settings.autoTags !== false;
  }

  function readSettingsForm() {
    return {
      baseUrl: elements.baseUrl.value.trim(),
      webUiUrl: elements.webUiUrl.value.trim(),
      apiToken: elements.apiToken.value.trim(),
      username: elements.username.value.trim(),
      password: elements.password.value,
      autoTags: elements.autoTags.checked
    };
  }

  async function saveSettings(event) {
    event.preventDefault();
    setSettingsBusy(true);
    setSettingsStatus("Сохранение…");

    try {
      const settings = readSettingsForm();
      await ensureHostPermissions(settings);
      const response = await sendMessage({
        type: "saveSettings",
        settings
      });
      currentSettings = response.data;
      populateSettings(currentSettings);
      setSettingsStatus("Настройки сохранены.", "success");
      await loadTorrents();
    } catch (error) {
      setSettingsStatus(error.message, "error");
    } finally {
      setSettingsBusy(false);
    }
  }

  async function testConnection() {
    setSettingsBusy(true);
    setSettingsStatus("Проверка подключения…");

    try {
      const settings = readSettingsForm();
      await ensureHostPermissions(settings);
      const response = await sendMessage({
        type: "testConnection",
        settings
      });
      setSettingsStatus(`Подключение работает. qBittorrent ${response.data.version}`, "success");
    } catch (error) {
      setSettingsStatus(error.message, "error");
    } finally {
      setSettingsBusy(false);
    }
  }

  function setSettingsBusy(isBusy) {
    elements.test.disabled = isBusy;
    elements.save.disabled = isBusy;
  }

  function setSettingsStatus(text, type = "") {
    elements.settingsStatus.textContent = text;
    elements.settingsStatus.className = `settings-status${type ? ` ${type}` : ""}`;
  }

  async function hasHostPermissions(settings) {
    const origins = collectHostPermissionPatterns([settings?.baseUrl]);
    if (!origins.length) return false;
    return chrome.permissions.contains({ origins });
  }

  async function ensureHostPermissions(settings) {
    const origins = collectHostPermissionPatterns([settings?.baseUrl]);
    if (!origins.length) {
      throw new Error("Укажи адрес API qBittorrent.");
    }

    if (await chrome.permissions.contains({ origins })) return;

    const granted = await chrome.permissions.request({ origins });
    if (!granted) {
      throw new Error("Chrome не разрешил доступ к указанному адресу qBittorrent.");
    }
  }

  async function loadTorrents() {
    elements.refresh.disabled = true;
    elements.list.replaceChildren(createState("Загрузка…", "loading-state"));
    elements.connectionState.textContent = "Подключение…";

    try {
      const response = await sendMessage({
        type: "listTorrents",
        filter: elements.filter.value
      });
      const torrents = Array.isArray(response.data) ? response.data : [];
      elements.connectionState.textContent = currentSettings?.baseUrl || "Подключено";
      renderSummary(torrents);
      renderTorrents(torrents);
    } catch (error) {
      elements.connectionState.textContent = "Нет подключения";
      elements.summary.replaceChildren();
      elements.list.replaceChildren(createState(error.message, "error-state"));
    } finally {
      elements.refresh.disabled = false;
    }
  }

  function renderSummary(torrents) {
    const downloading = torrents.filter(item => isDownloading(item.state)).length;
    const completed = torrents.filter(item => Number(item.progress) >= 1).length;
    const totalSpeed = torrents.reduce((sum, item) => sum + Number(item.dlspeed || 0), 0);

    elements.summary.replaceChildren(
      createSummaryCard(downloading, "Загружается"),
      createSummaryCard(completed, "Завершено"),
      createSummaryCard(formatSpeed(totalSpeed), "Скорость")
    );
  }

  function createSummaryCard(value, label) {
    const card = document.createElement("div");
    card.className = "summary-card";

    const valueNode = document.createElement("div");
    valueNode.className = "summary-value";
    valueNode.textContent = String(value);

    const labelNode = document.createElement("div");
    labelNode.className = "summary-label";
    labelNode.textContent = label;

    card.append(valueNode, labelNode);
    return card;
  }

  function renderTorrents(torrents) {
    elements.list.replaceChildren();

    if (!torrents.length) {
      elements.list.append(createState("В этой группе торрентов нет.", "empty-state"));
      return;
    }

    const fragment = document.createDocumentFragment();
    torrents
      .sort((a, b) => Number(b.dlspeed || 0) - Number(a.dlspeed || 0) || String(a.name).localeCompare(String(b.name)))
      .forEach(torrent => fragment.append(createTorrentCard(torrent)));

    elements.list.append(fragment);
  }

  function createTorrentCard(torrent) {
    const card = document.createElement("article");
    card.className = "torrent";

    const top = document.createElement("div");
    top.className = "torrent-top";

    const dot = document.createElement("span");
    dot.className = `status-dot ${statusClass(torrent.state)}`;
    dot.title = humanState(torrent.state);

    const titleWrap = document.createElement("div");
    titleWrap.className = "torrent-title-wrap";

    const name = document.createElement("div");
    name.className = "torrent-name";
    name.textContent = torrent.name || "Без имени";
    name.title = torrent.name || "";

    const meta = document.createElement("div");
    meta.className = "torrent-meta";
    meta.textContent = [
      humanState(torrent.state),
      torrent.category ? `Категория: ${torrent.category}` : "Без категории"
    ].join(" · ");

    titleWrap.append(name, meta);

    const action = document.createElement("button");
    action.className = "torrent-action";
    action.type = "button";
    const paused = isPaused(torrent.state);
    action.textContent = paused ? "▶" : "Ⅱ";
    action.title = paused ? "Продолжить" : "Остановить";
    action.addEventListener("click", async () => {
      action.disabled = true;
      try {
        await sendMessage({
          type: "torrentAction",
          action: paused ? "resume" : "pause",
          hashes: [torrent.hash]
        });
        await loadTorrents();
      } catch (error) {
        elements.list.prepend(createState(error.message, "error-state"));
      } finally {
        action.disabled = false;
      }
    });

    top.append(dot, titleWrap, action);

    const progressRow = document.createElement("div");
    progressRow.className = "progress-row";

    const progressBar = document.createElement("div");
    progressBar.className = "progress-bar";

    const progressFill = document.createElement("div");
    progressFill.className = "progress-fill";
    const progress = clamp(Number(torrent.progress || 0), 0, 1);
    progressFill.style.width = `${progress * 100}%`;
    progressBar.append(progressFill);

    const progressText = document.createElement("div");
    progressText.className = "progress-text";
    progressText.textContent = `${Math.round(progress * 100)}%`;

    progressRow.append(progressBar, progressText);

    const stats = document.createElement("div");
    stats.className = "stats-line";

    const speed = document.createElement("span");
    speed.textContent = `↓ ${formatSpeed(torrent.dlspeed)} · ↑ ${formatSpeed(torrent.upspeed)}`;

    const eta = document.createElement("span");
    eta.textContent = progress >= 1 ? formatBytes(torrent.size) : `ETA ${formatEta(torrent.eta)}`;

    stats.append(speed, eta);
    card.append(top, progressRow, stats);
    return card;
  }

  function createState(text, className) {
    const node = document.createElement("div");
    node.className = className;
    node.textContent = text;
    return node;
  }

  async function sendMessage(message) {
    const response = await chrome.runtime.sendMessage(message);
    if (!response?.ok) throw new Error(response?.error || "Расширение не получило ответ.");
    return response;
  }

  function showFatalError(error) {
    elements.connectionState.textContent = "Ошибка расширения";
    elements.list.replaceChildren(createState(error.message || String(error), "error-state"));
  }
});
