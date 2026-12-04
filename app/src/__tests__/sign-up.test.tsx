import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import SignUp from '@/app/(auth)/sign-up'
import en from '@/i18n/locales/en.json'
import { supabase } from '@/lib/supabase'

jest.mock('expo-router', () => ({ useRouter: () => ({ replace: jest.fn() }), Link: 'Link' }))
const signUp = jest.spyOn(supabase.auth, 'signUp')
beforeEach(() => signUp.mockReset().mockResolvedValue({ data: {}, error: null } as any))

async function fill(name: string, email: string, password: string) {
  await render(<SignUp />)
  await fireEvent.changeText(screen.getByLabelText(en.auth.name), name)
  await fireEvent.changeText(screen.getByLabelText(en.auth.email), email)
  await fireEvent.changeText(screen.getByLabelText(en.auth.password), password)
  await fireEvent.press(screen.getByRole('button', { name: en.auth.signUp }))
}

test.each([
  ['   ', 'a@b.sk', 'password', en.auth.nameInvalid],
  ['x'.repeat(31), 'a@b.sk', 'password', en.auth.nameInvalid],
  ['Anna', 'a@b', 'password', en.auth.emailInvalid],
  ['Anna', 'a@b.sk', 'seven77', en.auth.passwordShort],
])('%j, %j, %j is refused', async (name, email, password, message) => {
  await fill(name, email, password)
  expect(screen.getByText(message)).toBeTruthy()
  expect(signUp).not.toHaveBeenCalled()
})

test('sends trimmed name and email', async () => {
  await fill('  Žofia ', ' z@b.sk ', 'password')
  await waitFor(() => expect(signUp).toHaveBeenCalledWith({ email: 'z@b.sk', password: 'password', options: { data: { name: 'Žofia' } } }))
})

test('an existing account is explained', async () => {
  signUp.mockResolvedValue({ data: {}, error: { code: 'user_already_exists', message: 'x' } } as any)
  await fill('Anna', 'a@b.sk', 'password')
  expect(await screen.findByText(en.errors.user_already_exists)).toBeTruthy()
})
