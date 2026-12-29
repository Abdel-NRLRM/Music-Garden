import type { AppSettings } from '../../shared/contract'
import { EQ_BANDS } from './assets'

export class AudioEngine {
  private context: AudioContext | null = null
  private filters: BiquadFilterNode[] = []
  private element: HTMLAudioElement | null = null

  async attach(audio: HTMLAudioElement, settings: AppSettings): Promise<void> {
    if (this.element !== audio) {
      this.dispose()
      this.element = audio
    }
    if (!this.context) {
      const context = new AudioContext()
      try {
        const source = context.createMediaElementSource(audio)
        const filters = EQ_BANDS.map((band, index) => {
          const filter = context.createBiquadFilter()
          filter.type = index === 0 ? 'lowshelf' : index === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking'
          filter.frequency.value = band.freq
          filter.Q.value = index === 0 || index === EQ_BANDS.length - 1 ? 0.7 : 1.1
          return filter
        })
        let node: AudioNode = source
        for (const filter of filters) { node.connect(filter); node = filter }
        node.connect(context.destination)
        this.context = context
        this.filters = filters
      } catch (error) {
        void context.close().catch(() => undefined)
        throw error
      }
    }
    this.update(settings)
    await this.context.resume()
  }

  update(settings: Pick<AppSettings, 'equalizerEnabled' | 'equalizerBands'>): void {
    const context = this.context
    if (!context) return
    this.filters.forEach((filter, index) => {
      filter.gain.setTargetAtTime(settings.equalizerEnabled ? settings.equalizerBands[index] ?? 0 : 0, context.currentTime, 0.02)
    })
  }

  dispose(): void {
    if (this.context) void this.context.close().catch(() => undefined)
    this.context = null
    this.element = null
    this.filters = []
  }
}
