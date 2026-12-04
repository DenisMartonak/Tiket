import { Tabs } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon, type IconName } from '@/components/Icon'
import { fonts, useColors } from '@/theme'

export default function TabsLayout() {
  const colors = useColors()
  const { t } = useTranslation()
  const { bottom } = useSafeAreaInsets()
  const tab = (name: IconName) => ({
    title: t(`tabs.${name}`),
    tabBarIcon: ({ color }: { color: unknown }) => <Icon name={name} color={String(color)} />,
  })
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.ice },
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: fonts.strong, fontSize: 24, color: colors.ink },
        headerTitleAlign: 'left',
        sceneStyle: { backgroundColor: colors.ice },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.mute,
        tabBarLabelStyle: { fontFamily: fonts.strong, fontSize: 12, lineHeight: 18 },
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.line, height: 64 + bottom, paddingTop: 4, paddingBottom: 6 + bottom },
      }}
    >
      <Tabs.Screen name="index" options={tab('matches')} />
      <Tabs.Screen name="bets" options={tab('bets')} />
      <Tabs.Screen name="leaderboard" options={tab('leaderboard')} />
      <Tabs.Screen name="profile" options={tab('profile')} />
    </Tabs>
  )
}
