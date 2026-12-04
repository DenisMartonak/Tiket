import { requireOptionalNativeModule } from 'expo'

interface Updater {
  canInstall(): boolean
  openInstallSettings(): Promise<void>
  /** Keeps the file only if the checksum, the app, its signature and its version are right. */
  download(url: string, sha256: string): Promise<void>
  /** Opens Android's own question about the last downloaded file. */
  install(): Promise<void>
  addListener(event: 'progress', listener: (event: { fraction: number }) => void): { remove(): void }
}

/** Null everywhere but in the Android app. */
export const updater = requireOptionalNativeModule<Updater>('TiketUpdater')
