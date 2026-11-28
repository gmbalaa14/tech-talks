#!/usr/bin/env node
// Checks every topic's story map: the script (story/story.json), the drawing (story/map.svg) and the guide
// must agree, so a renamed element or a missing scroll marker fails CI instead of a live talk.
//   node scripts/check-story.mjs            check all topics
//   node scripts/check-story.mjs mcp        check one topic
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("..", import.meta.url));

/** Returns a list of problems for one topic folder. An empty list means the story is consistent. */
export function validateStory(dir) {
  const errors = [];
  const storyPath = join(dir, "story", "story.json");
  if (!existsSync(storyPath)) return errors; // no story map, nothing to check
  const svgPath = join(dir, "story", "map.svg");
  if (!existsSync(svgPath)) return [`story/map.svg is missing`];

  let story;
  try { story = JSON.parse(readFileSync(storyPath, "utf8")); } catch (e) { return [`story.json is not valid JSON: ${e.message}`]; }
  const svg = readFileSync(svgPath, "utf8");
  const factsPath = join(dir, "facts.json");
  const facts = existsSync(factsPath) ? JSON.parse(readFileSync(factsPath, "utf8")) : {};

  const svgIds = new Set([...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const pathIds = new Set([...svg.matchAll(/<path[^>]*\sid="([^"]+)"/g)].map((m) => m[1]));
  if (!svgIds.has("packet")) errors.push(`map.svg has no element with id "packet"`);

  const checkFacts = (text, where) => {
    for (const m of String(text ?? "").matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g)) {
      if (!(m[1] in facts)) errors.push(`${where}: {{${m[1]}}} is not in facts.json`);
    }
  };
  checkFacts(svg, "map.svg");

  if (!Array.isArray(story.canvas) || story.canvas.length !== 2) errors.push(`story.json: canvas must be [width, height]`);
  if (!Array.isArray(story.chapters) || story.chapters.length === 0) return [...errors, `story.json: no chapters`];

  const chapterIds = new Set();
  const beatIds = [];
  for (const [ci, c] of story.chapters.entries()) {
    const where = `chapter ${ci} (${c.id})`;
    if (!/^[a-z0-9-]+$/.test(c.id ?? "")) errors.push(`${where}: id must be lowercase letters, digits and dashes`);
    if (chapterIds.has(c.id)) errors.push(`${where}: duplicate chapter id`);
    chapterIds.add(c.id);
    if (!c.title || !c.hook) errors.push(`${where}: needs a title and a hook`);
    checkFacts(c.hook, where); checkFacts(c.cliff, where);
    if (!Array.isArray(c.beats) || c.beats.length === 0) { errors.push(`${where}: no beats`); continue; }
    for (const [bi, b] of c.beats.entries()) {
      const id = `${c.id}-${bi + 1}`;
      beatIds.push(id);
      if (!b.caption) errors.push(`${id}: needs a caption`);
      for (const el of [...(b.show ?? []), ...(b.hide ?? [])]) {
        if (!svgIds.has(el)) errors.push(`${id}: no element with id "${el}" in map.svg`);
      }
      if (b.camera && !(Array.isArray(b.camera) && b.camera.length === 4 && b.camera.every(Number.isFinite) && b.camera[2] > 0 && b.camera[3] > 0)) {
        errors.push(`${id}: camera must be [x, y, width, height] with a positive size`);
      }
      if (b.packet?.along && !pathIds.has(b.packet.along)) errors.push(`${id}: packet path "${b.packet.along}" is not a <path> id in map.svg`);
      if (b.snippet && !existsSync(join(dir, "snippets", b.snippet))) errors.push(`${id}: snippet "${b.snippet}" is not in snippets/`);
      for (const f of ["caption", "ask", "note"]) checkFacts(b[f], id);
      checkFacts(b.packet?.label, id);
    }
  }

  // The guide: one act per chapter, and a <Beat> marker for every step after the first, in order.
  const actsDir = join(dir, "site", "src", "content", "acts");
  if (existsSync(actsDir)) {
    const acts = readdirSync(actsDir).filter((f) => f.endsWith(".mdx")).sort();
    const seen = new Map();
    for (const file of acts) {
      const text = readFileSync(join(actsDir, file), "utf8");
      const chapter = text.match(/^---[\s\S]*?^chapter:\s*([\w-]+)\s*$[\s\S]*?^---/m)?.[1];
      if (!chapter) { errors.push(`guide ${file}: needs "chapter:" in its frontmatter`); continue; }
      if (!chapterIds.has(chapter)) { errors.push(`guide ${file}: chapter "${chapter}" is not in story.json`); continue; }
      if (seen.has(chapter)) errors.push(`guide ${file}: chapter "${chapter}" is already used by ${seen.get(chapter)}`);
      seen.set(chapter, file);

      const expected = story.chapters.find((c) => c.id === chapter).beats.slice(1).map((_, i) => `${chapter}-${i + 2}`);
      const found = [...text.matchAll(/<Beat\s+id="([^"]+)"/g)].map((m) => m[1]);
      for (const id of found) if (!beatIds.includes(id)) errors.push(`guide ${file}: <Beat id="${id}"> is not a step in story.json`);
      const relevant = found.filter((id) => expected.includes(id));
      if (relevant.join() !== expected.join()) {
        errors.push(`guide ${file}: expected <Beat> markers ${expected.join(", ") || "(none)"} in that order, found ${found.join(", ") || "(none)"}`);
      }
    }
    for (const id of chapterIds) if (!seen.has(id)) errors.push(`guide: no act for story chapter "${id}"`);
  }
  return errors;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const only = process.argv.slice(2);
  const topicsDir = join(repo, "topics");
  let failed = 0;
  for (const slug of readdirSync(topicsDir)) {
    if (only.length && !only.includes(slug)) continue;
    const dir = join(topicsDir, slug);
    if (!existsSync(join(dir, "topic.json"))) continue;
    const errors = validateStory(dir);
    if (!existsSync(join(dir, "story", "story.json"))) continue;
    if (errors.length) {
      failed++;
      console.error(`✗ ${slug}: ${errors.length} problem(s) in the story map`);
      for (const e of errors) console.error(`  - ${e}`);
    } else {
      console.log(`✓ ${slug}: story map is consistent`);
    }
  }
  process.exit(failed ? 1 : 0);
}
