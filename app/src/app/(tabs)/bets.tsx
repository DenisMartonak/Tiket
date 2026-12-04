import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshControl, SectionList, StyleSheet, View } from 'react-native'
import { StateMessage } from '@/components/StateMessage'
import { TicketActions } from '@/components/TicketActions'
import { TicketCard } from '@/components/TicketCard'
import { Txt } from '@/components/Txt'
import { refreshPoints, useMyTickets } from '@/lib/api'
import { space, useColors } from '@/theme'

export default function Bets() {
  const colors = useColors()
  const { t } = useTranslation()
  const router = useRouter()
  const tickets = useMyTickets()
  const [refreshing, setRefreshing] = useState(false)
  const all = tickets.data ?? []
  const sections = (['pending', 'settled'] as const)
    .map((key) => ({ key, data: all.filter((x) => (x.status === 'pending') === (key === 'pending')) }))
    .filter((s) => s.data.length > 0)

  return (
    <SectionList
      contentContainerStyle={styles.content}
      sections={sections}
      keyExtractor={(x) => x.id}
      stickySectionHeadersEnabled={false}
      refreshControl={
        <RefreshControl refreshing={refreshing} colors={[colors.accent]} progressBackgroundColor={colors.card}
          onRefresh={async () => { setRefreshing(true); await refreshPoints(); setRefreshing(false) }} />
      }
      renderSectionHeader={({ section }) => <Txt kind="heading" style={styles.heading}>{t(`bets.${section.key}`)}</Txt>}
      renderItem={({ item }) => (
        <View>
          <TicketCard ticket={item} />
          <TicketActions ticket={item} />
        </View>
      )}
      ItemSeparatorComponent={() => <View style={styles.gap} />}
      ListEmptyComponent={
        tickets.isPending ? <StateMessage kind="loading" />
          : tickets.isError ? <StateMessage kind="error" error={tickets.error} onRetry={() => void tickets.refetch()} />
          : <StateMessage kind="empty" text={t('bets.empty')} action={{ label: t('bets.browse'), onPress: () => router.navigate('/') }} />
      }
    />
  )
}

const styles = StyleSheet.create({
  content: { padding: space.m },
  heading: { paddingVertical: space.s },
  gap: { height: space.m },
})
