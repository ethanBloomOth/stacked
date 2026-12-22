// Honest loading. Every unit on the bar is a byte that actually arrived, or a byte of something that has
// actually been processed. Nothing eases, nothing waits for show.
export interface Task { bytes: number; done: number }

export class Loader {
  private tasks: Task[] = [];
  private owed = 0; private shown = 0;
  constructor(private onProgress: (fraction: number) => void) {}

  /** Register work up front so the total never moves once the bar has started. */
  task(bytes: number): Task {
    const t = { bytes, done: 0 };
    this.tasks.push(t);
    if (this.owed) { this.owed = Math.max(0, this.owed - bytes); queueMicrotask(() => { this.owed = 0; }); }
    return t;
  }
  /** Weight of the work that can only register itself once the game's own code is here. It counts from the first frame, and is handed over task by task in one go. */
  expect(bytes: number): void { this.owed += bytes; }
  advance(t: Task, done: number): void {
    t.done = Math.min(t.bytes, Math.max(t.done, done));
    this.shown = Math.max(this.shown, this.fraction);                        // it may wait, it never goes back
    this.onProgress(this.shown);
  }
  finish(t: Task): void { this.advance(t, t.bytes); }
  get fraction(): number {
    let a = 0, b = this.owed;
    for (const t of this.tasks) { a += t.done; b += t.bytes; }
    return b ? a / b : 0;
  }

  /** Download with real progress. `t.bytes` is the decoded size, measured at build time. */
  async fetch(url: string, t: Task): Promise<ArrayBuffer> {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(url);
        if (!res.ok || !res.body) throw new Error(`${res.status} ${url}`);
        const chunks: Uint8Array[] = [];
        let got = 0;
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          got += value.length;
          this.advance(t, got);
        }
        const out = new Uint8Array(got);
        let at = 0;
        for (const c of chunks) { out.set(c, at); at += c.length; }
        this.finish(t);
        return out.buffer;
      } catch (e) {
        if (attempt >= 2) throw e;
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
}
