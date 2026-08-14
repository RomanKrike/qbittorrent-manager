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

test("detached window: creates one popup window and focuses the same window on reuse", async () => {
  const originalChrome = globalThis.chrome;
  const runtimeMessage = eventRecorder();
  const windowRemoved = eventRecorder();
  const noOpEvent = { addListener() {} };
  const sessionData = {};
  const createCalls = [];
  const updateCalls = [];
  const getCalls = [];

  globalThis.chrome = {
    runtime: {
      onInstalled: noOpEvent,
      onStartup: noOpEvent,
      onMessage: runtimeMessage,
      getURL(path) {
        return `chrome-extension://test-id/${path}`;
      }
    },
    alarms: {
      onAlarm: noOpEvent,
      async create() {}
    },
    action: {
      async setBadgeText() {},
      async setBadgeBackgroundColor() {},
      async setTitle() {}
    },
    contextMenus: {
      onClicked: noOpEvent
    },
    windows: {
      onRemoved: windowRemoved,
      async create(options) {
        createCalls.push(options);
        return { id: 77, type: options.type };
      },
      async get(windowId) {
        getCalls.push(windowId);
        return { id: windowId, type: "popup" };
      },
      async update(windowId, options) {
        updateCalls.push([windowId, options]);
        return { id: windowId, focused: options.focused };
      }
    },
    storage: {
      session: {
        async get(key) {
          return { [key]: sessionData[key] };
        },
        async set(values) {
          Object.assign(sessionData, values);
        },
        async remove(key) {
          delete sessionData[key];
        }
      }
    }
  };

  try {
    await import(`../background.js?detached-window-test=${Date.now()}`);
    const listener = runtimeMessage.getListener();
    assert.equal(typeof listener, "function");

    const first = await sendRuntimeMessage(listener, { type: "openDetachedWindow" });
    assert.equal(first.ok, true);
    assert.equal(first.data.windowId, 77);
    assert.equal(first.data.reused, false);
    assert.equal(createCalls.length, 1);
    assert.deepEqual(createCalls[0], {
      url: "chrome-extension://test-id/popup.html?mode=window",
      type: "popup",
      width: 1120,
      height: 760,
      focused: true
    });
    assert.equal(sessionData.detachedWindowId, 77);

    const second = await sendRuntimeMessage(listener, { type: "openDetachedWindow" });
    assert.equal(second.ok, true);
    assert.equal(second.data.windowId, 77);
    assert.equal(second.data.reused, true);
    assert.equal(createCalls.length, 1);
    assert.deepEqual(getCalls, [77]);
    assert.deepEqual(updateCalls, [[77, { focused: true }]]);

    const removedListener = windowRemoved.getListener();
    assert.equal(typeof removedListener, "function");
    await removedListener(77);
    assert.equal(sessionData.detachedWindowId, undefined);
  } finally {
    if (originalChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = originalChrome;
  }
});
