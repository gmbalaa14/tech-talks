import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateStory } from "./check-story.mjs";

const repo = fileURLToPath(new URL("..", import.meta.url));

test("the MCP story map, its drawing and its guide agree", () => {
  assert.deepEqual(validateStory(join(repo, "topics", "mcp")), []);
});

test("the template's starter story is consistent", () => {
  assert.deepEqual(validateStory(join(repo, "templates", "topic")), []);
});

function copyTemplate() {
  const dir = mkdtempSync(join(tmpdir(), "story-"));
  cpSync(join(repo, "templates", "topic"), dir, { recursive: true });
  return dir;
}

test("a beat that shows a missing element is reported", () => {
  const dir = copyTemplate();
  try {
    const p = join(dir, "story", "story.json");
    const s = JSON.parse(readFileSync(p, "utf8"));
    s.chapters[0].beats[0].show.push("no-such-box");
    writeFileSync(p, JSON.stringify(s));
    assert.ok(validateStory(dir).some((e) => e.includes('"no-such-box"')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a missing scroll marker in the guide is reported", () => {
  const dir = copyTemplate();
  try {
    const p = join(dir, "site", "src", "content", "acts", "01-start-here.mdx");
    writeFileSync(p, readFileSync(p, "utf8").replace('<Beat id="start-2" />', ""));
    assert.ok(validateStory(dir).some((e) => e.includes("start-2")));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("an unknown fact placeholder is reported", () => {
  const dir = copyTemplate();
  try {
    const p = join(dir, "story", "story.json");
    writeFileSync(p, readFileSync(p, "utf8").replace("Start with the first thing", "Start with {{noSuchFact}}"));
    assert.ok(validateStory(dir).some((e) => e.includes("{{noSuchFact}}")));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
