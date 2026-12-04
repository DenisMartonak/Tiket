import { useTranslation } from 'react-i18next'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { errorKey } from '@/lib/errors'
import { space, useColors } from '@/theme'
import { Button } from './Button'
import { Txt } from './Txt'

interface Props {
  kind: 'loading' | 'empty' | 'error'
  text?: string
  error?: unknown
  action?: { label: string; onPress: () => void }
  onRetry?: () => void
}

export function StateMessage({ kind, text, error, action, onRetry }: Props) {
  const colors = useColors()
  const { t } = useTranslation()
  if (kind === 'loading') {
    return (
      <View style={styles.box}>
        <ActivityIndicator size="large" color={colors.accent} accessibilityLabel={t('common.loading')} />
      </View>
    )
  }
  return (
    <View style={styles.box} accessibilityRole={kind === 'error' ? 'alert' : undefined}>
      <Txt style={styles.text}>{text ?? t(errorKey(error))}</Txt>
      {onRetry && <Button label={t('common.retry')} onPress={onRetry} />}
      {action && <Button label={action.label} onPress={action.onPress} />}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { padding: space.l, gap: space.m, alignItems: 'center' },
  text: { textAlign: 'center', maxWidth: 320 },
})
