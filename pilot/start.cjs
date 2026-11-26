"use strict";

const { readFileSync } = require("node:fs");
const { dirname, join, resolve } = require("node:path");
const { createPilotServer } = require("./server.cjs");

function readOptions() {
  const configuredPath = process.env.VILA_PILOT_CONFIG;
  const path = configuredPath ? resolve(configuredPath) : join(__dirname, "..", ".risk", "vila-pilot-server.json");
  let config = {};
  try {
    config = JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    if (configuredPath || error.code !== "ENOENT") throw new Error("Não foi possível ler a configuração privada do piloto.");
  }
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("A configuração privada do piloto precisa ser um objeto JSON.");
  return {
    accessKey: process.env.VILA_PILOT_KEY || config.accessKey,
    storagePath: join(dirname(path), "oleaf-pilot-rooms.json"),
    host: config.host,
    port: config.port,
    iceServers: config.iceServers,
  };
}

async function main() {
  const pilot = createPilotServer(readOptions());
  const stop = () => { void pilot.close(); };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  const { url } = await pilot.start();
  console.log(`Sinalização do piloto disponível em ${url}`);
}

main().catch((error) => {
  const message = error.code === "EADDRINUSE" ? "A porta de sinalização já está em uso." : error.message;
  console.error(`Não foi possível iniciar o piloto. ${message}`);
  process.exitCode = 1;
});
