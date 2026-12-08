#!/usr/bin/env bash
# Cut a new version of Snake-mat.
#
#   bun run release 0.2 "Better pineapple placement"
#   bun run release v0.2.1            (a note is optional)
#
# What it does:
#   1. writes the version into package.json and src/version.ts
#   2. prepends an entry to VERSIONS.md
#   3. type-checks and builds
#   4. commits everything and tags the commit v<version>
#
# Every release therefore stays reachable later with `git checkout v0.1.0`
# or `git switch -c restore-0.1 v0.1.0` (see VERSIONS.md).

set -euo pipefail
cd "$(dirname "$0")/.."

RAW_VERSION="${1:-}"
NOTE="${2:-}"

if [ -z "$RAW_VERSION" ]; then
  echo "Brug: bun run release <version> [\"note\"]   fx: bun run release 0.2 \"Ny bane\"" >&2
  exit 1
fi

VERSION="${RAW_VERSION#v}"
if ! printf '%s' "$VERSION" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'; then
  # Allow "0.2" as shorthand for 0.2.0.
  if printf '%s' "$VERSION" | grep -Eq '^[0-9]+\.[0-9]+$'; then
    VERSION="$VERSION.0"
  else
    echo "Ugyldig version: $RAW_VERSION (brug fx 0.2 eller 0.2.1)" >&2
    exit 1
  fi
fi

TAG="v$VERSION"

# Git needs a commit identity. On a fresh clone there may be none, so fall back
# to a repository-local one instead of failing halfway through a release.
if ! git config user.email >/dev/null 2>&1; then
  git config user.email "dev@snake-mat.local"
  git config user.name "Snake-mat"
fi

if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null; then
  echo "Tag $TAG findes allerede. Vælg en højere version." >&2
  exit 1
fi

echo "→ Version $VERSION"

# 1. package.json
VERSION="$VERSION" bun -e '
const fs = require("fs");
const file = "package.json";
const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
pkg.version = process.env.VERSION;
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
'

# 2. src/version.ts
VERSION="$VERSION" bun -e '
const fs = require("fs");
const file = "src/version.ts";
const src = fs.readFileSync(file, "utf8");
const next = src.replace(/^export const VERSION = ".*";$/m, `export const VERSION = "${process.env.VERSION}";`);
if (next === src && !src.includes(`"${process.env.VERSION}"`)) {
  throw new Error("Kunne ikke opdatere src/version.ts");
}
fs.writeFileSync(file, next);
'

# 3. VERSIONS.md entry
DATE="$(date +%Y-%m-%d)"
NOTE="${NOTE:-Ingen note}"
VERSION="$VERSION" DATE="$DATE" NOTE="$NOTE" bun -e '
const fs = require("fs");
const file = "VERSIONS.md";
const marker = "<!-- nye versioner indsættes her -->";
const src = fs.readFileSync(file, "utf8");
const row = `| v${process.env.VERSION} | ${process.env.DATE} | ${process.env.NOTE} |`;
if (!src.includes(marker)) throw new Error("Mangler markør i VERSIONS.md");
fs.writeFileSync(file, src.replace(marker, `${marker}\n${row}`));
'

# 4. build
bun run build

# 5. commit + tag
git add -A
git commit -m "Release $TAG: $NOTE"
git tag -a "$TAG" -m "$TAG — $NOTE"

# 6. push to the backup remote so the version survives this computer.
#    A failed push must not lose the local release, so warn instead of aborting.
if git remote get-url origin >/dev/null 2>&1; then
  if git push origin main --tags; then
    echo "✔ Sendt til origin ($(git remote get-url origin))"
  else
    echo "! Kunne ikke sende til origin. Versionen er gemt lokalt — kør 'git push origin main --tags' senere." >&2
  fi
else
  echo "! Ingen remote 'origin' — versionen er kun gemt lokalt." >&2
fi

echo
echo "✔ $TAG gemt."
echo "  Se versioner:   git tag -l"
echo "  Gå tilbage:     git switch -c restore-$VERSION $TAG"
echo "  Byg igen:       bun install && bun run build"
echo "  Remote:         $(git remote get-url origin 2>/dev/null || echo 'ingen')"
