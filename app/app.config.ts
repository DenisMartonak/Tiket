import type { ExpoConfig } from 'expo/config'
import { existsSync } from 'fs'
import { join } from 'path'

// Notifications need this file from Firebase. Without it the app still builds and works.
const firebase = './google-services.json'
const push = existsSync(join(__dirname, firebase))

// The only place to change for a release. 1.2.3 becomes the version code 10203, which Android needs to grow.
const version = '1.2.1'
const [major, minor, patch] = version.split('.').map(Number)

const config: ExpoConfig = {
  name: 'Tiket',
  slug: 'betting-game',
  scheme: 'tiket',
  version,
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  backgroundColor: '#EAF1F6',
  android: {
    package: 'sk.tiket.bettinggame',
    versionCode: major * 10000 + minor * 100 + patch,
    adaptiveIcon: { backgroundColor: '#1B4FA8', foregroundImage: './assets/adaptive-icon.png' },
    // The picture picker needs none of these.
    blockedPermissions: ['android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.CAMERA', 'android.permission.RECORD_AUDIO', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE'],
    ...(push ? { googleServicesFile: firebase } : {}),
  },
  extra: { push },
  web: { bundler: 'metro', output: 'single' },
  plugins: [
    'expo-router',
    'expo-font',
    'expo-image',
    ['expo-localization', { supportedLocales: ['sk', 'cs', 'en', 'de', 'hu'] }],
    ['expo-splash-screen', { backgroundColor: '#EAF1F6', image: './assets/splash.png', imageWidth: 160, dark: { backgroundColor: '#0D1826', image: './assets/splash.png' } }],
    ['expo-notifications', { icon: './assets/notification.png', color: '#1B4FA8', defaultChannel: 'results' }],
  ],
}

export default config
