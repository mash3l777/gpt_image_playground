import {
  DEFAULT_AGENT_MAX_TOOL_ROUNDS,
  type AgentApiConfigMode,
  type ApiProfile,
  type AppSettings,
} from '../../types'
import { getEffectiveImageGenerationModel } from '../../domain/image'
import { isApiProxyAvailable, isApiProxyLocked, readClientDevProxyConfig } from '../../lib/devProxy'
import { getPresetProfileIds, isPresetConfigOnlyEnabled, isPresetAgentFieldLocked } from '../../lib/presetConfig'
import { DEFAULT_RESPONSES_MODEL, getApiProviderLabel, isAgentTextApiProfile } from '../../providers/profileConfig'
import { findProviderAdapter } from '../../providers/registry'
import { resolveAgentProfile } from '../../store/settingsSchema'
import { BoundedNumberInput } from '../BoundedNumberInput'
import Select from '../Select'
import { Switch } from '../Switch'
import { SETTING_NUMBER_SM_CLASS, SETTING_SELECT_SM_CLASS, SettingRow } from './settingFields'

interface AgentSettingsTabProps {
  draft: AppSettings
  commitSettings: (nextDraft: AppSettings) => void
}

export default function AgentSettingsTab({
  draft,
  commitSettings,
}: AgentSettingsTabProps) {
  const apiProxyConfig = readClientDevProxyConfig()
  const apiProxyAvailable = isApiProxyAvailable(apiProxyConfig)
  const apiProxyLocked = isApiProxyLocked(apiProxyConfig)
  const presetConfigOnly = isPresetConfigOnlyEnabled()
  const presetProfileIds = getPresetProfileIds()
  const agentProfiles = draft.profiles
    .filter((profile) => {
      if (presetConfigOnly && !presetProfileIds.has(profile.id)) return false
      if (!profile.apiKey.trim()) return false
      const features = findProviderAdapter(draft, profile.provider)?.features
      if (profile.baseUrl.trim() || features?.optionalBaseUrl) return true
      return apiProxyAvailable && features?.apiProxy && (apiProxyLocked || profile.apiProxy)
    })
  const getTextProfilesForMode = (mode: AgentApiConfigMode) => agentProfiles.filter((profile) => isAgentTextApiProfile(profile, mode))
  const getEffectiveTextModel = (profile: ApiProfile, mode: AgentApiConfigMode) =>
    resolveAgentProfile(draft, profile, 'text', mode).model || DEFAULT_RESPONSES_MODEL
  const getEffectiveImageModel = (profile: ApiProfile) => {
    const resolved = resolveAgentProfile(draft, profile, 'image', 'hybrid')
    return getEffectiveImageGenerationModel(resolved) || resolved.model
  }
  const agentTextProfiles = getTextProfilesForMode(draft.agentApiConfigMode)
  const selectedAgentTextProfile = agentTextProfiles.find((profile) => profile.id === draft.agentTextProfileId)
    ?? null
  const selectedAgentImageProfile = agentProfiles.find((profile) => profile.id === draft.agentImageProfileId)
    ?? null
  const agentTextProfileOptions = agentTextProfiles.map((profile) => ({
    label: `${profile.name} · ${getApiProviderLabel(draft, profile.provider)} · ${getEffectiveTextModel(profile, draft.agentApiConfigMode)}`,
    value: profile.id,
  }))
  const agentImageProfileOptions = agentProfiles.map((profile) => ({
    label: `${profile.name} · ${getApiProviderLabel(draft, profile.provider)} · ${getEffectiveImageModel(profile)}`,
    value: profile.id,
  }))

  const updateAgentApiConfigMode = (mode: AgentApiConfigMode) => {
    const nextTextProfiles = getTextProfilesForMode(mode)
    const currentTextProfile = nextTextProfiles.find((profile) => profile.id === draft.agentTextProfileId)
    commitSettings({
      ...draft,
      agentApiConfigMode: mode,
      agentTextProfileId: mode !== 'off'
        ? currentTextProfile?.id
          ?? nextTextProfiles.find((profile) => profile.id === draft.activeProfileId)?.id
          ?? nextTextProfiles[0]?.id
          ?? null
        : draft.agentTextProfileId,
      agentImageProfileId: mode === 'hybrid'
        ? selectedAgentImageProfile?.id
          ?? agentProfiles.find((profile) => profile.id === draft.activeProfileId)?.id
          ?? agentProfiles[0]?.id
          ?? null
        : draft.agentImageProfileId,
    })
  }

  return (
    <div className="space-y-4">
      <SettingRow
        label="باستخدام تكوين API مستقل"
        control={(
          <div className="w-20 shrink-0">
            <Select
              value={draft.agentApiConfigMode}
              disabled={isPresetAgentFieldLocked('apiConfigMode')}
              onChange={(value) => updateAgentApiConfigMode(value as AgentApiConfigMode)}
              options={[
                { label: 'إغلاق', value: 'off' },
                { label: 'أصلي', value: 'native' },
                { label: 'مختلط', value: 'hybrid' },
              ]}
              className={SETTING_SELECT_SM_CLASS}
            />
          </div>
        )}
        description={(
          <div className="space-y-1">
            {(['apiConfigMode', 'textProfileId', 'imageProfileId'] as const).some(isPresetAgentFieldLocked) && (
              <div>يتم تأمين بعض الخيارات بواسطة تكوين النشر.</div>
            )}
            <div>إذا لم يدعم الاتصال الحالي الوضع الأصلي، اختر الوضع المختلط. عندها يستخدم النموذج النصي نموذج الصور الذي تختاره.</div>
            <div>أصلي: استخدم تكوين Responses API، عبر <code className="inline-code text-[10px]">image_generation</code> أدوات توليد الصور.</div>
            <div>مختلط: يتم تكوين نموذج النص ونموذج الصورة بشكل منفصل، ويقوم نموذج النص باستدعاء أي نموذج صورة من خلال أدوات مخصصة.</div>
          </div>
        )}
      />

      {draft.agentApiConfigMode !== 'off' && (
        <>
          <SettingRow
            label="تكوين نموذج النص API"
            control={(
              <div className="w-40 shrink-0">
                {agentTextProfileOptions.length > 0 ? (
                  <Select
                    value={selectedAgentTextProfile?.id ?? 'الرجاء تحديد التكوين'}
                    disabled={isPresetAgentFieldLocked('textProfileId')}
                    onChange={(value) => commitSettings({ ...draft, agentTextProfileId: String(value) })}
                    options={agentTextProfileOptions}
                    showValueTooltips
                    className={SETTING_SELECT_SM_CLASS}
                  />
                ) : (
                  <div className="w-full rounded-xl border border-transparent bg-fill px-3 py-1.5 text-center text-xs text-fg-body transition-all duration-200">
                    لا يوجد تكوين متاح
                  </div>
                )}
              </div>
            )}
            description={draft.agentApiConfigMode === 'hybrid'
              ? 'يُستخدم النموذج النصي للمحادثة واستدعاء الأدوات. يدعم Responses API أو Google أو New API.'
              : 'يستخدم لأدوات الحوار والاتصال، ويدعم فقط تكوين Responses API.'}
          />

          {draft.agentApiConfigMode === 'hybrid' && (
            <SettingRow
              label="تكوين نموذج الصورة API"
              control={(
                <div className="w-40 shrink-0">
                  {agentImageProfileOptions.length > 0 ? (
                    <Select
                      value={selectedAgentImageProfile?.id ?? 'الرجاء تحديد التكوين'}
                      disabled={isPresetAgentFieldLocked('imageProfileId')}
                      onChange={(value) => commitSettings({ ...draft, agentImageProfileId: String(value) })}
                      options={agentImageProfileOptions}
                      showValueTooltips
                      className={SETTING_SELECT_SM_CLASS}
                    />
                  ) : (
                    <div className="w-full rounded-xl border border-transparent bg-fill px-3 py-1.5 text-center text-xs text-fg-body transition-all duration-200">
                      لا يوجد تكوين متاح
                    </div>
                  )}
                </div>
              )}
              description="يستخدم لإنشاء الصور، ويدعم جميع أنواع تكوينات API."
            />
          )}
        </>
      )}

      <SettingRow
        label="الحد الأقصى لعدد جولات استدعاء الأداة"
        control={(
          <div className="w-20 shrink-0">
            <BoundedNumberInput
              label="الحد الأقصى لعدد جولات استدعاء الأداة"
              value={draft.agentMaxToolRounds}
              min={1}
              max={50}
              emptyValue={DEFAULT_AGENT_MAX_TOOL_ROUNDS}
              onCommit={(agentMaxToolRounds) => commitSettings({ ...draft, agentMaxToolRounds })}
              className={SETTING_NUMBER_SM_CLASS}
            />
          </div>
        )}
        description={`الافتراضي ${DEFAULT_AGENT_MAX_TOOL_ROUNDS}. يستخدم لتحديد الحد الأقصى لعدد الجولات عندما يستدعي Agent الأدوات بشكل مستمر لمنع الحلقات اللانهائية.`}
      />

      <SettingRow
        label="البحث على شبكة الإنترنت"
        control={(
          <Switch
            checked={draft.agentWebSearch}
            onChange={(checked) => commitSettings({ ...draft, agentWebSearch: checked })}
            label="البحث على شبكة الإنترنت"
          />
        )}
        description="يتيح للمساعد البحث في الويب أو قراءة صفحات الإنترنت إذا كان النموذج والمزوّد يدعمان ذلك. قد تترتب رسوم إضافية."
      />
    </div>
  )
}
