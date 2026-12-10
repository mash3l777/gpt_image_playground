import { useState } from 'react'
import type { S3SyncConfig, SyncConfig, SyncProtocol, WebDavSyncConfig } from '../../types'
import { hasActiveDataOperations } from '../../lib/dataOperations'
import { useSettingsDataTransfer } from '../../lib/dataProgress'
import { isTauri } from '../../lib/platform'
import { isPresetConfigOnlyEnabled } from '../../lib/presetConfig'
import {
  DEFAULT_SYNC_CONCURRENCY,
  getSyncScopeKey,
  hasSyncContentSelected,
  MAX_SYNC_CONCURRENCY,
  MIN_SYNC_CONCURRENCY,
  validateSyncConnectionConfig,
} from '../../lib/syncConfig'
import { useSyncStatus } from '../../lib/syncStateStorage'
import { cleanupUnusedCloudImages, clearCloudSyncData, syncCloudData, testCloudSyncConnection, useStore } from '../../store'
import { BoundedNumberInput } from '../BoundedNumberInput'
import { Checkbox } from '../Checkbox'
import { CloudSyncIcon, InfoCircleIcon, SettingsIcon, SparklesIcon, SpinnerIcon, TrashIcon } from '../icons'
import { PasswordInput } from '../PasswordInput'
import Select from '../Select'
import { Switch } from '../Switch'
import { TooltipButton } from '../TooltipButton'
import {
  SETTING_BLOCK_BUTTON_CLASS,
  SETTING_BLOCK_DANGER_BUTTON_CLASS,
  SETTING_CARD_CLASS,
  SETTING_DANGER_CARD_CLASS,
  SETTING_INPUT_CLASS,
  SETTING_NUMBER_SM_CLASS,
  SETTING_SELECT_SM_CLASS,
  SettingRow,
} from './settingFields'

interface SyncSettingsTabProps {
  onBeforeSync?: () => void
  onReloadSettings: () => void
}

