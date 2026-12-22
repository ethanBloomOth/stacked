// Honest loading. Every unit on the bar is a byte that actually arrived, or a step of the game's own setting up that is
// actually over. Nothing eases, nothing waits for show.
export interface Task { bytes: number; done: number }
/** A download the page began by itself, before any script had arrived. See index.html. */
interface Early { stop: AbortController; res: Promise<Response> }
interface File { task: Task; body: Promise<ArrayBuffer> }

const SILENCE = 8;                    // seconds with not one byte from anywhere before every open download is given up on and asked for again
const AGAIN = 5;                      // and the second time, when it is clear what this is
const TRIES = 3;                      // a silence uses up two of them: she has already sat through eight seconds of it

export class Loader {
  private tasks = new Set<Task>();
  private files = new Map<string, File>();
  private live = new Set<AbortController>();
  private shown = 0; private quiet = 0; private patience = SILENCE; private clock = 0;
  constructor(private onProgress: (fraction: number) => void) {}

  /** `bytes` is its weight on the bar, in bytes as they travel. */
  task(bytes: number): Task { const t = { bytes, done: 0 }; this.tasks.add(t); return t; }
  advance(t: Task, done: number): void {
    t.done = Math.min(t.bytes, Math.max(t.done, done));
    this.shown = Math.max(this.shown, this.fraction);                        // it may wait, it never goes back
    this.onProgress(this.shown);
  }
  private get fraction(): number {
    let a = 0, b = 0;
    for (const t of this.tasks) { a += t.done; b += t.bytes; }
    return b ? a / b : 0;
  }
  /** She has asked to go again. The bar has been away, so it comes back at what has really arrived. */
  again(): void { this.shown = this.fraction; this.onProgress(this.shown); }

  /** Starts a download, or hands back the one that is under way or already here. `size` is unpacked, `weight` as it travels. Only one that failed is ever asked for twice. */
  begin(url: string, size: number, weight = size): Promise<ArrayBuffer> {
    const had = this.files.get(url);
    if (had) return had.body;
    const task = this.task(weight), body = this.get(url, task, size);
    this.files.set(url, { task, body });
    body.catch(() => { this.files.delete(url); this.tasks.delete(task); });
    return body;
  }
  /** The game goes on without this one. It may still arrive, but nobody is waiting for it, so it is off the bar. */
  spare(url: string): void { const f = this.files.get(url); if (f) this.tasks.delete(f.task); }
  /** The same for a part of the game that has a task of its own. If the file was begun before, its bytes are on the bar already and `t` weighs nothing. */
  fetch(url: string, t: Task): Promise<ArrayBuffer> {
    const had = this.files.get(url);
    if (!had) return this.get(url, t, t.bytes);
    this.tasks.delete(t);
    return had.body;
  }

  private async get(url: string, t: Task, size: number): Promise<ArrayBuffer> {
    const page = window as unknown as { early?: Record<string, Early> }, key = new URL(url, location.href).href;
    for (let left = TRIES; ;) {
      const early = page.early?.[key], stop = early?.stop ?? new AbortController();
      if (early) delete page.early![key];
      this.watch(stop);
      try {
        const res = await (early?.res ?? fetch(url, { signal: stop.signal }));
        if (!res.ok || !res.body) throw new Error(`${res.status} ${url}`);
        const chunks: Uint8Array<ArrayBuffer>[] = [], reader = res.body.getReader();
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          this.quiet = 0; this.patience = SILENCE;
          if (done) break;
          chunks.push(value); got += value.length;
          this.advance(t, (t.bytes * got) / size);
        }
        this.advance(t, t.bytes);
        return await new Blob(chunks).arrayBuffer();
      } catch (e) {
        if ((left -= stop.signal.aborted ? 2 : 1) <= 0) throw e;
      } finally { this.live.delete(stop); if (!this.live.size) { clearInterval(this.clock); this.clock = 0; } }
      await new Promise((r) => setTimeout(r, 400 * (TRIES - left)));
    }
  }
  /** Judged across all of them: on a thin line one file can wait its turn behind another for longer than that. Ticks, not times, so a phone that was asleep has not been silent. */
  private watch(stop: AbortController): void {
    if (!this.live.size) this.quiet = 0;
    this.live.add(stop);
    this.clock ||= window.setInterval(() => { if (++this.quiet >= this.patience) { this.quiet = 0; this.patience = AGAIN; for (const s of this.live) s.abort(); } }, 1000);
  }
}
