import test from "node:test";
import assert from "node:assert/strict";

import {
  highestKnownVersion,
  nextReleaseVersion,
  parseSemver
} from "../scripts/release-version.mjs";

test("parseSemver: принимает обычную версию и Git tag", () => {
  assert.deepEqual(parseSemver("3.1.2"), { major: 3, minor: 1, patch: 2 });
  assert.deepEqual(parseSemver("v3.1.2"), { major: 3, minor: 1, patch: 2 });
  assert.equal(parseSemver("release-3.1.2"), null);
});

test("highestKnownVersion: учитывает версии из Git tags", () => {
  assert.deepEqual(
    highestKnownVersion("3.1.0", ["v3.0.9", "v3.1.1", "not-a-version"]),
    { major: 3, minor: 1, patch: 1 }
  );
});

test("nextReleaseVersion: пропускает уже существующий patch tag", () => {
  assert.equal(
    nextReleaseVersion("3.1.0", "patch", ["v3.1.1"]),
    "3.1.2"
  );
});

test("nextReleaseVersion: использует manifest если он новее тегов", () => {
  assert.equal(
    nextReleaseVersion("3.2.4", "patch", ["v3.2.2", "v3.2.3"]),
    "3.2.5"
  );
});

test("nextReleaseVersion: explicit версия отклоняется при существующем теге", () => {
  assert.throws(
    () => nextReleaseVersion("3.1.0", "3.1.1", ["v3.1.1"]),
    /уже существует/
  );
});
