import { Image } from 'expo-image'
import { useState } from 'react'
import { View } from 'react-native'
import { initialOf } from '@/lib/format'
import { avatarUrl } from '@/lib/supabase'
import { fonts } from '@/theme'
import { Txt } from './Txt'

const CIRCLES = ['#1B4FA8', '#146B43', '#B3202F', '#7A3E9D', '#A34A00', '#0B6E7F']

interface Props {
  name: string
  path: string | null
  size?: number
}

export function Avatar({ name, path, size = 40 }: Props) {
  const [broken, setBroken] = useState<string | null>(null)
  const round = { width: size, height: size, borderRadius: size / 2 }
  if (path && broken !== path) {
    return <Image source={avatarUrl(path)} style={round} contentFit="cover" onError={() => setBroken(path)} accessibilityLabel={name} />
  }
  const colour = CIRCLES[Array.from(name).reduce((sum, c) => sum + (c.codePointAt(0) ?? 0), 0) % CIRCLES.length]
  return (
    <View style={[round, { backgroundColor: colour, alignItems: 'center', justifyContent: 'center' }]}
      accessible accessibilityLabel={name}>
      <Txt allowFontScaling={false} color="#FFFFFF" style={{ fontFamily: fonts.strong, fontSize: size * 0.48, lineHeight: size * 0.62 }}>
        {initialOf(name)}
      </Txt>
    </View>
  )
}
