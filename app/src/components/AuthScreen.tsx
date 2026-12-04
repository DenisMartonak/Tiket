import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { space, themed } from '@/theme'
import { LanguagePicker } from './LanguagePicker'
import { SlipPaper } from './SlipPaper'
import { Txt } from './Txt'

export function AuthScreen({ children }: { children: ReactNode }) {
  const styles = useStyles()
  const { t } = useTranslation()
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <SlipPaper>
            <Txt kind="bigNumber">Tiket</Txt>
            <Txt>{t('auth.tagline')}</Txt>
          </SlipPaper>
          <View style={styles.form}>{children}</View>
          <LanguagePicker />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const useStyles = themed((colors) => ({
  screen: { flex: 1, backgroundColor: colors.ice },
  content: { padding: space.l, gap: space.l, flexGrow: 1, width: '100%', maxWidth: 480, alignSelf: 'center' },
  form: { gap: space.m },
}))
