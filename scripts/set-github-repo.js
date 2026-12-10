#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const owner = process.argv[2];
const repo = process.argv[3] || "colonistcoach";

if (!owner || owner.startsWith("-")) {
  console.error("Usage: node scripts/set-github-repo.js <github-username> [repo-name]");
  process.exit(1);
}

const cleanOwner = owner.trim();
const cleanRepo = repo.trim();
const rootDir = path.resolve(__dirname, "..");
const manifestPath = path.join(rootDir, "manifest.json");
const updatesPath = path.join(rootDir, "updates.json");

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
if (!manifest.browser_specific_settings || !manifest.browser_specific_settings.gecko) {
  throw new Error("manifest.json is missing browser_specific_settings.gecko");
}

const addonId = manifest.browser_specific_settings.gecko.id;
const updateUrl = `https://raw.githubusercontent.com/${cleanOwner}/${cleanRepo}/main/updates.json`;
manifest.browser_specific_settings.gecko.update_url = updateUrl;
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");

if (fs.existsSync(updatesPath)) {
  const updates = JSON.parse(fs.readFileSync(updatesPath, "utf8"));
  const entry = updates.addons && updates.addons[addonId];
  if (entry && Array.isArray(entry.updates)) {
    for (const item of entry.updates) {
      if (item && item.version) {
        item.update_link = `https://github.com/${cleanOwner}/${cleanRepo}/releases/download/v${item.version}/colonistcoach-${item.version}.xpi`;
      }
    }
    fs.writeFileSync(updatesPath, JSON.stringify(updates, null, 2) + "\n", "utf8");
  }
}

console.log(`Updated manifest.json update_url -> ${updateUrl}`);
