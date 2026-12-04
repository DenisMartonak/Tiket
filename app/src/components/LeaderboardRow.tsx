import { useTranslation } from 'react-i18next'
import { Pressable, View } from 'react-native'
import { currentLanguage } from '@/i18n'
import type { LeaderboardRow as Row, Round } from '@/lib/api'
import { formatPoints } from '@/lib/format'
import { daysLeft } from '@/lib/round'
import { paper, PaperContext, space, themed, useColors } from '@/theme'
import { Avatar } from './Avatar'
import { Txt } from './Txt'

interface Props {
  row: Row
  me: boolean
  onPress: () => void
}

/** Your own row is printed on yellow paper. */
export function LeaderboardRow(props: Props) {
  return props.me ? <PaperContext.Provider value={paper}><Line {...props} /></PaperContext.Provider> : <Line {...props} />
}

function Line({ row, me, onPress }: Props) {
  const colors = useColors()
  const styles = useStyles()
  const { t } = useTranslation()
  const lang = currentLanguage()
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: me }} onPress={onPress}
      style={({ pressed }) => [styles.row, me && styles.me, pressed && styles.pressed]}>
      <Txt kind="number" style={styles.rank}>{row.rank}</Txt>
      <Avatar name={row.name} path={row.avatar_path} />
      <View style={styles.name}>
        <Txt kind="strong" numberOfLines={1}>{row.name}</Txt>
        <View style={styles.round}>
          <Txt kind="small" color={colors.mute}>{t('leaderboard.thisRound')}</Txt>
          <Txt kind="small" color={colors.mute}>{formatPoints(row.round_balance, lang)}</Txt>
        </View>
      </View>
      <Txt kind="bigNumber" style={styles.score}>{formatPoints(row.total_score, lang)}</Txt>
    </Pressable>
  )
}

export function RoundStatus({ current, finishing, now }: { current: Round | null; finishing: Round[]; now: number }) {
  const colors = useColors()
  const styles = useStyles()
  const { t } = useTranslation()
  return (
    <View style={styles.status}>
      {current && <Txt kind="heading">{t('leaderboard.daysLeft', { count: daysLeft(current.ends_at, now) })}</Txt>}
      <Txt kind="small" color={colors.mute}>{t(current && current.number < 1 ? 'leaderboard.practice' : 'leaderboard.rule')}</Txt>
      {finishing.filter((r) => r.number >= 1).map((r) => <Txt key={r.id} kind="small">{t('leaderboard.finishing', { number: r.number })}</Txt>)}
    </View>
  )
}

const useStyles = themed((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.m, paddingVertical: space.s, minHeight: 64, backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.line },
  me: { backgroundColor: colors.slip, borderColor: colors.slipEdge },
  pressed: { opacity: 0.75 },
  rank: { minWidth: 26, textAlign: 'center' },
  name: { flex: 1 },
  round: { flexDirection: 'row', gap: space.xs, flexWrap: 'wrap' },
  score: { fontSize: 30, lineHeight: 34 },
  status: { padding: space.m, gap: space.xs },
}))
