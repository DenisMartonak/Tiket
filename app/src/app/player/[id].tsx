import { useLocalSearchParams } from 'expo-router'
import { ScrollView, StyleSheet, View } from 'react-native'
import { Avatar } from '@/components/Avatar'
import { PlayerDetails, Scores } from '@/components/PlayerDetails'
import { StateMessage } from '@/components/StateMessage'
import { Txt } from '@/components/Txt'
import { useLeaderboard } from '@/lib/api'
import { space } from '@/theme'

export default function Player() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const board = useLeaderboard()
  const row = board.data?.find((r) => r.user_id === id)
  if (!row) {
    return board.isPending ? <StateMessage kind="loading" /> : <StateMessage kind="error" error={board.error} onRetry={() => void board.refetch()} />
  }
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.who}>
        <Avatar name={row.name} path={row.avatar_path} size={72} />
        <Txt kind="title" style={styles.name}>{row.name}</Txt>
      </View>
      <Scores row={row} />
      <PlayerDetails id={id} withTickets />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { padding: space.m, gap: space.l },
  who: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  name: { flex: 1 },
})
