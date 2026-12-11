import { useEffect, useState } from 'react'
import type { AppSettings } from '../../types'
import { markSaveLocationAsked } from '../../hooks/useSaveLocationPrompt'
import { requestBrowserNotificationPermission, type BrowserNotificationPermissionResult } from '../../lib/browserNotification'
import { DEFAULT_PRIVACY_MODE_SHORTCUT } from '../../lib/keyboardShortcut'
import { isTauri } from '../../lib/platform'
import { getDefaultSaveDir, openDefaultSaveDir } from '../../lib/saveFile'
import { openTauriLogDir } from '../../lib/tauriLog'
import { useStore } from '../../store'
import Select from '../Select'
import { Switch } from '../Switch'
import ProxySettingsSection from './ProxySettingsSection'
import { SETTING_ACTION_BUTTON_CLASS, SETTING_SELECT_SM_CLASS, SettingRow } from './settingFields'
import ShortcutRecorder from './ShortcutRecorder'
import { ZIP_DOWNLOAD_ROUTE_OPTIONS } from './ZipDownloadRouteModal'
import { changeSaveDirWithMigration } from './saveDirMigration'

interface GeneralSettingsTabProps {
  draft: AppSettings
  commitSettings: (nextDraft: AppSettings) => void
  onOpenZipDownloadRouteManager: () => void
}

