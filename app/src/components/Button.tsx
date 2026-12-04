import { ActivityIndicator, Pressable, StyleSheet, type ViewStyle } from 'react-native'
import { colors, space, TOUCH } from '@/theme'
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
  const off = disabled || busy
  const textColor = kind === 'primary' ? colors.white : kind === 'danger' ? colors.lost : colors.rink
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

const styles = StyleSheet.create({
  base: { minHeight: TOUCH, paddingHorizontal: space.m, paddingVertical: space.s, justifyContent: 'center', alignItems: 'center' },
  primary: { backgroundColor: colors.rink, borderRadius: 6 },
  disabled: { backgroundColor: '#7C8CA3' },
  pressed: { opacity: 0.75 },
  label: { textAlign: 'center' },
})
