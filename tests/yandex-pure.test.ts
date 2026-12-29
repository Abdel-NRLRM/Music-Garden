import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  SIGN_SALT,
  buildLikeId,
  buildStreamUrlFromXml,
  makeCoverUrl,
  orderTracksByRefs,
  parseAccountStatus,
  parseAlbumTracks,
  parseArtistTracks,
  parseDislikedIds,
  parseLyricsText,
  parsePlaylistDetail,
  parsePlaylistsList,
  parsePlaylistSummary,
  parseSearchResult,
  parseTrackShortRefs,
  parseWaveBatch,
  pickDownloadInfo
} from '../src/main/api/yandex-pure'
import { SettingsStore } from '../src/main/store'

describe('разбор ответов Яндекс Музыки', () => {
  it('собирает URL обложки с нужным размером', () => {
    expect(makeCoverUrl('avatars.yandex.net/get-music-content/1/%%', '400x400')).toBe(
      'https://avatars.yandex.net/get-music-content/1/400x400'
    )
    expect(makeCoverUrl('//avatars.yandex.net/a', '1000x1000')).toBe('https://avatars.yandex.net/a')
    expect(makeCoverUrl('', '400x400')).toBeNull()
  })

  it('разбирает поиск: треки, альбомы и исполнителей', () => {
    const parsed = parseSearchResult({
      tracks: {
        results: [
          {
            id: 101,
            title: 'Тестовый трек',
            artists: [{ id: 7, name: 'Исполнитель' }],
            albums: [{ id: 55, title: 'Альбом', coverUri: 'avatars.yandex.net/album/%%' }],
            durationMs: 185000,
            available: true
          },
          { id: 'broken-without-title', title: 'Без обложки' }
        ]
      },
      albums: {
        results: [{ id: 55, title: 'Альбом', year: 2024, artists: [{ id: 7, name: 'Исполнитель' }], coverUri: 'avatars.yandex.net/a/%%' }]
      },
      artists: {
        results: [{ id: 7, name: 'Исполнитель', cover: { uri: 'avatars.yandex.net/artist/%%' } }]
      }
    })

    expect(parsed.tracks).toHaveLength(2)
    expect(parsed.tracks[0]).toMatchObject({
      id: '101',
      title: 'Тестовый трек',
      albumId: '55',
      albumTitle: 'Альбом',
      durationMs: 185000,
      coverUrl: 'https://avatars.yandex.net/album/400x400'
    })
    expect(parsed.tracks[0].artists[0]).toEqual({ id: '7', name: 'Исполнитель' })
    expect(parsed.albums[0]).toMatchObject({ id: '55', year: 2024 })
    expect(parsed.artists[0]).toMatchObject({ id: '7', name: 'Исполнитель' })
  })

  it('разбирает аккаунт и наличие Плюса', () => {
    const account = parseAccountStatus({
      account: { uid: 42, login: 'tester', displayName: 'Тестер' },
      plus: { hasPlus: true }
    })
    expect(account).toMatchObject({ uid: 42, login: 'tester', displayName: 'Тестер', hasPlus: true })
    expect(() => parseAccountStatus({})).toThrow()
  })

  it('выбирает поток под запрошенное качество', () => {
    const items = [
      { codec: 'flac', bitrateKbps: 0, downloadInfoUrl: 'https://a/flac' },
      { codec: 'aac', bitrateKbps: 256, downloadInfoUrl: 'https://a/aac' },
      { codec: 'mp3', bitrateKbps: 128, downloadInfoUrl: 'https://a/mp3' },
      { codec: 'mp3', bitrateKbps: 320, downloadInfoUrl: 'https://a/mp3-320' }
    ]
    expect(pickDownloadInfo(items, 'low').codec).toBe('mp3')
    expect(pickDownloadInfo(items, 'low').bitrateKbps).toBe(128)
    expect(pickDownloadInfo(items, 'normal').bitrateKbps).toBe(256)
    expect(pickDownloadInfo(items, 'high').bitrateKbps).toBe(320)
    expect(pickDownloadInfo(items, 'lossless').codec).toBe('flac')
    expect(() => pickDownloadInfo([], 'high')).toThrow()
  })

  it('собирает подписанную CDN-ссылку из XML', () => {
    const xml = '<download-info><host>cdn.example</host><path>/path/file.mp3</path><ts>123</ts><s>abc</s></download-info>'
    const sign = createHash('md5').update(`${SIGN_SALT}path/file.mp3abc`).digest('hex')
    expect(buildStreamUrlFromXml(xml)).toBe(`https://cdn.example/get-mp3/${sign}/123/path/file.mp3`)
    expect(() => buildStreamUrlFromXml('<xml/>')).toThrow()
  })

  it('разбирает ссылки лайков и собирает идентификатор для API', () => {
    const refs = parseTrackShortRefs({
      library: {
        tracks: [
          { id: 101, album_id: 55 },
          { id: 202, albumId: '77' },
          { id: '303' },
          { id: '404:88' }
        ]
      }
    })
    expect(refs).toEqual([
      { id: '101', albumId: '55' },
      { id: '202', albumId: '77' },
      { id: '303', albumId: null },
      { id: '404', albumId: '88' }
    ])
    expect(parseTrackShortRefs({ library: { tracks: [{ id: '909:12' }] } })[0]).toEqual({ id: '909', albumId: '12' })
    expect(parseTrackShortRefs({ library: {} })).toEqual([])
    expect(parseDislikedIds({ library: { tracks: [{ id: 101, album_id: 55 }, { id: '101:99' }, { id: '202' }] } })).toEqual(['101', '202'])
    expect(buildLikeId('101', '55')).toBe('101:55')
    expect(buildLikeId('101', null)).toBe('101')
    expect(buildLikeId('101:55', '99')).toBe('101:55')
  })

  it('разбирает плейлисты и определяет свои', () => {
    const summary = parsePlaylistSummary(
      {
        kind: 1003,
        title: 'Вечер в саду',
        trackCount: 12,
        cover: { uri: 'avatars.yandex.net/playlist/%%' },
        owner: { uid: 42, name: 'Тестер' },
        playlistUuid: 'uuid-1'
      },
      42
    )
    expect(summary).toEqual({
      kind: '1003',
      uuid: 'uuid-1',
      title: 'Вечер в саду',
      trackCount: 12,
      coverUrl: 'https://avatars.yandex.net/playlist/400x400',
      ownerName: 'Тестер',
      ownerUid: 42,
      isOwn: true,
      description: null
    })
    expect(parsePlaylistSummary({ kind: 1, title: 'Чужой', owner: { uid: 7, login: 'other' } }, 42)).toMatchObject({
      isOwn: false,
      ownerName: 'other'
    })
    expect(parsePlaylistSummary({ title: 'Без kind' }, 42)).toBeNull()
    expect(parsePlaylistsList([{ kind: 'daily', title: 'Плейлист дня' }, { title: 'broken' }], 42)).toHaveLength(1)

    const detail = parsePlaylistDetail(
      { kind: '3', title: 'Прогулка', tracks: [{ id: 10, album_id: 20 }, { id: '11:21' }] },
      42
    )
    expect(detail?.trackRefs).toEqual([{ id: '10', albumId: '20' }, { id: '11', albumId: '21' }])
    expect(parsePlaylistDetail({ title: 'Нет kind' }, 42)).toBeNull()
  })

  it('сохраняет серверные позиции и недоступные треки плейлиста', () => {
    const detail = parsePlaylistDetail({ kind: 3, title: 'Плейлист', revision: 7,
      tracks: [{ id: '1:11' }, {}, { id: '2:22' }, { id: '3:33' }] }, 42)!
    expect(detail.positions).toEqual([0, 2, 3])
    expect(detail.rawTrackCount).toBe(4)
    expect(detail.revision).toBe(7)
    const tracks = orderTracksByRefs([{ id: 2, title: 'Трек', albums: [{ id: 22 }] }], detail.trackRefs, { preserveMissing: true })
    expect(tracks.map(track => [track.id, track.available])).toEqual([['1', false], ['2', true], ['3', false]])
  })

  it('разбирает многодисковые альбомы и страницы исполнителей', () => {
    expect(parseAlbumTracks({ volumes: [[{ id: 1 }], [{ id: 2 }]] }).map(track => track.id)).toEqual(['1', '2'])
    expect(parseArtistTracks({ tracks: [{ id: 3 }] }).map(track => track.id)).toEqual(['3'])
  })

  it('разбирает волну и текст песни', () => {
    const wave = parseWaveBatch({
      radioSessionId: 'session-1',
      batchId: 'batch-1',
      sequence: [
        { type: 'track', track: { id: 1, title: 'Волна', artists: [{ id: 2, name: 'Исполнитель' }], albums: [{ id: 3, title: 'Альбом' }], durationMs: 2000 } },
        { type: 'ad' }
      ],
      terminated: false
    })
    expect(wave).toMatchObject({ sessionId: 'session-1', batchId: 'batch-1', terminated: false, unknownSession: false })
    expect(wave.tracks.map((track) => track.title)).toEqual(['Волна'])
    expect(parseWaveBatch({ unknownSession: true }).unknownSession).toBe(true)

    const lrc = parseLyricsText('[ar:Группа]\n[00:01.50]Первая строка\n[00:12.123][00:20.00]Припев', '1')
    expect(lrc.synced).toBe(true)
    expect(lrc.lines).toEqual([
      { timeMs: 1500, text: 'Первая строка' },
      { timeMs: 12123, text: 'Припев' },
      { timeMs: 20000, text: 'Припев' }
    ])
    const plain = parseLyricsText('Обычный текст\n\nВторая строка', '2')
    expect(plain.synced).toBe(false)
    expect(plain.lines).toEqual([{ timeMs: null, text: 'Обычный текст' }, { timeMs: null, text: 'Вторая строка' }])
  })

  it('упорядочивает полные треки по ссылкам плейлиста или лайков', () => {
    const refs = [
      { id: '10', albumId: '20' },
      { id: '11', albumId: '21' },
      { id: 'missing', albumId: null }
    ]
    const tracks = orderTracksByRefs(
      [
        { id: 11, title: 'Второй', albums: [{ id: 21, title: 'Альбом Б' }], artists: [], durationMs: 1000 },
        { id: 10, title: 'Первый', albums: [{ id: 20, title: 'Альбом А' }], artists: [], durationMs: 2000 }
      ],
      refs
    )
    expect(tracks.map((track) => track.title)).toEqual(['Первый', 'Второй'])
  })
})

