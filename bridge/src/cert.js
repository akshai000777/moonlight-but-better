"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const selfsigned = require("selfsigned");
const { CERT_FILE, KEY_FILE, ensureDir, localAddresses } = require("./config");

/**
 * Browsers only expose the good APIs (gamepad, keyboard lock, player
 * metrics) on secure origins, and a LAN IP can never get a publicly trusted
 * certificate. So we ship a self-signed certificate: the user accepts the
 * warning once per browser. Nothing but LAN traffic ever sees it.
 */
function ensureCertificate(log) {
  ensureDir(path.dirname(CERT_FILE));
  if (fs.existsSync(CERT_FILE) && fs.existsSync(KEY_FILE)) {
    try {
      return { cert: fs.readFileSync(CERT_FILE), key: fs.readFileSync(KEY_FILE), created: false };
    } catch (error) {
      log?.warn(`Could not read existing certificate (${error.message}); generating a new one`);
    }
  }

  const hostname = os.hostname();
  const altNames = [
    { type: 2, value: "localhost" },
    { type: 2, value: hostname },
    { type: 7, ip: "127.0.0.1" },
    ...localAddresses().map((ip) => ({ type: 7, ip })),
  ];

  const pems = selfsigned.generate(
    [{ name: "commonName", value: `Moonlight Web (${hostname})` }],
    {
      days: 825,
      keySize: 2048,
      algorithm: "sha256",
      extensions: [
        { name: "basicConstraints", cA: false },
        { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
        { name: "extKeyUsage", serverAuth: true },
        { name: "subjectAltName", altNames },
      ],
    },
  );

  fs.writeFileSync(CERT_FILE, pems.cert, { mode: 0o600 });
  fs.writeFileSync(KEY_FILE, pems.private, { mode: 0o600 });
  return { cert: pems.cert, key: pems.private, created: true };
}

module.exports = { ensureCertificate };
