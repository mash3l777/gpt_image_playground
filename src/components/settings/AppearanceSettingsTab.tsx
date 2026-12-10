import type { AppSettings } from '../../types'
import Select from '../Select'
import FontSettingField from './FontSettingField'
import { SETTING_SELECT_SM_CLASS, SettingRow } from './settingFields'

interface AppearanceSettingsTabProps {
  draft: AppSettings
  commitSettings: (nextDraft: AppSettings) => void
}

export default function AppearanceSettingsTab({ draft, commitSettings }: AppearanceSettingsTabProps) {
  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">اللون</h4>
        <SettingRow
          label="وضع اللون"
          control={(
            <div className="w-28 shrink-0">
              <Select
                value={draft.colorMode}
                onChange={(val) => commitSettings({ ...draft, colorMode: val as AppSettings['colorMode'] })}
                options={[
                  { label: 'حسب النظام', value: 'system' },
                  { label: 'فاتح', value: 'light' },
                  { label: 'داكن', value: 'dark' },
                ]}
                className={SETTING_SELECT_SM_CLASS}
              />
            </div>
          )}
          description="عند تحديد &quot;متابعة النظام&quot;، فإنه يتحول تلقائيًا مع إعداد النظام الفاتح أو الداكن."
        />
      </section>
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">الخطوط</h4>
        <FontSettingField
          slot="ui"
          label="خط الواجهة"
          description="الخطوط المضمنة هي HarmonyOS Sans SC؛ عند تحديد &quot;خط النظام&quot;، يتم استخدام الخط الافتراضي للنظام."
          mode={draft.uiFont}
          name={draft.uiFontName}
          onChange={(mode, name) => commitSettings({ ...draft, uiFont: mode, uiFontName: name })}
        />
        <FontSettingField
          slot="mono"
          label="خط الشفرة"
          description="الخطوط المضمنة هي Maple Mono NF CN لكتل التعليمات البرمجية."
          mode={draft.monoFont}
          name={draft.monoFontName}
          onChange={(mode, name) => commitSettings({ ...draft, monoFont: mode, monoFontName: name })}
        />
      </section>
    </div>
  )
}
