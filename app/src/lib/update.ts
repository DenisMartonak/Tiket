import AsyncStorage from '@react-native-async-storage/async-storage'
import Constants from 'expo-constants'
import { create } from 'zustand'
import { updater } from '../../modules/updater'

const REPO = 'DenisMartonak/Tiket'
const FILES = `https://github.com/${REPO}/releases/download/`
const LAST_CHECK = 'update.lastCheck'
const EVERY = 12 * 3_600_000

export const appVersion = Constants.expoConfig?.version ?? ''
export const canUpdate = updater !== null

interface Release {
  version: string
  apk: string
  sums: string
}

interface UpdateState {
  phase: 'idle' | 'offer' | 'permission' | 'downloading' | 'ready' | 'failed'
  release: Release | null
  /** 0 to 1 */
  progress: number
  /** Translation key, when failed. */
  problem?: string
}

export const useUpdate = create<UpdateState>(() => ({ phase: 'idle', release: null, progress: 0 }))

const parts = (version: string) => (/^\d+\.\d+\.\d+$/.test(version) ? version.split('.').map(Number) : null)

export function isNewer(version: string, than: string): boolean {
  const a = parts(version)
  const b = parts(than)
  if (!a || !b) return false
  const i = a.findIndex((n, index) => n !== b[index])
  return i >= 0 && a[i] > b[i]
}

function parseRelease(json: any): Release | null {
  if (json?.draft || json?.prerelease || typeof json?.tag_name !== 'string') return null
  const version = json.tag_name.replace(/^v/, '')
  const file = (name: string): string | undefined =>
    json.assets?.find?.((a: any) => a?.name === name && String(a.browser_download_url).startsWith(FILES))?.browser_download_url
  const apk = file(`tiket-${version}.apk`)
  const sums = file('SHA256SUMS')
  return apk && sums ? { version, apk, sums } : null
}

/** Offers a newer release if there is one. */
export async function checkNow(): Promise<'available' | 'latest' | 'failed'> {
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
    if (response.status === 404) return 'latest'
    if (!response.ok) return 'failed'
    const release = parseRelease(await response.json())
    if (!release || !isNewer(release.version, appVersion)) return 'latest'
    useUpdate.setState({ phase: 'offer', release, progress: 0 })
    return 'available'
  } catch {
    return 'failed'
  }
}

export async function checkAtStartup(now = Date.now()) {
  if (!canUpdate) return
  const last = Number(await AsyncStorage.getItem(LAST_CHECK).catch(() => null))
  if (last && now >= last && now - last < EVERY) return
  await AsyncStorage.setItem(LAST_CHECK, String(now)).catch(() => {})
  await checkNow()
}

export const dismissUpdate = () => useUpdate.setState({ phase: 'idle' })

export async function installUpdate() {
  const { release, phase } = useUpdate.getState()
  if (!updater || !release || phase === 'downloading') return
  if (!updater.canInstall()) {
    useUpdate.setState({ phase: 'permission' })
    // Android may close the app when the permission is given. The next start must then ask again.
    await AsyncStorage.removeItem(LAST_CHECK).catch(() => {})
    return
  }
  try {
    if (phase !== 'ready') {
      useUpdate.setState({ phase: 'downloading', progress: 0 })
      await download(release)
      useUpdate.setState({ phase: 'ready' })
    }
    await updater.install()
  } catch (error) {
    const network = (error as { code?: string })?.code === 'ERR_UPDATE_NETWORK' || error instanceof TypeError
    useUpdate.setState({ phase: 'failed', problem: network ? 'errors.network' : 'update.badFile' })
  }
}

async function download({ apk, sums }: Release) {
  const response = await fetch(sums)
  if (!response.ok) throw new TypeError('no checksums')
  const name = apk.slice(apk.lastIndexOf('/') + 1)
  const line = (await response.text()).split('\n').find((l) => l.trim().endsWith(` ${name}`))
  const sha256 = line?.match(/^[0-9a-f]{64}(?= )/i)?.[0]
  if (!sha256) throw new Error('no checksum for this file')
  const listener = updater!.addListener('progress', ({ fraction }) => useUpdate.setState({ progress: fraction }))
  try {
    await updater!.download(apk, sha256)
  } finally {
    listener.remove()
  }
}
