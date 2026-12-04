import { useTranslation } from 'react-i18next'
import { ScrollView } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { previewAppearance, setAppearance, useAppearance } from '@/lib/appearance'
import { space, themed, useColors } from '@/theme'
import { Button } from './Button'
import { SlipPaper } from './SlipPaper'
import { ThemePicker } from './ThemePicker'
import { Txt } from './Txt'

/** Asked once, before anything else. The screen itself shows what each answer looks like. */
export function FirstStart() {
  const { t } = useTranslation()
  const colors = useColors()
  const styles = useStyles()
  const choice = useAppearance((s) => s.choice)
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <SlipPaper>
          <Txt kind="bigNumber">Tiket</Txt>
          <Txt>{t('auth.tagline')}</Txt>
        </SlipPaper>
        <Txt kind="title">{t('theme.question')}</Txt>
        <ThemePicker onChange={previewAppearance} />
        <Txt kind="small" color={colors.mute}>{t('theme.later')}</Txt>
        <Button label={t('theme.continue')} onPress={() => void setAppearance(choice)} />
      </ScrollView>
    </SafeAreaView>
  )
}

const useStyles = themed((colors) => ({
  screen: { flex: 1, backgroundColor: colors.ice },
  content: { padding: space.l, gap: space.l, flexGrow: 1, width: '100%', maxWidth: 480, alignSelf: 'center' },
}))
