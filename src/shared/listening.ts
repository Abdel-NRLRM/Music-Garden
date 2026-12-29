import type { Track } from './contract'

export interface ListeningEvent {
  track: Track
  playedAt: string
  playedSeconds: number
  completed: boolean
  endPositionSeconds: number
}

// Time spent playing, not the current media position (which includes seeks).
export class ListeningSession {
  private started = 0
  private elapsed = 0
  private runningAt: number | null = null
  constructor(readonly track: Track, private readonly clock = () => performance.now(), readonly source = 'music-garden-desktop') {
    this.started = Date.now()
  }
  resume(): void { if (this.runningAt === null) this.runningAt = this.clock() }
  pause(): void {
    if (this.runningAt === null) return
    this.elapsed += Math.max(0, this.clock() - this.runningAt)
    this.runningAt = null
  }
  finish(position: number, completed: boolean): ListeningEvent {
    this.pause()
    return { track: this.track, playedAt: new Date(this.started).toISOString(),
      playedSeconds: Math.round(this.elapsed / 1000), completed, endPositionSeconds: Math.max(0, Math.round(position || 0)) }
  }
}
