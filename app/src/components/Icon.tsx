import Svg, { Path } from 'react-native-svg'

const PATHS = {
  matches: 'M3 5h18v14H3z M12 5v14 M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5',
  bets: 'M6 3h12v18l-2-1.6l-2 1.6l-2-1.6l-2 1.6l-2-1.6L6 21z M9 8h6 M9 12h6',
  leaderboard: 'M4 21V12h5v9 M9 21V5h6v16 M15 21v-6h5v6 M2 21h20',
  profile: 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M4 21c0-4 3.5-6 8-6s8 2 8 6',
  close: 'M6 6l12 12 M18 6L6 18',
  won: 'M5 12.5l4.5 4.5L19 7.5',
  lost: 'M6 6l12 12 M18 6L6 18',
  pending: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M12 7.5V12l3 2',
  void: 'M5 12h14',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, color, size = 24 }: { name: IconName; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d={PATHS[name]} />
    </Svg>
  )
}
