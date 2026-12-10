#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const key = argv[i];
    if (key.startsWith("--") && i + 1 < argv.length) {
      args[key.slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function compareVersions(a, b) {
  const pa = String(a).split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b).split(".").map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

const args = parseArgs(process.argv);
if (!args.version || !args.url || !args.file) {
  console.error("Usage: node scripts/update-feed.js --version <ver> --url <download-url> --file <xpi-path> [--feed <updates.json>] [--addon-id <id>]");
  process.exit(1);
}

const rootDir = path.resolve(__dirname, "..");
const manifestPath = path.join(rootDir, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const addonId = args["addon-id"] || (manifest.browser_specific_settings && manifest.browser_specific_settings.gecko && manifest.browser_specific_settings.gecko.id);
if (!addonId) {
  throw new Error("Missing gecko add-on id");
}

const feedPath = args.feed ? path.resolve(args.feed) : path.join(rootDir, "updates.json");
const xpiBytes = fs.readFileSync(path.resolve(args.file));
const sha256 = crypto.createHash("sha256").update(xpiBytes).digest("hex");

let feed = { addons: {} };
if (fs.existsSync(feedPath)) {
  feed = JSON.parse(fs.readFileSync(feedPath, "utf8"));
}
if (!feed.addons || typeof feed.addons !== "object") {
  feed.addons = {};
}
if (!feed.addons[addonId] || !Array.isArray(feed.addons[addonId].updates)) {
  feed.addons[addonId] = { updates: [] };
}

const nextEntry = {
  version: String(args.version),
  update_link: String(args.url),
  update_hash: `sha256:${sha256}`
};

const filtered = feed.addons[addonId].updates.filter((u) => u && String(u.version) !== String(args.version));
filtered.push(nextEntry);
filtered.sort((a, b) => compareVersions(a.version, b.version));
feed.addons[addonId].updates = filtered;

fs.writeFileSync(feedPath, JSON.stringify(feed, null, 2) + "\n", "utf8");
console.log(`Updated ${feedPath} for ${addonId} v${args.version} (${nextEntry.update_hash})`);
