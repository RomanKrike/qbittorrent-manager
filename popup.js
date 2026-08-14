import { collectHostPermissionPatterns } from "./lib/core.js";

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
  statusClass,
  summarizeTorrents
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
    openSettingsSidebar: document.getElementById("open-settings-sidebar"),
    detachWindow: document.getElementById("detach-window"),
    openWebUi: document.getElementById("open-webui"),
    back: document.getElementById("back-button"),
    search: document.getElementById("search"),
    clearFilters: document.getElementById("clear-filters"),
    contentSubtitle: document.getElementById("content-subtitle"),
    details: document.getElementById("torrent-details"),
    form: document.getElementById("settings-form"),
    baseUrl: document.getElementById("base-url"),
    webUiUrl: document.getElementById("web-ui-url"),
    apiToken: document.getElementById("api-token"),
    username: document.getElementById("username"),
    password: document.getElementById("password"),
    autoTags: document.getElementById("auto-tags"),
    showActionBadge: document.getElementById("show-action-badge"),
    notifyStarted: document.getElementById("notify-started"),
    notifyCompleted: document.getElementById("notify-completed"),
    notifyErrored: document.getElementById("notify-errored"),
    test: document.getElementById("test"),
    save: document.getElementById("save"),
    settingsStatus: document.getElementById("settings-status")
  };

  let currentSettings = null;
  let allTorrents = [];
  let activeFilter = "all";
  let activeCategory = "all";
  let selectedHash = "";

  const isDetachedWindow = new URLSearchParams(window.location.search).get("mode") === "window";
  document.body.classList.toggle("detached-window", isDetachedWindow);
  elements.detachWindow.classList.toggle("hidden", isDetachedWindow);

  elements.openSettings.addEventListener("click", showSettings);
  elements.openSettingsSidebar.addEventListener("click", showSettings);
  elements.back.addEventListener("click", showMain);
  elements.refresh.addEventListener("click", loadTorrents);
  elements.test.addEventListener("click", testConnection);
  elements.form.addEventListener("submit", saveSettings);
  elements.detachWindow.addEventListener("click", openDetachedWindow);
  elements.openWebUi.addEventListener("click", openWebUi);
  elements.search.addEventListener("input", applyView);
  elements.clearFilters.addEventListener("click", resetFilters);

  document.querySelectorAll("[data-filter]").forEach(button => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.filter || "all";
      if (button.closest(".sidebar")) activeCategory = "all";
      applyView();
    });
  });

  document.querySelectorAll("[data-category]").forEach(button => {
    button.addEventListener("click", () => {
      activeCategory = button.dataset.category || "all";
      activeFilter = "all";
      applyView();
    });
  });

  document.querySelectorAll("[data-reset-filters]").forEach(button => {
    button.addEventListener("click", resetFilters);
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

  async function openWebUi() {
    const url = currentSettings?.webUiUrl || elements.webUiUrl.value.trim();
    if (url) await chrome.tabs.create({ url });
  }

  async function init() {
    const response = await sendMessage({ type: "getSettings" });
    currentSettings = response.data;
    populateSettings(currentSettings);

    if (!currentSettings.baseUrl) {
      setConnectionState("Не настроено", "offline");
      elements.summary.replaceChildren();
      elements.list.replaceChildren(createState("Укажи адрес qBittorrent в настройках.", "empty-state"));
      renderDetails(null);
      showSettings();
      return;
    }

    if (!await hasHostPermissions(currentSettings)) {
      setConnectionState("Нужно разрешение", "offline");
      elements.summary.replaceChildren();
      elements.list.replaceChildren(createState("Разреши доступ к серверу в настройках расширения.", "empty-state"));
      renderDetails(null);
      showSettings();
      setSettingsStatus("Для сохранённого адреса нужно заново разрешить доступ.");
      return;
    }

    await loadTorrents();
  }

  function showMain() {
    elements.mainView.classList.remove("hidden");
    elements.settingsView.classList.add("hidden");
    applyView();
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
    elements.showActionBadge.checked = settings.showActionBadge !== false;
    elements.notifyStarted.checked = settings.notifyStarted !== false;
    elements.notifyCompleted.checked = settings.notifyCompleted !== false;
    elements.notifyErrored.checked = settings.notifyErrored !== false;
  }

  function readSettingsForm() {
    return {
      baseUrl: elements.baseUrl.value.trim(),
      webUiUrl: elements.webUiUrl.value.trim(),
      apiToken: elements.apiToken.value.trim(),
      username: elements.username.value.trim(),
      password: elements.password.value,
      autoTags: elements.autoTags.checked,
      showActionBadge: elements.showActionBadge.checked,
      notifyStarted: elements.notifyStarted.checked,
      notifyCompleted: elements.notifyCompleted.checked,
      notifyErrored: elements.notifyErrored.checked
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
      showMain();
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
      setSettingsStatus(`Подключение работает. qBittorrent ${response.data.version} · Web API ${response.data.webapiVersion}`, "success");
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
    if (!origins.length) throw new Error("Укажи адрес API qBittorrent.");
    if (await chrome.permissions.contains({ origins })) return;

    const granted = await chrome.permissions.request({ origins });
    if (!granted) throw new Error("Chrome не разрешил доступ к указанному адресу qBittorrent.");
  }

  async function loadTorrents() {
    elements.refresh.disabled = true;
    elements.refresh.classList.add("spinning");
    elements.list.replaceChildren(createState("Загрузка…", "loading-state"));
    setConnectionState("Подключение…", "connecting");

    try {
      const response = await sendMessage({ type: "listTorrents", filter: "all" });
      allTorrents = Array.isArray(response.data) ? response.data : [];
      setConnectionState("Подключено", "connected");
      renderSummary();
      renderCounts();
      applyView();
    } catch (error) {
      allTorrents = [];
      setConnectionState("Нет подключения", "offline");
      elements.summary.replaceChildren();
      elements.list.replaceChildren(createState(error.message, "error-state"));
      renderDetails(null);
      renderCounts();
    } finally {
      elements.refresh.disabled = false;
      elements.refresh.classList.remove("spinning");
    }
  }

  function setConnectionState(text, state) {
    elements.connectionState.textContent = text;
    elements.connectionState.className = `connection-state ${state}`;
  }

  function renderSummary() {
    const summary = summarizeTorrents(allTorrents);
    elements.summary.replaceChildren(
      createSummaryCard("download", formatSpeed(summary.downloadSpeed), "Скачивание"),
      createSummaryCard("upload", formatSpeed(summary.uploadSpeed), "Раздача"),
      createSummaryCard("list", summary.total, "Торренты")
    );
  }

  function createSummaryCard(iconName, value, label) {
    const card = document.createElement("div");
    card.className = `summary-card summary-${iconName}`;

    const top = document.createElement("div");
    top.className = "summary-card-label";
    top.append(createIcon(iconName), document.createTextNode(label));

    const valueNode = document.createElement("div");
    valueNode.className = "summary-value";
    valueNode.textContent = String(value);

    card.append(top, valueNode);
    return card;
  }

  function renderCounts() {
    const summary = summarizeTorrents(allTorrents);

    document.querySelectorAll("[data-filter]").forEach(button => {
      const count = button.querySelector(".filter-count");
      if (count) count.textContent = String(summary.filters[button.dataset.filter] ?? 0);
    });

    document.querySelectorAll("[data-category]").forEach(button => {
      const count = button.querySelector(".category-count");
      if (count) count.textContent = String(summary.categories[button.dataset.category] ?? 0);
    });
  }

  function resetFilters() {
    activeFilter = "all";
    activeCategory = "all";
    elements.search.value = "";
    applyView();
  }

  function applyView() {
    if (!elements.mainView || elements.mainView.classList.contains("hidden")) return;

    const filtered = filterTorrents(allTorrents, {
      filter: activeFilter,
      category: activeCategory,
      search: elements.search.value
    }).sort(sortTorrents);

    updateFilterControls();
    updateContentSubtitle(filtered.length);
    renderTorrents(filtered);
  }

  function sortTorrents(a, b) {
    const errorDelta = Number(isErrored(b.state)) - Number(isErrored(a.state));
    if (errorDelta) return errorDelta;

    const downloadDelta = Number(b.dlspeed || 0) - Number(a.dlspeed || 0);
    if (downloadDelta) return downloadDelta;

    const uploadDelta = Number(b.upspeed || 0) - Number(a.upspeed || 0);
    if (uploadDelta) return uploadDelta;

    return String(a.name || "").localeCompare(String(b.name || ""), "ru");
  }

  function updateFilterControls() {
    document.querySelectorAll("[data-filter]").forEach(button => {
      const inSidebar = Boolean(button.closest(".sidebar"));
      const active = button.dataset.filter === activeFilter && (!inSidebar || activeCategory === "all");
      button.classList.toggle("active", active);
    });

    document.querySelectorAll("[data-category]").forEach(button => {
      button.classList.toggle("active", button.dataset.category === activeCategory);
    });

    elements.clearFilters.classList.toggle(
      "active",
      activeFilter !== "all" || activeCategory !== "all" || Boolean(elements.search.value.trim())
    );
  }

  function updateContentSubtitle(visibleCount) {
    const pieces = [];
    if (activeCategory !== "all") pieces.push(categoryLabel(activeCategory));
    if (activeFilter !== "all") pieces.push(filterLabel(activeFilter));
    if (!pieces.length) pieces.push("Все загрузки");
    elements.contentSubtitle.textContent = `${pieces.join(" · ")} · ${visibleCount}`;
  }

  function filterLabel(filter) {
    return {
      downloading: "Загрузка",
      seeding: "Раздача",
      paused: "Остановлены",
      errors: "Ошибки"
    }[filter] || "Все";
  }

  function renderTorrents(torrents) {
    elements.list.replaceChildren();

    if (!torrents.length) {
      elements.list.append(createState("Ничего не найдено.", "empty-state"));
      if (isDetachedWindow) renderDetails(null);
      return;
    }

    if (isDetachedWindow && !torrents.some(item => item.hash === selectedHash)) {
      selectedHash = torrents[0]?.hash || "";
    }

    const fragment = document.createDocumentFragment();
    torrents.forEach(torrent => fragment.append(createTorrentCard(torrent)));
    elements.list.append(fragment);

    if (isDetachedWindow) {
      renderDetails(torrents.find(item => item.hash === selectedHash) || torrents[0]);
    }
  }

  function createTorrentCard(torrent) {
    const card = document.createElement("article");
    const tone = statusClass(torrent.state);
    card.className = `torrent-card tone-${tone}${isDetachedWindow && torrent.hash === selectedHash ? " selected" : ""}`;
    card.dataset.hash = torrent.hash || "";

    const categoryIcon = document.createElement("div");
    const category = categoryKey(torrent.category);
    categoryIcon.className = `category-icon category-${category}`;
    categoryIcon.append(createIcon(category === "movie" ? "movie" : category === "tv" ? "tv" : "file"));

    const body = document.createElement("div");
    body.className = "torrent-card-body";

    const header = document.createElement("div");
    header.className = "torrent-card-header";

    const titleBlock = document.createElement("div");
    titleBlock.className = "torrent-title-block";

    const name = document.createElement("div");
    name.className = "torrent-name";
    name.textContent = torrent.name || "Без имени";
    name.title = torrent.name || "";

    const categoryText = document.createElement("div");
    categoryText.className = "torrent-category";
    categoryText.textContent = categoryLabel(torrent.category);

    titleBlock.append(name, categoryText);

    const controls = document.createElement("div");
    controls.className = "torrent-card-controls";

    const chip = document.createElement("span");
    chip.className = `status-chip ${tone}`;
    chip.textContent = shortState(torrent);

    const action = document.createElement("button");
    const paused = isPaused(torrent.state);
    action.className = "torrent-action";
    action.type = "button";
    action.title = paused ? "Продолжить" : "Остановить";
    action.setAttribute("aria-label", action.title);
    action.append(createIcon(paused ? "play" : "pause"));
    action.addEventListener("click", async event => {
      event.stopPropagation();
      await performTorrentAction(torrent, action);
    });

    controls.append(chip, action);
    header.append(titleBlock, controls);

    const progress = clamp(Number(torrent.progress || 0), 0, 1);
    const progressRow = document.createElement("div");
    progressRow.className = "progress-row";

    const progressBar = document.createElement("div");
    progressBar.className = "progress-bar";

    const progressFill = document.createElement("div");
    progressFill.className = `progress-fill ${tone}`;
    progressFill.style.width = `${progress * 100}%`;
    progressBar.append(progressFill);

    const progressText = document.createElement("div");
    progressText.className = "progress-text";
    progressText.textContent = `${Math.round(progress * 100)}%`;
    progressRow.append(progressBar, progressText);

    const stats = document.createElement("div");
    stats.className = "torrent-stats";

    const primaryStat = document.createElement("span");
    primaryStat.className = "torrent-stat primary-stat";
    primaryStat.append(createIcon(statIcon(torrent)), document.createTextNode(statPrimary(torrent)));

    const secondaryStat = document.createElement("span");
    secondaryStat.className = "torrent-stat";
    secondaryStat.textContent = statSecondary(torrent);

    const sizeStat = document.createElement("span");
    sizeStat.className = "torrent-stat size-stat";
    sizeStat.textContent = progressSizeText(torrent, progress);

    stats.append(primaryStat, secondaryStat, sizeStat);
    body.append(header, progressRow, stats);
    card.append(categoryIcon, body);

    if (isDetachedWindow) {
      card.tabIndex = 0;
      card.addEventListener("click", () => selectTorrent(torrent.hash));
      card.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectTorrent(torrent.hash);
        }
      });
    }

    return card;
  }

  function shortState(torrent) {
    if (isErrored(torrent.state)) return torrent.state === "missingFiles" ? "Нет файлов" : "Ошибка";
    if (isPaused(torrent.state)) return "Остановлен";
    if (isDownloading(torrent.state)) return "Загрузка";
    if (isSeeding(torrent.state)) return "Раздача";
    return humanState(torrent.state);
  }

  function statIcon(torrent) {
    if (isPaused(torrent.state)) return "pause";
    if (isSeeding(torrent.state) || Number(torrent.upspeed || 0) > Number(torrent.dlspeed || 0)) return "upload";
    return "download";
  }

  function statPrimary(torrent) {
    if (isPaused(torrent.state)) return "Остановлен";
    if (isSeeding(torrent.state) || Number(torrent.upspeed || 0) > Number(torrent.dlspeed || 0)) {
      return formatSpeed(torrent.upspeed);
    }
    return formatSpeed(torrent.dlspeed);
  }

  function statSecondary(torrent) {
    const progress = clamp(Number(torrent.progress || 0), 0, 1);
    if (isSeeding(torrent.state) || progress >= 1) return `Ratio ${formatRatio(torrent.ratio)}`;
    if (isPaused(torrent.state)) return humanState(torrent.state);
    return `ETA ${formatEta(torrent.eta)}`;
  }

  function progressSizeText(torrent, progress) {
    const total = Number(torrent.size || torrent.total_size || 0);
    const completed = Number(torrent.completed || torrent.downloaded || (total * progress));
    return `${formatBytes(completed)} / ${formatBytes(total)}`;
  }

  function selectTorrent(hash) {
    selectedHash = hash || "";
    elements.list.querySelectorAll(".torrent-card").forEach(card => {
      card.classList.toggle("selected", card.dataset.hash === selectedHash);
    });
    renderDetails(allTorrents.find(item => item.hash === selectedHash) || null);
  }

  function renderDetails(torrent) {
    elements.details.replaceChildren();

    if (!torrent) {
      const empty = createState("Выбери торрент, чтобы увидеть подробности.", "details-empty");
      elements.details.append(empty);
      return;
    }

    const tone = statusClass(torrent.state);
    const progress = clamp(Number(torrent.progress || 0), 0, 1);

    const header = document.createElement("div");
    header.className = "details-header";

    const title = document.createElement("h2");
    title.textContent = torrent.name || "Без имени";

    const close = document.createElement("button");
    close.className = "details-close";
    close.type = "button";
    close.title = "Снять выбор";
    close.setAttribute("aria-label", close.title);
    close.append(createIcon("close"));
    close.addEventListener("click", () => {
      selectedHash = "";
      elements.list.querySelectorAll(".torrent-card").forEach(card => card.classList.remove("selected"));
      renderDetails(null);
    });

    header.append(title, close);

    const chip = document.createElement("span");
    chip.className = `status-chip details-status ${tone}`;
    chip.textContent = shortState(torrent);

    const percent = document.createElement("div");
    percent.className = "details-percent";
    percent.textContent = `${Math.round(progress * 100)}%`;

    const progressBar = document.createElement("div");
    progressBar.className = "details-progress progress-bar";
    const progressFill = document.createElement("div");
    progressFill.className = `progress-fill ${tone}`;
    progressFill.style.width = `${progress * 100}%`;
    progressBar.append(progressFill);

    const size = document.createElement("div");
    size.className = "details-size";
    size.textContent = progressSizeText(torrent, progress);

    const info = document.createElement("div");
    info.className = "details-info";
    info.append(
      createDetailRow("size", "Размер", formatBytes(torrent.size || torrent.total_size)),
      createDetailRow("download", "Скачивание", formatSpeed(torrent.dlspeed)),
      createDetailRow("upload", "Раздача", formatSpeed(torrent.upspeed)),
      createDetailRow("clock", "ETA", progress >= 1 ? "Завершено" : formatEta(torrent.eta)),
      createDetailRow("ratio", "Ratio", formatRatio(torrent.ratio)),
      createDetailRow("folder", "Категория", categoryLabel(torrent.category)),
      createDetailRow("tag", "Теги", torrent.tags || "—", true)
    );

    const actions = document.createElement("div");
    actions.className = "details-actions";

    const pause = document.createElement("button");
    const paused = isPaused(torrent.state);
    pause.className = "primary-button details-primary";
    pause.type = "button";
    pause.append(createIcon(paused ? "play" : "pause"), document.createTextNode(paused ? "Продолжить" : "Остановить"));
    pause.addEventListener("click", () => performTorrentAction(torrent, pause));

    const web = document.createElement("button");
    web.className = "secondary-button details-secondary";
    web.type = "button";
    web.append(createIcon("web"), document.createTextNode("Web UI"));
    web.addEventListener("click", openWebUi);

    actions.append(pause, web);
    elements.details.append(header, chip, percent, progressBar, size, info, actions);
  }

  function createDetailRow(iconName, label, value, asTag = false) {
    const row = document.createElement("div");
    row.className = "detail-row";

    const labelNode = document.createElement("div");
    labelNode.className = "detail-label";
    labelNode.append(createIcon(iconName), document.createTextNode(label));

    const valueNode = document.createElement("div");
    valueNode.className = asTag && value !== "—" ? "detail-value tag-value" : "detail-value";
    valueNode.textContent = String(value ?? "—");

    row.append(labelNode, valueNode);
    return row;
  }

  async function performTorrentAction(torrent, button) {
    button.disabled = true;
    try {
      await sendMessage({
        type: "torrentAction",
        action: isPaused(torrent.state) ? "resume" : "pause",
        hashes: [torrent.hash]
      });
      await loadTorrents();
    } catch (error) {
      elements.list.prepend(createState(error.message, "error-state inline-error"));
    } finally {
      button.disabled = false;
    }
  }

  function createIcon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.classList.add("ui-icon");
    svg.setAttribute("aria-hidden", "true");

    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", `#icon-${name}`);
    svg.append(use);
    return svg;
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
    setConnectionState("Ошибка расширения", "offline");
    elements.list.replaceChildren(createState(error.message || String(error), "error-state"));
    renderDetails(null);
  }
});
