#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

function parseSection(text, headingNeedle) {
  const lines = String(text || '').split(/\r?\n/);
  const needle = headingNeedle.toLowerCase();
  const out = [];
  let capture = false;
  for (const line of lines) {
    if (line.startsWith('### ') && line.toLowerCase().includes(needle)) {
      capture = true;
      continue;
    }
    if (capture && (line.startsWith('## ') || line.startsWith('### '))) break;
    if (capture) {
      const trimmed = line.trim();
      if (trimmed.startsWith('- ')) out.push(trimmed.slice(2).trim());
    }
  }
  return out;
}

function main() {
  const outDir = process.argv[2];
  const version = process.argv[3];
  const buildDate = process.argv[4];
  const setupName = process.argv[5];
  const portableName = process.argv[6];
  const pdfName = process.argv[7];
  const changelogPath = process.argv[8];
  const featuresPdfName = process.argv[9] || null;

  if (!outDir || !version || !buildDate) {
    console.error(
      'Usage: write-pos-release-manifest.js <outDir> <version> <buildDate> <setup> <portable> <pdf> <changelog.md> [featuresPdf]',
    );
    process.exit(1);
  }

  const changelogText = fs.existsSync(changelogPath)
    ? fs.readFileSync(changelogPath, 'utf8')
    : '';
  const whatsNewAscii = parseSection(changelogText, "what's new");
  const whatsNewCurly = parseSection(changelogText, 'what’s new');
  const changelog =
    whatsNewAscii.length > 0
      ? whatsNewAscii
      : whatsNewCurly.length > 0
        ? whatsNewCurly
        : ['See releases/CHANGELOG.md for details'];
  const comingSoon = parseSection(changelogText, 'coming soon');

  const manifest = {
    version,
    buildDate,
    productName: 'CNP Mart POS',
    changelog,
    comingSoon,
    minSupportedVersion: '1.4.0',
    mandatory: false,
    downloads: {
      setupExe: setupName,
      portableExe: portableName,
      pdfGuide: pdfName,
      featuresPdf: featuresPdfName,
      readme: 'README.txt',
      latestYml: 'latest.yml',
    },
    history: [
      {
        version: '1.4.0',
        buildDate: '2026-12-08',
        changelog: [
          'NSIS Setup installer with automatic OTA updates (`electron-updater`)',
          'Admin portal Downloads page (Setup, portable, PDF, README)',
          'In-app update banner that never interrupts an open bill',
          'Public release feed at `/pos-releases` + `/api/v1/pos/releases/latest`',
        ],
      },
      {
        version: '1.3.0',
        buildDate: '2026-12-07',
        changelog: [
          'Offline-first billing and sync for store counters',
          'Support log export from login and status bar',
          'Windows portable package for USB / Drive install',
        ],
      },
    ],
    publishedAt: new Date().toISOString(),
  };

  fs.mkdirSync(outDir, { recursive: true });
  const dest = path.join(outDir, 'manifest.json');
  fs.writeFileSync(dest, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${dest}`);
}

main();
