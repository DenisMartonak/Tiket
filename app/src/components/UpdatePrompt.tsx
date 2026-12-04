import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { AppState, Modal, View } from 'react-native'
import { appVersion, dismissUpdate, installUpdate, useUpdate } from '@/lib/update'
import { space, themed, useColors } from '@/theme'
import { updater } from '../../modules/updater'
import { Button } from './Button'
import { Txt } from './Txt'

export function UpdatePrompt() {
  const { t } = useTranslation()
  const colors = useColors()
  const styles = useStyles()
  const { phase, release, progress, problem } = useUpdate()

  // Back from Android's settings with the permission: carry on.
  useEffect(() => {
    if (phase !== 'permission') return
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && updater?.canInstall()) void installUpdate()
    })
    return () => subscription.remove()
  }, [phase])

  if (phase === 'idle' || !release) return null
  const busy = phase === 'downloading'
  return (
    <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => { if (!busy) dismissUpdate() }}>
      <View style={styles.shade}>
        <View style={styles.box}>
          <Txt kind="title">{t('update.title', { version: release.version })}</Txt>
          {phase === 'offer' && <Txt>{t('update.text', { version: appVersion })}</Txt>}
          {phase === 'permission' && <Txt>{t('update.permission')}</Txt>}
          {phase === 'ready' && <Txt>{t('update.ready')}</Txt>}
          {phase === 'failed' && <Txt color={colors.lost} accessibilityRole="alert">{t(problem ?? 'errors.unknown')}</Txt>}
          {busy ? (
            <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
              <Txt>{t('update.downloading', { percent: Math.round(progress * 100) })}</Txt>
              <View style={styles.track}><View style={[styles.bar, { width: `${progress * 100}%` }]} /></View>
            </View>
          ) : (
            <>
              {phase === 'permission'
                ? <Button label={t('profile.openSettings')} onPress={() => void updater?.openInstallSettings()} />
                : <Button label={t(phase === 'failed' ? 'common.retry' : 'update.install')} onPress={() => void installUpdate()} />}
              <Button kind="plain" label={t('update.later')} onPress={dismissUpdate} />
            </>
          )}
        </View>
      </View>
    </Modal>
  )
}

const useStyles = themed((colors) => ({
  shade: { flex: 1, justifyContent: 'center', padding: space.l, backgroundColor: '#000000AA' },
  box: { backgroundColor: colors.card, borderRadius: 6, padding: space.l, gap: space.m, width: '100%', maxWidth: 420, alignSelf: 'center' },
  track: { height: 8, marginTop: space.s, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.line },
  bar: { height: 8, backgroundColor: colors.accent },
}))
