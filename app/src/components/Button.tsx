import { ActivityIndicator, Pressable, type ViewStyle } from 'react-native'
import { space, themed, TOUCH, useColors } from '@/theme'
import { Txt } from './Txt'

interface Props {
  label: string
  onPress: () => void
  kind?: 'primary' | 'plain' | 'danger'
  disabled?: boolean
  busy?: boolean
  style?: ViewStyle
}

export function Button({ label, onPress, kind = 'primary', disabled = false, busy = false, style }: Props) {
  const colors = useColors()
  const styles = useStyles()
  const off = disabled || busy
  const textColor = kind === 'primary' ? colors.onFill : kind === 'danger' ? colors.lost : colors.accent
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        kind === 'primary' && styles.primary,
        kind === 'primary' && disabled && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={textColor} /> : <Txt kind="strong" color={textColor} style={styles.label}>{label}</Txt>}
    </Pressable>
  )
}

const useStyles = themed((colors) => ({
  base: { minHeight: TOUCH, paddingHorizontal: space.m, paddingVertical: space.s, justifyContent: 'center', alignItems: 'center' },
  primary: { backgroundColor: colors.fill, borderRadius: 6 },
  disabled: { backgroundColor: colors.fillOff },
  pressed: { opacity: 0.75 },
  label: { textAlign: 'center' },
}))
