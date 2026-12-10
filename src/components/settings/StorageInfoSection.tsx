import { useEffect, useState } from 'react'
import { changeDataDir, getStorageInfo, openStorageDir, pickDataDir, type StorageInfo } from '../../lib/dbTauri'
import { formatBytes } from '../../lib/formatBytes'
import { flushTauriStorage } from '../../lib/tauriStorage'
import { useStore } from '../../store'
import { DatabaseIcon, ExternalLinkIcon } from '../icons'
import { TooltipButton } from '../TooltipButton'
import { PathBox } from './saveDirMigration'
import { SETTING_BLOCK_BUTTON_CLASS, SETTING_CARD_CLASS } from './settingFields'

/** 仅客户端：显示本地数据目录与占用空间，可更改数据目录 */
export default function StorageInfoSection() {
  const showToast = useStore((s) => s.showToast)
  const setConfirmDialog = useStore((s) => s.setConfirmDialog)
  const [info, setInfo] = useState<StorageInfo | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    getStorageInfo()
      .then(setInfo)
      .catch((err) => {
        console.error('فشل في قراءة معلومات التخزين:', err)
        setError(err instanceof Error ? err.message : String(err))
      })
  }, [])

  const handleOpen = async () => {
    try {
      await openStorageDir()
    } catch (err) {
      console.error('فشل في فتح دليل البيانات:', err)
      showToast(err instanceof Error ? err.message : 'فشل في فتح دليل البيانات', 'error')
    }
  }

  const handleChange = async () => {
    const change = await pickDataDir().catch((err) => {
      console.error('فشل في تحديد دليل البيانات:', err)
      setConfirmDialog({
        title: 'لا يمكن استخدام الدليل',
        message: err instanceof Error ? err.message : String(err),
        confirmText: 'حسنًا',
        showCancel: false,
      })
      return null
    })
    if (!change) return
    if (change.blocked) {
      setConfirmDialog({
        title: 'لا يمكن استخدام الدليل',
        message: change.blocked,
        content: <PathBox rows={[['الدليل الحالي', change.from], ['الدليل المحدد', change.to]]} />,
        confirmText: 'حسنًا',
        showCancel: false,
      })
      return
    }
    setConfirmDialog({
      title: 'تغيير دليل البيانات',
      message: `سوف **${change.files}** انسخ الملف (${formatBytes(change.bytes)}) إلى الدليل الجديد، ثم قم بإعادة تشغيل العميل.`,
      content: (
        <div className="space-y-3">
          <PathBox rows={[['الكتالوج الأصلي', change.from], ['دليل جديد', change.to]]} />
          <p className="text-xs leading-relaxed text-fg-muted">
            سيتم حذف الدليل الأصلي عند اكتماله. سيتم مقاطعة المهمة التي يتم إنشاؤها.
          </p>
        </div>
      ),
      confirmText: 'إعادة التشغيل والتغيير',
      busyText: 'جارٍ إعادة التشغيل...',
      awaitAction: true,
      action: async () => {
        try {
          // 重启前写入尚未保存的设置
          await flushTauriStorage()
          await changeDataDir()
          return false
        } catch (err) {
          console.error('فشل في تغيير دليل البيانات:', err)
          showToast(err instanceof Error ? err.message : 'فشل في تغيير دليل البيانات', 'error')
          return true
        }
      },
    })
  }

  const rows = info
    ? [
        ['قاعدة البيانات', formatBytes(info.dbBytes)],
        ['الصورة الأصلية', `${formatBytes(info.imageBytes)} (${info.imageCount} تشانغ)`],
        ['صورة مصغرة', formatBytes(info.thumbnailBytes)],
      ]
    : []

  return (
    <div className={`${SETTING_CARD_CLASS} space-y-4`}>
      <div className="flex items-center gap-2 mb-1">
        <DatabaseIcon className="w-4 h-4 text-fg-body" />
        <h4 className="text-sm font-bold text-fg">التخزين المحلي</h4>
      </div>
      {error ? (
        <p className="text-xs text-tone-red break-all">{error}</p>
      ) : (
        <div className="space-y-2 text-xs text-fg-muted">
          <div className="break-all">
            <span className="text-fg-secondary">دليل البيانات:</span>
            <span className="select-text">{info?.dataDir ?? 'القراءة…'}</span>
            {info && (
              // 紧跟在路径末尾，与文字同高同色，悬停时才加深
              <TooltipButton
                tooltip="فتح دليل البيانات"
                onClick={handleOpen}
                wrapperClassName="relative ml-1 inline-flex align-[-2px]"
                className="inline-flex text-fg-faint transition hover:text-tone-blue"
              >
                <ExternalLinkIcon className="h-3.5 w-3.5" />
              </TooltipButton>
            )}
          </div>
          {/* 统计期间占住一行，避免加载完后内容下移、恢复的滚动位置被截短 */}
          {rows.length > 0 ? (
            <div className="flex flex-wrap gap-x-6 gap-y-1">
              {rows.map(([label, value]) => (
                <span key={label}>
                  <span className="text-fg-secondary">{label}：</span>
                  {value}
                </span>
              ))}
            </div>
          ) : (
            <div>حساب المساحة المحتلة...</div>
          )}
        </div>
      )}
      <button
        onClick={handleChange}
        className={SETTING_BLOCK_BUTTON_CLASS}
      >
        تغيير دليل البيانات
      </button>
    </div>
  )
}