export default function GeneralSettingsTab({
  draft,
  commitSettings,
  onOpenZipDownloadRouteManager,
}: GeneralSettingsTabProps) {
  const showToast = useStore((s) => s.showToast)
  const [defaultSaveDir, setDefaultSaveDir] = useState('')

  const enabledZipDownloadRouteCount = ZIP_DOWNLOAD_ROUTE_OPTIONS
    .filter((option) => draft.zipDownloadRoutes.includes(option.route))
    .length

  const zipDownloadRouteSummary = enabledZipDownloadRouteCount
    ? `已开启 ${enabledZipDownloadRouteCount} 项使用压缩包进行批量下载的途径`
    : 'لم يُفعَّل أي مسار لتنزيل الدفعات بصيغة أرشيف مضغوط'

  const showNotificationPermissionMessage = (result: Exclude<BrowserNotificationPermissionResult, { ok: true }>) => {
    if (result.reason === 'unsupported') {
      showToast(isTauri ? 'لا يدعم النظام الحالي إشعارات النظام' : 'المتصفح الحالي لا يدعم إشعارات النظام', 'error')
    } else if (result.reason === 'insecure') {
      showToast('تتطلب إشعارات النظام سياقًا آمنًا (HTTPS أو localhost)', 'error')
    } else if (result.reason === 'denied') {
      showToast(isTauri ? 'رُفض إذن الإشعارات؛ اسمح للتطبيق بإرسالها من «الإشعارات» في إعدادات Windows' : 'رفض المتصفح الإذن؛ افتحه يدويًا من إعدادات الموقع يسار شريط العنوان', 'error')
    } else {
      showToast('إشعارات النظام غير مفعلة', 'info')
    }
  }

  const toggleTaskCompletionNotification = async () => {
    if (draft.taskCompletionNotification) {
      commitSettings({ ...draft, taskCompletionNotification: false })
      return
    }

    const result = await requestBrowserNotificationPermission()
    if (result.ok) {
      commitSettings({ ...draft, taskCompletionNotification: true })
      showToast('تم تفعيل إشعارات المهام', 'success')
    } else {
      showNotificationPermissionMessage(result)
    }
  }

  useEffect(() => {
    if (!isTauri) return
    getDefaultSaveDir().then(setDefaultSaveDir).catch((err) => {
      console.error('فشل قراءة عنوان الحفظ الافتراضي:', err)
      setDefaultSaveDir(typeof err === 'string' ? err : 'فشل القراءة')
    })
  }, [])

  const handleChangeDefaultSaveDir = async () => {
    try {
      const dir = await changeSaveDirWithMigration()
      if (dir) setDefaultSaveDir(dir)
    } catch (err) {
      console.error('فشل تغيير موقع الحفظ الافتراضي:', err)
      showToast(typeof err === 'string' ? err : 'فشل تغيير موقع الحفظ الافتراضي', 'error')
    }
  }

  const handleOpenDefaultSaveDir = async () => {
    try {
      await openDefaultSaveDir()
    } catch (err) {
      console.error('فشل فتح موقع الحفظ الافتراضي:', err)
      showToast(typeof err === 'string' ? err : 'فتحعنوان الحفظ الافتراضيفشل', 'error')
    }
  }

  const handleOpenLogDir = async () => {
    try {
      await openTauriLogDir()
    } catch (err) {
      console.error('فشل فتح مجلد السجلات:', err)
      showToast(typeof err === 'string' ? err : 'فشل فتح مجلد السجلات', 'error')
    }
  }

  const submitKeyLabel = navigator.userAgent.includes('Mac') ? '⌘ + Enter' : 'Ctrl + Enter'

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">الإدخال</h4>
        <SettingRow
          className="hidden sm:block"
          label="طريقة إرسال المهمة"
          control={(
            <div className="w-28 shrink-0">
              <Select
                value={draft.enterSubmit ? 'enter' : 'ctrl-enter'}
                onChange={(val) => commitSettings({ ...draft, enterSubmit: val === 'enter' })}
                options={[
                  { label: submitKeyLabel, value: 'ctrl-enter' },
                  { label: 'Enter', value: 'enter' },
                ]}
                className={SETTING_SELECT_SM_CLASS}
              />
            </div>
          )}
          description={`选择 ${submitKeyLabel} 时，Enter 换行；选择 Enter 时，Shift + Enter 换行。`}
        />
        <SettingRow
          className="sm:hidden"
          label="طريقة إرسال المهمة"
          control={(
            <div className="w-28 shrink-0">
              <Select
                value={draft.enterSubmit ? 'enter' : 'button'}
                onChange={(val) => commitSettings({ ...draft, enterSubmit: val === 'enter' })}
                options={[
                  { label: 'زر الإرسال', value: 'button' },
                  { label: 'Enter / زر الإرسال', value: 'enter' },
                ]}
                className={SETTING_SELECT_SM_CLASS}
              />
            </div>
          )}
          description="عند اختيار Enter / زر الإرسال، يمكن الإرسال بمفتاح Enter؛ وإلا يُستخدم زر الإرسال فقط."
        />
        <SettingRow
          label="دفعات متعددة التوجيهات"
          control={(
            <Switch
              checked={draft.showBatchPrompt}
              onChange={(checked) => commitSettings({ ...draft, showBatchPrompt: checked })}
              label="دفعات متعددة التوجيهات"
            />
          )}
          description="عند التفعيل، يظهر خيار «الدفعة» في شريط معلمات الصفحة الرئيسية؛ ويمكن إرسال عدة توجيهات مفصولة بسطرين فارغين دفعة واحدة، مع دعم التنفيذ بالتناوب أو المتوازي."
        />
        <SettingRow
          label="مسح شريط الإدخال بعد إرسال المهمة"
          control={(
            <Switch
              checked={draft.clearInputAfterSubmit}
              onChange={(checked) => commitSettings({ ...draft, clearInputAfterSubmit: checked })}
              label="مسح شريط الإدخال بعد إرسال المهمة"
            />
          )}
          description="عند التفعيل، تُمسح التوجيهات والصور المرجعية بعد إنشاء المهمة بنجاح."
        />
        <SettingRow
          label="تحميل إدخال الجلسة السابقة بعد إعادة التشغيل"
          control={(
            <Switch
              checked={draft.persistInputOnRestart}
              onChange={(checked) => commitSettings({ ...draft, persistInputOnRestart: checked })}
              label="تحميل إدخال الجلسة السابقة بعد إعادة التشغيل"
            />
          )}
          description="عند الإيقاف، لن تُحفظ التوجيهات والصور المرجعية؛ وستبدأ بحقول إدخال فارغة عند التشغيل التالي."
        />
        <SettingRow
          label="طريقة تحرير الصور المرجعية"
          control={(
            <div className="w-28 shrink-0">
              <Select
                value={draft.referenceImageEditAction}
                onChange={(val) => commitSettings({ ...draft, referenceImageEditAction: val as AppSettings['referenceImageEditAction'] })}
                options={[
                  { label: 'السؤال في كل مرة', value: 'ask' },
                  { label: 'لوحة الرسم', value: 'sketch' },
                  { label: 'القناع', value: 'mask' },
                ]}
                className={SETTING_SELECT_SM_CLASS}
              />
            </div>
          )}
          description="يتحكم في سلوك النقر على «تحرير الصورة» ضمن معاينة الصورة المرجعية: إما السؤال في كل مرة أو استخدام لوحة الرسم مباشرة لإضافة تعليقات أو قناع."
        />
      </section>
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">المهام والتنزيل</h4>
        <SettingRow
          label="إعادة استخدام تكوين API الخاص بالمهمة مؤقتًا عند إعادة استخدام التكوين"
          control={(
            <Switch
              checked={draft.reuseTaskApiProfileTemporarily}
              onChange={(checked) => commitSettings({ ...draft, reuseTaskApiProfileTemporarily: checked })}
              label="إعادة استخدام تكوين API الخاص بالمهمة مؤقتًا عند إعادة استخدام التكوين"
            />
          )}
          description="开启后，复用历史任务时会临时使用该任务的 API 配置，找不到该配置时提交会提示；关闭后，会继续使用当前的 API 配置。"
        />
        <SettingRow
          label="تنضم المهام الجديدة في صفحة المفضلة إلى المجموعة الحالية"
          control={(
            <Switch
              checked={draft.saveTasksToActiveFavoriteCollection}
              onChange={(checked) => commitSettings({ ...draft, saveTasksToActiveFavoriteCollection: checked })}
              label="تنضم المهام الجديدة في صفحة المفضلة إلى المجموعة الحالية"
            />
          )}
          description="开启后，在收藏夹页提交或重试出的新任务会自动加入当前收藏夹，重试出的任务同时沿用原任务的收藏夹；在收藏夹总览或“全部收藏”中提交的任务加入默认收藏夹。"
        />
        <SettingRow
          label="إظهار زر إعادة المحاولة للمهام الناجحة أيضًا"
          control={(
            <Switch
              checked={draft.alwaysShowRetryButton}
              onChange={(checked) => commitSettings({ ...draft, alwaysShowRetryButton: checked })}
              label="إظهار زر إعادة المحاولة للمهام الناجحة أيضًا"
            />
          )}
          description="عند التفعيل، يظهر زر إعادة المحاولة على بطاقات المهمة حتى بعد نجاح التوليد."
        />
        <SettingRow
          label="طريقة إعادة المحاولة"
          control={(
            <div className="w-32 shrink-0">
              <Select
                value={draft.retryMode}
                onChange={(val) => commitSettings({ ...draft, retryMode: val as AppSettings['retryMode'] })}
                options={[
                  { label: 'مهمة جديدة', value: 'new' },
                  { label: 'تجاوز المهام الفاشلة', value: 'overwriteFailed' },
                  ...(draft.alwaysShowRetryButton ? [{ label: 'تجاوز أي مهمة', value: 'overwriteAll' }] : []),
                ]}
                className={SETTING_SELECT_SM_CLASS}
              />
            </div>
          )}
          description="عند التجاوز تُحفظ وقت إنشاء المهمة الأصلية ومجموعاتها، وتُمسح النتائج القديمة ومدة التنفيذ ثم يُعاد التوليد؛ وعند إعادة المحاولة على بطاقات الصور في حوار الوكيل، تُنشأ مهمة جديدة دائمًا."
        />
        <SettingRow
          label="إرفاق توجيه توليد الصور"
          control={(
            <Switch
              checked={draft.imagePromptHints}
              onChange={(checked) => commitSettings({ ...draft, imagePromptHints: checked })}
              label="إرفاق توجيه توليد الصور"
            />
          )}
          description="为 Gemini 原生图像请求添加“生成图像：”前缀，并在启用 Google Search 或 Image Search 时附加搜索提示词。关闭后仍保留搜索工具。"
        />
        <SettingRow
          label="السماح للنموذج بإعادة صياغة التوجيه وتحسينه"
          control={(
            <Switch
              checked={draft.allowPromptRewrite}
              onChange={(checked) => commitSettings({ ...draft, allowPromptRewrite: checked })}
              label="السماح للنموذج بإعادة صياغة التوجيه وتحسينه"
            />
          )}
          description="开启后，Codex CLI 兼容模式下的 Image API 请求和所有 Responses API 请求都不再附加防改写提示词，允许模型按服务商策略优化提示词。"
        />
        <SettingRow
          label="مسارات التنزيل المجمّع بصيغة أرشيف مضغوط"
          control={(
            <button type="button" onClick={onOpenZipDownloadRouteManager} className={SETTING_ACTION_BUTTON_CLASS}>
              إدارة
            </button>
          )}
          description={zipDownloadRouteSummary}
        />
        {isTauri && (
          <>
            <SettingRow
              label="موقع حفظ الملفات"
              control={(
                <div className="w-28 shrink-0">
                  <Select
                    value={draft.saveLocationMode}
                    onChange={(val) => {
                      markSaveLocationAsked()
                      commitSettings({ ...draft, saveLocationMode: val as AppSettings['saveLocationMode'] })
                    }}
                    options={[
                      { label: 'السؤال في كل مرة', value: 'ask' },
                      { label: 'العنوان الافتراضي', value: 'default' },
                    ]}
                    className={SETTING_SELECT_SM_CLASS}
                  />
                </div>
              )}
              description="عند تنزيل الصور والأرشيف والنسخ الاحتياطية، يُختار موقع الحفظ في كل مرة أو يُحفظ مباشرة في الموقع الافتراضي؛ وعند الحفظ المباشر تُضاف أرقام تسلسلية للملفات المتطابقة الاسم دون تجاوزها."
            />
            <SettingRow
              label="عنوان الحفظ الافتراضي"
              control={(
                <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={handleChangeDefaultSaveDir} className={SETTING_ACTION_BUTTON_CLASS}>
                    تغيير
                  </button>
                  <button type="button" onClick={handleOpenDefaultSaveDir} className={SETTING_ACTION_BUTTON_CLASS}>
                    فتح
                  </button>
                </div>
              )}
              description={<span className="break-all">{defaultSaveDir || 'جارٍ القراءة…'}</span>}
            />
          </>
        )}
      </section>
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">الإشعارات</h4>
        <SettingRow
          label="إرسال إشعار النظام عند اكتمال المهمة أو فشلها"
          control={(
            <Switch
              checked={draft.taskCompletionNotification}
              onChange={() => { void toggleTaskCompletionNotification() }}
              label="إرسال إشعار النظام عند اكتمال المهمة أو فشلها"
            />
          )}
          description={isTauri
            ? '开启后，画廊模式图像生成和 Agent 模式回复结束时（无论成功或失败）都会发送系统通知。如果没有收到通知，请检查 Windows 设置中本应用的通知开关。'
            : '开启后，画廊模式图像生成和 Agent 模式回复结束时（无论成功或失败）都会发送浏览器系统通知。浏览器可能会请求通知权限或默认拒绝，请查看相关提示。'}
        />
      </section>
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">الخصوصية</h4>
        <SettingRow
          label="مفتاح اختصار وضع الخصوصية"
          control={(
            <ShortcutRecorder
              value={draft.privacyModeShortcut}
              defaultValue={DEFAULT_PRIVACY_MODE_SHORTCUT}
              onChange={(value) => commitSettings({ ...draft, privacyModeShortcut: value })}
            />
          )}
          description="按下后关闭所有弹窗，隐藏历史记录、收藏夹和输入框内容，之前任务的通知不再提示；再按一次恢复。点击按钮后按下新组合即可修改。"
        />
      </section>
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">حوار الوكيل</h4>
        <SettingRow
          label="التمرير التلقائي إلى الأسفل بعد الإرسال"
          control={(
            <Switch
              checked={draft.agentScrollToBottomAfterSubmit}
              onChange={(checked) => commitSettings({ ...draft, agentScrollToBottomAfterSubmit: checked })}
              label="التمرير التلقائي إلى الأسفل بعد الإرسال"
            />
          )}
          description="عند التفعيل، يمرر تلقائيًا إلى أسفل المحادثة بعد إرسال الرسالة بنجاح في وضع الوكيل."
        />
        <SettingRow
          label="تلميح إخراج الصيغ"
          control={(
            <Switch
              checked={draft.agentMathFormattingPrompt}
              onChange={(checked) => commitSettings({ ...draft, agentMathFormattingPrompt: checked })}
              label="تلميح إخراج الصيغ"
            />
          )}
          description={(
            <>
              عند التفعيل، يُطلب من الوكيل استخدام <code className="inline-code text-[0.9em]">$...$</code> و <code className="inline-code text-[0.9em]">$$...$$</code> أخرج الصيغ الرياضية لضمان عرض سليم.
            </>
          )}
        />
      </section>
      {isTauri && <ProxySettingsSection />}
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">تحديث</h4>
        <SettingRow
          label="التحقق التلقائي من التحديثات"
          control={(
            <Switch
              checked={draft.autoCheckUpdate}
              onChange={(checked) => commitSettings({ ...draft, autoCheckUpdate: checked })}
              label="التحقق التلقائي من التحديثات"
            />
          )}
          description="عند التفعيل، تُجلب معلومات الإصدار من GitHub عند بدء التشغيل، وتظهر شارة NEW أعلى اليسار عند توفر إصدار جديد. وعند الإيقاف يمكن فحص التحديثات يدويًا من «حول»."
        />
      </section>
      {isTauri && (
        <section className="space-y-4">
          <h4 className="text-sm font-bold text-fg">التشخيص</h4>
          <SettingRow
            label="كتابة ملف السجل"
            control={(
              <Switch
                checked={draft.writeLogFile}
                onChange={(checked) => commitSettings({ ...draft, writeLogFile: checked })}
                label="كتابة ملف السجل"
              />
            )}
            description="يسجَّل التحذيرات والأخطاء لتسهيل تشخيص المشكلات."
          />
          <SettingRow
            label="مجلد السجلات"
            control={(
              <button type="button" onClick={handleOpenLogDir} className={SETTING_ACTION_BUTTON_CLASS}>
                فتح
              </button>
            )}
            description="تُحفظ السجلات في مجلد logs بمجلد البيانات؛ يمكن إرفاقها عند الإبلاغ عن مشكلات."
          />
        </section>
      )}
    </div>
  )
}
