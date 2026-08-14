import test from "node:test";
import assert from "node:assert/strict";

function eventRecorder() {
  let listener = null;
  return {
    addListener(callback) {
      listener = callback;
    },
    getListener() {
      return listener;
    }
  };
}

function sendRuntimeMessage(listener, message) {
  return new Promise((resolve, reject) => {
    try {
      const keepAlive = listener(message, {}, resolve);
      assert.equal(keepAlive, true);
    } catch (error) {
      reject(error);
    }
  });
}

test("qBittorrent 5.1.4: probes Web API version and uses stop/start endpoints", async () => {
  const originalChrome = globalThis.chrome;
  const originalFetch = globalThis.fetch;
  const runtimeMessage = eventRecorder();
  const noOpEvent = { addListener() {} };
  const requests = [];
  const sessionData = {};
  const storedSettings = {
    baseUrl: "https://qbt.example.com",
    webUiUrl: "https://qb.example.com",
    apiToken: "token",
    username: "user",
    password: "pass",
    autoTags: true,
    showActionBadge: true,
    notifyStarted: true,
    notifyCompleted: true,
    notifyErrored: true
  };

  globalThis.chrome = {
    runtime: {
      onInstalled: noOpEvent,
      onStartup: noOpEvent,
      onMessage: runtimeMessage
    },
    alarms: {
      onAlarm: noOpEvent,
      async create() {}
    },
    action: {
      async setBadgeText() {},
      async setIcon() {},
      async setTitle() {}
    },
    contextMenus: {
      onClicked: noOpEvent
    },
    windows: {
      onRemoved: noOpEvent
    },
    storage: {
      local: {
        async get() {
          return { ...storedSettings };
        },
        async set(values) {
          Object.assign(storedSettings, values);
        }
      },
      sync: {
        async get() {
          return {};
        }
      },
      session: {
        async get(keys) {
          const list = Array.isArray(keys) ? keys : [keys];
          return Object.fromEntries(list.map(key => [key, sessionData[key]]));
        },
        async set(values) {
          Object.assign(sessionData, values);
        },
        async remove(keys) {
          for (const key of Array.isArray(keys) ? keys : [keys]) delete sessionData[key];
        }
      }
    },
    notifications: {
      async create() {}
    }
  };

  globalThis.fetch = async (url, options = {}) => {
    const parsed = new URL(String(url));
    requests.push({ path: parsed.pathname, method: options.method || "GET" });

    if (parsed.pathname === "/api/v2/auth/login") return new Response("Ok.", { status: 200 });
    if (parsed.pathname === "/api/v2/app/version") return new Response("v5.1.4", { status: 200 });
    if (parsed.pathname === "/api/v2/app/webapiVersion") return new Response("2.11.3", { status: 200 });
    if (parsed.pathname === "/api/v2/torrents/stop") return new Response("", { status: 200 });
    if (parsed.pathname === "/api/v2/torrents/start") return new Response("", { status: 200 });
    if (parsed.pathname === "/api/v2/torrents/info") {
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("not found", { status: 404 });
  };

  try {
    await import(`../background.js?qb514-test=${Date.now()}`);
    const listener = runtimeMessage.getListener();
    assert.equal(typeof listener, "function");

    const connection = await sendRuntimeMessage(listener, {
      type: "testConnection",
      settings: storedSettings
    });
    assert.equal(connection.ok, true);
    assert.deepEqual(connection.data, {
      version: "v5.1.4",
      webapiVersion: "2.11.3",
      apiGeneration: "5.x"
    });

    const pause = await sendRuntimeMessage(listener, {
      type: "torrentAction",
      action: "pause",
      hashes: ["abc"]
    });
    assert.equal(pause.ok, true);

    const resume = await sendRuntimeMessage(listener, {
      type: "torrentAction",
      action: "resume",
      hashes: ["abc"]
    });
    assert.equal(resume.ok, true);

    assert.ok(requests.some(request => request.path === "/api/v2/app/webapiVersion"));
    assert.ok(requests.some(request => request.path === "/api/v2/torrents/stop" && request.method === "POST"));
    assert.ok(requests.some(request => request.path === "/api/v2/torrents/start" && request.method === "POST"));
    assert.equal(requests.some(request => request.path === "/api/v2/torrents/pause"), false);
    assert.equal(requests.some(request => request.path === "/api/v2/torrents/resume"), false);
  } finally {
    if (originalChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = originalChrome;
    globalThis.fetch = originalFetch;
  }
});
