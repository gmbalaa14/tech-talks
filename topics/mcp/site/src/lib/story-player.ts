// Browser side of the story map: shows and hides elements, glides the camera and moves the request packet.
// Used by the presenter page (/map/) and by the guide, which drives it from scroll position.
import { stateAt, storyIds, type Packet, type Story } from "./story-core";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
type Box = [number, number, number, number];

export class StoryPlayer {
  readonly svg: SVGSVGElement;
  readonly story: Story;
  index = -2;
  private els = new Map<string, Element>();
  private view: Box;
  private camAnim = 0;
  private packetAnim = 0;
  private packet: SVGGElement | null;
  private packetLabel: SVGTextElement | null;
  private overview = false;
  private target: Box;

  constructor(svg: SVGSVGElement, story: Story) {
    this.svg = svg;
    this.story = story;
    for (const id of storyIds(story)) {
      const el = svg.getElementById(id);
      if (!el) { console.warn(`story map: no element with id "${id}"`); continue; }
      el.classList.add("s");
      this.els.set(id, el);
    }
    svg.querySelectorAll<SVGPathElement>(".draw").forEach((p) => p.setAttribute("pathLength", "1"));
    this.packet = svg.querySelector<SVGGElement>("#packet");
    this.packetLabel = this.packet?.querySelector("text") ?? null;
    this.view = [0, 0, story.canvas[0], story.canvas[1]];
    this.target = this.view;
    this.setView(this.view);
    svg.classList.add("is-ready");
  }

  get length() { return this.story.beats.length; }

  /** Show the map as it is after beat k (-1 is the blank opening frame). */
  go(k: number, animate = true) {
    k = Math.max(-1, Math.min(this.length - 1, k));
    if (k === this.index) return;
    const forward = k === this.index + 1;
    this.index = k;
    const st = stateAt(this.story, k);
    const motion = animate && !reducedMotion();

    this.svg.classList.toggle("no-motion", !motion);
    for (const [id, el] of this.els) el.classList.toggle("is-on", st.on.has(id));

    this.target = st.camera;
    if (!this.overview) this.moveCamera(st.camera, motion);
    this.placePacket(st.packet, st.moving && motion && forward);
  }

  /** Toggle a full-map view without changing the beat. */
  toggleOverview() {
    this.overview = !this.overview;
    const full: Box = [0, 0, this.story.canvas[0], this.story.canvas[1]];
    this.moveCamera(this.overview ? full : this.target, !reducedMotion());
    return this.overview;
  }

  private setView(b: Box) {
    this.view = b;
    this.svg.setAttribute("viewBox", b.map((n) => n.toFixed(1)).join(" "));
  }

  private moveCamera(to: Box, motion: boolean) {
    cancelAnimationFrame(this.camAnim);
    if (!motion) { this.setView(to); return; }
    const from = this.view;
    const start = performance.now();
    const dur = 850;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const e = ease(t);
      this.setView(from.map((v, i) => v + (to[i] - v) * e) as Box);
      if (t < 1) this.camAnim = requestAnimationFrame(step);
    };
    this.camAnim = requestAnimationFrame(step);
  }

  private pointOf(p: Packet): [number, number] | null {
    if (p.at) return p.at;
    if (!p.along) return null;
    const path = this.svg.getElementById(p.along) as SVGPathElement | null;
    if (!path || typeof path.getTotalLength !== "function") return null;
    const pt = path.getPointAtLength(p.back ? 0 : path.getTotalLength());
    return [pt.x, pt.y];
  }

  private setPacket(x: number, y: number) {
    this.packet?.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  }

  private placePacket(p: Packet | null, travel: boolean) {
    cancelAnimationFrame(this.packetAnim);
    if (!this.packet) return;
    if (!p) { this.packet.classList.remove("is-on"); return; }
    if (this.packetLabel) {
      this.packetLabel.textContent = p.label ?? "";
      // keep the label inside the frame: put it on the left when the packet ends right of centre
      const end = this.pointOf(p);
      const left = !!end && end[0] > this.target[0] + this.target[2] / 2;
      this.packetLabel.setAttribute("x", left ? "-14" : "14");
      this.packetLabel.setAttribute("text-anchor", left ? "end" : "start");
    }
    this.packet.classList.add("is-on");

    const path = p.along ? (this.svg.getElementById(p.along) as SVGPathElement | null) : null;
    if (!travel || !path) {
      const end = this.pointOf(p);
      if (end) this.setPacket(end[0], end[1]);
      return;
    }
    const len = path.getTotalLength();
    const start = performance.now();
    const dur = Math.min(1800, 500 + len * 1.1);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const d = ease(t) * len;
      const pt = path.getPointAtLength(p.back ? len - d : d);
      this.setPacket(pt.x, pt.y);
      if (t < 1) this.packetAnim = requestAnimationFrame(step);
    };
    this.packetAnim = requestAnimationFrame(step);
  }
}
