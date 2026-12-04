import { Pressable, View } from 'react-native'
import { space, themed, TOUCH, useColors } from '@/theme'
import { Txt } from './Txt'

interface Props<T extends string> {
  label: string
  options: { value: T; name: string }[]
  value: T
  onChange: (value: T) => void
}

/** A few options, one of them chosen. */
export function Choices<T extends string>({ label, options, value, onChange }: Props<T>) {
  const colors = useColors()
  const styles = useStyles()
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const chosen = o.value === value
        return (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: chosen }} accessibilityLabel={o.name}
            onPress={() => onChange(o.value)} style={[styles.item, chosen && styles.chosen]}>
            <Txt kind={chosen ? 'strong' : 'body'} color={chosen ? colors.onFill : colors.ink}>{o.name}</Txt>
          </Pressable>
        )
      })}
    </View>
  )
}

const useStyles = themed((colors) => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  item: { minHeight: TOUCH, paddingHorizontal: space.m, justifyContent: 'center', borderRadius: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  chosen: { backgroundColor: colors.fill, borderColor: colors.fill },
}))
