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
        ...(!presetConfigOnly && !isPresetProviderLocked(provider.id) ? [{ label: 'تحرير', onClick: () => onEditProvider(provider) }] : []),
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
      title: 'حذف مزود الخدمة',
      message: `هل أنت متأكد أنك تريد حذف موفر الخدمة المخصص "${provider.name}"؟ ستعود التكوينات التي تستخدمه إلى الواجهة المتوافقة مع OpenAI.`,
      action: () => deleteCustomProvider(provider),
    })
  }

  function deleteCustomProvider(provider: CustomProviderDefinition) {
    if (applyCustomProviderDeletion(draft, provider.id, { dismissPresetProvider, commit: commitSettings })) return
    showToast('تم حذف مزود الخدمة', 'success')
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
      title: `يحتوي ${fieldLabel} على نماذج غير مدعومة`,
      message: 'النماذج التالية غير مدعومة في التكوين الحالي ولن يتم بدء طلبات البناء عند استخدام هذه النماذج.',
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
      cancelText: 'احتياطي',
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
            label="يتم عرضها في قائمة نماذج صندوق الإدخال"
            control={(
              <Switch
                checked={Boolean(activeProfile.showInModelList)}
                onChange={(checked) => updateActiveProfile({ showInModelList: checked || undefined }, true)}
                label="يتم عرضها في قائمة نماذج صندوق الإدخال"
              />
            )}
            description="بعد تشغيله، سيظهر هذا التكوين ونموذجه في قائمة النماذج في مربع الإدخال بالصفحة الرئيسية، ويمكنك التبديل مباشرة بين النماذج والتكوينات."
          />
        )}
      </div>

      <div className="block">
        <span className="mb-1.5 block text-sm text-fg-secondary">اسم التكوين</span>
        <input dir="auto"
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
        <span className="mb-1.5 block text-sm text-fg-secondary">نوع المزوّد</span>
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
        <span className="mb-1.5 block text-sm text-fg-secondary">عنوان API</span>
        <input dir="ltr"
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
            <span className="text-yellow-600 dark:text-yellow-500">تم تمكين الوكيل. يتم تحديد هدف الطلب الفعلي بنهاية النشر، ويتم تجاهل الإعداد هنا.</span>
          ) : activeProfile.provider === 'new-api' ? (
            <span>املأ عنوان موقع New API، و <code className="bg-fill px-1 py-0.5 rounded">/v1</code>、<code className="bg-fill px-1 py-0.5 rounded">/v1beta</code> ستتم إزالة اللاحقة تلقائيًا.</span>
          ) : activeProfile.provider === 'fal' ? (
            <span>تستخدم بشكل افتراضي <code className="bg-fill px-1 py-0.5 rounded">{defaults.baseUrl}</code>؛ عند ملء العنوان المخصص، سيكون بمثابة وكيل fal.ai URL.</span>
          ) : defaults.apiVersion !== 'v1' ? (
            <span>تنتهي ب <code className="bg-fill px-1 py-0.5 rounded">/</code> عند ربط الواجهة، استخدم هذا العنوان مباشرة دون إضافة <code className="bg-fill px-1 py-0.5 rounded">/{defaults.apiVersion}</code> بادئة؛ يمكن استيرادها عن طريق تكوين رابط المشاركة.</span>
          ) : (
            <span>تنتهي ب <code className="bg-fill px-1 py-0.5 rounded">/</code> عند ربط الواجهة، استخدم هذا العنوان مباشرة دون إضافة <code className="bg-fill px-1 py-0.5 rounded">/v1</code> بادئة؛ يدعم الاستيراد عبر معلمات الارتباط:<code className="bg-fill px-1 py-0.5 rounded">?apiUrl=</code>。</span>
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
            ? 'قامت نهاية النشر بتأمين الوكيل وتم إعادة توجيه الطلب إلى API الأولي عبر الخادم. إعدادات URL المذكورة أعلاه ستكون غير صالحة.'
            : 'بعد تمكينه، تتم إعادة توجيه الطلب إلى API الرئيسي من خلال الخادم، والذي يمكنه تجاوز قيود المتصفح عبر المجال. سيكون إعداد URL أعلاه غير صالح.'}
        />
      )}

      <div className="block">
        <span className="mb-1.5 block text-sm text-fg-secondary">مفتاح API</span>
        <PasswordInput
          value={activeProfile.apiKey}
          onChange={(e) => updateActiveProfile({ apiKey: e.target.value })}
          onBlur={(e) => updateActiveProfile({ apiKey: e.target.value }, true)}
          placeholder={defaults.apiKeyPlaceholder ?? 'sk-...'}
          showLabel="عرض API Key"
          hideLabel="إخفاء API Key"
          className={SETTING_INPUT_CLASS}
        />
        <div data-selectable-text className="mt-1.5 text-xs leading-relaxed text-fg-muted">
          يدعم الاستيراد عبر معلمات الارتباط:<code className="bg-fill px-1 py-0.5 rounded">?apiKey=</code>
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
            Images API يطلب نموذج الصورة مباشرة؛ يستدعي Responses API أداة إنشاء الصور من نموذج النص.{activeProfile.provider === 'new-api' ? 'يتم استخدام هذا الخيار لـ GPT وImage وGemini وGrok وSeedream للاتصال مباشرة بواجهات الصور الأصلية الخاصة بها.' : ''}يدعم الاستيراد عبر معلمات الارتباط:<code className="rounded bg-fill px-1 py-0.5">?apiMode=images</code> أو <code className="rounded bg-fill px-1 py-0.5">?apiMode=responses</code>。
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
              className="text-xs text-blue-500 hover:text-blue-600 disabled:opacity-50">الحصول على قائمة النماذج</button>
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
              content="الدعم [GPT Image](https://fal.ai/explore/search?q=gpt-image)、[Gemini（Nano Banana）](https://fal.ai/explore/search?q=nano-banana)、[Grok](https://fal.ai/explore/search?q=grok-imagine-image) و [Seedream 5.5](https://fal.ai/explore/search?q=seedream)، انقر فوق اسم النموذج لعرض النموذج ذي الصلة ID، واستخدم واجهة التحرير تلقائيًا بعد إضافة الصورة المرجعية."
            />
          ) : activeProfile.provider === 'google' ? (
            <>دعم نموذج الصورة Gemini (مثل <code className="rounded bg-fill px-1 py-0.5">{defaultModel}</code>) ونموذج النص (متوفر لـ Agent الهجين).</>
          ) : activeProfile.provider === 'new-api' && isResponsesProfile ? (
            <>املأ نموذج النص (على سبيل المثال. <code className="rounded bg-fill px-1 py-0.5">{DEFAULT_RESPONSES_MODEL}</code>)، يمكنك أيضًا ملء نماذج الصور GPT Image وGemini وGrok وSeedream 5.5 في نفس الوقت.</>
          ) : activeProfile.provider === 'new-api' ? (
            <>يدعم نماذج الصور GPT، وImage، وGemini، وGrok، وSeedream 5.5، ويمكنه أيضًا ملء نموذج النص Gemini لخلط Agent.</>
          ) : !features.openAICompatible ? (
            <>نموذج الصورة، على سبيل المثال. <code className="rounded bg-fill px-1 py-0.5">{defaultModel}</code>。</>
          ) : activeCustomProvider ? (
            <>قيد الاستخدام حاليا <code className="rounded bg-fill px-1 py-0.5">{activeCustomProvider.name}</code>。</>
          ) : isResponsesProfile ? (
            <>املأ نموذج النص المستخدم لاستدعاء أداة الصورة، على سبيل المثال. <code className="rounded bg-fill px-1 py-0.5">{DEFAULT_RESPONSES_MODEL}</code>。</>
          ) : (
            <>يدعم نماذج الصور GPT، وImage، وGemini، وGrok، وSeedream 5.5.</>
          )}
          يتم فصل النماذج المتعددة بفواصل ويمكن تبديلها في معلمات النموذج على الصفحة الرئيسية.
          {features.apiModes.includes('responses') && (
            <>يدعم الاستيراد عبر معلمات الارتباط:<code className="rounded bg-fill px-1 py-0.5">?model=</code>。</>
          )}
        </div>
      </div>

      {showReasoningEffort && (
        <SettingRow
          label="قوة المنطق"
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
              عمق التفكير في النموذج النصي، كلما زاد الترس، كلما استغرق وقتًا أطول، مما يساعد وضع المساعد على إكمال المهام المعقدة. لا تدعم جميع الموديلات جميع التروس، ولا يدعم Responses API عند استدعاء أداة إنشاء الصور <code className="rounded bg-fill px-1 py-0.5">minimal</code>. يدعم الاستيراد عبر معلمات الارتباط:<code className="rounded bg-fill px-1 py-0.5">?reasoningEffort=</code>。
            </>
          )}
        />
      )}

      {isResponsesProfile && (
        <div className="block">
          <span className="mb-1.5 block text-sm text-fg-secondary">معرّف نموذج الصور</span>
          <input dir="ltr"
            aria-label="معرّف نموذج الصور"
            value={activeProfile.imageGenerationModel ?? ''}
            onChange={(e) => updateActiveProfile({ imageGenerationModel: e.target.value })}
            onBlur={(e) => {
              const value = e.target.value
              updateActiveProfile({ imageGenerationModel: value }, true)
              const trimmed = value.trim()
              if (trimmed) {
                confirmUnsupportedModels('معرّف نموذج الصور', [trimmed], 'image', (supported) => {
                  updateActiveProfile({ imageGenerationModel: supported[0] ?? '' }, true, activeProfileId)
                })
              }
            }}
            type="text"
            disabled={activeProfileLocked}
            placeholder="اتركه فارغًا لاستخدام الإعدادات الافتراضية للواجهة"
            className={SETTING_INPUT_CLASS}
          />
          <div data-selectable-text className="mt-1.5 text-xs leading-relaxed text-fg-muted">
            <code className="rounded bg-fill px-1 py-0.5">image_generation</code> نموذج GPT Image الذي تم إنتاجه بالفعل بواسطة الأداة، يتم تحديد التعقيد وتنسيق الإخراج بواسطة هذا النموذج. اتركه فارغًا لاستخدام النموذج الافتراضي للواجهة، على سبيل المثال. <code className="rounded bg-fill px-1 py-0.5">{DEFAULT_IMAGES_MODEL}</code>. يدعم الاستيراد عبر معلمات الارتباط:<code className="rounded bg-fill px-1 py-0.5">?imageGenerationModel=</code>。
          </div>
        </div>
      )}

      {showSvgModel && (
        <div className="space-y-3">
          <div className="block">
            <span className="mb-1.5 block text-sm text-fg-secondary">نموذج الكتابة SVG ID</span>
            <input dir="ltr"
              aria-label="نموذج الكتابة SVG ID"
              value={activeProfile.svgModel ?? ''}
              onChange={(e) => updateActiveProfile({ svgModel: e.target.value })}
              onBlur={(e) => {
                const trimmed = e.target.value.trim()
                updateActiveProfile({ svgModel: trimmed || undefined }, true)
                if (trimmed) {
                  confirmUnsupportedModels('نموذج الكتابة SVG ID', [trimmed], 'text', (supported) => {
                    updateActiveProfile({ svgModel: supported[0] || undefined }, true, activeProfileId)
                  })
                }
              }}
              type="text"
              disabled={activeProfileLocked}
              placeholder={!features.supportsSvgOptions ? 'اتركه فارغًا لاستخدام النموذج الافتراضي للواجهة' : isResponsesProfile ? 'اتركه فارغًا لاستخدام طراز Responses' : DEFAULT_SVG_MODEL}
              className={SETTING_INPUT_CLASS}
            />
            <div data-selectable-text className="mt-1.5 text-xs leading-relaxed text-fg-muted">
              {!features.supportsSvgOptions
                ? 'عند إخراج SVG، يقوم نموذج الصورة أولاً بإنشاء صورة نقطية، ثم يقوم بتحويل نموذج النص إلى صورة متجهة.'
                : <>عند إخراج SVG، يقوم نموذج الصورة أولاً بإنشاء صورة نقطية، ثم يكتب نموذج النص SVG، وتتم فوترة استخدام token بشكل منفصل.{isResponsesProfile
                  ? 'عند تركه فارغًا، لا يتم تحديد نموذج الكتابة SVG، وتستخدم الواجهة نموذج Responses أو نموذج الكتابة الافتراضي.'
                  : <>تستخدم عند تركها فارغة <code className="rounded bg-fill px-1 py-0.5">{DEFAULT_SVG_MODEL}</code>。</>}</>}
            </div>
          </div>
          {features.supportsSvgOptions && (
            <SettingRow
              label="قوة المنطق SVG"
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
              description="لدى SVG تفكير عميق في كتابة النماذج. كلما زاد الترس، كلما استغرق وقتًا أطول، مما يساعد على إكمال المهام المعقدة. لا تدعم جميع الطرز جميع التروس، ويتم استخدام إعدادات النموذج الخاصة بشكل افتراضي."
            />
          )}
        </div>
      )}

      {showStreamingSwitch && (
        <div className="block space-y-3">
          <SettingRow
            label="البث التدريجي"
            control={(
              <Switch
                checked={Boolean(activeProfile.streamImages)}
                onChange={(checked) => updateActiveProfile({ streamImages: checked }, true)}
                disabled={activeProfileLocked}
                label="البث التدريجي"
              />
            )}
            description={showStreamPartialImages
              ? 'عند التمكين، يتم دفق الطلبات. لا يدعم جميع موفري الخدمة والبوابات هذه الميزة. يحتاج OpenAI Images API إلى التعاون مع طلب صور الخطوة المتوسطة للحفاظ على الاتصال، وعندما يكون العدد أكبر من 1، سيتم تقسيم إنشاء الصور المتعددة إلى صور مفردة متزامنة؛ يقوم GIF ببث حالة المهمة والنتائج النهائية فقط ضمن Responses API، ولا يطلب صورًا وسيطة؛ SVG لا يتيح البث.'
              : 'عند التمكين، يتم دفق الطلبات. يمكن معاينة الصور المتوسطة أثناء البث، ولكن لا تدعم كافة البوابات هذه الميزة.'}
          />
          {showStreamPartialImages && (
            <SettingRow
              className={activeProfile.streamImages ? 'block' : 'block opacity-60'}
              label="اطلب عدد صور الخطوة المتوسطة"
              control={(
                <div className="w-28 shrink-0">
                  <Select
                    value={normalizeStreamPartialImages(activeProfile.streamPartialImages)}
                    onChange={(value) => updateActiveProfile({ streamPartialImages: normalizeStreamPartialImages(value) }, true)}
                    disabled={!activeProfile.streamImages || activeProfileLocked}
                    options={[
                      { label: '0، لا يوجد طلب', value: 0 },
                      { label: 'صورة واحدة', value: 1 },
                      { label: 'صورتان', value: 2 },
                      { label: 'ثلاث صور', value: 3 },
                    ]}
                    className={SETTING_SELECT_SM_CLASS}
                  />
                </div>
              )}
              description={(
                <>
                  تتوافق <code className="rounded bg-fill px-1 py-0.5">partial_images</code> المعلمات (0-3). يوصى بضبطه على 2 أو 3 لتجنب انتهاء مهلة الاتصال وانقطاعه عند الإنشاء لفترة طويلة. هناك رسوم إضافية صغيرة مقابل كل صورة وسيطة يتم إرجاعها فعليًا. عند الضبط على 0، لا يتم طلب صور الخطوة المتوسطة وقد يتم قطع الاتصال بسبب عدم نقل البيانات.
                </>
              )}
            />
          )}
        </div>
      )}

      <SettingRow
        label="تنفيذ خلفية شفافة"
        control={(
          <div className="w-28 shrink-0">
            <Select
              value={resolvedActiveProfile.transparentBackgroundMethod}
              onChange={(value) => updateActiveProfile({ transparentBackgroundMethod: value as ApiProfile['transparentBackgroundMethod'] }, true)}
              options={[
                { label: 'API أصلي', value: 'api' },
                { label: 'مرحلة ما بعد المعالجة المحلية', value: 'local' },
              ]}
              disabled={activeProfileLocked || !supportsNativeTransparent}
              className={SETTING_SELECT_SM_CLASS}
            />
          </div>
        )}
        description={(
          <>
            {supportsNativeTransparent
              ? `سيطلب API من الواجهة أصلاً إنشاء خلفية شفافة مباشرة، والتي تحتاج إلى دعم من الواجهة الحالية؛ ستقوم المعالجة اللاحقة المحلية بإنشاء خلفية ملونة صلبة وإزالتها في ${isTauri ? 'محلي' : 'في المتصفح'}.`
              : activeImageFamily ? 'يستخدم نموذج الصورة الحالي المعالجة اللاحقة المحلية لإنشاء خلفيات شفافة.' : <>لم يتم تعيين موفر الخدمة المخصصة الحالي Manifest <code className="rounded bg-fill px-1 py-0.5">$params.background</code>، لا يمكن استخدام الخلفية الشفافة الأصلية لـ API.</>}
          </>
        )}
      />

      {features.responseFormatB64Json && !(activeProfile.provider === 'new-api' && (activeImageFamily === 'gemini' || resolvedActiveProfile.apiMode === 'responses' || usesNativeGeminiTextApi(resolvedActiveProfile))) && (
        <SettingRow
          label="إرجاع بيانات الصورة Base64"
          control={(
            <Switch
              checked={shouldReturnBase64(activeProfile)}
              onChange={(checked) => updateActiveProfile({ responseFormatB64Json: checked }, true)}
              disabled={activeProfileLocked}
              label="إرجاع بيانات الصورة Base64"
            />
          )}
          description={(
            <>
              بعد الفتح، قم بإلحاقه بنص الطلب. <code className="bg-fill px-1 py-0.5 rounded">response_format: b64_json</code>، مما يتسبب في قيام الواجهة بإرجاع بيانات الصورة المشفرة Base64 مباشرةً بدلاً من URL.{!isTauri && 'نظرًا للقيود عبر النطاقات، يتم تمكين إصدار الويب افتراضيًا عند استخدام xAI وByteDance Official API URL. لن يتغير مع العنوان بعد الإعداد اليدوي.'}لا يدعم جميع موفري الخدمة والبوابات هذه الميزة.
            </>
          )}
        />
      )}

      {features.codexCli && !activeImageFamily && !usesNativeGeminiTextApi(resolvedActiveProfile) && (
        <SettingRow
          label="وضع التوافق Codex CLI"
          control={(
            <Switch
              checked={activeProfile.codexCli}
              onChange={(checked) => updateActiveProfile({ codexCli: checked }, true)}
              disabled={activeProfileLocked}
              label="وضع التوافق Codex CLI"
            />
          )}
          description={(
            <>
              بعد الفتح، سيتم تطبيق المعلمات المدعومة فعليًا بواسطة Codex وCLI. يدعم الاستيراد عبر معلمات الارتباط:<code className="bg-fill px-1 py-0.5 rounded">codexCli=true</code>。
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
          description={`الحد الأعلى لانتظار طلب واحد (10 – 600 ثانية، افتراضي ${DEFAULT_SETTINGS.timeout} ثانية).`}
        />
      )}
    </div>
  )
}
