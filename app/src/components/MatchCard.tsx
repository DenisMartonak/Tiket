import { useTranslation } from 'react-i18next'
import { Pressable, View } from 'react-native'
import { currentLanguage } from '@/i18n'
import type { Match } from '@/lib/api'
import { formatKickoff, formatOdds } from '@/lib/format'
import type { Pick } from '@/lib/slip'
import { space, themed, useColors } from '@/theme'
import { Txt } from './Txt'

const PICKS: { pick: Pick; sign: string }[] = [{ pick: 'home', sign: '1' }, { pick: 'draw', sign: 'X' }, { pick: 'away', sign: '2' }]

interface Props {
  match: Match
  picked: Pick | null
  onPick: (pick: Pick) => void
}

export function MatchCard({ match, picked, onPick }: Props) {
  const colors = useColors()
  const styles = useStyles()
  const { t } = useTranslation()
  const lang = currentLanguage()
  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <Txt kind="strong" style={styles.teams}>{match.home} – {match.away}</Txt>
        <Txt kind="small" color={colors.mute}>{formatKickoff(match.startsAt, lang)}</Txt>
      </View>
      <View style={styles.odds}>
        {PICKS.map(({ pick, sign }) => {
          const chosen = picked === pick
          const color = chosen ? colors.onFill : colors.ink
          const odds = formatOdds(match.odds[pick], lang)
          return (
            <Pressable key={pick} accessibilityRole="button" accessibilityState={{ selected: chosen }}
              accessibilityLabel={`${match.home} – ${match.away}, ${t(`pick.${pick}`)}, ${odds}`}
              onPress={() => onPick(pick)} style={({ pressed }) => [styles.button, chosen && styles.chosen, pressed && styles.pressed]}>
              <Txt kind="small" color={color}>{sign}</Txt>
              <Txt kind="number" color={color}>{odds}</Txt>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

const useStyles = themed((colors) => ({
  card: { backgroundColor: colors.card, paddingHorizontal: space.m, paddingVertical: 12, gap: space.s, borderBottomWidth: 1, borderColor: colors.line },
  heading: { gap: 2 },
  teams: { flexShrink: 1 },
  odds: { flexDirection: 'row', gap: space.s },
  button: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, backgroundColor: colors.ice, borderRadius: 6 },
  chosen: { backgroundColor: colors.fill },
  pressed: { opacity: 0.7 },
}))
