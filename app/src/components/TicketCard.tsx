import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { currentLanguage } from '@/i18n'
import type { SelectionResult, Ticket, TicketStatus } from '@/lib/api'
import { formatKickoff, formatOdds, formatPoints } from '@/lib/format'
import { colors, space } from '@/theme'
import { Icon, type IconName } from './Icon'
import { SlipPaper } from './SlipPaper'
import { Txt } from './Txt'

const LOOK: Record<TicketStatus | SelectionResult, { icon: IconName; color: string }> = {
  pending: { icon: 'pending', color: colors.ink },
  won: { icon: 'won', color: colors.won },
  lost: { icon: 'lost', color: colors.lost },
  refunded: { icon: 'void', color: colors.ink },
  void: { icon: 'void', color: colors.ink },
}

function Status({ status, strong }: { status: TicketStatus | SelectionResult; strong?: boolean }) {
  const { t } = useTranslation()
  const { icon, color } = LOOK[status]
  return (
    <View style={styles.status}>
      <Icon name={icon} color={color} size={strong ? 22 : 18} />
      <Txt kind={strong ? 'heading' : 'small'} color={color}>{t(`status.${status}`)}</Txt>
    </View>
  )
}

export function TicketCard({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const pending = ticket.status === 'pending'
  const twoDigits = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return (
    <SlipPaper>
      <View style={styles.row}>
        <Status status={ticket.status} strong />
        <Txt kind="small">{formatKickoff(ticket.created_at, lang)}</Txt>
      </View>
      {ticket.ticket_selections.map((s) => (
        <View key={s.match_id} style={styles.selection}>
          <View style={styles.grow}>
            <Txt kind="strong">{s.matches.home_name} – {s.matches.away_name}</Txt>
            <Txt kind="small">{t(`pick.${s.pick}`)}</Txt>
            <Txt kind="small">
              {s.matches.home_score === null
                ? formatKickoff(s.matches.starts_at, lang)
                : t('ticket.score', { score: `${s.matches.home_score}:${s.matches.away_score}` })}
            </Txt>
          </View>
          <View style={styles.right}>
            <Txt kind="number">{formatOdds(s.odds, lang)}</Txt>
            <Status status={s.result} />
          </View>
        </View>
      ))}
      <View style={styles.totals}>
        <View style={styles.total}>
          <Txt kind="small">{t('slip.stake')}</Txt>
          <Txt kind="number">{formatPoints(ticket.stake, lang)}</Txt>
        </View>
        <View style={styles.total}>
          <Txt kind="small">{t('slip.totalOdds')}</Txt>
          <Txt kind="number">{twoDigits.format(ticket.total_odds)}</Txt>
        </View>
        <View style={[styles.total, styles.right]}>
          <Txt kind="small" style={styles.rightText}>{t(pending ? 'slip.payout' : 'ticket.paidOut')}</Txt>
          <Txt kind="number" testID="payout" color={ticket.status === 'won' ? colors.won : colors.ink}>
            {formatPoints(pending ? ticket.potential_payout : ticket.payout, lang)}
          </Txt>
        </View>
      </View>
    </SlipPaper>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.s },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  selection: { flexDirection: 'row', gap: space.m, borderTopWidth: 1, borderColor: colors.slipEdge, paddingTop: space.s },
  right: { alignItems: 'flex-end' },
  rightText: { textAlign: 'right' },
  totals: { flexDirection: 'row', gap: space.s, borderTopWidth: 2, borderColor: colors.ink, paddingTop: space.s },
  total: { flex: 1 },
})
