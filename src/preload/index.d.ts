import type { MusicGardenApi } from '../shared/contract'

declare global {
  interface Window {
    musicGarden: MusicGardenApi
  }
}

export {}
