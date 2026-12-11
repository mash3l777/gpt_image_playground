import type { ApiProfile, AppSettings, CustomProviderDefinition, ReasoningEffort } from '../../types'
import { REASONING_EFFORT_VALUES } from '../../types'
import { DEFAULT_SVG_MODEL, getImageModelFamily, isGeminiTextModel, isGptImage26PlusModel, partitionSupportedModels, usesNativeGeminiTextApi } from '../../domain/image'
import { normalizeStreamPartialImages } from '../../lib/defaultApiUrl'
import { getProfileModelListCheckRole } from '../../lib/modelSupportHelpers'
import { isTauri } from '../../lib/platform'
import { getPresetProfileDescription, isPresetConfigOnlyEnabled, isPresetProviderDeletionPrevented, isPresetProviderLocked } from '../../lib/presetConfig'
import { applyCustomProviderDeletion } from '../../lib/settingsActions'
import { DEFAULT_IMAGES_MODEL, DEFAULT_RESPONSES_MODEL, getCustomProviderDefinition, resolveApiProfileModel, shouldReturnBase64, splitModelList, switchApiProfileProvider } from '../../providers/profileConfig'
import { builtinAdapters } from '../../providers/registry'
import type { ProviderAdapter } from '../../providers/types'
import { useStore } from '../../store'
import { DEFAULT_SETTINGS, normalizeSettings } from '../../store/settingsSchema'
import { BoundedNumberInput } from '../BoundedNumberInput'
import { InfoCircleIcon } from '../icons'
import MarkdownRenderer from '../MarkdownRenderer'
import { PasswordInput } from '../PasswordInput'
import Select from '../Select'
import { Switch } from '../Switch'
import ApiProfileList from './ApiProfileList'
import ModelIdInput from './ModelIdInput'
import { SETTING_INPUT_CLASS, SETTING_NUMBER_SM_CLASS, SETTING_SELECT_MD_CLASS, SETTING_SELECT_SM_CLASS, SettingRow } from './settingFields'

const ADD_CUSTOM_PROVIDER_VALUE = ''

interface ApiSettingsTabProps {
  draft: AppSettings
  activeProfile: ApiProfile
  activeProfileLocked: boolean
  adapter: ProviderAdapter
  proxy: { available: boolean, locked: boolean, checked: boolean }
  updateActiveProfile: (patch: Partial<ApiProfile>, commit?: boolean, profileId?: string) => void
  commitSettings: (next: AppSettings) => void
  onEditProvider: (provider: CustomProviderDefinition | null) => void
  onOpenModelList: () => void
  onCopyImportUrl: (profile: ApiProfile) => void
}

