import { note } from "../diary/diary";
import type { RecognitionController } from "./types";

/** Shorter than this and nobody has said anything yet: it was a tap. */
const TAP_MS = 500;

/**
 * Works out what a press of the button meant. Held down: listen until it is let go.
 * Tapped, or let go before the mic had opened (over a second on an iPhone): go on
 * listening until the person stops talking. Pressing again ends it at once.
 */
export class Press {
  private opened = 0;
  private tapped = false;

  constructor(readonly controller: RecognitionController, private readonly finish: (p: Press) => void) {}

  /** The mic is open. */
  open(): void {
    this.opened = performance.now();
    if (this.tapped) this.listenOn();
  }

  /** Let go. True when the question is over, false to keep listening. */
  release(): boolean {
    if (this.tapped) return false;
    if (!this.controller.untilQuiet || (this.opened && performance.now() - this.opened >= TAP_MS)) return true;
    this.tapped = true;
    note("let go early, still listening", { micOpen: Boolean(this.opened) });
    if (this.opened) this.listenOn();
    return false;
  }

  /** Listening by itself after a tap: the next press ends it. */
  get handsFree(): boolean { return this.tapped; }

  private listenOn(): void { void this.controller.untilQuiet!().then(() => this.finish(this)); }
}
