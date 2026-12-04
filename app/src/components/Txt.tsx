import { StyleSheet, Text, type TextProps } from 'react-native'
import { fonts, useColors } from '@/theme'

interface Props extends TextProps {
  kind?: 'title' | 'heading' | 'body' | 'strong' | 'small' | 'number' | 'bigNumber'
  color?: string
}

export function Txt({ kind = 'body', color, style, ...rest }: Props) {
  const colors = useColors()
  return <Text maxFontSizeMultiplier={1.6} style={[styles[kind], { color: color ?? colors.ink }, style]} {...rest} />
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.strong, fontSize: 26, lineHeight: 32 },
  heading: { fontFamily: fonts.strong, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 22 },
  strong: { fontFamily: fonts.strong, fontSize: 16, lineHeight: 22 },
  small: { fontFamily: fonts.body, fontSize: 14, lineHeight: 19 },
  number: { fontFamily: fonts.number, fontSize: 22, lineHeight: 26, fontVariant: ['tabular-nums'] },
  bigNumber: { fontFamily: fonts.number, fontSize: 40, lineHeight: 44, fontVariant: ['tabular-nums'] },
})
