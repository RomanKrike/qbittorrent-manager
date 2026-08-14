import test from "node:test";
import assert from "node:assert/strict";

test("popup entrypoint: ES module graph loads successfully", async () => {
  const originalDocument = globalThis.document;

  globalThis.document = {
    addEventListener() {}
  };

  try {
    await assert.doesNotReject(() => import("../popup.js?smoke-test=popup"));
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test("background entrypoint: ES module graph loads successfully", async () => {
  const originalChrome = globalThis.chrome;
  const event = { addListener() {} };

  globalThis.chrome = {
    runtime: {
      onInstalled: event,
      onStartup: event,
      onMessage: event
    },
    alarms: {
      onAlarm: event
    },
    action: {
      async setBadgeText() {},
      async setBadgeBackgroundColor() {},
      async setTitle() {}
    },
    contextMenus: {
      onClicked: event
    },
    windows: {
      onRemoved: event
    }
  };

  try {
    await assert.doesNotReject(() => import("../background.js?smoke-test=background"));
  } finally {
    if (originalChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = originalChrome;
  }
});