describe('настройки', () => {
  const dirs: string[] = []
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  it('хранит значения, ограничивает громкость и переживает перезапуск', () => {
    const dir = mkdtempSync(join(tmpdir(), 'musicgarden-settings-'))
    dirs.push(dir)
    const store = new SettingsStore(dir)
    const expectedBase = {
      volume: 1,
      quality: 'lossless',
      accent: 'sage',
      calmBackground: true,
      waveDiversity: 'discover',
      waveLanguage: 'russian',
      equalizerEnabled: true,
      equalizerBands: [4, 2, 0, -1, 3, 5]
    } as const
    expect(store.get()).toEqual({
      volume: 0.8,
      quality: 'high',
      accent: 'peach',
      calmBackground: false,
      waveDiversity: 'default',
      waveLanguage: 'any',
      equalizerEnabled: false,
      equalizerBands: [0, 0, 0, 0, 0, 0]
    })
    expect(store.update({ volume: 5, quality: 'lossless', accent: 'sage', calmBackground: true, waveDiversity: 'discover', waveLanguage: 'russian', equalizerEnabled: true, equalizerBands: [4, 2, 0, -1, 3, 5] })).toEqual(expectedBase)
    expect(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))).toEqual(expectedBase)
    expect(new SettingsStore(dir).get()).toEqual(expectedBase)
    // Некорректные значения из старого/битого файла не ломают настройки.
    store.update({ accent: 'unknown' as never, calmBackground: 'yes' as never, waveDiversity: 'bad' as never, waveLanguage: 'bad' as never, equalizerBands: [1, 2] as never })
    expect(store.get()).toMatchObject({ accent: 'sage', calmBackground: true, waveDiversity: 'discover', waveLanguage: 'russian', equalizerBands: [4, 2, 0, -1, 3, 5] })
    expect(store.update({ equalizerBands: [99, -99, 1.4, 2.6, 0, 3] }).equalizerBands).toEqual([12, -12, 1, 3, 0, 3])
  })
})
