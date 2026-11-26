"use strict";
const { generateKeyPairSync, createPrivateKey, randomBytes, randomUUID, sign, X509Certificate } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// DER encoding of the fixed X.509 fields. All key generation, signatures and TLS use OpenSSL via Node.
function der(tag, ...parts) {
  const value = Buffer.concat(parts);
  const n = value.length;
  const length = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
  return Buffer.concat([Buffer.from([tag, ...length]), value]);
}
function timestamp(date) {
  const digits = date.toISOString().slice(0, 19).replace(/[-:T]/g, "") + "Z";
  return der(0x18, Buffer.from(digits, "ascii"));
}
function createIdentity() {
  const {privateKey, publicKey} = generateKeyPairSync("ec", {namedCurve: "prime256v1"});
  const ecdsaWithSHA256 = Buffer.from("300a06082a8648ce3d040302", "hex");
  const commonName = Buffer.from("0603550403", "hex");
  const name = der(0x30, der(0x31, der(0x30, commonName, der(0x0c, Buffer.from("OLeaf Direct")))));
  const now = new Date(), until = new Date(now);
  until.setUTCFullYear(now.getUTCFullYear() + 10);
  const serial = randomBytes(16);
  serial[0] = (serial[0] & 0x7f) || 1;
  const certificate = der(0x30, der(0x02, serial), ecdsaWithSHA256, name,
    der(0x30, timestamp(new Date(now.getTime()-86400000)), timestamp(until)), name,
    publicKey.export({type:"spki",format:"der"}));
  const signature = sign("sha256", certificate, privateKey);
  const x509 = new X509Certificate(der(0x30, certificate, ecdsaWithSHA256, der(0x03, Buffer.from([0]), signature)));
  return {
    accessKey: randomBytes(32).toString("base64url"),
    cert: x509.toString(), key: privateKey.export({type:"pkcs8",format:"pem"}),
    fingerprint: x509.fingerprint256.replaceAll(":", "").toLowerCase(),
  };
}
function loadIdentity(profilePath) {
  const file = path.join(profilePath, "direct-identity-v1.json");
  function read() {
    const identity = JSON.parse(fs.readFileSync(file, "utf8"));
    const cert = new X509Certificate(identity.cert);
    if (!/^[A-Za-z0-9_-]{43}$/.test(identity.accessKey) || !cert.checkPrivateKey(createPrivateKey(identity.key))
        || cert.fingerprint256.replaceAll(":", "").toLowerCase() !== identity.fingerprint) {
      throw new Error("Identidade direta inválida.");
    }
    return identity;
  }
  try { return read(); } catch (error) { if (error.code !== "ENOENT") throw error; }
  fs.mkdirSync(profilePath, {recursive:true, mode:0o700});
  const identity = createIdentity();
  const temporary = file + "." + randomUUID() + ".tmp";
  fs.writeFileSync(temporary, JSON.stringify(identity), {flag:"wx", mode:0o600, flush:true});
  try {
    try { fs.linkSync(temporary, file); }
    catch (error) { if (error.code === "EEXIST") return read(); throw error; }
    return identity;
  } finally { fs.unlinkSync(temporary); }
}
module.exports = { createIdentity, loadIdentity };

