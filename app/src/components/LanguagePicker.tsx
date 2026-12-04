import { useTranslation } from 'react-i18next'
import { currentLanguage, LANGUAGES, setLanguage } from '@/i18n'
import { Choices } from './Choices'

const options = LANGUAGES.map(({ code, name }) => ({ value: code, name }))

export function LanguagePicker() {
  const { t } = useTranslation()
  return <Choices label={t('profile.language')} options={options} value={currentLanguage()} onChange={(code) => void setLanguage(code)} />
}
