import { Stack, useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button } from '@/components/Button'
import { Field } from '@/components/Field'
import { Icon } from '@/components/Icon'
import { SlipPaper } from '@/components/SlipPaper'
import { StateMessage } from '@/components/StateMessage'
import { Txt } from '@/components/Txt'
import { currentLanguage } from '@/i18n'
import { useMyBalance, usePlaceBet } from '@/lib/api'
import { errorKey } from '@/lib/errors'
import { formatKickoff, formatOdds, formatPoints } from '@/lib/format'
import { askAfterFirstBet } from '@/lib/push'
import { parseStake, useSlip } from '@/lib/slip'
import { useNow } from '@/lib/useNow'
import { paper, space, themed, TOUCH, useColors } from '@/theme'

export default function SlipScreen() {
  const colors = useColors()
  const styles = useStyles()
  const { t } = useTranslation()
  const router = useRouter()
  const lang = currentLanguage()
  const slip = useSlip()
  const { editing } = slip
  const left = useMyBalance()
  // Saving an edit returns the old stake first.
  const balance = left === null ? null : left + (editing?.stake ?? 0)
  const place = usePlaceBet()
  const now = useNow()
  const [problem, setProblem] = useState<string | null>(null)
  const [oddsChanged, setOddsChanged] = useState(false)

  const stake = parseStake(slip.stake)
  const tooMuch = stake !== null && balance !== null && stake > balance
  const started = (startsAt: string) => new Date(startsAt).getTime() <= now
  const blocked = slip.items.some((i) => started(i.startsAt))
  const stakeError = slip.stake !== '' && stake === null ? t('slip.stakeInvalid') : tooMuch ? t('errors.insufficient_points') : null

  async function submit() {
    setProblem(null)
    const result = await place.mutateAsync()
    if (result.kind === 'placed' && editing) {
      router.dismissTo('/bets')
    } else if (result.kind === 'placed') {
      void askAfterFirstBet()
      router.replace(`/ticket/${result.ticketId}`)
    } else if (result.kind === 'odds_changed') {
      setOddsChanged(true)
      setProblem('errors.odds_changed')
    } else {
      setOddsChanged(false)
      setProblem(errorKey(result.error))
    }
  }

  function discard() {
    slip.stopEdit()
    router.dismissTo('/bets')
  }

  const title = <Stack.Screen options={{ title: t(editing ? 'slip.editTitle' : 'slip.title') }} />
  const stop = editing && <Button kind="plain" label={t('slip.stopEdit')} onPress={discard} disabled={place.isPending} />

  if (slip.items.length === 0 && !place.isPending) {
    return (
      <SafeAreaView edges={['bottom']} style={styles.screen}>
        {title}
        <StateMessage kind="empty" text={t('slip.empty')} action={{ label: t('bets.browse'), onPress: () => router.dismissTo('/') }} />
        {stop}
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      {title}
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'web' ? undefined : 'padding'} keyboardVerticalOffset={80}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <SlipPaper>
            {slip.items.map((item) => (
              <View key={item.matchId} style={styles.item}>
                <View style={styles.grow}>
                  <Txt kind="strong">{item.home} – {item.away}</Txt>
                  <Txt kind="small">{formatKickoff(item.startsAt, lang)}</Txt>
                  <Txt>{t(`pick.${item.pick}`)}</Txt>
                  {started(item.startsAt) && <Txt kind="small" color={paper.lost}>{t('slip.started')}</Txt>}
                </View>
                <Txt kind="number">{formatOdds(item.odds, lang)}</Txt>
                <Pressable accessibilityRole="button" accessibilityLabel={`${t('slip.remove')}: ${item.home} – ${item.away}`}
                  onPress={() => slip.remove(item.matchId)} style={styles.remove}>
                  <Icon name="close" color={paper.ink} size={20} />
                </Pressable>
              </View>
            ))}
            <View style={styles.sum}>
              <Txt>{t('slip.totalOdds')}</Txt>
              <Txt kind="number">{new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(slip.totalOdds())}</Txt>
            </View>
            <View style={styles.sum}>
              <Txt>{t('slip.payout')}</Txt>
              <Txt kind="bigNumber">{stake === null ? '–' : formatPoints(slip.payout(stake), lang)}</Txt>
            </View>
          </SlipPaper>

          {editing && <Button kind="plain" label={t('slip.addMatches')} onPress={() => router.dismissTo('/')} disabled={place.isPending} />}

          <View style={styles.stake}>
            <View style={styles.grow}>
              <Field label={t('slip.stake')} value={slip.stake} onChangeText={slip.setStake} keyboardType="number-pad" maxLength={15} error={stakeError} />
            </View>
            {balance !== null && balance > 0 && (
              <Button kind="plain" label={`${t('slip.max')} (${formatPoints(balance, lang)})`} onPress={() => slip.setStake(String(balance))} style={styles.max} />
            )}
          </View>

          {slip.items.some((i) => i.sport === 'hockey') && <Txt kind="small" color={colors.mute}>{t('matches.regulation')}</Txt>}
          {problem && <Txt color={colors.lost} accessibilityRole="alert">{t(problem)}</Txt>}
          <Button label={t(editing ? (oddsChanged ? 'slip.saveNewOdds' : 'slip.save') : oddsChanged ? 'slip.placeNewOdds' : 'slip.place')} onPress={submit} busy={place.isPending}
            disabled={stake === null || tooMuch || blocked || slip.items.length === 0} />
          <Txt kind="small" color={colors.mute} style={styles.center}>{t(editing ? 'slip.editNote' : 'slip.final')}</Txt>
          {stop}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const useStyles = themed((colors) => ({
  screen: { flex: 1, backgroundColor: colors.ice },
  content: { padding: space.m, gap: space.m },
  grow: { flex: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.s, borderBottomWidth: 1, borderColor: colors.slipEdge, paddingBottom: space.s },
  remove: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center', marginRight: -space.s },
  sum: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.m },
  stake: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s },
  max: { marginTop: 26 },
  center: { textAlign: 'center' },
}))
