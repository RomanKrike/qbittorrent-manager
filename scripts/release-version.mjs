export function parseSemver(value) {
  const match = String(value ?? "").trim().match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3])
  };
}

export function formatSemver(version) {
  return `${version.major}.${version.minor}.${version.patch}`;
}

export function compareSemver(a, b) {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  return a.patch - b.patch;
}

export function highestKnownVersion(currentVersion, tags = []) {
  const current = parseSemver(currentVersion);
  if (!current) throw new Error(`Некорректная текущая версия: ${currentVersion}`);

  return tags.reduce((highest, tag) => {
    const parsed = parseSemver(tag);
    if (!parsed) return highest;
    return compareSemver(parsed, highest) > 0 ? parsed : highest;
  }, current);
}

export function nextReleaseVersion(currentVersion, mode, tags = []) {
  const explicit = parseSemver(mode);
  if (explicit && /^\d+\.\d+\.\d+$/.test(String(mode))) {
    const version = formatSemver(explicit);
    const occupied = tags.some((tag) => {
      const parsedTag = parseSemver(tag);
      return parsedTag ? formatSemver(parsedTag) === version : false;
    });
    if (occupied) throw new Error(`Git tag v${version} уже существует.`);
    return version;
  }

  const base = highestKnownVersion(currentVersion, tags);
  let next;

  if (mode === "patch") {
    next = { ...base, patch: base.patch + 1 };
  } else if (mode === "minor") {
    next = { major: base.major, minor: base.minor + 1, patch: 0 };
  } else if (mode === "major") {
    next = { major: base.major + 1, minor: 0, patch: 0 };
  } else {
    throw new Error(`Неизвестный тип версии: ${mode}`);
  }

  return formatSemver(next);
}
