// Write an RSS 2.0 feed from a news snapshot.
// Usage: node scripts/write-feed.mjs <snapshot-file> <feed-file> [site-url]
// The site URL can also come from PULSE_SITE_URL.
// If pulse-previews.json sits next to the snapshot, its text goes in the descriptions.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { snapshotProblem } from "./check-snapshot.mjs";

const MAX_ITEMS = 100;
const TITLE = "Pulse";
const DESCRIPTION =
  "Tech, science, gaming, entertainment and world headlines from 70+ outlets, refreshed four times a day.";

const [snapshotFile, feedFile, siteArg] = process.argv.slice(2);
const site = (siteArg || process.env.PULSE_SITE_URL || "https://lniffen79.github.io/pulse/")
  .replace(/\/+$/, "") + "/";

function escapeXml(text) {
  return String(text)
    // XML 1.0 has no way to write these control characters.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function pubDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toUTCString() : date.toUTCString();
}

function item(story) {
  const lines = [
    "    <item>",
    `      <title>${escapeXml(story.title)}</title>`,
    `      <link>${escapeXml(story.url)}</link>`,
    `      <guid isPermaLink="true">${escapeXml(story.url)}</guid>`,
    `      <pubDate>${pubDate(story.published)}</pubDate>`,
    `      <description>${escapeXml(`${story.sourceName}: ${story.preview || story.title}`)}</description>`
  ];
  for (const category of story.categories || []) {
    lines.push(`      <category>${escapeXml(category)}</category>`);
  }
  lines.push("    </item>");
  return lines.join("\n");
}

function main() {
  if (!snapshotFile || !feedFile) {
    console.error("Usage: node scripts/write-feed.mjs <snapshot-file> <feed-file> [site-url]");
    process.exitCode = 1;
    return;
  }

  const data = JSON.parse(readFileSync(snapshotFile, "utf8"));
  const problem = snapshotProblem(data);
  if (problem) throw new Error(`bad snapshot: ${problem}`);

  const previewsFile = join(dirname(snapshotFile), "pulse-previews.json");
  if (existsSync(previewsFile)) {
    const previews = JSON.parse(readFileSync(previewsFile, "utf8"));
    data.stories = data.stories.map((story) => (
      story.preview ? story : { ...story, preview: previews[story.id] }
    ));
  }

  const stories = data.stories
    .filter((story) => typeof story.title === "string" && typeof story.url === "string")
    .sort((a, b) => (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0))
    .slice(0, MAX_ITEMS);

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${TITLE}</title>`,
    `    <link>${escapeXml(site)}</link>`,
    `    <description>${escapeXml(DESCRIPTION)}</description>`,
    "    <language>en</language>",
    `    <lastBuildDate>${pubDate(data.fetchedAt)}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(site)}feed.xml" rel="self" type="application/rss+xml" />`,
    ...stories.map(item),
    "  </channel>",
    "</rss>",
    ""
  ].join("\n");

  mkdirSync(dirname(feedFile), { recursive: true });
  writeFileSync(feedFile, xml);
  console.log(`Feed: ${stories.length} items in ${feedFile}.`);
}

try {
  main();
} catch (error) {
  console.error(`Feed: failed. ${error.message}`);
  process.exitCode = 1;
}
