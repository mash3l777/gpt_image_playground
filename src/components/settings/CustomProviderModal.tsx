import { useState } from 'react'
import { createPortal } from 'react-dom'
import { readText } from '@tauri-apps/plugin-clipboard-manager'
import type { ApiProfile, AppSettings, CustomProviderDefinition } from '../../types'
import { useDialogLayer } from '../../hooks/useDialogLayer'
import { copyTextToClipboard, getClipboardFailureMessage } from '../../lib/clipboard'
import { createErrorDialog } from '../../lib/errorDialog'
import { isRecord } from '../../lib/isRecord'
import { isTauri } from '../../lib/platform'
import { getPresetProfileIds, isPresetConfigOnlyEnabled, isPresetProviderLocked } from '../../lib/presetConfig'
import { buildCustomProvider } from '../../lib/settingsActions'
import { CUSTOM_PROVIDER_LLM_PROMPT, DEFAULT_CUSTOM_PROVIDER_JSON, serializeCustomProviderManifest } from '../../lib/settingsCustomProvider'
import { findEquivalentApiProfile, importCustomProviderSettingsFromJson, mergeImportedSettings } from '../../providers/presetMerge'
import { isPristineNewOpenAIProfile, switchApiProfileProvider } from '../../providers/profileConfig'
import { useStore } from '../../store'
import { normalizeSettings } from '../../store/settingsSchema'
import { CloseIcon, LinkIcon, SpinnerIcon } from '../icons'
import { TooltipButton } from '../TooltipButton'

interface CustomProviderModalProps {
  draft: AppSettings
  activeProfile: ApiProfile
  provider: CustomProviderDefinition | null
  commitSettings: (next: AppSettings) => void
  onImportSettings: (next: AppSettings) => void
  onClose: () => void
}

function getImportedProfileFromMergedSettings(
  nextSettings: AppSettings,
  previousProfileIds: Set<string>,
  importedSettings: { customProviders: CustomProviderDefinition[], profiles: ApiProfile[] },
) {
  const existingProfile = importedSettings.profiles
    .map((profile) => findEquivalentApiProfile(nextSettings, profile, importedSettings.customProviders))
    .find((profile): profile is ApiProfile => profile != null && previousProfileIds.has(profile.id))
  if (existingProfile) return existingProfile

  return nextSettings.profiles.find((profile) => !previousProfileIds.has(profile.id)) ?? nextSettings.profiles[0]
}

