import { createPortal } from 'react-dom'
import { useDialogLayer } from '../../hooks/useDialogLayer'
import type { ZipDownloadRoute } from '../../types'
import { Checkbox } from '../Checkbox'
import { CloseIcon } from '../icons'

export const ZIP_DOWNLOAD_ROUTE_OPTIONS: Array<{ route: ZipDownloadRoute; label: string; description: string }> = [
  { route: 'task-selection', label: 'قائمة المهام> اختيار متعدد', description: 'تحديد المربع على الصفحة الرئيسية أو تفاصيل المفضلة، انقر فوق Ctrl/ ⌘، أو "تنزيل التحديد" بعد تحديد المهمة عن طريق التمرير على الجهاز المحمول.' },
  { route: 'favorite-collection-selection', label: 'قائمة المفضلة > اختيار متعدد', description: '"تنزيل المحدد" بعد تحديد مفضلة واحدة أو أكثر في صفحة نظرة عامة على المفضلة.' },
  { route: 'image-context-menu-all', label: 'صورة انقر بزر الماوس الأيمن على القائمة> تنزيل الكل', description: 'قم بتنزيل نفس مجموعة الصور الناتجة عند النقر بزر الماوس الأيمن على الصورة.' },
  { route: 'task-detail-all', label: 'تفاصيل المهمة > تنزيل الكل', description: 'قم بتنزيل جميع الصور الناتجة للمهمة الحالية في النافذة المنبثقة لتفاصيل المهمة.' },
  { route: 'task-detail-partial', label: 'تفاصيل المهمة > تنزيل مخطط الخطوة المتوسطة', description: 'قم بتنزيل مخطط الخطوة المتوسطة الذي تم الاحتفاظ به عن طريق إنشاء التدفق في النافذة المنبثقة لتفاصيل المهمة.' },
  { route: 'agent-round-all', label: 'يتحول حوار Agent > تنزيل جميع الصور', description: 'قم بتنزيل جميع الصور المرتبطة بجولة معينة من الردود في محادثة Agent.' },
]

interface ZipDownloadRouteModalProps {
  routes: ZipDownloadRoute[]
  onSetEnabled: (route: ZipDownloadRoute, enabled: boolean) => void
  onClose: () => void
}

export default function ZipDownloadRouteModal({
  routes,
  onSetEnabled,
  onClose,
}: ZipDownloadRouteModalProps) {
  const layer = useDialogLayer(onClose)
  return createPortal(
    <div
      data-no-drag-select
      className="modal-shell"
      onClick={onClose}
    >
      <div className="modal-backdrop" />
      <div
        className="relative z-10 w-full max-w-md modal-panel animate-confirm-in flex flex-col max-h-[85vh] sm:max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 p-6 pb-2">
          <div className="mb-3 flex items-center justify-between gap-4">
            <h3 className="text-base font-bold text-fg">استخدم الحزم المضغوطة للتنزيلات المجمعة</h3>
            <button
              type="button"
              onClick={onClose}
              className="modal-close shrink-0"
              aria-label="إغلاق"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>

          <div data-selectable-text className="text-sm leading-relaxed text-fg-muted">
            بعد تشغيله، عند إجراء التنزيل المجمع على القناة المقابلة، سيتم تنزيل النتيجة كملف ZIP واحد بدلاً من ملفات صور متعددة.
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 space-y-3 custom-scrollbar min-h-0 py-2">
          {ZIP_DOWNLOAD_ROUTE_OPTIONS.map((option) => {
            const isChecked = routes.includes(option.route)
            return (
              <div
                key={option.route}
                role="checkbox"
                aria-checked={isChecked}
                tabIndex={0}
                onClick={() => onSetEnabled(option.route, !isChecked)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  onSetEnabled(option.route, !isChecked)
                }}
                className={`cursor-pointer rounded-2xl border border-transparent p-3.5 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${isChecked ? 'bg-tint-blue' : 'bg-fill hover:bg-fill-hover'}`}
              >
                <div onClick={(event) => event.stopPropagation()}>
                  <Checkbox
                    checked={isChecked}
                    onChange={(checked) => onSetEnabled(option.route, checked)}
                    label={<span className="text-sm font-medium text-fg-body">{option.label}</span>}
                  />
                </div>
                <div data-selectable-text className="mt-1.5 pl-6 text-xs leading-relaxed text-fg-muted">
                  {option.description}
                </div>
              </div>
            )
          })}
        </div>

        <div className="shrink-0 p-6 pt-4 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl btn-primary py-2 text-sm font-medium transition"
          >
            كامل
          </button>
        </div>
      </div>
    </div>,
    layer,
  )
}
