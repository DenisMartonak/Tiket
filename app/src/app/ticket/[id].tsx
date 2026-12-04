import { useLocalSearchParams, useRouter } from 'expo-router'
import { ScrollView, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'
import { StateMessage } from '@/components/StateMessage'
import { TicketActions } from '@/components/TicketActions'
import { TicketCard } from '@/components/TicketCard'
import { useTicket } from '@/lib/api'
import { space } from '@/theme'

export default function TicketScreen() {
  const { t } = useTranslation()
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const ticket = useTicket(id)
  if (ticket.isPending) return <StateMessage kind="loading" />
  if (ticket.isError) return <StateMessage kind="error" error={ticket.error} onRetry={() => void ticket.refetch()} />
  if (!ticket.data) return <StateMessage kind="empty" text={t('ticket.missing')} />
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <TicketCard ticket={ticket.data} />
      <TicketActions ticket={ticket.data} onCancelled={() => router.dismissTo('/bets')} />
    </ScrollView>
  )
}

const styles = StyleSheet.create({ content: { padding: space.m } })
