import { readFile } from "node:fs/promises";

const manifests = [
  "package.json",
  "apps/desktop/package.json",
  "apps/web/package.json",
  "packages/protocol/package.json",
  "packages/rtc/package.json",
  "packages/shared/package.json",
  "packages/types/package.json",
];
const versions = await Promise.all(manifests.map(async (path) => {
  const manifest = JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
  return [path, manifest.version];
}));
for (const path of ["desktop-backend/Cargo.toml", "native/audio-router/Cargo.toml"]) {
  const cargo = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
  versions.push([path, cargo.match(/^version\s*=\s*"([^"]+)"/m)?.[1]]);
}
const releaseRef = process.env.GITHUB_REF_TYPE === "tag" ? process.env.GITHUB_REF_NAME : undefined;
const requested = process.argv[2] === "--current" ? versions[0][1] : process.argv[2];
const tag = (releaseRef ?? requested ?? "").replace(/^v/, "");
const mismatches = versions.filter(([, version]) => !tag || version !== tag);
if (mismatches.length) {
  console.error(`A tag (${tag || "ausente"}) precisa corresponder a todos os componentes ativos:`);
  mismatches.forEach(([path, version]) => console.error(`- ${path}: ${version ?? "versão ausente"}`));
  process.exit(1);
}
console.log(`Versão de release validada em ${versions.length} componentes: ${tag}.`);
