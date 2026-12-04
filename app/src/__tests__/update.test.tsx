import AsyncStorage from '@react-native-async-storage/async-storage'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import '@/i18n'
import { UpdatePrompt } from '@/components/UpdatePrompt'
import en from '@/i18n/locales/en.json'
import { checkAtStartup, checkNow, installUpdate, isNewer, useUpdate } from '@/lib/update'

const mockNative = { canInstall: jest.fn(), openInstallSettings: jest.fn(), download: jest.fn(), install: jest.fn(), addListener: jest.fn(() => ({ remove: jest.fn() })) }
jest.mock('../../modules/updater', () => ({ get updater() { return mockNative } }))
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.2.0' } } }))

const SUM = 'a'.repeat(64)
const url = (name: string) => `https://github.com/DenisMartonak/Tiket/releases/download/v1.3.0/${name}`
const release = (over: object = {}) => ({
  tag_name: 'v1.3.0', draft: false, prerelease: false,
  assets: ['tiket-1.3.0.apk', 'SHA256SUMS'].map((name) => ({ name, browser_download_url: url(name) })), ...over,
})
let api: { status: number; body: unknown }
let sums: string
const fetchMock = jest.fn(async (address: string) => {
  if (address.endsWith('SHA256SUMS')) return { ok: true, status: 200, text: async () => sums }
  if (api.status === 0) throw new TypeError('Network request failed')
  return { ok: api.status === 200, status: api.status, json: async () => api.body }
})

beforeEach(async () => {
  jest.clearAllMocks()
  global.fetch = fetchMock as any
  await AsyncStorage.clear()
  useUpdate.setState({ phase: 'idle', release: null, progress: 0 })
  api = { status: 200, body: release() }
  sums = `${SUM}  tiket-1.3.0.apk\n`
  mockNative.canInstall.mockReturnValue(true)
  mockNative.download.mockResolvedValue(undefined)
  mockNative.install.mockResolvedValue(undefined)
})
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }))

test.each([['1.2.1', '1.2.0', true], ['1.10.0', '1.9.9', true], ['1.2.0', '1.2.0', false], ['1.1.9', '1.2.0', false], ['2', '1.2.0', false], ['1.3.0-beta', '1.2.0', false]])(
  '%s newer than %s: %s', (a, b, yes) => expect(isNewer(a, b)).toBe(yes))

test('a newer release is offered', async () => {
  expect(await checkNow()).toBe('available')
  expect(fetchMock.mock.calls[0][0]).toBe('https://api.github.com/repos/DenisMartonak/Tiket/releases/latest')
  expect(useUpdate.getState()).toMatchObject({ phase: 'offer', release: { version: '1.3.0' } })
})

test.each([
  ['nothing is published yet', { status: 404, body: {} }],
  ['this is the latest', { status: 200, body: release({ tag_name: 'v1.2.0' }) }],
  ['it is a pre-release', { status: 200, body: release({ prerelease: true }) }],
  ['its files are not there yet', { status: 200, body: release({ assets: [] }) }],
  ['its files are somewhere else', { status: 200, body: release({ assets: ['tiket-1.3.0.apk', 'SHA256SUMS'].map((name) => ({ name, browser_download_url: `https://evil.test/${name}` })) }) }],
])('no offer when %s', async (_why, answer) => {
  api = answer
  expect(await checkNow()).toBe('latest')
  expect(useUpdate.getState().phase).toBe('idle')
})

test('at startup it looks at most every 12 hours, and silently', async () => {
  api = { status: 0, body: null }
  await checkAtStartup(1_000_000)
  expect(useUpdate.getState().phase).toBe('idle')
  await checkAtStartup(1_000_000 + 11 * 3_600_000)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  api = { status: 200, body: release() }
  await checkAtStartup(1_000_000 + 13 * 3_600_000)
  expect(useUpdate.getState().phase).toBe('offer')
  api = { status: 0, body: null }
  expect(await checkNow()).toBe('failed')
})

test('updating downloads with the published checksum, then installs', async () => {
  await checkNow()
  await render(<UpdatePrompt />)
  await press(en.update.install)
  await waitFor(() => expect(mockNative.install).toHaveBeenCalled())
  expect(mockNative.download).toHaveBeenCalledWith(url('tiket-1.3.0.apk'), SUM)
  // Android's own question was dismissed: it can be opened again without another download.
  await press(en.update.install)
  await waitFor(() => expect(mockNative.install).toHaveBeenCalledTimes(2))
  expect(mockNative.download).toHaveBeenCalledTimes(1)
})

test('without a checksum nothing is downloaded', async () => {
  sums = `${SUM}  something-else.apk\n`
  await checkNow()
  await render(<UpdatePrompt />)
  await press(en.update.install)
  expect(await screen.findByText(en.update.badFile)).toBeTruthy()
  expect(mockNative.download).not.toHaveBeenCalled()
})

test.each([['ERR_UPDATE_FILE', en.update.badFile], ['ERR_UPDATE_NETWORK', en.errors.network]])('%s is explained and can be tried again', async (code, text) => {
  mockNative.download.mockRejectedValueOnce(Object.assign(new Error('x'), { code }))
  await checkNow()
  await render(<UpdatePrompt />)
  await press(en.update.install)
  expect(await screen.findByText(text)).toBeTruthy()
  expect(mockNative.install).not.toHaveBeenCalled()
  await press(en.common.retry)
  await waitFor(() => expect(mockNative.install).toHaveBeenCalled())
})

test('Android must allow installing first, and the app says so', async () => {
  mockNative.canInstall.mockReturnValue(false)
  await checkNow()
  await render(<UpdatePrompt />)
  await press(en.update.install)
  expect(screen.getByText(en.update.permission)).toBeTruthy()
  await press(en.profile.openSettings)
  expect(mockNative.openInstallSettings).toHaveBeenCalled()
  expect(mockNative.download).not.toHaveBeenCalled()
})

test('"not now" closes it', async () => {
  await checkNow()
  await render(<UpdatePrompt />)
  await press(en.update.later)
  await act(async () => {})
  expect(useUpdate.getState().phase).toBe('idle')
})

test('if Android closes the app while the permission is given, the next start offers the update again', async () => {
  await checkAtStartup(1_000_000)
  mockNative.canInstall.mockReturnValue(false)
  await installUpdate()
  useUpdate.setState({ phase: 'idle', release: null })
  await checkAtStartup(1_060_000)
  expect(useUpdate.getState().phase).toBe('offer')
})
