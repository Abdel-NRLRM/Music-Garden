import type { Track } from './contract'

export interface QueueNavigationState { visited: number[]; history: number[]; cursor: number }

// A shuffle cycle is a permutation of playable queue entries, not repeated random draws.
export class QueueNavigator {
  private queue: Track[] = []
  private visited = new Set<number>()
  private history: number[] = []
  private cursor = -1
  constructor(private readonly random = Math.random) {}

  snapshot(): QueueNavigationState {
    return { visited: [...this.visited], history: [...this.history], cursor: this.cursor }
  }

  restore(queue: Track[], state: QueueNavigationState): void {
    this.queue = queue
    const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < queue.length
    this.visited = new Set(state.visited.filter(valid))
    // Reject invalid history instead of moving cursor to a different track.
    this.history = state.history.every(valid) ? state.history.slice(-2000) : []
    this.cursor = this.history.length ? Math.max(0, Math.min(this.history.length - 1, state.cursor)) : -1
  }

  select(queue: Track[], index: number, navigated = false): void {
    if (queue !== this.queue) {
      this.queue = queue
      this.visited.clear()
      this.history = []
      this.cursor = -1
    }
    this.visited.add(index)
    if (!navigated || this.history[this.cursor] !== index) {
      this.history = this.history.slice(0, this.cursor + 1)
      if (this.history[this.cursor] !== index) {
        this.history.push(index)
        if (this.history.length > 2000) this.history.shift()
        this.cursor = this.history.length - 1
      }
    }
  }

  next(queue: Track[], current: number, shuffle: boolean, wrap: boolean, blocked = new Set<number>()): number {
    if (this.queue !== queue || this.history[this.cursor] !== current) this.select(queue, current)
    const playable = (i: number) => i >= 0 && Boolean(queue[i]?.available) && !blocked.has(i)
    if (shuffle) {
      for (let i = this.cursor + 1; i < this.history.length; i++) {
        if (playable(this.history[i])) { this.cursor = i; return this.history[i] }
      }
      let candidates = queue.map((_, i) => i).filter(i => playable(i) && !this.visited.has(i))
      if (!candidates.length && wrap) {
        this.visited.clear()
        candidates = queue.map((_, i) => i).filter(i => playable(i) && i !== current)
        if (!candidates.length && playable(current)) candidates = [current]
      }
      if (!candidates.length) return -1
      return candidates[Math.floor(this.random() * candidates.length)]
    }
    for (let i = current + 1; i < queue.length; i++) if (playable(i)) return i
    if (wrap) for (let i = 0; i <= current; i++) if (playable(i)) return i
    return -1
  }

  previous(queue: Track[], current: number, shuffle: boolean, wrap: boolean): number {
    if (this.queue !== queue || this.history[this.cursor] !== current) this.select(queue, current)
    if (shuffle) {
      for (let i = this.cursor - 1; i >= 0; i--) {
        if (queue[this.history[i]]?.available) { this.cursor = i; return this.history[i] }
      }
      return current
    }
    for (let i = current - 1; i >= 0; i--) if (queue[i]?.available) return i
    if (wrap) for (let i = queue.length - 1; i > current; i--) if (queue[i]?.available) return i
    return current
  }
}
