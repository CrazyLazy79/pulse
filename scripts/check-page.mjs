// Check the page that the headless browser rendered.
// Usage: node scripts/check-page.mjs <page.html>
// Exit 0 when the page shows cards, runs in snapshot mode and has a note.

import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/check-page.mjs <page.html>");
  process.exitCode = 1;
} else {
  check(file);
}

function check(path) {
  const html = readFileSync(path, "utf8");
  const problems = [];

  if (!/<body[^>]*data-mode="snapshot"/.test(html)) {
    problems.push('body data-mode is not "snapshot"');
  }

  const cards = html.match(/<article[^>]*class="[^"]*\bcard\b[^"]*"/g) || [];
  if (!cards.length) problems.push("no story cards in the grid");

  const note = html.match(/<div[^>]*id="modeNote"[^>]*>([\s\S]*?)<\/div>/);
  if (!note) {
    problems.push("no note element");
  } else {
    const tag = note[0].slice(0, note[0].indexOf(">"));
    const text = note[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (/\shidden[\s>=]/.test(`${tag} `)) problems.push("the note is hidden");
    if (text.length < 10) problems.push("the note has no text");
    if (!problems.length) {
      console.log(`Note: ${text.slice(0, 120)}`);
    }
  }

  if (problems.length) {
    console.error(`Page check failed: ${problems.join("; ")}.`);
    process.exitCode = 1;
    return;
  }
  console.log(`Page check passed: ${cards.length} cards, mode snapshot, note present.`);
}
