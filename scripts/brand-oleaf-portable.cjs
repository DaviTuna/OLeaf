const { spawnSync } = require("node:child_process");
const fs = require("node:fs"),
  path = require("node:path");
const exe = path.resolve(process.argv[2] || ""),
  version = process.argv[3] || "0.3.0";
if (
  path.basename(exe) !== "OLeaf.exe" ||
  !fs.existsSync(exe) ||
  !/^\d+\.\d+\.\d+$/.test(version)
)
  throw Error("Invalid OLeaf package target");
const desktopRequire = require("node:module").createRequire(
  path.resolve(__dirname, "../apps/desktop/package.json"),
);
const lib = require.resolve("app-builder-lib", {
  paths: [path.dirname(desktopRequire.resolve("electron-builder"))],
});
const util = require.resolve("builder-util", { paths: [path.dirname(lib)] });
const tool = path.join(
  require.resolve("app-builder-bin/package.json", {
    paths: [path.dirname(util)],
  }),
  "../win/x64/app-builder.exe",
);
const args = [
  exe,
  "--set-icon",
  path.resolve(__dirname, "../apps/desktop/build/icon.ico"),
  "--set-version-string",
  "ProductName",
  "OLeaf",
  "--set-version-string",
  "FileDescription",
  "OLeaf — Sua tela. Sua companhia.",
  "--set-version-string",
  "CompanyName",
  "TTKPRODUCTIONS",
  "--set-version-string",
  "OriginalFilename",
  "OLeaf.exe",
  "--set-file-version",
  version + ".0",
  "--set-product-version",
  version + ".0",
];
const seven = require(
  require.resolve("7zip-bin", {
    paths: [path.dirname(util), path.dirname(lib)],
  }),
).path7za;
const env = { ...process.env },
  pathKey = Object.keys(env).find((k) => k.toLowerCase() === "path") || "Path";
env[pathKey] = path.dirname(seven) + ";" + (env[pathKey] || "");
// Only Windows resource editing is required. The vendor archive also contains
// macOS symlinks that cannot be extracted by a normal Windows account.
const cache = path.join(
  process.env.LOCALAPPDATA || "",
  "electron-builder/Cache/winCodeSign",
);
const cached = fs.existsSync(cache)
  ? fs
      .readdirSync(cache)
      .map((dir) => path.join(cache, dir, "rcedit-x64.exe"))
      .find((file) => fs.existsSync(file))
  : null;
const result = spawnSync(
  cached || tool,
  cached ? args : ["rcedit", "--args", JSON.stringify(args)],
  { stdio: "inherit", windowsHide: true, env },
);
if (result.error) throw result.error;
process.exit(result.status ?? 1);
