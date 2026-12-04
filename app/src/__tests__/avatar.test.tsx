import { fireEvent, render, screen } from '@testing-library/react-native'
import { Avatar } from '@/components/Avatar'

test('without a picture it shows the initial', async () => {
  await render(<Avatar name="Žofia" path={null} />)
  expect(screen.getByText('Ž')).toBeTruthy()
})

test('a picture that fails to load falls back to the initial', async () => {
  await render(<Avatar name="Anna" path="u/a.jpg" />)
  expect(screen.queryByText('A')).toBeNull()
  await fireEvent(screen.getByLabelText('Anna'), 'error', { nativeEvent: { error: 'x' } })
  expect(screen.getByText('A')).toBeTruthy()
})