function formatSyncTime(timestamp: number) {
  return new Date(timestamp).toLocaleString('ar', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
}

function InfoHint({ text, label }: { text: string; label: string }) {
  return (
    <TooltipButton
      tooltip={text}
      ariaLabel={label}
      showOnClick
      tooltipClassName="w-64 max-w-[calc(100vw-1rem)] whitespace-normal text-start"
      wrapperClassName="relative inline-flex align-middle"
      className="inline-flex rounded-full p-0.5 text-fg-faint transition hover:text-fg-secondary"
    >
      <InfoCircleIcon className="h-3.5 w-3.5" />
    </TooltipButton>
  )
}

export default function SyncSettingsTab({ onBeforeSync, onReloadSettings }: SyncSettingsTabProps) {
  const syncConfig = useStore((s) => s.syncConfig)
  const setSyncConfig = useStore((s) => s.setSyncConfig)
  const setConfirmDialog = useStore((s) => s.setConfirmDialog)
  const showToast = useStore((s) => s.showToast)
  const hasRunningOperations = useStore((s) => hasActiveDataOperations(s.tasks, s.agentConversations, s.batchProgress))
  const dataTransferMode = useSettingsDataTransfer((s) => s.mode)
  const syncStatus = useSyncStatus()
  const presetConfigOnly = isPresetConfigOnlyEnabled()

  const [testing, setTesting] = useState(false)
  const [testError, setTestError] = useState('')

  const validationError = validateSyncConnectionConfig(syncConfig)
  const canOperate = !validationError && !dataTransferMode && !testing
  const canSync = canOperate && hasSyncContentSelected(syncConfig, presetConfigOnly)
  const currentScopeKey = getSyncScopeKey(syncConfig)
  const showLastSync = Boolean(syncStatus.lastSyncAt && syncStatus.scopeKey === currentScopeKey)

  const updateConfig = (patch: Partial<SyncConfig>) => {
    setTestError('')
    setSyncConfig(patch)
  }

  const trimS3Field = (key: keyof Pick<S3SyncConfig, 'endpoint' | 'bucket' | 'region' | 'accessKeyId' | 'prefix'>) => {
    const trimmed = syncConfig.s3[key].trim()
    if (trimmed !== syncConfig.s3[key]) updateConfig({ s3: { ...syncConfig.s3, [key]: trimmed } })
  }

  const trimWebDavField = (key: keyof Pick<WebDavSyncConfig, 'url' | 'username'>) => {
    const trimmed = syncConfig.webdav[key].trim()
    if (trimmed !== syncConfig.webdav[key]) updateConfig({ webdav: { ...syncConfig.webdav, [key]: trimmed } })
  }

  const handleTest = async () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const latestConfig = useStore.getState().syncConfig
    const err = validateSyncConnectionConfig(latestConfig)
    if (err) {
      setTestError(err)
      showToast(err, 'error')
      return
    }
    setTesting(true)
    setTestError('')
    try {
      await testCloudSyncConnection(latestConfig)
      showToast('تم اختبار الاتصال بنجاح', 'success')
    } catch (testErr) {
      const msg = testErr instanceof Error ? testErr.message : String(testErr)
      setTestError(msg)
      showToast(msg, 'error')
    } finally {
      setTesting(false)
    }
  }

  const handleSyncNow = async () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    if (hasRunningOperations) {
      showToast('هناك مهمة قيد التقدم، قم بمزامنتها مرة أخرى بعد الانتهاء أو التوقف', 'error')
      return
    }
    onBeforeSync?.()
    setTestError('')
    const result = await syncCloudData({ reason: 'manual', configOverride: useStore.getState().syncConfig })
    if (result.synced && result.settingsUpdated) onReloadSettings()
  }

  return (
    <div className="space-y-4">
      <section className={`${SETTING_CARD_CLASS} space-y-4`}>
        <div className="mb-1 flex items-center gap-2">
          <SettingsIcon className="h-4 w-4 text-fg-body" />
          <h4 className="text-sm font-bold text-fg">إعدادات المزامنة</h4>
        </div>

        <SettingRow
          label="تمكين المزامنة السحابية"
          control={(
            <Switch
              checked={syncConfig.enabled}
              onChange={(checked) => updateConfig({ enabled: checked })}
              label="تمكين المزامنة السحابية"
            />
          )}
          description="بعد تشغيله، سيتم عرض بوابة المزامنة في الشريط العلوي، ويمكن مزامنة البيانات بشكل متزايد بين أجهزة متعددة من خلال التخزين المتوافق مع S3 أو WebDAV."
        />

        <SettingRow
          label="المزامنة تلقائيًا عند بدء التشغيل"
          control={(
            <Switch
              checked={syncConfig.autoSyncOnStartup}
              onChange={(checked) => updateConfig({ autoSyncOnStartup: checked })}
              disabled={!syncConfig.enabled}
              label="المزامنة تلقائيًا عند بدء التشغيل"
            />
          )}
          description="عند إيقاف التشغيل، لا يتم تنفيذ المزامنة إلا بعد النقر يدويًا على زر المزامنة."
        />

        <SettingRow
          label="عدد عمليات الإرسال المتزامنة"
          control={(
            <div className="w-20 shrink-0">
              <BoundedNumberInput
                label="عدد عمليات الإرسال المتزامنة"
                value={syncConfig.concurrency}
                min={MIN_SYNC_CONCURRENCY}
                max={MAX_SYNC_CONCURRENCY}
                emptyValue={DEFAULT_SYNC_CONCURRENCY}
                onCommit={(concurrency) => updateConfig({ concurrency })}
                className={SETTING_NUMBER_SM_CLASS}
              />
            </div>
          )}
          description={`الحد الأقصى لعدد طلبات تحميل أو تنزيل الصور في نفس الوقت (${MIN_SYNC_CONCURRENCY} - ${MAX_SYNC_CONCURRENCY}، ${DEFAULT_SYNC_CONCURRENCY} الافتراضي)، يمكن خفض هذه القيمة بشكل مناسب إذا كان تيار قرص الشبكة محدودًا.`}
        />

        <div className="block">
          <span className="mb-2 block text-sm text-fg-secondary">مزامنة المحتوى</span>
          <div className="flex flex-wrap gap-x-6 gap-y-2.5">
            {!presetConfigOnly && (
              <Checkbox
                checked={syncConfig.syncSettings}
                onChange={(checked) => updateConfig({ syncSettings: checked })}
                label="يحتوي على التكوين"
              />
            )}
            <Checkbox
              checked={syncConfig.syncTasks}
              onChange={(checked) => updateConfig({ syncTasks: checked })}
              label="يحتوي على المهام والصور"
            />
          </div>
        </div>
      </section>

      <section className={`${SETTING_CARD_CLASS} space-y-4`}>
        <div className="mb-1 flex items-center gap-2">
          <CloudSyncIcon className="h-4 w-4 text-fg-body" />
          <h4 className="text-sm font-bold text-fg">خدمة التخزين</h4>
        </div>

        <SettingRow
          label="بروتوكول التخزين"
          control={(
            <div className="w-32 shrink-0">
              <Select
                value={syncConfig.protocol}
                onChange={(val) => updateConfig({ protocol: val as SyncProtocol })}
                options={[
                  { label: 'تخزين متوافق مع S3', value: 's3' },
                  { label: 'WebDAV', value: 'webdav' },
                ]}
                className={SETTING_SELECT_SM_CLASS}
              />
            </div>
          )}
        />

        {syncConfig.protocol === 's3' ? (
          <div className="space-y-4">
            <div className="block">
              <div className="mb-1.5 flex items-center gap-1 text-sm text-fg-secondary">
                <label>نقطة نهاية الخدمة (Endpoint)</label>
                {!isTauri && (
                  <InfoHint
                    label="عرض إصدار الويب لتعليمات تكوين CORS"
                    text="عندما يتصل إصدار الويب مباشرة بـ S3 / R2 / MinIO، تحتاج إلى تكوين قاعدة CORS للموقع الحالي في المجموعة، مما يسمح بأساليب GET وPUT وHEAD وDELETE وAuthorization وContent-Type وx-amz-date وx-amz-content-sha256 لرؤوس الطلب (أو *)."
                  />
                )}
              </div>
              <input dir="ltr"
                type="text"
                value={syncConfig.s3.endpoint}
                onChange={(e) => updateConfig({ s3: { ...syncConfig.s3, endpoint: e.target.value } })}
                onBlur={() => trimS3Field('endpoint')}
                placeholder="https://<account-id>.r2.cloudflarestorage.com"
                spellCheck={false}
                autoComplete="off"
                className={SETTING_INPUT_CLASS}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
              <div className="block">
                <label className="mb-1.5 block text-sm text-fg-secondary">دلو (Bucket)</label>
                <input dir="auto"
                  type="text"
                  value={syncConfig.s3.bucket}
                  onChange={(e) => updateConfig({ s3: { ...syncConfig.s3, bucket: e.target.value } })}
                  onBlur={() => trimS3Field('bucket')}
                  placeholder="my-playground-sync"
                  spellCheck={false}
                  autoComplete="off"
                  className={SETTING_INPUT_CLASS}
                />
              </div>
              <div className="block">
                <label className="mb-1.5 block text-sm text-fg-secondary">المنطقة (Region)</label>
                <input dir="auto"
                  type="text"
                  value={syncConfig.s3.region}
                  onChange={(e) => updateConfig({ s3: { ...syncConfig.s3, region: e.target.value } })}
                  onBlur={() => trimS3Field('region')}
                  placeholder="auto"
                  spellCheck={false}
                  autoComplete="off"
                  className={SETTING_INPUT_CLASS}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="block">
                <label className="mb-1.5 block text-sm text-fg-secondary">معرّف مفتاح الوصول</label>
                <input dir="ltr"
                  type="text"
                  value={syncConfig.s3.accessKeyId}
                  onChange={(e) => updateConfig({ s3: { ...syncConfig.s3, accessKeyId: e.target.value } })}
                  onBlur={() => trimS3Field('accessKeyId')}
                  placeholder="AKIA..."
                  spellCheck={false}
                  autoComplete="off"
                  className={SETTING_INPUT_CLASS}
                />
              </div>
              <div className="block">
                <label className="mb-1.5 block text-sm text-fg-secondary">مفتاح الوصول السري</label>
                <PasswordInput
                  value={syncConfig.s3.secretAccessKey}
                  onChange={(e) => updateConfig({ s3: { ...syncConfig.s3, secretAccessKey: e.target.value } })}
                  placeholder="••••••••"
                  spellCheck={false}
                  autoComplete="off"
                  showLabel="إظهار المفتاح"
                  hideLabel="إخفاء المفتاح"
                  className={SETTING_INPUT_CLASS}
                />
              </div>
            </div>

            <div className="block">
              <label className="mb-1.5 block text-sm text-fg-secondary">بادئة الدليل (اختياري)</label>
              <input dir="auto"
                type="text"
                value={syncConfig.s3.prefix}
                onChange={(e) => updateConfig({ s3: { ...syncConfig.s3, prefix: e.target.value } })}
                onBlur={() => trimS3Field('prefix')}
                placeholder="gpt-image-playground"
                spellCheck={false}
                autoComplete="off"
                className={SETTING_INPUT_CLASS}
              />
            </div>

            <SettingRow
              label={(
                <span className="inline-flex items-center gap-1">
                  استخدام عناوين نمط المسار (Path-Style)
                  <InfoHint
                    label="فهم عناوين نمط المسار"
                    text="يوصى بتمكين معظم الخدمات المتوافقة مع S3 المبنية ذاتيًا أو التابعة لجهات خارجية مثل Cloudflare وR2 وMinIO."
                  />
                </span>
              )}
              control={(
                <Switch
                  checked={syncConfig.s3.forcePathStyle}
                  onChange={(checked) => updateConfig({ s3: { ...syncConfig.s3, forcePathStyle: checked } })}
                  label="استخدام عناوين نمط المسار (Path-Style)"
                />
              )}
            />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="block">
              <div className="mb-1.5 flex items-center gap-1 text-sm text-fg-secondary">
                <label>عنوان الدليل WebDAV</label>
                {!isTauri && (
                  <InfoHint
                    label="عرض إصدار الويب لتعليمات WebDAV عبر النطاقات"
                    text="يخضع الوصول إلى إصدار الويب إلى WebDAV لقيود المتصفح عبر النطاق (CORS). عادةً لا تدعم أقراص الشبكة العامة، مثل Nut Cloud، الاتصال المباشر بصفحات الويب. يوصى باستخدامه في عميل سطح المكتب، أو الوصول إلى WebDAV المدمج ذاتيًا من خلال وكيل عكسي في نفس المجال، أو استخدام وحدة تخزين متوافقة مع S3 بدلاً من ذلك."
                  />
                )}
              </div>
              <input dir="ltr"
                type="text"
                value={syncConfig.webdav.url}
                onChange={(e) => updateConfig({ webdav: { ...syncConfig.webdav, url: e.target.value } })}
                onBlur={() => trimWebDavField('url')}
                placeholder="https://dav.example.com/dav/gpt-image-playground"
                spellCheck={false}
                autoComplete="off"
                className={SETTING_INPUT_CLASS}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="block">
                <label className="mb-1.5 block text-sm text-fg-secondary">اسم المستخدم (اختياري)</label>
                <input dir="auto"
                  type="text"
                  value={syncConfig.webdav.username}
                  onChange={(e) => updateConfig({ webdav: { ...syncConfig.webdav, username: e.target.value } })}
                  onBlur={() => trimWebDavField('username')}
                  placeholder="user@example.com"
                  spellCheck={false}
                  autoComplete="off"
                  className={SETTING_INPUT_CLASS}
                />
              </div>
              <div className="block">
                <label className="mb-1.5 block text-sm text-fg-secondary">كلمة المرور أو كلمة المرور الخاصة بالتطبيق (اختياري)</label>
                <PasswordInput
                  value={syncConfig.webdav.password}
                  onChange={(e) => updateConfig({ webdav: { ...syncConfig.webdav, password: e.target.value } })}
                  placeholder="••••••••"
                  spellCheck={false}
                  autoComplete="off"
                  showLabel="إظهار كلمة المرور"
                  hideLabel="إخفاء كلمة المرور"
                  className={SETTING_INPUT_CLASS}
                />
              </div>
            </div>
          </div>
        )}

        {testError && (
          <div data-selectable-text className="rounded-xl bg-tint-red px-3 py-2 text-xs leading-relaxed text-tone-red">
            {testError}
          </div>
        )}

        {showLastSync && syncStatus.lastSyncAt && (
          <p data-selectable-text className="text-xs leading-relaxed text-fg-muted">
            آخر مزامنة:{formatSyncTime(syncStatus.lastSyncAt)}{syncStatus.lastSyncSummary ? `（${syncStatus.lastSyncSummary}）` : ''}
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleTest}
            disabled={!canOperate}
            className={SETTING_BLOCK_BUTTON_CLASS}
          >
            {testing ? (
              <>
                <SpinnerIcon className="h-4 w-4 animate-spin" />
                اختبار…
              </>
            ) : (
              'اتصال الاختبار'
            )}
          </button>
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={!canSync || syncStatus.syncing}
            className="flex w-full items-center justify-center gap-2 rounded-xl btn-primary px-4 py-2.5 text-sm font-medium transition-all disabled:opacity-50"
          >
            {syncStatus.syncing ? (
              <>
                <SpinnerIcon className="h-4 w-4 animate-spin" />
                جارٍ المزامنة...
              </>
            ) : (
              'المزامنة الآن'
            )}
          </button>
        </div>
      </section>

      <section className={`${SETTING_CARD_CLASS} space-y-4`}>
        <div className="mb-1 flex items-center gap-2">
          <SparklesIcon className="h-4 w-4 text-fg-body" />
          <h4 className="text-sm font-bold text-fg">تنظيف الصور غير المرجعية في السحابة</h4>
        </div>
        <p className="text-xs leading-relaxed text-fg-muted">عند حذف السجل في وقت واحد، سيتم مسح الصور السحابية الأصلية التي لم تعد مرجعية تلقائيًا. يمكن لهذه العملية مسح الصور اليتيمة المتبقية بسبب الانقطاعات ومسحها يدويًا.</p>
        <button
          type="button"
          onClick={() => {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
            setConfirmDialog({
              title: 'تنظيف الصور غير المرجعية في السحابة',
              message: 'سيتم فحص سجل السحابة وسيتم تنظيف النسخ الأصلية المعزولة والملفات المؤقتة التي لم تعد مرجعية.',
              confirmText: 'ابدأ بالتنظيف',
              action: () => void cleanupUnusedCloudImages({ configOverride: useStore.getState().syncConfig }),
            })
          }}
          disabled={!canOperate || syncStatus.syncing}
          className={SETTING_BLOCK_BUTTON_CLASS}
        >
          ابدأ بالتنظيف
        </button>
      </section>

      <section className={`${SETTING_DANGER_CARD_CLASS} space-y-4`}>
        <div className="mb-1 flex items-center gap-2">
          <TrashIcon className="h-4 w-4 text-tone-red" />
          <h4 className="text-sm font-bold text-tone-red">مسح البيانات السحابية</h4>
        </div>
        <p className="text-xs leading-relaxed text-tone-red/70">احذف جميع البيانات المتزامنة في دليل التخزين السحابي الحالي دون التأثير على البيانات المحفوظة على هذا الجهاز.</p>
        <button
          type="button"
          onClick={() => {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
            setConfirmDialog({
              title: 'مسح البيانات السحابية',
              message: 'هل أنت متأكد من أنك تريد حذف جميع البيانات المتزامنة في دليل التخزين السحابي الحالي؟ هذه العملية لا رجعة فيها ولن تحذف البيانات المحفوظة على هذا الجهاز.',
              confirmText: 'تأكيد المقاصة',
              tone: 'danger',
              action: () => void clearCloudSyncData({ configOverride: useStore.getState().syncConfig }),
            })
          }}
          disabled={!canOperate || syncStatus.syncing}
          className={SETTING_BLOCK_DANGER_BUTTON_CLASS}
        >
          مسح البيانات السحابية
        </button>
      </section>
    </div>
  )
}