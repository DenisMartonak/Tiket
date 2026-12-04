import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AuthScreen } from '@/components/AuthScreen'
import { Button } from '@/components/Button'
import { Field } from '@/components/Field'
import { Txt } from '@/components/Txt'
import { errorKey } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { validEmail, validName, validPassword } from '@/lib/validation'
import { useColors } from '@/theme'

export default function SignUp() {
  const colors = useColors()
  const { t } = useTranslation()
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<unknown>(null)

  async function submit() {
    setChecked(true)
    setFailure(null)
    if (!validName(name) || !validEmail(email) || !validPassword(password)) return
    setBusy(true)
    const { error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { name: name.trim() } } })
    setBusy(false)
    setFailure(error)
  }

  return (
    <AuthScreen>
      <Field label={t('auth.name')} value={name} onChangeText={setName} autoComplete="nickname"
        error={checked && !validName(name) ? t('auth.nameInvalid') : null} />
      <Field label={t('auth.email')} value={email} onChangeText={setEmail} autoComplete="email" keyboardType="email-address"
        autoCapitalize="none" error={checked && !validEmail(email) ? t('auth.emailInvalid') : null} />
      <Field label={t('auth.password')} value={password} onChangeText={setPassword} autoComplete="new-password" secureTextEntry
        error={checked && !validPassword(password) ? t('auth.passwordShort') : null} />
      {failure ? <Txt color={colors.lost} accessibilityRole="alert">{t(errorKey(failure))}</Txt> : null}
      <Button label={t('auth.signUp')} onPress={submit} busy={busy} />
      <Button kind="plain" label={t('auth.toSignIn')} onPress={() => router.replace('/sign-in')} />
    </AuthScreen>
  )
}
