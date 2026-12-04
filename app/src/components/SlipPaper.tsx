import { type ReactNode, useState } from 'react'
import { StyleSheet, View, type ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { paper, PaperContext, space } from '@/theme'

const TOOTH = 10

/** Yellow betting-slip paper, torn off along the perforation at the bottom. */
export function SlipPaper({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const [width, setWidth] = useState(0)
  const teeth = Math.max(1, Math.round(width / TOOTH))
  const step = width / teeth
  const edge = Array.from({ length: teeth }, (_, i) => `L${(i + 0.5) * step} 6 L${(i + 1) * step} 0`).join(' ')
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={[styles.paper, style]}>
        <PaperContext.Provider value={paper}>{children}</PaperContext.Provider>
      </View>
      {width > 0 && (
        <Svg width={width} height={6} style={styles.edge}>
          <Path d={`M0 0 ${edge} Z`} fill={paper.slip} />
        </Svg>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  paper: { backgroundColor: paper.slip, padding: space.m, gap: space.s },
  edge: { marginTop: -0.5 },
})
