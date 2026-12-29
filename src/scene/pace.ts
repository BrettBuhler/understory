/**
 * Keeps slower machines smooth. Fewer pixels come first. If that does not help, the pixels were not the
 * problem (a phone saving power, or a GPU short of time for triangles): give them back and draw shadows less often.
 */
export class Pace {
  /** Share of full resolution. */
  quality = 1
  /** Swaying shadows are redrawn once in this many frames. */
  shadowEvery = 2
  private drops = 0
  private last: { fps: number; quality: number } | null = null
  private at = -Infinity

  slower(fps: number, now: number) {
    if (this.shadowEvery > 2) return
    if (this.last && fps < this.last.fps * 1.08) {
      this.quality = this.last.quality
      this.shadowEvery = 4
      return
    }
    if (this.quality <= 0.5) return
    this.last = { fps, quality: this.quality }
    this.quality = Math.max(0.5, this.quality * 0.8)
    this.drops++
    this.at = now
  }
  faster(now: number) {
    // After a few drops, wait a while before trying again, rather than going back and forth.
    if (this.drops >= 3 && now - this.at < 60_000) return
    this.quality = Math.min(1, this.quality * 1.15)
    this.last = null
  }
}
