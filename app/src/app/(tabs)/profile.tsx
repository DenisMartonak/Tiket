import * as ImagePicker from 'expo-image-picker'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Linking, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native'
import { Avatar } from '@/components/Avatar'
import { Button } from '@/components/Button'
import { Field } from '@/components/Field'
import { LanguagePicker } from '@/components/LanguagePicker'
import { PlayerDetails, Scores } from '@/components/PlayerDetails'
import { StateMessage } from '@/components/StateMessage'
import { ThemePicker } from '@/components/ThemePicker'
import { Txt } from '@/components/Txt'
import { useLeaderboard, useUpdateName, useUploadAvatar } from '@/lib/api'
import { setAppearance } from '@/lib/appearance'
import { errorKey } from '@/lib/errors'
import { disablePush, enablePush, pushAvailable, type PushOutcome, pushState } from '@/lib/push'
import { signOut, useSession } from '@/lib/session'
import { appVersion, canUpdate, checkNow } from '@/lib/update'
import { validName } from '@/lib/validation'
import { space, TOUCH, useColors } from '@/theme'

export default function Profile() {
  const colors = useColors()
  const { t } = useTranslation()
  const userId = useSession((s) => s.userId)
  const board = useLeaderboard()
  const me = board.data?.find((r) => r.user_id === userId)
  const rename = useUpdateName()
  const upload = useUploadAvatar()
  const [draft, setDraft] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [leaveError, setLeaveError] = useState<unknown>(null)

  if (!me || !userId) {
    return board.isError ? <StateMessage kind="error" error={board.error} onRetry={() => void board.refetch()} /> : <StateMessage kind="loading" />
  }

  async function choosePicture() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 })
    if (!result.canceled) upload.mutate({ uri: result.assets[0].uri, oldPath: me!.avatar_path })
  }

  async function leave() {
    setLeaving(true)
    setLeaveError(null)
    await signOut().catch(setLeaveError)
    setLeaving(false)
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.who}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('profile.changePicture')} onPress={choosePicture} disabled={upload.isPending}>
          <Avatar name={me.name} path={me.avatar_path} size={88} />
        </Pressable>
        <View style={styles.grow}>
          <Txt kind="title">{me.name}</Txt>
          <Button kind="plain" label={t('profile.changePicture')} onPress={choosePicture} busy={upload.isPending} style={styles.link} />
          {draft === null && <Button kind="plain" label={t('profile.editName')} onPress={() => setDraft(me.name)} style={styles.link} />}
        </View>
      </View>
      {upload.isError && <Txt color={colors.lost} accessibilityRole="alert">{t(errorKey(upload.error))}</Txt>}
      {draft !== null && (
        <View style={styles.section}>
          <Field label={t('auth.name')} value={draft} onChangeText={setDraft} autoFocus
            error={!validName(draft) ? t('auth.nameInvalid') : rename.isError ? t(errorKey(rename.error)) : null} />
          <Button label={t('common.save')} busy={rename.isPending} disabled={!validName(draft)}
            onPress={() => rename.mutate(draft, { onSuccess: () => setDraft(null) })} />
        </View>
      )}
      <Scores row={me} />
      <PlayerDetails id={userId} withTickets={false} />
      {pushAvailable() && <NotificationSwitch />}
      <View style={styles.section}>
        <Txt kind="heading">{t('profile.language')}</Txt>
        <LanguagePicker />
      </View>
      <View style={styles.section}>
        <Txt kind="heading">{t('theme.title')}</Txt>
        <ThemePicker onChange={(choice) => void setAppearance(choice)} />
      </View>
      {canUpdate && <Version />}
      {leaveError ? <Txt color={colors.lost} accessibilityRole="alert">{t(errorKey(leaveError))}</Txt> : null}
      <Button kind="danger" label={t('profile.signOut')} onPress={leave} busy={leaving} />
    </ScrollView>
  )
}

function Version() {
  const { t } = useTranslation()
  const colors = useColors()
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState<'available' | 'latest' | 'failed' | null>(null)

  async function check() {
    setBusy(true)
    setAnswer(null)
    setAnswer(await checkNow())
    setBusy(false)
  }

  return (
    <View>
      <Txt color={colors.mute}>{t('update.version', { version: appVersion })}</Txt>
      <Button kind="plain" label={t('update.check')} onPress={check} busy={busy} style={styles.link} />
      {answer === 'latest' && <Txt kind="small">{t('update.latest')}</Txt>}
      {answer === 'failed' && <Txt kind="small" color={colors.lost}>{t('errors.network')}</Txt>}
    </View>
  )
}

function NotificationSwitch() {
  const colors = useColors()
  const { t } = useTranslation()
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<PushOutcome | null>(null)
  useEffect(() => {
    void pushState().then((state) => setOn(state === 'on'))
  }, [])

  async function change(next: boolean) {
    setBusy(true)
    setOn(next)
    setProblem(null)
    if (next) {
      const outcome = await enablePush()
      setOn(outcome === 'on')
      if (outcome !== 'on') setProblem(outcome)
    } else {
      await disablePush()
    }
    setBusy(false)
  }

  return (
    <View style={styles.section}>
      <View style={styles.setting}>
        <Txt style={styles.grow}>{t('profile.notifications')}</Txt>
        <Switch accessibilityLabel={t('profile.notifications')} value={on} disabled={busy} onValueChange={change}
          trackColor={{ true: colors.fill, false: colors.line }} thumbColor={colors.onFill} />
      </View>
      {problem === 'denied' && (
        <>
          <Txt kind="small" color={colors.lost}>{t('profile.notificationsDenied')}</Txt>
          <Button kind="plain" label={t('profile.openSettings')} onPress={() => void Linking.openSettings()} style={styles.link} />
        </>
      )}
      {problem === 'unavailable' && <Txt kind="small" color={colors.lost}>{t('profile.notificationsUnavailable')}</Txt>}
    </View>
  )
}

const styles = StyleSheet.create({
  content: { padding: space.m, gap: space.l },
  grow: { flex: 1 },
  who: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  link: { alignItems: 'flex-start', paddingHorizontal: 0 },
  section: { gap: space.s },
  setting: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: TOUCH },
})
