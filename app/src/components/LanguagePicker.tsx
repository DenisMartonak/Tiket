import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { LANGUAGES, setLanguage } from '@/i18n'
import { colors, space, TOUCH } from '@/theme'
import { Txt } from './Txt'

export function LanguagePicker() {
  const { t, i18n } = useTranslation()
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={t('profile.language')}>
      {LANGUAGES.map(({ code, name }) => {
        const chosen = i18n.language === code
        return (
          <Pressable key={code} accessibilityRole="radio" accessibilityState={{ checked: chosen }} accessibilityLabel={name}
            onPress={() => void setLanguage(code)} style={[styles.item, chosen && styles.chosen]}>
            <Txt kind={chosen ? 'strong' : 'body'} color={chosen ? colors.white : colors.ink}>{name}</Txt>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  item: { minHeight: TOUCH, paddingHorizontal: space.m, justifyContent: 'center', borderRadius: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  chosen: { backgroundColor: colors.rink, borderColor: colors.rink },
})
