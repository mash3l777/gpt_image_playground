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
    ? `تم فتح عناصر ${enabledZipDownloadRouteCount} للتنزيل المجمع باستخدام الحزم المضغوطة.`
    : 'لم يتم فتح أي طريقة للتنزيل المجمع باستخدام الحزم المضغوطة.'

  const showNotificationPermissionMessage = (result: Exclude<BrowserNotificationPermissionResult, { ok: true }>) => {
    if (result.reason === 'unsupported') {
      showToast(isTauri ? 'البيئة الحالية لا تدعم إعلامات النظام' : 'المتصفح الحالي لا يدعم إشعارات النظام', 'error')
    } else if (result.reason === 'insecure') {
      showToast('يتطلب إعلام النظام سياق أمان HTTPS أو localhost', 'error')
    } else if (result.reason === 'denied') {
      showToast(isTauri ? 'تم رفض إذن الإخطار. يرجى السماح لهذا التطبيق بإرسال الإشعارات في "الإشعارات" في إعدادات Windows.' : 'تم رفض إذن الإعلام من قبل المتصفح. يرجى تشغيله يدويًا في إعدادات موقع الويب على الجانب الأيسر من شريط العناوين.', 'error')
    } else {
      showToast('لم يتم تمكين إشعارات النظام', 'info')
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
      showToast('تم تشغيل إشعار المهمة', 'success')
    } else {
      showNotificationPermissionMessage(result)
    }
  }

  useEffect(() => {
    if (!isTauri) return
    getDefaultSaveDir().then(setDefaultSaveDir).catch((err) => {
      console.error('فشل في قراءة عنوان الحفظ الافتراضي:', err)
      setDefaultSaveDir(typeof err === 'string' ? err : 'فشلت القراءة')
    })
  }, [])

  const handleChangeDefaultSaveDir = async () => {
    try {
      const dir = await changeSaveDirWithMigration()
      if (dir) setDefaultSaveDir(dir)
    } catch (err) {
      console.error('فشل في تغيير عنوان الحفظ الافتراضي:', err)
      showToast(typeof err === 'string' ? err : 'فشل في تغيير عنوان الحفظ الافتراضي', 'error')
    }
  }

  const handleOpenDefaultSaveDir = async () => {
    try {
      await openDefaultSaveDir()
    } catch (err) {
      console.error('فشل في فتح عنوان الحفظ الافتراضي:', err)
      showToast(typeof err === 'string' ? err : 'فشل في فتح عنوان الحفظ الافتراضي', 'error')
    }
  }

  const handleOpenLogDir = async () => {
    try {
      await openTauriLogDir()
    } catch (err) {
      console.error('فشل في فتح دليل السجل:', err)
      showToast(typeof err === 'string' ? err : 'فشل في فتح دليل السجل', 'error')
    }
  }

  const submitKeyLabel = navigator.userAgent.includes('Mac') ? '⌘ + Enter' : 'Ctrl + Enter'

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">إدخال</h4>
        <SettingRow
          className="hidden sm:block"
          label="طريقة تقديم المهمة"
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
          description={`عند تحديد ${submitKeyLabel}، سيتم التفاف Enter؛ عند تحديد Enter، سيتم التفاف Shift + Enter.`}
        />
        <SettingRow
          className="sm:hidden"
          label="طريقة تقديم المهمة"
          control={(
            <div className="w-28 shrink-0">
              <Select
                value={draft.enterSubmit ? 'enter' : 'button'}
                onChange={(val) => commitSettings({ ...draft, enterSubmit: val === 'enter' })}
                options={[
                  { label: 'زر الإرسال', value: 'button' },
                  { label: 'زر الإدخال/الإرسال', value: 'enter' },
                ]}
                className={SETTING_SELECT_SM_CLASS}
              />
            </div>
          )}
          description="عند تحديد زر الإدخال/الإرسال، يمكن إرسال الإدخال؛ وبخلاف ذلك، يتم استخدام زر الإرسال فقط للإرسال."
        />
        <SettingRow
          label="إرسال كلمات سريعة متعددة على دفعات"
          control={(
            <Switch
              checked={draft.showBatchPrompt}
              onChange={(checked) => commitSettings({ ...draft, showBatchPrompt: checked })}
              label="إرسال كلمات سريعة متعددة على دفعات"
            />
          )}
          description="بعد تشغيله، سيتم عرض خيار &quot;الدفعة&quot; في شريط المعلمات على الصفحة الرئيسية، والذي يمكنه إرسال كلمات مطالبة متعددة مفصولة بسطرين فارغين في وقت واحد، ويدعم قائمة الانتظار أو التنفيذ المتزامن."
        />
        <SettingRow
          label="امسح مربع الإدخال بعد إرسال المهمة"
          control={(
            <Switch
              checked={draft.clearInputAfterSubmit}
              onChange={(checked) => commitSettings({ ...draft, clearInputAfterSubmit: checked })}
              label="امسح مربع الإدخال بعد إرسال المهمة"
            />
          )}
          description="بعد تشغيله، سيتم مسح الأوصاف النصية والصور المرجعية عند إرسال مهمة تم إنشاؤها بنجاح."
        />
        <SettingRow
          label="قم بتحميل مربع الإدخال الأخير بعد إعادة التشغيل"
          control={(
            <Switch
              checked={draft.persistInputOnRestart}
              onChange={(checked) => commitSettings({ ...draft, persistInputOnRestart: checked })}
              label="قم بتحميل مربع الإدخال الأخير بعد إعادة التشغيل"
            />
          )}
          description="بعد الإغلاق، لن تستمر الأوصاف النصية والصور المرجعية، وسيتم استخدام مربع الإدخال الفارغ في المرة التالية التي يتم فيها تشغيله."
        />
        <SettingRow
          label="طريقة تحرير الرسم المرجعي"
          control={(
            <div className="w-28 shrink-0">
              <Select
                value={draft.referenceImageEditAction}
                onChange={(val) => commitSettings({ ...draft, referenceImageEditAction: val as AppSettings['referenceImageEditAction'] })}
                options={[
                  { label: 'اسأل في كل مرة', value: 'ask' },
                  { label: 'لوحة الرسم', value: 'sketch' },
                  { label: 'القناع', value: 'mask' },
                ]}
                className={SETTING_SELECT_SM_CLASS}
              />
            </div>
          )}
          description="يتحكم في ما إذا كان سيتم السؤال في كل مرة عند النقر فوق &quot;تحرير الصورة&quot; في معاينة الصورة المرجعية، أو استخدام لوحة الرسم مباشرةً لوضع علامة على قناع أو إضافته."
        />
      </section>
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">المهام والتنزيلات</h4>
        <SettingRow
          label="قم بإعادة استخدام تكوين API للمهمة مؤقتًا عند إعادة استخدام التكوين."
          control={(
            <Switch
              checked={draft.reuseTaskApiProfileTemporarily}
              onChange={(checked) => commitSettings({ ...draft, reuseTaskApiProfileTemporarily: checked })}
              label="قم بإعادة استخدام تكوين API للمهمة مؤقتًا عند إعادة استخدام التكوين."
            />
          )}
          description="عند تشغيله، سيتم استخدام تكوين API للمهمة مؤقتًا عند إعادة استخدام المهام التاريخية. إذا تعذر العثور على التكوين، فسوف تظهر مطالبة الإرسال؛ وبعد إيقاف التشغيل، سيستمر استخدام تكوين API الحالي."
        />
        <SettingRow
          label="تتم إضافة المهام الجديدة من صفحة المفضلة إلى المفضلة الحالية"
          control={(
            <Switch
              checked={draft.saveTasksToActiveFavoriteCollection}
              onChange={(checked) => commitSettings({ ...draft, saveTasksToActiveFavoriteCollection: checked })}
              label="تتم إضافة المهام الجديدة من صفحة المفضلة إلى المفضلة الحالية"
            />
          )}
          description="بعد تشغيله، ستتم إضافة المهام الجديدة التي تم إرسالها أو إعادة محاولتها على صفحة المفضلة تلقائيًا إلى المفضلة الحالية، وسترث المهام التي تمت إعادة محاولتها أيضًا مفضلات المهمة الأصلية؛ ستتم إضافة المهام المقدمة في نظرة عامة على المفضلة أو &quot;جميع المفضلة&quot; إلى المفضلة الافتراضية."
        />
        <SettingRow
          label="لا تزال المهام الناجحة تعرض زر إعادة المحاولة"
          control={(
            <Switch
              checked={draft.alwaysShowRetryButton}
              onChange={(checked) => commitSettings({ ...draft, alwaysShowRetryButton: checked })}
              label="لا تزال المهام الناجحة تعرض زر إعادة المحاولة"
            />
          )}
          description="عند التمكين، سيتم عرض زر إعادة المحاولة على بطاقة المهمة حتى إذا تم إنشاء المهمة بنجاح."
        />
        <SettingRow
          label="وضع إعادة المحاولة"
          control={(
            <div className="w-32 shrink-0">
              <Select
                value={draft.retryMode}
                onChange={(val) => commitSettings({ ...draft, retryMode: val as AppSettings['retryMode'] })}
                options={[
                  { label: 'إنشاء مهمة جديدة', value: 'new' },
                  { label: 'الكتابة فوق المهام الفاشلة', value: 'overwriteFailed' },
                  ...(draft.alwaysShowRetryButton ? [{ label: 'تغطية أي مهمة', value: 'overwriteAll' }] : []),
                ]}
                className={SETTING_SELECT_SM_CLASS}
              />
            </div>
          )}
          description="عند الكتابة فوق، سيتم الاحتفاظ بوقت الإنشاء وجمع المهمة الأصلية، وسيتم مسح النتائج القديمة والمهام المستهلكة للوقت وإعادة إنشائها؛ عند إعادة محاولة استخدام بطاقة الصورة في محادثة Agent، سيتم دائمًا إنشاء مهمة جديدة."
        />
        <SettingRow
          label="إرفاق الصور لتوليد كلمات سريعة"
          control={(
            <Switch
              checked={draft.imagePromptHints}
              onChange={(checked) => commitSettings({ ...draft, imagePromptHints: checked })}
              label="إرفاق الصور لتوليد كلمات سريعة"
            />
          )}
          description="قم بإضافة البادئة &quot;إنشاء صورة:&quot; لطلبات الصور الأصلية لـ Gemini وألحق كلمة تلميح البحث عند تمكين Google Search أو Image Search. تبقى أدوات البحث بعد الإغلاق."
        />
        <SettingRow
          label="السماح للنموذج بإعادة كتابة كلمات المطالبة بالتحسين"
          control={(
            <Switch
              checked={draft.allowPromptRewrite}
              onChange={(checked) => commitSettings({ ...draft, allowPromptRewrite: checked })}
              label="السماح للنموذج بإعادة كتابة كلمات المطالبة بالتحسين"
            />
          )}
          description="بعد تشغيله، لن تحتوي طلبات Image API وجميع طلبات Responses API في وضع التوافق Codex CLI على كلمات مطالبة مضادة للكتابة مرفقة بعد الآن، مما يسمح للنموذج بتحسين كلمات المطالبة وفقًا لاستراتيجية مزود الخدمة."
        />
        <SettingRow
          label="طريقة التنزيل الدفعي باستخدام الحزم المضغوطة"
          control={(
            <button type="button" onClick={onOpenZipDownloadRouteManager} className={SETTING_ACTION_BUTTON_CLASS}>
              الإدارة
            </button>
          )}
          description={zipDownloadRouteSummary}
        />
        {isTauri && (
          <>
            <SettingRow
              label="مكان حفظ الملف"
              control={(
                <div className="w-28 shrink-0">
                  <Select
                    value={draft.saveLocationMode}
                    onChange={(val) => {
                      markSaveLocationAsked()
                      commitSettings({ ...draft, saveLocationMode: val as AppSettings['saveLocationMode'] })
                    }}
                    options={[
                      { label: 'اسأل في كل مرة', value: 'ask' },
                      { label: 'العنوان الافتراضي', value: 'default' },
                    ]}
                    className={SETTING_SELECT_SM_CLASS}
                  />
                </div>
              )}
              description="عند تنزيل الصور والحزم المضغوطة وتصدير النسخ الاحتياطية، حدد موقع الحفظ في كل مرة، أو احفظ مباشرة في عنوان الحفظ الافتراضي؛ عند الحفظ مباشرة، سيتم إضافة الملف الذي يحمل نفس الاسم تلقائيًا برقم تسلسلي ولن تتم الكتابة فوقه."
            />
            <SettingRow
              label="عنوان الحفظ الافتراضي"
              control={(
                <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={handleChangeDefaultSaveDir} className={SETTING_ACTION_BUTTON_CLASS}>
                    التغيير
                  </button>
                  <button type="button" onClick={handleOpenDefaultSaveDir} className={SETTING_ACTION_BUTTON_CLASS}>
                    مفتوح
                  </button>
                </div>
              )}
              description={<span className="break-all">{defaultSaveDir || 'القراءة…'}</span>}
            />
          </>
        )}
      </section>
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">إشعار</h4>
        <SettingRow
          label="إرسال إشعارات النظام عند اكتمال المهام أو فشلها"
          control={(
            <Switch
              checked={draft.taskCompletionNotification}
              onChange={() => { void toggleTaskCompletionNotification() }}
              label="إرسال إشعارات النظام عند اكتمال المهام أو فشلها"
            />
          )}
          description={isTauri
            ? 'عند التمكين، يتم إرسال إعلامات النظام عند انتهاء إنشاء الصور في وضع المعرض ووضع المساعد (بغض النظر عن النجاح أو الفشل). إذا لم تتلق إشعارات، فيرجى التحقق من مفتاح الإشعارات لهذا التطبيق في إعدادات Windows.'
            : 'عند التمكين، يتم إرسال إعلامات نظام المتصفح عند انتهاء إنشاء الصور في وضع المعرض ووضع المساعد (بغض النظر عن النجاح أو الفشل). قد يطلب المتصفح إذنًا للإشعار أو يرفضه بشكل افتراضي، يرجى التحقق من النصائح ذات الصلة.'}
        />
      </section>
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">الخصوصية</h4>
        <SettingRow
          label="مفاتيح اختصار وضع الخصوصية"
          control={(
            <ShortcutRecorder
              value={draft.privacyModeShortcut}
              defaultValue={DEFAULT_PRIVACY_MODE_SHORTCUT}
              onChange={(value) => commitSettings({ ...draft, privacyModeShortcut: value })}
            />
          )}
          description="بعد الضغط، سيتم إغلاق كافة النوافذ المنبثقة، وسيتم إخفاء محتويات السجل والمفضلة ومربع الإدخال. لن يتم المطالبة بإخطارات المهام السابقة بعد الآن؛ اضغط مرة أخرى لاستعادة. انقر فوق الزر واضغط على المجموعة الجديدة لتعديلها."
        />
      </section>
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">محادثة Agent</h4>
        <SettingRow
          label="قم بالتمرير تلقائيًا إلى الأسفل بعد إرسال الرسالة"
          control={(
            <Switch
              checked={draft.agentScrollToBottomAfterSubmit}
              onChange={(checked) => commitSettings({ ...draft, agentScrollToBottomAfterSubmit: checked })}
              label="قم بالتمرير تلقائيًا إلى الأسفل بعد إرسال الرسالة"
            />
          )}
          description="بعد تشغيله، وبعد إرسال رسالة بنجاح في وضع المساعد، سيتم التمرير تلقائيًا إلى أسفل المحادثة."
        />
        <SettingRow
          label="يطالب إخراج الصيغة"
          control={(
            <Switch
              checked={draft.agentMathFormattingPrompt}
              onChange={(checked) => commitSettings({ ...draft, agentMathFormattingPrompt: checked })}
              label="يطالب إخراج الصيغة"
            />
          )}
          description={(
            <>
              بعد تشغيله، سيُطلب من Agent استخدامه <code className="inline-code text-[0.9em]">$...$</code> و <code className="inline-code text-[0.9em]">$$...$$</code> إخراج الصيغ الرياضية لضمان تأثيرات العرض العادية.
            </>
          )}
        />
      </section>
      {isTauri && <ProxySettingsSection />}
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-fg">تحديث</h4>
        <SettingRow
          label="التحقق تلقائيا من وجود تحديثات"
          control={(
            <Switch
              checked={draft.autoCheckUpdate}
              onChange={(checked) => commitSettings({ ...draft, autoCheckUpdate: checked })}
              label="التحقق تلقائيا من وجود تحديثات"
            />
          )}
          description="بعد تشغيله، سيتم الحصول على معلومات الإصدار من GitHub عند بدء التشغيل، وسيتم عرض مطالبة NEW في الزاوية اليسرى العليا عند توفر إصدار جديد. بعد الإغلاق، يمكنك التحقق يدويًا من وجود تحديثات في &quot;حول&quot;."
        />
      </section>
      {isTauri && (
        <section className="space-y-4">
          <h4 className="text-sm font-bold text-fg">التشخيص</h4>
          <SettingRow
            label="الكتابة إلى ملف السجل"
            control={(
              <Switch
                checked={draft.writeLogFile}
                onChange={(checked) => commitSettings({ ...draft, writeLogFile: checked })}
                label="الكتابة إلى ملف السجل"
              />
            )}
            description="تسجيل التحذيرات والأخطاء لتسهيل استكشاف الأخطاء وإصلاحها."
          />
          <SettingRow
            label="دليل السجل"
            control={(
              <button type="button" onClick={handleOpenLogDir} className={SETTING_ACTION_BUTTON_CLASS}>
                مفتوح
              </button>
            )}
            description="يتم حفظ السجل في المجلد logs بدليل البيانات ويمكن إرفاقه عند الإبلاغ عن المشكلات."
          />
        </section>
      )}
    </div>
  )
}
