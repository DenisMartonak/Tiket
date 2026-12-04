import { useTranslation } from 'react-i18next'
import { type Choice, CHOICES, useAppearance } from '@/lib/appearance'
import { Choices } from './Choices'

export function ThemePicker({ onChange }: { onChange: (choice: Choice) => void }) {
  const { t } = useTranslation()
  const choice = useAppearance((s) => s.choice)
  return <Choices label={t('theme.title')} options={CHOICES.map((value) => ({ value, name: t(`theme.${value}`) }))} value={choice} onChange={onChange} />
}