export default function ApiSettingsTab({
  draft, activeProfile, activeProfileLocked, adapter, proxy,
  updateActiveProfile, commitSettings, onEditProvider, onOpenModelList, onCopyImportUrl,
}: ApiSettingsTabProps) {
  const dismissPresetProvider = useStore((s) => s.dismissPresetProvider)
  const setConfirmDialog = useStore((s) => s.setConfirmDialog)
  const showToast = useStore((s) => s.showToast)
  const presetConfigOnly = isPresetConfigOnlyEnabled()
  const activePresetDescription = getPresetProfileDescription(activeProfile.id)
  const { defaults, features, customProvider: activeCustomProvider } = adapter
  const apiProxyEnabled = proxy.available && proxy.checked
  const defaultModel = typeof defaults.defaultModel === 'string' ? defaults.defaultModel : defaults.defaultModel(activeProfile.apiMode)
  const resolvedActiveProfile = resolveApiProfileModel(activeProfile, undefined, activeCustomProvider)
  const activeImageFamily = getImageModelFamily(resolvedActiveProfile)
  const supportsNativeTransparent = features.nativeTransparent(resolvedActiveProfile.model, activeProfile.apiMode)
  const isResponsesProfile = activeProfile.apiMode === 'responses'
  const configuredModels = splitModelList(activeProfile.model)
  const hasGeminiTextModel = (activeProfile.provider === 'google' || activeProfile.provider === 'new-api')
    && configuredModels.some(isGeminiTextModel)
  const showReasoningEffort = isResponsesProfile || hasGeminiTextModel
  const hasGeminiStreamModel = activeProfile.provider === 'google'
    || (activeProfile.provider === 'new-api' && configuredModels.some((model) => getImageModelFamily({ ...activeProfile, model }) === 'gemini' || isGeminiTextModel(model)))
  const hasOpenAiStreamModel = features.streaming && activeProfile.provider !== 'google' && (
    configuredModels.length
      ? configuredModels.some((model) => !getImageModelFamily({ ...activeProfile, model }) && !usesNativeGeminiTextApi({ ...activeProfile, model }))
      : !activeImageFamily
  )
  const showStreamingSwitch = hasGeminiStreamModel || hasOpenAiStreamModel
  const showStreamPartialImages = hasOpenAiStreamModel
  // 只有 GPT Image 2.6 及以上通过外部文本模型编写 SVG，才需要填写编写 SVG 的文本模型
  const showSvgModel = !activeProfile.codexCli && (configuredModels.some(isGptImage26PlusModel)
    || isResponsesProfile && isGptImage26PlusModel(activeProfile.imageGenerationModel || DEFAULT_IMAGES_MODEL))
  const modelFieldLabel = isResponsesProfile && activeProfile.provider !== 'new-api' ? 'معرّف النموذج النصي' : 'معرّف النموذج'

  const defaultProviderOrder = [...builtinAdapters.keys(), ...draft.customProviders.map((p) => p.id)]
  const providerOrder = draft.providerOrder || defaultProviderOrder

  const unorderedProviderOptions = [
    ...Array.from(builtinAdapters.values(), (item) => ({ label: item.label, value: item.id, draggable: true })),
    ...draft.customProviders.map((provider) => {
      const actions = [
        ...(!presetConfigOnly && !isPresetProviderLocked(provider.id) ? [{ label: 'تعديل', onClick: () => onEditProvider(provider) }] : []),
        ...(!presetConfigOnly && !isPresetProviderDeletionPrevented(provider.id, draft.profiles) ? [{
          label: 'حذف',
          variant: 'danger' as const,
          onClick: () => confirmDeleteCustomProvider(provider),
        }] : []),
      ]
      return {
        label: provider.name,
        value: provider.id,
        draggable: true,
        actions: actions.length ? actions : undefined,
      }
    }),
  ]

  const providerOptions = [
    ...(!presetConfigOnly && !activeProfileLocked
      ? [{ label: 'إنشاء مزود خدمة مخصص', value: ADD_CUSTOM_PROVIDER_VALUE, variant: 'action' as const }]
      : []),
    ...unorderedProviderOptions.sort((a, b) => {
      const aIndex = providerOrder.indexOf(String(a.value))
      const bIndex = providerOrder.indexOf(String(b.value))
      const validA = aIndex !== -1 ? aIndex : defaultProviderOrder.indexOf(String(a.value))
      const validB = bIndex !== -1 ? bIndex : defaultProviderOrder.indexOf(String(b.value))
      return validA - validB
    }),
  ]

  const handleProviderReorder = (sourceValue: string | number, targetValue: string | number, position: 'before' | 'after' | null) => {
    const sourceIndex = providerOrder.indexOf(String(sourceValue))
    const targetIndex = providerOrder.indexOf(String(targetValue))
    if (sourceIndex < 0 || targetIndex < 0) return

    const newOrder = [...providerOrder]
    const [removed] = newOrder.splice(sourceIndex, 1)

    let newTargetIndex = targetIndex
    if (position === 'after') newTargetIndex++
    if (sourceIndex < targetIndex) newTargetIndex--

    newOrder.splice(newTargetIndex, 0, removed)

    const nextDraft = normalizeSettings({ ...draft, providerOrder: newOrder })
    commitSettings(nextDraft)
  }

  const handleProviderTypeChange = (value: string | number) => {
    if (presetConfigOnly || activeProfileLocked) return
    if (value === ADD_CUSTOM_PROVIDER_VALUE) {
      onEditProvider(null)
      return
    }

    const provider = String(value) as ApiProfile['provider']
    const customProvider = getCustomProviderDefinition(draft, provider) ?? undefined
    updateActiveProfile(switchApiProfileProvider(activeProfile, provider, customProvider), true)
  }

  function confirmDeleteCustomProvider(provider: CustomProviderDefinition) {
    if (presetConfigOnly || isPresetProviderDeletionPrevented(provider.id, draft.profiles)) return
    setConfirmDialog({
      title: 'حذف المزود',
      message: `确定要删除自定义服务商「${provider.name}」吗？正在使用它的配置会切回 OpenAI 兼容接口。`,
      action: () => deleteCustomProvider(provider),
    })
  }

  function deleteCustomProvider(provider: CustomProviderDefinition) {
    if (applyCustomProviderDeletion(draft, provider.id, { dismissPresetProvider, commit: commitSettings })) return
    showToast('تم حذف المزود', 'success')
  }

  const activeProfileId = activeProfile.id

  function confirmUnsupportedModels(
    fieldLabel: string,
    models: string[],
    role: 'any' | 'image' | 'text',
    onRemove: (supported: string[]) => void,
  ) {
    if (!models.length) return
    const { supported, unsupported } = partitionSupportedModels(activeProfile, models, { role, customProvider: activeCustomProvider })
    if (!unsupported.length) return
    setConfirmDialog({
      title: `${fieldLabel} يتضمن نماذج غير مدعومة`,
      message: 'النماذج التالية غير مدعومة في التكوين الحالي؛ لا يمكن إرسال طلبات توليد بها.',
      content: (
        <ul className="space-y-1.5 text-xs text-fg-secondary">
          {unsupported.map((item) => (
            <li key={item.model} className="rounded-xl bg-fill px-3 py-2 break-all">
              <div className="font-mono font-medium text-fg">{item.model}</div>
              <div className="mt-0.5 text-fg-muted">{item.reason}</div>
            </li>
          ))}
        </ul>
      ),
      confirmText: 'إزالة النماذج غير المدعومة',
      cancelText: 'إبقاء',
      action: () => onRemove(supported),
    })
  }

  return (
    <div className="space-y-4">
      <div>
        <ApiProfileList
          draft={draft}
          activeProfile={activeProfile}
          commitSettings={commitSettings}
          onCopyImportUrl={onCopyImportUrl}
        />
        {activePresetDescription && (
          <div data-selectable-text className="mt-2.5 flex items-start gap-3 rounded-xl border border-transparent bg-fill px-3.5 py-3 text-sm leading-relaxed text-fg-secondary">
            <InfoCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-blue-500" aria-hidden="true" />
            <MarkdownRenderer content={activePresetDescription} className="min-w-0 flex-1" />
          </div>
        )}
        {!presetConfigOnly && !activeProfileLocked && (
          <SettingRow
            className="mt-4 block"
            label="إظهار ضمن قائمة النماذج في شريط الإدخال"
            control={(
              <Switch
                checked={Boolean(activeProfile.showInModelList)}
                onChange={(checked) => updateActiveProfile({ showInModelList: checked || undefined }, true)}
                label="إظهار ضمن قائمة النماذج في شريط الإدخال"
              />
            )}
            description="عند التفعيل، يظهر هذا التكوين ونماذجه في قائمة نماذج حقل الإدخال بالصفحة الرئيسية، ويمكن التبديل بينها مباشرة."
          />
        )}
      </div>

      <div className="block">
        <span className="mb-1.5 block text-sm text-fg-secondary">اسم التكوين</span>
        <input
          aria-label="اسم التكوين"
          value={activeProfile.name}
          onChange={(e) => updateActiveProfile({ name: e.target.value })}
          onBlur={(e) => updateActiveProfile({ name: e.target.value }, true)}
          type="text"
          disabled={activeProfileLocked}
          className={SETTING_INPUT_CLASS}
        />
      </div>

      <div className="block">
        <span className="mb-1.5 block text-sm text-fg-secondary">نوع المزود</span>
        <Select
          value={activeProfile.provider}
          onChange={handleProviderTypeChange}
          onReorder={handleProviderReorder}
          options={providerOptions}
          disabled={presetConfigOnly || activeProfileLocked}
          className={SETTING_SELECT_MD_CLASS}
        />
      </div>

      <div className="block">
        <span className="mb-1.5 block text-sm text-fg-secondary">API URL</span>
        <input
          aria-label="API URL"
          value={activeProfile.baseUrl}
          onChange={(e) => updateActiveProfile({ baseUrl: e.target.value })}
          onBlur={(e) => updateActiveProfile({ baseUrl: e.target.value }, true)}
          type="text"
          disabled={apiProxyEnabled || activeProfileLocked}
          placeholder={activeProfile.provider === 'new-api' ? 'https://newapi.example.com' : defaults.baseUrl}
          className={`${SETTING_INPUT_CLASS} ${apiProxyEnabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        />
        <div data-selectable-text className="mt-1.5 min-h-[22px] flex items-center text-xs leading-relaxed text-fg-muted">
          {apiProxyEnabled ? (
            <span className="text-yellow-600 dark:text-yellow-500">الوكيل مفعّل؛ هدف الطلبات الفعلي يحدده جانب النشر، وتُتجاهل الإعدادات هنا.</span>
          ) : activeProfile.provider === 'new-api' ? (
            <span>أدخل عنوان موقع New API، واللاحقة <code className="bg-fill px-1 py-0.5 rounded">/v1</code>、<code className="bg-fill px-1 py-0.5 rounded">/v1beta</code> ستُزال اللواحق مثلها تلقائيًا.</span>
          ) : activeProfile.provider === 'fal' ? (
            <span>الاستخدام الافتراضي <code className="bg-fill px-1 py-0.5 rounded">{defaults.baseUrl}</code>؛ وعند إدخال عنوان مخصص سيُستخدم كوكيل (proxy) لـ fal.ai.</span>
          ) : defaults.apiVersion !== 'v1' ? (
            <span>ينتهي بـ <code className="bg-fill px-1 py-0.5 rounded">/</code> عند ذلك يُستخدم العنوان مباشرة لربط الواجهة دون إضافة <code className="bg-fill px-1 py-0.5 rounded">/{defaults.apiVersion}</code> البادئة؛ ويمكن الاستيراد عبر رابط مشاركة التكوين.</span>
          ) : (
            <span>ينتهي بـ <code className="bg-fill px-1 py-0.5 rounded">/</code> عند ذلك يُستخدم العنوان مباشرة لربط الواجهة دون إضافة <code className="bg-fill px-1 py-0.5 rounded">/v1</code> البادئة؛ ويُدعم الاستيراد عبر معاملات الرابط:<code className="bg-fill px-1 py-0.5 rounded">?apiUrl=</code>。</span>
          )}
        </div>
      </div>

      {proxy.available && (
        <SettingRow
          label="وكيل API"
          control={(
            <Switch
              checked={proxy.checked}
              onChange={(checked) => {
                if (!proxy.locked && !activeProfileLocked) updateActiveProfile({ apiProxy: checked }, true)
              }}
              disabled={proxy.locked || activeProfileLocked}
              label="وكيل API"
            />
          )}
          description={proxy.locked
            ? 'قُفل تشغيل الوكيل من جانب النشر؛ وتُحوَّل الطلبات عبر الخادم إلى API العلوي، وستُعطَّل إعدادات العنوان أعلاه.'
            : 'عند التفعيل، تُحوَّل الطلبات عبر الخادم إلى API العلوي فتتجاوز قيود النطاقات في المتصفح؛ وستُعطَّل إعدادات العنوان أعلاه.'}
        />
      )}

      <div className="block">
        <span className="mb-1.5 block text-sm text-fg-secondary">API Key</span>
        <PasswordInput
          value={activeProfile.apiKey}
          onChange={(e) => updateActiveProfile({ apiKey: e.target.value })}
          onBlur={(e) => updateActiveProfile({ apiKey: e.target.value }, true)}
          placeholder={defaults.apiKeyPlaceholder ?? 'sk-...'}
          showLabel="إظهار API Key"
          hideLabel="إخفاء API Key"
          className={SETTING_INPUT_CLASS}
        />
        <div data-selectable-text className="mt-1.5 text-xs leading-relaxed text-fg-muted">
          يدعم الاستيراد عبر معاملات الرابط:<code className="bg-fill px-1 py-0.5 rounded">?apiKey=</code>
        </div>
      </div>

      {features.apiModes.includes('responses') && (
        <div className="block">
          <span className="mb-1.5 block text-sm text-fg-secondary">واجهة API</span>
          <Select
            value={activeProfile.apiMode ?? DEFAULT_SETTINGS.apiMode}
            onChange={(value) => {
              const apiMode = value as AppSettings['apiMode']
              updateActiveProfile({ apiMode }, true)
            }}
            options={[
              { label: 'Images API (/v1/images)', value: 'images' },
              { label: 'Responses API (/v1/responses)', value: 'responses' },
            ]}
            disabled={activeProfileLocked}
            className={SETTING_SELECT_MD_CLASS}
          />
          <div data-selectable-text className="mt-1.5 text-xs leading-relaxed text-fg-muted">
            Images API 直接请求图像模型；Responses API 由文本模型调用图像生成工具。{activeProfile.provider === 'new-api' ? 'هذا الخيار مخصص لـ GPT Image؛ بينما تتصل Gemini وGrok وSeedream بواجهات الصور الأصلية الخاصة بها مباشرة.' : ''}支持通过链接参数导入：<code className="rounded bg-fill px-1 py-0.5">?apiMode=images</code> أو <code className="rounded bg-fill px-1 py-0.5">?apiMode=responses</code>。
          </div>
        </div>
      )}

      <div className="block">
        <div className="mb-1.5 flex items-center justify-between gap-3 text-sm text-fg-secondary">
          <span>{modelFieldLabel}</span>
          {features.modelList && (
            <button type="button" disabled={activeProfileLocked} onClick={(event) => {
              event.currentTarget.focus()
              onOpenModelList()
            }}
              className="text-xs text-blue-500 hover:text-blue-600 disabled:opacity-50">جلب قائمة النماذج</button>
          )}
        </div>
        <ModelIdInput
          key={`${activeProfile.id}-model`}
          aria-label={modelFieldLabel}
          value={activeProfile.model}
          onChange={(value) => updateActiveProfile({ model: value })}
          onBlur={(value) => {
            updateActiveProfile({ model: value }, true)
            confirmUnsupportedModels(modelFieldLabel, splitModelList(value), getProfileModelListCheckRole(activeProfile), (supported) => {
              updateActiveProfile({ model: supported.join(', ') }, true, activeProfileId)
            })
          }}
          disabled={activeProfileLocked}
          placeholder={defaultModel}
        />
        <div data-selectable-text className="mt-1.5 text-xs leading-relaxed text-fg-muted">
          {activeProfile.provider === 'fal' ? (
            <MarkdownRenderer
              content="支持 [GPT Image](https://fal.ai/explore/search?q=gpt-image)、[Gemini（Nano Banana）](https://fal.ai/explore/search?q=nano-banana)、[Grok](https://fal.ai/explore/search?q=grok-imagine-image) 和 [Seedream 5.5](https://fal.ai/explore/search?q=seedream)，点击模型名称查看相关模型 ID，添加参考图后自动使用编辑接口。"
            />
          ) : activeProfile.provider === 'google' ? (
            <>يدعم نماذج صور Gemini (مثل <code className="rounded bg-fill px-1 py-0.5">{defaultModel}</code>) ونماذج النص (تصلح لـ الوكيل المختلط).</>
          ) : activeProfile.provider === 'new-api' && isResponsesProfile ? (
            <>أدخل النموذج النصي (مثل <code className="rounded bg-fill px-1 py-0.5">{DEFAULT_RESPONSES_MODEL}</code>)، ويمكن أيضًا إدخال نماذج صور GPT Image وGemini وGrok وSeedream 5.5 معًا.</>
          ) : activeProfile.provider === 'new-api' ? (
            <>支持 GPT Image、Gemini、Grok 和 Seedream 5.5 图像模型，也可填入 Gemini 文本模型用于混合 Agent。</>
          ) : !features.openAICompatible ? (
            <>نموذج الصور، مثل <code className="rounded bg-fill px-1 py-0.5">{defaultModel}</code>。</>
          ) : activeCustomProvider ? (
            <>قيد الاستخدام حاليًا <code className="rounded bg-fill px-1 py-0.5">{activeCustomProvider.name}</code>。</>
          ) : isResponsesProfile ? (
            <>أدخل النموذج النصي المستخدم لاستدعاء أدوات الصور، مثل <code className="rounded bg-fill px-1 py-0.5">{DEFAULT_RESPONSES_MODEL}</code>。</>
          ) : (
            <>يدعم نماذج صور GPT Image وGemini وGrok وSeedream 5.5.</>
          )}
          多个模型以逗号分隔，可在首页的模型参数中切换。
          {features.apiModes.includes('responses') && (
            <>يدعم الاستيراد عبر معاملات الرابط:<code className="rounded bg-fill px-1 py-0.5">?model=</code>。</>
          )}
        </div>
      </div>

      {showReasoningEffort && (
        <SettingRow
          label="شدة الاستدلال"
          control={(
            <div className="w-28 shrink-0">
              <Select
                value={activeProfile.reasoningEffort ?? ''}
                onChange={(value) => updateActiveProfile({ reasoningEffort: value ? value as ReasoningEffort : undefined }, true)}
                options={[
                  { label: 'افتراضي', value: '' },
                  ...REASONING_EFFORT_VALUES.map((value) => ({ label: value, value })),
                ]}
                disabled={activeProfileLocked}
                className={SETTING_SELECT_SM_CLASS}
              />
            </div>
          )}
          description={(
            <>
              文本模型的思考深度，档位越高耗时越长，有助于 Agent 模式完成复杂任务。并非所有模型都支持全部档位，Responses API 调用图像生成工具时不支持 <code className="rounded bg-fill px-1 py-0.5">minimal</code>.يدعم الاستيراد عبر معاملات الرابط:<code className="rounded bg-fill px-1 py-0.5">?reasoningEffort=</code>。
            </>
          )}
        />
      )}

      {isResponsesProfile && (
        <div className="block">
          <span className="mb-1.5 block text-sm text-fg-secondary">معرّف نموذج الصورة</span>
          <input
            aria-label="معرّف نموذج الصورة"
            value={activeProfile.imageGenerationModel ?? ''}
            onChange={(e) => updateActiveProfile({ imageGenerationModel: e.target.value })}
            onBlur={(e) => {
              const value = e.target.value
              updateActiveProfile({ imageGenerationModel: value }, true)
              const trimmed = value.trim()
              if (trimmed) {
                confirmUnsupportedModels('معرّف نموذج الصورة', [trimmed], 'image', (supported) => {
                  updateActiveProfile({ imageGenerationModel: supported[0] ?? '' }, true, activeProfileId)
                })
              }
            }}
            type="text"
            disabled={activeProfileLocked}
            placeholder="اتركه فارغًا لاستخدام القيمة الافتراضية للواجهة"
            className={SETTING_INPUT_CLASS}
          />
          <div data-selectable-text className="mt-1.5 text-xs leading-relaxed text-fg-muted">
            <code className="rounded bg-fill px-1 py-0.5">image_generation</code> نموذج GPT Image الذي تولّد الأدوات الصور فعليًا؛ تتحدد التعقيد وصيغة المخرجات بهذا النموذج. اتركه فارغًا لاستخدام النموذج الافتراضي للواجهة، مثل <code className="rounded bg-fill px-1 py-0.5">{DEFAULT_IMAGES_MODEL}</code>.يدعم الاستيراد عبر معاملات الرابط:<code className="rounded bg-fill px-1 py-0.5">?imageGenerationModel=</code>。
          </div>
        </div>
      )}

      {showSvgModel && (
        <div className="space-y-3">
          <div className="block">
            <span className="mb-1.5 block text-sm text-fg-secondary">معرّف نموذج كتابة SVG</span>
            <input
              aria-label="معرّف نموذج كتابة SVG"
              value={activeProfile.svgModel ?? ''}
              onChange={(e) => updateActiveProfile({ svgModel: e.target.value })}
              onBlur={(e) => {
                const trimmed = e.target.value.trim()
                updateActiveProfile({ svgModel: trimmed || undefined }, true)
                if (trimmed) {
                  confirmUnsupportedModels('معرّف نموذج كتابة SVG', [trimmed], 'text', (supported) => {
                    updateActiveProfile({ svgModel: supported[0] || undefined }, true, activeProfileId)
                  })
                }
              }}
              type="text"
              disabled={activeProfileLocked}
              placeholder={!features.supportsSvgOptions ? 'اتركه فارغًا لاستخدام النموذج الافتراضي للواجهة' : isResponsesProfile ? 'اتركه فارغًا لاستخدام نموذج Responses' : DEFAULT_SVG_MODEL}
              className={SETTING_INPUT_CLASS}
            />
            <div data-selectable-text className="mt-1.5 text-xs leading-relaxed text-fg-muted">
              {!features.supportsSvgOptions
                ? 'عند إخراج SVG، يولّد نموذج الصور صورة نقطية أولًا ثم يحوّلها نموذج النص إلى رسم متجهي.'
                : <>输出 SVG 时，图像模型先生成位图，再由该文本模型编写 SVG，其 token 用量另行计费。{isResponsesProfile
                  ? 'عند تركه فارغًا لا يُحدد نموذج كتابة SVG؛ تستخدم الواجهة نموذج Responses أو نموذج الكتابة الافتراضي.'
                  : <>عند تركه فارغًا يُستخدم <code className="rounded bg-fill px-1 py-0.5">{DEFAULT_SVG_MODEL}</code>。</>}</>}
            </div>
          </div>
          {features.supportsSvgOptions && (
            <SettingRow
              label="شدة استدلال SVG"
              control={(
                <div className="w-28 shrink-0">
                  <Select
                    value={activeProfile.svgReasoningEffort ?? ''}
                    onChange={(value) => updateActiveProfile({ svgReasoningEffort: value ? value as ReasoningEffort : undefined }, true)}
                    options={[
                      { label: 'افتراضي', value: '' },
                      ...REASONING_EFFORT_VALUES.map((value) => ({ label: value, value })),
                    ]}
                    disabled={activeProfileLocked}
                    className={SETTING_SELECT_SM_CLASS}
                  />
                </div>
              )}
              description="عمق تفكير نموذج كتابة SVG؛ المستويات الأعلى تستغرق وقتًا أطول وتساعد في المهام المعقدة. لا تدعم جميع النماذج كل المستويات، والافتراضي هو إعداد النموذج نفسه."
            />
          )}
        </div>
      )}

      {showStreamingSwitch && (
        <div className="block space-y-3">
          <SettingRow
            label="البث المباشر"
            control={(
              <Switch
                checked={Boolean(activeProfile.streamImages)}
                onChange={(checked) => updateActiveProfile({ streamImages: checked }, true)}
                disabled={activeProfileLocked}
                label="البث المباشر"
              />
            )}
            description={showStreamPartialImages
              ? '开启后请求以流式传输。并非所有服务商和网关都支持此功能。OpenAI Images API 需要配合请求中间步骤图像来维持连接，且数量大于 1 时会将多图生成拆分为并发单图；GIF 仅在 Responses API 下流式返回任务状态和最终结果，不请求中间图；SVG 不启用流式。'
              : 'عند التفعيل، تُرسل الطلبات بالبث المباشر؛ ويمكن معاينة الصور الوسطية أثناء التوليد، لكن لا تدعمه جميع البوابات.'}
          />
          {showStreamPartialImages && (
            <SettingRow
              className={activeProfile.streamImages ? 'block' : 'block opacity-60'}
              label="عدد صور الخطوات الوسيطة المطلوبة"
              control={(
                <div className="w-28 shrink-0">
                  <Select
                    value={normalizeStreamPartialImages(activeProfile.streamPartialImages)}
                    onChange={(value) => updateActiveProfile({ streamPartialImages: normalizeStreamPartialImages(value) }, true)}
                    disabled={!activeProfile.streamImages || activeProfileLocked}
                    options={[
                      { label: '0، بلا طلب', value: 0 },
                      { label: '1 صورة', value: 1 },
                      { label: '2 صورتان', value: 2 },
                      { label: '3 صور', value: 3 },
                    ]}
                    className={SETTING_SELECT_SM_CLASS}
                  />
                </div>
              )}
              description={(
                <>
                  مقابل <code className="rounded bg-fill px-1 py-0.5">partial_images</code> 参数（0-3）。建议设为 2 或 3 以避免长时间生成时连接超时断开。实际返回的每张中间图像会产生少量额外计费。设为 0 时不请求中间步骤图像，连接可能因无数据传输而被断开。
                </>
              )}
            />
          )}
        </div>
      )}

      <SettingRow
        label="طريقة تنفيذ الخلفية الشفافة"
        control={(
          <div className="w-28 shrink-0">
            <Select
              value={resolvedActiveProfile.transparentBackgroundMethod}
              onChange={(value) => updateActiveProfile({ transparentBackgroundMethod: value as ApiProfile['transparentBackgroundMethod'] }, true)}
              options={[
                { label: 'أصلي عبر API', value: 'api' },
                { label: 'معالجة محلية لاحقة', value: 'local' },
              ]}
              disabled={activeProfileLocked || !supportsNativeTransparent}
              className={SETTING_SELECT_SM_CLASS}
            />
          </div>
        )}
        description={(
          <>
            {supportsNativeTransparent
              ? `API 原生会请求接口直接生成透明背景，需当前接口支持；本地后处理会生成纯色背景并在${isTauri ? '本地' : '浏览器中'}去除。`
              : activeImageFamily ? 'ينشئ نموذج الصور الحالي الخلفية الشفافة عبر معالجة محلية لاحقة.' : <>لم يُربَط Manifest بعد لمزود الخدمة المخصص الحالي <code className="rounded bg-fill px-1 py-0.5">$params.background</code>، لذا لا يمكن استخدام الخلفية الشفافة الأصلية عبر API.</>}
          </>
        )}
      />

      {features.responseFormatB64Json && !(activeProfile.provider === 'new-api' && (activeImageFamily === 'gemini' || resolvedActiveProfile.apiMode === 'responses' || usesNativeGeminiTextApi(resolvedActiveProfile))) && (
        <SettingRow
          label="إرجاع بيانات الصورة بصيغة Base64"
          control={(
            <Switch
              checked={shouldReturnBase64(activeProfile)}
              onChange={(checked) => updateActiveProfile({ responseFormatB64Json: checked }, true)}
              disabled={activeProfileLocked}
              label="إرجاع بيانات الصورة بصيغة Base64"
            />
          )}
          description={(
            <>
              عند التفعيل يُضاف إلى جسم الطلب <code className="bg-fill px-1 py-0.5 rounded">response_format: b64_json</code>，使接口直接返回 Base64 编码的图片数据而非 URL。{!isTauri && 'بسبب قيود النطاقات، يُفعَّل افتراضيًا في النسخة الويب عند استخدام عناوين xAI وByteDance الرسمية؛ والإعداد اليدوي لا يتغير بتغير العنوان.'}并非所有服务商和网关都支持此功能。
            </>
          )}
        />
      )}

      {features.codexCli && !activeImageFamily && !usesNativeGeminiTextApi(resolvedActiveProfile) && (
        <SettingRow
          label="وضع التوافق مع Codex CLI"
          control={(
            <Switch
              checked={activeProfile.codexCli}
              onChange={(checked) => updateActiveProfile({ codexCli: checked }, true)}
              disabled={activeProfileLocked}
              label="وضع التوافق مع Codex CLI"
            />
          )}
          description={(
            <>
              عند التفعيل، تُطبَّق المعلمات التي يدعمها Codex CLI فعليًا. يدعم الاستيراد عبر معلمات الرابط:<code className="bg-fill px-1 py-0.5 rounded">codexCli=true</code>。
            </>
          )}
        />
      )}

      {!features.optionalBaseUrl && (
        <SettingRow
          label="مهلة الطلب (بالثواني)"
          control={(
            <div className="w-20 shrink-0">
              <BoundedNumberInput
                key={`${activeProfileId}-timeout`}
                label="مهلة الطلب (بالثواني)"
                value={activeProfile.timeout}
                min={10}
                max={600}
                emptyValue={DEFAULT_SETTINGS.timeout}
                disabled={activeProfileLocked}
                onCommit={(timeout) => updateActiveProfile({ timeout }, true, activeProfileId)}
                className={SETTING_NUMBER_SM_CLASS}
              />
            </div>
          )}
          description={`单次请求等待上限（10–600 秒，默认 ${DEFAULT_SETTINGS.timeout} 秒）。`}
        />
      )}
    </div>
  )
}
