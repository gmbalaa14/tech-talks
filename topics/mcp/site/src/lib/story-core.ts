// Pure story logic, shared by the build (print page, guide) and the browser player.
// No imports, so it runs in both places.

export interface Packet {
  along?: string;      // id of an SVG path to travel along
  back?: boolean;      // travel the path end to start
  at?: [number, number];
  label?: string;
  hidden?: boolean;
}

export interface RawBeat {
  show?: string[];
  hide?: string[];
  camera?: [number, number, number, number];
  packet?: Packet;
  caption: string;
  ask?: string;
  note?: string;
  snippet?: string;
}

export interface RawChapter { id: string; title: string; hook: string; cliff?: string; beats: RawBeat[] }
export interface RawStory { title: string; subtitle?: string; canvas: [number, number]; chapters: RawChapter[] }

export interface Beat extends RawBeat {
  id: string;        // "<chapter id>-<n>", n from 1
  index: number;     // position in the whole story, from 0
  chapter: number;   // chapter index, from 0
  n: number;
  first: boolean;
  last: boolean;
}

export interface Chapter { id: string; title: string; hook: string; cliff?: string; index: number; beats: Beat[] }
export interface Story { title: string; subtitle?: string; canvas: [number, number]; chapters: Chapter[]; beats: Beat[] }

/** Replace {{key}} with values from facts.json. Unknown keys are an error, so a typo fails the build. */
export function fill(text: string | undefined, facts: Record<string, unknown>): string | undefined {
  if (text === undefined) return undefined;
  return text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, k) => {
    if (!(k in facts)) throw new Error(`story: {{${k}}} is not defined in facts.json`);
    return String(facts[k]);
  });
}

export function buildStory(raw: RawStory, facts: Record<string, unknown>): Story {
  const beats: Beat[] = [];
  const chapters: Chapter[] = raw.chapters.map((c, ci) => {
    const list = c.beats.map((b, bi) => {
      const beat: Beat = {
        ...b,
        caption: fill(b.caption, facts)!,
        ask: fill(b.ask, facts),
        note: fill(b.note, facts),
        packet: b.packet ? { ...b.packet, label: fill(b.packet.label, facts) } : undefined,
        id: `${c.id}-${bi + 1}`,
        index: beats.length,
        chapter: ci,
        n: bi + 1,
        first: bi === 0,
        last: bi === c.beats.length - 1,
      };
      beats.push(beat);
      return beat;
    });
    return { id: c.id, title: c.title, hook: fill(c.hook, facts)!, cliff: fill(c.cliff, facts), index: ci, beats: list };
  });
  return { title: raw.title, subtitle: raw.subtitle, canvas: raw.canvas, chapters, beats };
}

/** Every element id the story shows or hides. These start hidden. */
export function storyIds(story: Story): string[] {
  const ids = new Set<string>();
  for (const b of story.beats) for (const id of [...(b.show ?? []), ...(b.hide ?? [])]) ids.add(id);
  return [...ids];
}

export interface State {
  on: Set<string>;
  camera: [number, number, number, number];
  packet: Packet | null;  // null means hidden
  moving: boolean;        // true when this beat itself moves the packet along a path
}

/** What the map looks like after beat k. k = -1 is the blank opening frame. */
export function stateAt(story: Story, k: number): State {
  const [w, h] = story.canvas;
  const on = new Set<string>();
  let camera: [number, number, number, number] = [0, 0, w, h];
  let packet: Packet | null = null;
  let moving = false;
  for (let i = 0; i <= k && i < story.beats.length; i++) {
    const b = story.beats[i];
    for (const id of b.hide ?? []) on.delete(id);
    for (const id of b.show ?? []) on.add(id);
    if (b.camera) camera = b.camera;
    if (b.packet) {
      packet = b.packet.hidden ? null : { ...b.packet };
      moving = i === k && !!b.packet.along && !b.packet.hidden;
    } else if (i === k) {
      moving = false;
    }
  }
  return { on, camera, packet, moving };
}

export function chapterLabel(story: Story, ci: number): string {
  if (ci === 0) return "Prologue";
  if (ci === story.chapters.length - 1) return "Epilogue";
  return `Chapter ${ci}`;
}
