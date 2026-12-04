import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { currentLanguage } from '@/i18n'
import { canChange, type Ticket, useCancelTicket, useEditTicket } from '@/lib/api'
import { errorKey } from '@/lib/errors'
import { formatPoints } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { space, useColors } from '@/theme'
import { Button } from './Button'
import { Txt } from './Txt'

/** Edit and cancel, for as long as the server allows them. Only the owner ever sees a pending ticket. */
export function TicketActions({ ticket, onCancelled }: { ticket: Ticket; onCancelled?: () => void }) {
  const { t } = useTranslation()
  const colors = useColors()
  const router = useRouter()
  const now = useNow()
  const cancel = useCancelTicket()
  const edit = useEditTicket()
  const [asking, setAsking] = useState(false)
  if (!canChange(ticket, now)) return null

  const problem = cancel.error ?? edit.error
  const points = t('points', { count: ticket.stake, formatted: formatPoints(ticket.stake, currentLanguage()) })
  return (
    <View>
      {asking ? (
        <>
          <Txt style={styles.question}>{t('ticket.cancelQuestion', { points })}</Txt>
          <View style={styles.row}>
            <Button kind="danger" label={t('ticket.cancelYes')} busy={cancel.isPending} onPress={() => cancel.mutate(ticket.id, { onSuccess: onCancelled })} />
            <Button kind="plain" label={t('ticket.cancelNo')} disabled={cancel.isPending} onPress={() => { cancel.reset(); setAsking(false) }} />
          </View>
        </>
      ) : (
        <View style={styles.row}>
          <Button kind="plain" label={t('ticket.edit')} busy={edit.isPending} onPress={() => edit.mutate(ticket, { onSuccess: () => router.push('/slip') })} />
          <Button kind="danger" label={t('ticket.cancel')} onPress={() => { edit.reset(); setAsking(true) }} />
        </View>
      )}
      {problem && <Txt color={colors.lost} accessibilityRole="alert">{t(errorKey(problem))}</Txt>}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  question: { paddingTop: space.s },
})
