import { describe, expect, it } from 'vitest'
import type { Track } from '../src/shared/contract'
import { QueueNavigator } from '../src/shared/queue'
import { ListeningSession } from '../src/shared/listening'

const track = (id: string, available = true): Track => ({
  id, available, title: id, albumId: null, albumTitle: null, artists: [], coverUrl: null, durationMs: 180000, explicit: false
})
describe('случайная очередь', () => {
  it('проходит все доступные треки без повторов и завершает цикл', () => {
    const queue = [track('1'), track('2', false), track('3'), track('4')]
    const nav = new QueueNavigator(() => 0)
    nav.select(queue, 0)
    const next = nav.next(queue, 0, true, false)
    expect(next).toBe(2)
    nav.select(queue, next, true)
    expect(nav.next(queue, next, true, false)).toBe(3)
    nav.select(queue, 3, true)
    expect(nav.next(queue, 3, true, false)).toBe(-1)
    expect(nav.next(queue, 3, true, true)).toBe(0)
  })
  it('предыдущий возвращает фактический трек, следующий проходит вперёд по истории', () => {
    const queue = [track('1'), track('2'), track('3')]
    const nav = new QueueNavigator(() => 0.99)
    nav.select(queue, 0)
    const next = nav.next(queue, 0, true, false)
    expect(next).toBe(2)
    nav.select(queue, next, true)
    expect(nav.previous(queue, next, true, false)).toBe(0)
    nav.select(queue, 0, true)
    expect(nav.next(queue, 0, true, false)).toBe(2)
  })
  it('пропускает недоступные и ранее ошибочные треки', () => {
    const queue = [track('1'), track('2', false), track('3'), track('4')]
    const nav = new QueueNavigator()
    expect(nav.next(queue, 0, false, false, new Set([2]))).toBe(3)
    expect(nav.next(queue, 3, false, false)).toBe(-1)
  })
})
describe('фактическое прослушивание', () => {
  it('не засчитывает время паузы и перемотку как прослушивание', () => {
    let now = 0
    const session = new ListeningSession(track('1'), () => now)
    session.resume()
    now = 12000
    session.pause()
    now = 30000
    session.resume()
    now = 35000
    const event = session.finish(160, false)
    expect(event).toMatchObject({ playedSeconds: 17, endPositionSeconds: 160, completed: false })
  })
})
