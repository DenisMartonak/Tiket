import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, RefreshControl, ScrollView, SectionList, View } from 'react-native'
import { MatchCard } from '@/components/MatchCard'
import { StateMessage } from '@/components/StateMessage'
import { Txt } from '@/components/Txt'
import { currentLanguage } from '@/i18n'
import { refreshPoints, useMatches, useMyBalance } from '@/lib/api'
import { formatKickoff, formatPoints } from '@/lib/format'
import { type Sport, useSlip } from '@/lib/slip'
import { useNow } from '@/lib/useNow'
import { paper, PaperContext, space, themed, TOUCH, useColors } from '@/theme'

const FILTERS = ['all', 'hockey', 'football'] as const

export default function Matches() {
  const colors = useColors()
  const styles = useStyles()
  const { t } = useTranslation()
  const lang = currentLanguage()
  const router = useRouter()
  const matches = useMatches()
  const balance = useMyBalance()
  const slip = useSlip()
  const now = useNow()
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all')
  const [league, setLeague] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [full, setFull] = useState(false)

  const inSport = useMemo(
    () => (matches.data ?? []).filter((m) => Date.parse(m.startsAt) > now && (filter === 'all' || m.sport === (filter as Sport))),
    [matches.data, now, filter],
  )
  const leagues = useMemo(() => [...new Set(inSport.map((m) => m.league))], [inSport])
  // A league whose last match has started falls back to all of them.
  const chosen = league !== null && leagues.includes(league) ? league : null
  const open = useMemo(() => (chosen ? inSport.filter((m) => m.league === chosen) : inSport), [inSport, chosen])
  const sections = useMemo(
    () => [...new Set(open.map((m) => m.league))].map((league) => ({ league, data: open.filter((m) => m.league === league) })),
    [open],
  )
  const updated = open.reduce((latest, m) => (m.oddsUpdatedAt > latest ? m.oddsUpdatedAt : latest), '')

  async function refresh() {
    setRefreshing(true)
    await refreshPoints()
    setRefreshing(false)
  }

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <Txt kind="number">{balance === null ? ' ' : t('points', { count: balance, formatted: formatPoints(balance, lang) })}</Txt>
        <View style={styles.filters} accessibilityRole="tablist">
          {FILTERS.map((f) => (
            <Pressable key={f} accessibilityRole="tab" accessibilityState={{ selected: f === filter }} onPress={() => { setFilter(f); setLeague(null) }}
              style={[styles.filter, f === filter && styles.filterOn]}>
              <Txt kind={f === filter ? 'strong' : 'body'} color={f === filter ? colors.accent : colors.mute}>{t(`matches.${f}`)}</Txt>
            </Pressable>
          ))}
        </View>
      </View>
      {leagues.length > 1 && (
        <ScrollView key={filter} horizontal showsHorizontalScrollIndicator={false} style={styles.leagues} contentContainerStyle={styles.leagueRow} accessibilityRole="tablist">
          {[null, ...leagues].map((l) => (
            <Pressable key={l ?? 'all'} accessibilityRole="tab" accessibilityState={{ selected: l === chosen }} onPress={() => setLeague(l)} style={styles.chipTouch}>
              <View style={[styles.chip, l === chosen && styles.chipOn]}>
                <Txt kind={l === chosen ? 'strong' : 'body'} color={l === chosen ? colors.onFill : colors.ink}>{l ? t(`leagues.${l}`) : t('matches.allLeagues')}</Txt>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <SectionList
        key={`${filter} ${chosen}`} // back to the top
        sections={sections}
        keyExtractor={(m) => m.id}
        stickySectionHeadersEnabled
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.accent]} progressBackgroundColor={colors.card} />}
        renderSectionHeader={({ section }) => (
          <View style={styles.league}>
            <Txt kind="heading">{t(`leagues.${section.league}`)}</Txt>
          </View>
        )}
        renderItem={({ item }) => (
          <MatchCard match={item} picked={slip.items.find((i) => i.matchId === item.id)?.pick ?? null}
            onPick={(pick) => setFull(!slip.toggle(item, pick))} />
        )}
        ListEmptyComponent={
          matches.isPending ? <StateMessage kind="loading" />
            : matches.isError ? <StateMessage kind="error" error={matches.error} onRetry={() => void matches.refetch()} />
            : <StateMessage kind="empty" text={t('matches.empty')} />
        }
        ListFooterComponent={
          open.length > 0 ? (
            <View style={styles.footer}>
              {open.some((m) => m.sport === 'hockey') && <Txt kind="small" color={colors.mute}>{t('matches.regulation')}</Txt>}
              <Txt kind="small" color={colors.mute}>{t('matches.oddsUpdated', { time: formatKickoff(updated, lang) })}</Txt>
            </View>
          ) : undefined
        }
      />
      {(slip.items.length > 0 || slip.editing) && (
        <PaperContext.Provider value={paper}>
          <Pressable accessibilityRole="button" onPress={() => router.push('/slip')} style={({ pressed }) => [styles.slip, pressed && styles.pressed]}>
            <View style={styles.grow}>
              {slip.editing && <Txt kind="small">{t('slip.editTitle')}</Txt>}
              <Txt kind="heading">{t('slip.picks', { count: slip.items.length })}</Txt>
              {full && <Txt kind="small" color={paper.lost} accessibilityRole="alert">{t('slip.full')}</Txt>}
            </View>
            <Txt kind="bigNumber">
              {new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(slip.totalOdds())}
            </Txt>
          </Pressable>
        </PaperContext.Provider>
      )}
    </View>
  )
}

const useStyles = themed((colors) => ({
  screen: { flex: 1 },
  grow: { flex: 1 },
  top: { paddingHorizontal: space.m },
  filters: { flexDirection: 'row', gap: space.m },
  filter: { minHeight: TOUCH, justifyContent: 'center', borderBottomWidth: 3, borderColor: 'transparent' },
  filterOn: { borderColor: colors.accent },
  leagues: { flexGrow: 0, flexShrink: 0 },
  leagueRow: { paddingHorizontal: space.m, gap: space.s },
  chipTouch: { minHeight: TOUCH, justifyContent: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  chipOn: { backgroundColor: colors.fill, borderColor: colors.fill },
  league: { backgroundColor: colors.ice, paddingHorizontal: space.m, paddingTop: space.m, paddingBottom: space.s },
  footer: { padding: space.m, gap: space.xs },
  slip: { backgroundColor: colors.slip, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.m, paddingVertical: space.s, borderTopWidth: 2, borderColor: colors.slipEdge, borderStyle: 'dashed' },
  pressed: { opacity: 0.8 },
}))
