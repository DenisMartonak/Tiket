import { StyleSheet, TextInput, type TextInputProps, View } from 'react-native'
import { colors, fonts, space, TOUCH } from '@/theme'
import { Txt } from './Txt'

interface Props extends TextInputProps {
  label: string
  error?: string | null
}

export function Field({ label, error, style, ...rest }: Props) {
  return (
    <View style={styles.box}>
      <Txt kind="strong">{label}</Txt>
      <TextInput accessibilityLabel={label} style={[styles.input, !!error && styles.wrong, style]} {...rest} />
      {error ? <Txt kind="small" color={colors.lost} accessibilityRole="alert">{error}</Txt> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { gap: space.xs },
  input: {
    minHeight: TOUCH, borderWidth: 1.5, borderColor: colors.mute, borderRadius: 6, paddingHorizontal: space.m,
    backgroundColor: colors.white, color: colors.ink, fontFamily: fonts.body, fontSize: 16,
  },
  wrong: { borderColor: colors.lost },
})
