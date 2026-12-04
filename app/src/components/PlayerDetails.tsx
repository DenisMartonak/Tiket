import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import { currentLanguage } from '@/i18n'
import { type LeaderboardRow, usePlayer } from '@/lib/api'
import { formatPoints } from '@/lib/format'
import { space, themed, useColors } from '@/theme'
import { StateMessage } from './StateMessage'
import { TicketCard } from './TicketCard'
import { Txt } from './Txt'

export function Scores({ row }: { row: LeaderboardRow }) {
  const colors = useColors()
  const styles = useStyles()
  const { t } = useTranslation()
  const lang = currentLanguage()
  return (
    <View style={styles.scores}>
      <View style={styles.grow}>
        <Txt kind="small" color={colors.mute}>{t('leaderboard.total')}</Txt>
        <Txt kind="bigNumber">{formatPoints(row.total_score, lang)}</Txt>
      </View>
      <View style={styles.grow}>
        <Txt kind="small" color={colors.mute}>{t('leaderboard.thisRound')}</Txt>
        <Txt kind="bigNumber">{formatPoints(row.round_balance, lang)}</Txt>
      </View>
    </View>
  )
}

export function PlayerDetails({ id, withTickets }: { id: string; withTickets: boolean }) {
  const colors = useColors()
  const styles = useStyles()
  const { t } = useTranslation()
  const lang = currentLanguage()
  const player = usePlayer(id)
  if (player.isPending) return <StateMessage kind="loading" />
  if (player.isError) return <StateMessage kind="error" error={player.error} onRetry={() => void player.refetch()} />
  const { history, tickets } = player.data
  return (
    <>
      <View style={styles.section}>
        <Txt kind="heading">{t('profile.history')}</Txt>
        {history.length === 0 && <Txt color={colors.mute}>{t('profile.noHistory')}</Txt>}
        {history.map((r) => (
          <View key={r.rounds.number} style={styles.round}>
            <Txt>{t('profile.round', { number: r.rounds.number })}</Txt>
            <Txt kind="number" color={r.profit > 0 ? colors.won : colors.mute}>+{formatPoints(r.profit, lang)}</Txt>
          </View>
        ))}
      </View>
      {withTickets && (
        <View style={styles.section}>
          <Txt kind="heading">{t('profile.tickets')}</Txt>
          {tickets.length === 0 && <Txt color={colors.mute}>{t('profile.noTickets')}</Txt>}
          {tickets.map((x) => <TicketCard key={x.id} ticket={x} />)}
        </View>
      )}
    </>
  )
}

const useStyles = themed((colors) => ({
  grow: { flex: 1 },
  scores: { flexDirection: 'row', gap: space.m },
  section: { gap: space.s },
  round: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderColor: colors.line, paddingVertical: space.s },
}))
