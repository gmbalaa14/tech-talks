// Loads this topic's story (story/story.json and story/map.svg) at build time.
// Both files are optional: a topic without a story/ folder gets story = null.
import facts from "../../../facts.json";
import { buildStory, type RawStory, type Story } from "./story-core";

const jsonFiles = import.meta.glob("../../../story/story.json", { eager: true, import: "default" }) as Record<string, RawStory>;
const svgFiles = import.meta.glob("../../../story/map.svg", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
const snippetFiles = import.meta.glob("../../../snippets/*", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;

const raw = Object.values(jsonFiles)[0];
const svgRaw = Object.values(svgFiles)[0];

export const story: Story | null = raw && svgRaw ? buildStory(raw, facts as Record<string, unknown>) : null;

/** The map SVG with {{fact}} placeholders filled. */
export const mapSvg: string = svgRaw
  ? svgRaw.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, k) => {
      const v = (facts as Record<string, unknown>)[k];
      if (v === undefined) throw new Error(`map.svg: {{${k}}} is not defined in facts.json`);
      return String(v);
    })
  : "";

/** Snippet files referenced by beats, keyed by file name. */
export function storySnippets(): { name: string; code: string; lang: string }[] {
  if (!story) return [];
  const names = [...new Set(story.beats.map((b) => b.snippet).filter(Boolean))] as string[];
  return names.map((name) => {
    const entry = Object.entries(snippetFiles).find(([p]) => p.endsWith(`/${name}`));
    if (!entry) throw new Error(`story: snippet "${name}" not found in snippets/`);
    const ext = name.split(".").pop() ?? "";
    const lang = ({ cs: "csharp", json: "json", http: "http", ts: "ts", js: "js", py: "python" } as Record<string, string>)[ext] ?? "text";
    return { name, code: entry[1].trimEnd(), lang };
  });
}

/** A copy of the map with ids renamed to data-id, so many copies can sit on one page (print view). */
export function mapCopy(): string {
  return mapSvg.replace(/\sid="(?!m-)([^"]+)"/g, ' data-id="$1"');
}
