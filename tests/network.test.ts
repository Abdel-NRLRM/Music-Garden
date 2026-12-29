import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({ net: { fetch: fetchMock } }))
import { YandexMusicApi } from '../src/main/api/yandex'

const json = (payload: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(payload), { status, headers })

describe('сетевой адаптер Яндекс Музыки', () => {
  beforeEach(() => fetchMock.mockReset())
  it('повторяет безопасный запрос после временной ошибки с Retry-After', async () => {
    fetchMock.mockResolvedValueOnce(json({}, 429, { 'retry-after': '0' }))
      .mockResolvedValueOnce(json({result: { tracks: { results: [{ id: 1, title: 'Трек' }] } } }))
    const result = await new YandexMusicApi().search('token', 'запрос')
    expect(result.tracks[0].id).toBe('1')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  })
  it('не повторяет автоматически операцию изменения плейлиста', async () => {
    fetchMock.mockResolvedValueOnce(json({}, 503))
    await expect(new YandexMusicApi().createPlaylist('token', 1, 'Новый')).rejects.toMatchObject({code: 'server'})
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('не выдаёт повреждённый или пустой ответ за истёкший OAuth', async () => {
    fetchMock.mockResolvedValueOnce(new Response('oops', { status: 200 }))
    await expect(new YandexMusicApi().search('token', 'запрос')).rejects.toMatchObject({code: 'server'})
    fetchMock.mockResolvedValueOnce(json({}))
    await expect(new YandexMusicApi().search('token', 'запрос')).rejects.toMatchObject({code: 'server'})
    fetchMock.mockResolvedValueOnce(json({}, 401))
    await expect(new YandexMusicApi().search('token', 'запрос')).rejects.toMatchObject({code: 'unauthorized'})
  })
})
