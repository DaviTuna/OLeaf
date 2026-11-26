"use strict";
const { isIP } = require("node:net");
const { networkInterfaces } = require("node:os");

const maxEndpoints = 8;
const maxLength = 4096;
function fail() { throw new Error("Convite direto inválido. Copie o convite completo novamente."); }
function literal(host) {
  if(typeof host==='string'&&isIP(host)===6&&new URL('http://['+host+']/').hostname==='[::]')return false;
  return typeof host === "string" && host.length <= 45 && !host.includes("%")
    && isIP(host) && !["0.0.0.0", "::"].includes(host);
}
function endpoint(host, port) {
  if (!literal(host) || !Number.isInteger(port) || port < 1 || port > 65535) fail();
  return {host, port};
}
function parseAddress(address, port) {
  if (typeof address !== "string" || address.length > 64) fail();
  const value = address.trim();
  if (literal(value)) return endpoint(value, port);
  const match = /^\[([0-9a-f:.]+)\](?::([1-9]\d{0,4}))?$/i.exec(value)
    ?? /^([0-9.]+):([1-9]\d{0,4})$/.exec(value);
  if (!match) throw new Error("Informe um endereço IP válido, opcionalmente com a porta.");
  return endpoint(match[1], match[2] ? Number(match[2]) : port);
}
function getEndpoints({host, port, advertisedHosts, address}) {
  let hosts = advertisedHosts ?? (literal(host) ? [host] : Object.values(networkInterfaces()).flat()
    .filter(n => n && !n.internal && !n.scopeid && literal(n.address) && !(host === "0.0.0.0" && n.family === "IPv6"))
    .map(n => n.address));
  if (!hosts.length) hosts = ["127.0.0.1"];
  const found = address ? [parseAddress(address, port)] : [];
  for (const value of hosts) {
    const next = endpoint(value, port);
    if (!found.some(e => e.host === next.host && e.port === next.port)) found.push(next);
    if (found.length >= maxEndpoints) break;
  }
  return found;
}
function validate(value, {allowExpired=false}={}) {
  if (!value || value.v !== 1 || typeof value.fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(value.fingerprint)
    || typeof value.roomId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value.roomId)
    || typeof value.code !== "string" || !/^[A-HJ-NP-Z2-9]{8}$/.test(value.code)
    || typeof value.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(value.token)
    || !Number.isSafeInteger(value.expiresAt) || !Array.isArray(value.endpoints)
    || value.endpoints.length < 1 || value.endpoints.length > maxEndpoints) fail();
  if (!allowExpired && value.expiresAt <= Date.now()) throw new Error("O convite expirou. Peça um novo convite a quem criou a sala.");
  const endpoints = value.endpoints.map(e => endpoint(e?.host, e?.port));
  const {v, fingerprint, roomId, code, token, expiresAt} = value;
  return {v, fingerprint, endpoints, roomId, code, token, expiresAt};
}
function encodeInvite(value, options) {
  return "OLEAF1." + Buffer.from(JSON.stringify(validate(value,options))).toString("base64url");
}
function decodeInvite(text, options) {
  if (typeof text !== "string" || text.length > maxLength || !/^OLEAF1\.[A-Za-z0-9_-]+$/.test(text)) fail();
  const bytes = Buffer.from(text.slice(7), "base64url");
  if (bytes.toString("base64url") !== text.slice(7)) fail();
  let parsed;
  try { parsed = JSON.parse(bytes.toString("utf8")); } catch { fail(); }
  return validate(parsed,options);
}
module.exports = {encodeInvite, decodeInvite, getEndpoints, parseAddress};

