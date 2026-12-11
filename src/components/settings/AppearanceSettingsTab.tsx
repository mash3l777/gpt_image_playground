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
        <h4 className="text-sm font-bold text-fg">الألوان</h4>
        <SettingRow
          label="وضع الألوان"
          control={(
            <div className="w-28 shrink-0">
              <Select
                value={draft.colorMode}
                onChange={(val) => commitSettings({ ...draft, colorMode: val as AppSettings['colorMode'] })}
                options={[
                  { label: 'متابعة النظام', value: 'system' },
                  { label: 'فاتح', value: 'light' },
                  { label: 'داكن', value: 'dark' },
                ]}
                className={SETTING_SELECT_SM_CLASS}
              />
            </div>
          )}
          description="عند اختيار «متابعة النظام»، يتبدل تلقائيًا بين الوضع الفاتح والداكن حسب إعداد النظام."
        />
      </section>
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">الخط</h4>
        <FontSettingField
          slot="ui"
          label="خط الواجهة"
          description="الخط المدمج HarmonyOS Sans SC؛ وعند اختيار «خط النظام» يُستخدم خط النظام الافتراضي."
          mode={draft.uiFont}
          name={draft.uiFontName}
          onChange={(mode, name) => commitSettings({ ...draft, uiFont: mode, uiFontName: name })}
        />
        <FontSettingField
          slot="mono"
          label="خط الشيفرة"
          description="الخط المدمج Maple Mono NF CN لكتل الشيفرة."
          mode={draft.monoFont}
          name={draft.monoFontName}
          onChange={(mode, name) => commitSettings({ ...draft, monoFont: mode, monoFontName: name })}
        />
      </section>
    </div>
  )
}
