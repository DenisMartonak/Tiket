import { SofiaSans_400Regular, SofiaSans_700Bold } from '@expo-google-fonts/sofia-sans'
import { SofiaSansExtraCondensed_700Bold } from '@expo-google-fonts/sofia-sans-extra-condensed'
import { QueryClientProvider } from '@tanstack/react-query'
import { useFonts } from 'expo-font'
import * as Notifications from 'expo-notifications'
import { Stack, useRouter } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AppState, Platform } from 'react-native'
import { FirstStart } from '@/components/FirstStart'
import { UpdatePrompt } from '@/components/UpdatePrompt'
import { loadLanguage } from '@/i18n'
import { refreshPoints } from '@/lib/api'
import { loadAppearance, useAppearance, useScheme } from '@/lib/appearance'
import { syncPushToken, ticketFromResponse } from '@/lib/push'
import { queryClient } from '@/lib/query'
import { startSession, useSession } from '@/lib/session'
import { supabase } from '@/lib/supabase'
import { checkAtStartup } from '@/lib/update'
import { fonts, useColors } from '@/theme'

void SplashScreen.preventAutoHideAsync()
const native = Platform.OS !== 'web'

if (native) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  })
}

export default function RootLayout() {
  const colors = useColors()
  const { t, i18n } = useTranslation()
  const { userId, loading } = useSession()
  const scheme = useScheme()
  const asked = useAppearance((s) => s.asked)
  const [settingsReady, setSettingsReady] = useState(false)
  const [fontsReady, fontError] = useFonts({ SofiaSans_400Regular, SofiaSans_700Bold, SofiaSansExtraCondensed_700Bold })
  const ready = settingsReady && (fontsReady || !!fontError) && !loading

  useEffect(() => {
    void Promise.allSettled([loadLanguage(), loadAppearance()]).then(() => setSettingsReady(true))
    return startSession()
  }, [])

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync()
  }, [ready])

  // Android pauses timers in the background, so the session and the data are refreshed on return.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void supabase.auth.startAutoRefresh()
        void refreshPoints()
      } else {
        void supabase.auth.stopAutoRefresh()
      }
    })
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    if (native && ready && userId) void syncPushToken()
  }, [ready, userId, i18n.language])

  useEffect(() => {
    if (ready && asked) void checkAtStartup()
  }, [ready, asked])

  // Behind the screens: seen while the keyboard opens or a screen slides in.
  useEffect(() => {
    if (native) void SystemUI.setBackgroundColorAsync(colors.ice)
  }, [colors])

  if (!ready) return null
  const statusBar = <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
  if (!asked) return <>{statusBar}<FirstStart /></>
  return (
    <QueryClientProvider client={queryClient}>
      {statusBar}
      <UpdatePrompt />
      {native && <NotificationTaps signedIn={!!userId} />}
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.ice },
          headerTintColor: colors.ink,
          headerTitleStyle: { fontFamily: fonts.strong },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.ice },
        }}
      >
        <Stack.Protected guard={!!userId}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="slip" options={{ title: t('slip.title'), presentation: 'modal' }} />
          <Stack.Screen name="ticket/[id]" options={{ title: t('slip.title') }} />
          <Stack.Screen name="player/[id]" options={{ title: '' }} />
        </Stack.Protected>
        <Stack.Protected guard={!userId}>
          <Stack.Screen name="(auth)/sign-in" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)/sign-up" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </QueryClientProvider>
  )
}

/** Opens the ticket of a tapped notification, after sign-in if necessary. */
function NotificationTaps({ signedIn }: { signedIn: boolean }) {
  const router = useRouter()
  const response = Notifications.useLastNotificationResponse()

  useEffect(() => {
    const ticketId = ticketFromResponse(response)
    if (!signedIn || !ticketId) return
    void Notifications.clearLastNotificationResponseAsync()
    void refreshPoints()
    router.push(`/ticket/${ticketId}`)
  }, [response, signedIn, router])

  useEffect(() => {
    const subscription = Notifications.addNotificationReceivedListener(() => void refreshPoints())
    return () => subscription.remove()
  }, [])
  return null
}
