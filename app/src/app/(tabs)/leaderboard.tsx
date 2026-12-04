import { useRouter } from 'expo-router'
import { useState } from 'react'
import { FlatList, RefreshControl } from 'react-native'
import { LeaderboardRow, RoundStatus } from '@/components/LeaderboardRow'
import { StateMessage } from '@/components/StateMessage'
import { refreshPoints, useLeaderboard, useRounds } from '@/lib/api'
import { useSession } from '@/lib/session'
import { useNow } from '@/lib/useNow'
import { useColors } from '@/theme'

export default function Leaderboard() {
  const colors = useColors()
  const router = useRouter()
  const userId = useSession((s) => s.userId)
  const board = useLeaderboard()
  const rounds = useRounds()
  const now = useNow()
  const [refreshing, setRefreshing] = useState(false)

  return (
    <FlatList
      data={board.data ?? []}
      keyExtractor={(row) => row.user_id}
      refreshControl={
        <RefreshControl refreshing={refreshing} colors={[colors.accent]} progressBackgroundColor={colors.card}
          onRefresh={async () => { setRefreshing(true); await refreshPoints(); setRefreshing(false) }} />
      }
      ListHeaderComponent={<RoundStatus current={rounds.data?.current ?? null} finishing={rounds.data?.finishing ?? []} now={now} />}
      renderItem={({ item }) => (
        <LeaderboardRow row={item} me={item.user_id === userId} onPress={() => router.push(`/player/${item.user_id}`)} />
      )}
      ListEmptyComponent={
        board.isError ? <StateMessage kind="error" error={board.error} onRetry={() => void board.refetch()} /> : <StateMessage kind="loading" />
      }
    />
  )
}
