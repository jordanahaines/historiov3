// MapLibre's web worker can't be located once the bundler chunks the library,
// so serve it as a static file and point MapLibre at it (see LibraryMap.tsx).
// Runs before dev and build; the copy is gitignored.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const dist = path.dirname(require.resolve("maplibre-gl/package.json"));
mkdirSync("public/vendor", { recursive: true });
copyFileSync(
  path.join(dist, "dist/maplibre-gl-worker.mjs"),
  "public/vendor/maplibre-gl-worker.mjs",
);