export default function CustomProviderModal({
  draft, activeProfile, provider, commitSettings, onImportSettings, onClose,
}: CustomProviderModalProps) {
  const restorePresetProvider = useStore((s) => s.restorePresetProvider)
  const showToast = useStore((s) => s.showToast)
  const setConfirmDialog = useStore((s) => s.setConfirmDialog)
  const [json, setJson] = useState(() => provider ? serializeCustomProviderManifest(provider) : DEFAULT_CUSTOM_PROVIDER_JSON)
  const [isImportingJson, setIsImportingJson] = useState(false)
  const editingCustomProviderId = provider?.id ?? null

  const saveCustomProvider = () => {
    if (isPresetConfigOnlyEnabled() || (editingCustomProviderId && isPresetProviderLocked(editingCustomProviderId))) return
    try {
      const customProvider = buildCustomProvider(JSON.parse(json), draft.customProviders, editingCustomProviderId)
      if (editingCustomProviderId) {
        const nextDraft = normalizeSettings({
          ...draft,
          customProviders: draft.customProviders.map((provider) =>
            provider.id === editingCustomProviderId ? customProvider : provider,
          ),
        })
        commitSettings(nextDraft)
        onClose()
        showToast('حُدّث تكوين مزود الخدمة', 'success')
        return
      }

      const nextProfile = switchApiProfileProvider(activeProfile, customProvider.id, customProvider)
      const nextDraft = normalizeSettings({
        ...draft,
        customProviders: [...draft.customProviders, customProvider],
        profiles: draft.profiles.map((profile) => profile.id === activeProfile.id ? nextProfile : profile),
      })
      restorePresetProvider(customProvider.id)
      commitSettings(nextDraft)
      onClose()
    } catch (err) {
      setConfirmDialog(createErrorDialog(editingCustomProviderId ? 'لا يمكن حفظ مزود الخدمة المخصص' : 'لا يمكن إنشاء مزود خدمة مخصص', err))
    }
  }

  const copyCustomProviderLlmPrompt = async () => {
    try {
      await copyTextToClipboard(CUSTOM_PROVIDER_LLM_PROMPT)
      showToast('نُسخ توجيهات توليد LLM', 'success')
    } catch (err) {
      showToast(getClipboardFailureMessage('فشل نسخ توجيهات توليد LLM', err), 'error')
    }
  }

  const handleCustomProviderJsonPaste = async () => {
    setIsImportingJson(true)
    try {
      // 客户端中 navigator.clipboard.readText 会弹出 WebView2 的剪贴板权限框，改由插件读取；剪贴板为空或不是文本时插件抛英文错误，按空处理
      const text = isTauri ? await readText().catch(() => '') : await navigator.clipboard.readText()
      if (!text.trim()) {
        showToast('الحافظة فارغة', 'error')
        return
      }
      const imported = importCustomProviderSettingsFromJson(text, draft.customProviders)
      if (imported.profiles.length > 0) {
        const previousProfileIds = new Set(draft.profiles.map((profile) => profile.id))
        const mergedDraft = mergeImportedSettings(draft, imported)
        const importedProfile = getImportedProfileFromMergedSettings(mergedDraft, previousProfileIds, imported)
        const importedProfileAlreadyExisted = previousProfileIds.has(importedProfile.id)
        const shouldReplaceActiveProfile = !editingCustomProviderId && !importedProfileAlreadyExisted && !getPresetProfileIds().has(activeProfile.id) && isPristineNewOpenAIProfile(activeProfile)
        const switchedToExistingProfile = !shouldReplaceActiveProfile && importedProfileAlreadyExisted
        const nextDraft = shouldReplaceActiveProfile
          ? normalizeSettings({
              ...mergedDraft,
              profiles: mergedDraft.profiles.filter((profile) => profile.id !== activeProfile.id),
              activeProfileId: importedProfile.id,
            })
          : normalizeSettings({
              ...mergedDraft,
              activeProfileId: importedProfile.id,
            })
        for (const provider of imported.customProviders) restorePresetProvider(provider.id)
        onImportSettings(nextDraft)
        onClose()
        showToast(shouldReplaceActiveProfile ? 'تم تجاوز التكوين الفارغ الحالي' : switchedToExistingProfile ? 'يوجد تكوين مطابق بالفعل؛ تم التبديل إلى التكوين الموجود' : 'استُورد تكوين JSON وتم التبديل إليه', 'success')
        return
      }

      const provider = imported.customProviders[0]
      setJson(serializeCustomProviderManifest(provider))
      showToast('JSON تم استيراد التكوين', 'success')
    } catch (err) {
      if (isRecord(err) && err.name === 'NotAllowedError') {
        showToast('لا يمكن قراءة الحافظة؛ اسمح للمتصفح بالوصول إليها أو الصق مباشرة في حقل الإدخال', 'error')
      } else {
        setConfirmDialog(createErrorDialog('لا يمكن استيراد مزود خدمة مخصص', err))
      }
    } finally {
      setIsImportingJson(false)
    }
  }

  const layer = useDialogLayer(onClose)
  return createPortal(
    <div className="modal-shell">
      <div className="modal-backdrop" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md modal-panel p-5 animate-modal-in flex flex-col h-[85vh] sm:h-[680px] max-h-[90vh] overflow-hidden">
        <div className="mb-5 flex items-center justify-between gap-4 shrink-0">
          <h3 className="text-base font-bold text-fg">
            {provider ? 'تعديلمزود خدمة مخصص' : 'إنشاء مزود خدمة مخصص'}
          </h3>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="modal-close"
              aria-label="إغلاق"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 flex flex-col min-h-0 px-1 -mx-1 pb-2">
          <div className="mb-6 shrink-0 rounded-2xl bg-fill p-4 border border-transparent">
            <div className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-fg">
              <svg className="h-4 w-4 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              التوليد والاستيراد بنقرة واحدة عبر AI
            </div>
            <div data-selectable-text className="mb-4 text-xs leading-relaxed text-fg-muted">
              复制提示词发给 LLM，可根据 API 文档自动生成完整的配置（包含服务商、模型、URL 等）。复制 LLM 输出的 JSON 后，点击“从剪贴板粘贴并导入”即可一键生效。
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <TooltipButton
                tooltip="يُولَّد تكوين كامل لمزود الخدمة يتضمن النموذج وعنوان الواجهة؛ ويكفي بعد الاستيراد إدخال مفتاح API."
                ariaLabel="نسخ توجيهات LLM المخصصة لتوليد JSON استيراد كامل"
                tooltipClassName="w-56 whitespace-normal text-center"
                onClick={copyCustomProviderLlmPrompt}
                className="btn-secondary flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-fg-body hover:text-fg"
              >
                <LinkIcon className="h-3.5 w-3.5" />
                نسخ توجيهات التوليد
              </TooltipButton>
              <button
                type="button"
                onClick={handleCustomProviderJsonPaste}
                disabled={isImportingJson}
                className="btn-secondary flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-fg-body hover:text-fg disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isImportingJson ? (
                  <>
                    <SpinnerIcon className="w-3.5 h-3.5 animate-spin" />
                    جارٍ الاستيراد...
                  </>
                ) : (
                  'لصق من الحافظة واستيراد'
                )}
              </button>
            </div>
          </div>

          <div className="flex-1 flex flex-col min-h-0">
            <span className="mb-1 shrink-0 block text-xs text-fg-muted">تحرير يدوي (Manifest لتخطيط الواجهة فقط)</span>
            <textarea
              aria-label="تحرير يدوي (Manifest لتخطيط الواجهة فقط)"
              value={json}
              onChange={(e) => setJson(e.target.value)}
              spellCheck={false}
              className="input-field flex-1 min-h-[150px] w-full resize-none px-3 py-2 font-mono text-xs leading-relaxed custom-scrollbar ios-rounded-scroll-fix"
            />
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary rounded-xl px-4 py-2 text-sm"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={saveCustomProvider}
            className="rounded-xl btn-primary px-4 py-2 text-sm font-medium transition"
          >
            {provider ? 'حفظ التعديلات' : 'إنشاء واستخدام'}
          </button>
        </div>
      </div>
    </div>,
    layer,
  )
}
