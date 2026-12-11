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
  return new Date(timestamp).toLocaleString('zh-CN', {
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
      tooltipClassName="w-64 max-w-[calc(100vw-1rem)] whitespace-normal text-left"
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
      showToast('نجح اختبار الاتصال', 'success')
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
      showToast('توجد مهمة قيد التنفيذ؛ أكملها أو أوقفها قبل المزامنة', 'error')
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
          label="تفعيل المزامنة السحابية"
          control={(
            <Switch
              checked={syncConfig.enabled}
              onChange={(checked) => updateConfig({ enabled: checked })}
              label="تفعيل المزامنة السحابية"
            />
          )}
          description="عند التفعيل، يظهر مدخل المزامنة في الشريط العلوي؛ وتُزامن البيانات تزايديًا بين الأجهزة عبر تخزين متوافق مع S3 أو WebDAV."
        />

        <SettingRow
          label="المزامنة التلقائية عند البدء"
          control={(
            <Switch
              checked={syncConfig.autoSyncOnStartup}
              onChange={(checked) => updateConfig({ autoSyncOnStartup: checked })}
              disabled={!syncConfig.enabled}
              label="المزامنة التلقائية عند البدء"
            />
          )}
          description="عند الإيقاف، لا تُنفَّذ المزامنة إلا بالنقر اليدوي على زر المزامنة."
        />

        <SettingRow
          label="عدد العمليات المتوازية"
          control={(
            <div className="w-20 shrink-0">
              <BoundedNumberInput
                label="عدد العمليات المتوازية"
                value={syncConfig.concurrency}
                min={MIN_SYNC_CONCURRENCY}
                max={MAX_SYNC_CONCURRENCY}
                emptyValue={DEFAULT_SYNC_CONCURRENCY}
                onCommit={(concurrency) => updateConfig({ concurrency })}
                className={SETTING_NUMBER_SM_CLASS}
              />
            </div>
          )}
          description={`同时上传或下载图片的最大请求数（${MIN_SYNC_CONCURRENCY}–${MAX_SYNC_CONCURRENCY}，默认 ${DEFAULT_SYNC_CONCURRENCY}），若网盘限流可适当调低此值。`}
        />

        <div className="block">
          <span className="mb-2 block text-sm text-fg-secondary">محتوى المزامنة</span>
          <div className="flex flex-wrap gap-x-6 gap-y-2.5">
            {!presetConfigOnly && (
              <Checkbox
                checked={syncConfig.syncSettings}
                onChange={(checked) => updateConfig({ syncSettings: checked })}
                label="تضمين التكوين"
              />
            )}
            <Checkbox
              checked={syncConfig.syncTasks}
              onChange={(checked) => updateConfig({ syncTasks: checked })}
              label="تضمين المهام والصور"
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
                <label>نقطة الخدمة (Endpoint)</label>
                {!isTauri && (
                  <InfoHint
                    label="عرض شرح إعداد CORS للنسخة الويب"
                    text="网页版直连 S3 / R2 / MinIO 时，需在存储桶中为当前站点配置 CORS 规则，允许 GET、PUT、HEAD、DELETE 方法及 Authorization、Content-Type、x-amz-date、x-amz-content-sha256 请求头（或 *）。"
                  />
                )}
              </div>
              <input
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
                <label className="mb-1.5 block text-sm text-fg-secondary">حاوية التخزين (Bucket)</label>
                <input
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
                <input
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
                <label className="mb-1.5 block text-sm text-fg-secondary">Access Key ID</label>
                <input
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
                <label className="mb-1.5 block text-sm text-fg-secondary">Secret Access Key</label>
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
              <label className="mb-1.5 block text-sm text-fg-secondary">بادئة المجلد (اختياري)</label>
              <input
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
                  استخدام نمط المسار (Path-Style)
                  <InfoHint
                    label="تعرف على عناوين نمط المسار"
                    text="يُنصح بتفعيله لمعظم خدمات S3 المتوافقة المستضافة ذاتيًا أو الطرفية مثل Cloudflare R2 وMinIO."
                  />
                </span>
              )}
              control={(
                <Switch
                  checked={syncConfig.s3.forcePathStyle}
                  onChange={(checked) => updateConfig({ s3: { ...syncConfig.s3, forcePathStyle: checked } })}
                  label="استخدام نمط المسار (Path-Style)"
                />
              )}
            />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="block">
              <div className="mb-1.5 flex items-center gap-1 text-sm text-fg-secondary">
                <label>عنوان مجلد WebDAV</label>
                {!isTauri && (
                  <InfoHint
                    label="عرض شرح CORS لـ WebDAV في النسخة الويب"
                    text="网页版访问 WebDAV 受浏览器跨域（CORS）限制。坚果云等公有网盘通常不支持网页直连，建议在桌面客户端中使用，或通过同域反向代理访问自建 WebDAV，也可改用 S3 兼容存储。"
                  />
                )}
              </div>
              <input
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
                <input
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
                <label className="mb-1.5 block text-sm text-fg-secondary">كلمة المرور أو كلمة مرور التطبيق (اختياري)</label>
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
            上次同步：{formatSyncTime(syncStatus.lastSyncAt)}{syncStatus.lastSyncSummary ? `（${syncStatus.lastSyncSummary}）` : ''}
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
                جارٍ الاختبار…
              </>
            ) : (
              'اختبار الاتصال'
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
                جارٍ المزامنة…
              </>
            ) : (
              'مزامنة الآن'
            )}
          </button>
        </div>
      </section>

      <section className={`${SETTING_CARD_CLASS} space-y-4`}>
        <div className="mb-1 flex items-center gap-2">
          <SparklesIcon className="h-4 w-4 text-fg-body" />
          <h4 className="text-sm font-bold text-fg">تنظيف الصور غير المستخدمة في السحابة</h4>
        </div>
        <p className="text-xs leading-relaxed text-fg-muted">عند حذف السجل تُنظَّف الصور السحابية غير المستخدمة تلقائيًا؛ ويمكن يدويًا فحص وحذف الصور اليتيمة الناتجة عن الانقطاعات</p>
        <button
          type="button"
          onClick={() => {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
            setConfirmDialog({
              title: 'تنظيف الصور غير المستخدمة في السحابة',
              message: 'سيُفحص السجل السحابي وتُنظَّف الصور الأصلية اليتيمة والملفات المؤقتة التي لم تعد مُشارًا إليها.',
              confirmText: 'بدء التنظيف',
              action: () => void cleanupUnusedCloudImages({ configOverride: useStore.getState().syncConfig }),
            })
          }}
          disabled={!canOperate || syncStatus.syncing}
          className={SETTING_BLOCK_BUTTON_CLASS}
        >
          بدء التنظيف
        </button>
      </section>

      <section className={`${SETTING_DANGER_CARD_CLASS} space-y-4`}>
        <div className="mb-1 flex items-center gap-2">
          <TrashIcon className="h-4 w-4 text-tone-red" />
          <h4 className="text-sm font-bold text-tone-red">مسح بيانات السحابة</h4>
        </div>
        <p className="text-xs leading-relaxed text-tone-red/70">حذف جميع بيانات المزامنة في مجلد التخزين السحابي الحالي دون المساس بالبيانات المحفوظة محليًا</p>
        <button
          type="button"
          onClick={() => {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
            setConfirmDialog({
              title: 'مسح بيانات السحابة',
              message: 'هل تريد حذف جميع بيانات المزامنة في مجلد التخزين السحابي الحالي؟ لا يمكن التراجع، ولن تُحذف البيانات المحفوظة محليًا.',
              confirmText: 'تأكيدمسح',
              tone: 'danger',
              action: () => void clearCloudSyncData({ configOverride: useStore.getState().syncConfig }),
            })
          }}
          disabled={!canOperate || syncStatus.syncing}
          className={SETTING_BLOCK_DANGER_BUTTON_CLASS}
        >
          مسح بيانات السحابة
        </button>
      </section>
    </div>
  )
}