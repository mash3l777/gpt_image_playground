import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { AppMode } from '../types'
import { useDialogLayer } from '../hooks/useDialogLayer'
import { isTauri } from '../lib/platform'
import { CheckIcon, CloseIcon, GithubIcon, HelpCircleIcon, LinkIcon } from './icons'

interface HelpModalProps {
  appMode: AppMode
  isFavoriteCollectionOverview?: boolean
  onClose: () => void
}

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(window.innerWidth < 640)
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 640)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return isMobile
}

export default function HelpModal({ appMode, isFavoriteCollectionOverview = false, onClose }: HelpModalProps) {
  const isMobile = useIsMobile()
  const isAgentMode = appMode === 'agent'
  const hasDialogRoot = typeof document !== 'undefined' && Boolean(document.getElementById('app-dialogs'))
  const layer = useDialogLayer(onClose, 'app-dialogs', hasDialogRoot)

  const content = (
    <div
      data-no-drag-select
      className="modal-shell z-[100]"
      onClick={onClose}
    >
      <div className="modal-backdrop" />
      <div
        className="relative z-10 w-full max-w-md modal-panel p-5 animate-modal-in flex flex-col max-h-[85vh] custom-scrollbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between gap-4">
          <h3 className="text-base font-bold text-fg flex items-center gap-2">
            <HelpCircleIcon className="w-5 h-5 text-blue-500" />
            دليل الاستخدام
          </h3>
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="modal-close"
              aria-label="إغلاق"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain mb-6 text-sm leading-relaxed text-fg-secondary space-y-6 custom-scrollbar pr-2 [scrollbar-gutter:stable]">
          {isAgentMode ? (
            <>
              <section>
                <div className="space-y-4">
                  <ul className="list-disc pl-4 space-y-2">
                    <li>يستخدم الوضع الأصلي تكوين Responses API؛ وواجهات الصور الأخرى يمكن<strong className="font-semibold">«الإعدادات → تكوين الوكيل»</strong>تبديل «استخدام تكوين API مستقل» إلى<strong className="font-semibold">«مختلط»</strong>وضع يقود فيه نموذج النص أي نموذج صور.</li>
                    <li>لتمكين الوكيل من البحث في الإنترنت أو قراءة محتوى الويب، يمكن<strong className="font-semibold">«الإعدادات → تكوين الوكيل»</strong>تفعيل «البحث في الويب» (بحسب دعم النموذج والواجهة المستخدم).</li>
                    <li>الإدخال <strong className="text-tone-blue font-medium">@</strong> يمكن الإشارة إلى الصور المرجعية أو الصور المولدة في الجولات السابقة؛ ويرجع الوكيل الصور في السياق تلقائيًا.</li>
                    <li>بعد إعادة إرسال رسالة المستخدم أو تحريرها، يمكن التبديل بين الفروع على بطاقة المستخدم. وبعد إعادة توليد الرد، يمكن التبديل بين الردود المختلفة للرسالة نفسها على بطاقة النموذج.</li>
                    <li>تُولَّد الصور وتُزامن إلى المعرض؛ وحذف الحوار لا يحذف مهام المعرض افتراضيًا.</li>
                  </ul>
                </div>
              </section>
            </>
          ) : isFavoriteCollectionOverview ? (
            <>
              <section>
                <h4 className="mb-4 text-sm font-bold text-fg flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-fg-faint" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
                  </svg>
                  تحديد متعدد للمجموعات
                </h4>
                <div className="space-y-4">
                  {isMobile ? (
                    <p>على بطاقات المجموعات<strong className="text-tone-blue font-medium">التمرير يمينًا ويسارًا</strong>لتحديد البطاقة أو إلغاء تحديدها.</p>
                  ) : (
                    <ul className="list-disc pl-4 space-y-2">
                      <li>باستخدام الفأرة في مساحة فارغة<strong className="text-tone-blue font-medium">السحب لرسم إطار تحديد</strong>بطاقات المجموعات.</li>
                      <li>مع الضغط على <kbd className="kbd-key">Ctrl</kbd> أو <kbd className="kbd-key">⌘</kbd> والنقر على البطاقة لإضافة عنصر أو إزالته.</li>
                      <li>رسم إطار فوق بطاقة محددة مجددًا يلغي تحديدها.</li>
                      <li>النقر على أي مساحة فارغة خارج البطاقات يلغي جميع التحديدات.</li>
                    </ul>
                  )}
                </div>
              </section>
              <section>
                <h4 className="mb-4 text-sm font-bold text-fg flex items-center gap-1.5">
                  <CheckIcon className="w-4 h-4 text-fg-faint" />
                  عمليات جماعية
                </h4>
                <div className="space-y-4">
                  <p>بعد تحديد مجموعة أو أكثر، يظهر شريط إجراءات أسفل الصفحة يدعم <strong className="text-fg-muted font-medium">إلغاء التحديد</strong>، <strong className="text-tone-blue font-medium">تحديد جميع المجموعات</strong>، <strong className="text-tone-purple font-medium">إلغاء تحديد المجموعات</strong>، <strong className="text-tone-green font-medium">تنزيل المحدد</strong>، و<strong className="text-tone-red font-medium">حذف المحدد</strong>。</p>
                </div>
              </section>
            </>
          ) : isMobile ? (
            <>
              <section>
                <h4 className="mb-4 text-sm font-bold text-fg flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-fg-faint" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
                  </svg>
                  تحديد متعدد للمهام
                </h4>
                <div className="space-y-4">
                  <p>على بطاقات المهام السابقة<strong className="text-tone-blue font-medium">التمرير يمينًا ويسارًا</strong>لتحديد البطاقة أو إلغاء تحديدها.</p>
                </div>
              </section>
              <section>
                <h4 className="mb-4 text-sm font-bold text-fg flex items-center gap-1.5">
                  <CheckIcon className="w-4 h-4 text-fg-faint" />
                  عمليات جماعية
                </h4>
                <div className="space-y-4">
                  <p>بعد تحديد مهمة أو أكثر، يظهر شريط عمليات أسفل الصفحة يدعم<strong className="text-fg-muted font-medium">إلغاء التحديد</strong>、<strong className="text-tone-blue font-medium">تحديد كل المهام</strong>、<strong className="text-tone-purple font-medium">عكس تحديد المهام</strong>、<strong className="text-tone-yellow font-medium">تعديل المجموعة</strong>、<strong className="text-tone-green font-medium">تنزيل المحدد</strong>، و<strong className="text-tone-red font-medium">حذف المحدد</strong>。</p>
                </div>
              </section>
            </>
          ) : (
            <>
              <section>
                <h4 className="mb-4 text-sm font-bold text-fg flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-fg-faint" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
                  </svg>
                  تحديد متعدد للمهام
                </h4>
                <div className="space-y-4">
                  <ul className="list-disc pl-4 space-y-2">
                    <li>باستخدام الفأرة في مساحة فارغة<strong className="text-tone-blue font-medium">السحب لرسم إطار تحديد</strong>。</li>
                    <li>مع الضغط على <kbd className="kbd-key">Ctrl</kbd> أو <kbd className="kbd-key">⌘</kbd> والنقر على البطاقة لإضافة عنصر أو إزالته.</li>
                    <li>رسم إطار فوق بطاقة محددة مجددًا يلغي تحديدها.</li>
                    <li>النقر على أي مساحة فارغة خارج البطاقات يلغي جميع التحديدات.</li>
                  </ul>
                </div>
              </section>
              <section>
                <h4 className="mb-4 text-sm font-bold text-fg flex items-center gap-1.5">
                  <CheckIcon className="w-4 h-4 text-fg-faint" />
                  عمليات جماعية
                </h4>
                <div className="space-y-4">
                  <p>بعد تحديد مهمة أو أكثر، يظهر شريط عمليات أسفل الصفحة يدعم<strong className="text-fg-muted font-medium">إلغاء التحديد</strong>、<strong className="text-tone-blue font-medium">تحديد كل المهام</strong>、<strong className="text-tone-purple font-medium">عكس تحديد المهام</strong>、<strong className="text-tone-yellow font-medium">تعديل المجموعة</strong>、<strong className="text-tone-green font-medium">تنزيل المحدد</strong>، و<strong className="text-tone-red font-medium">حذف المحدد</strong>。</p>
                </div>
              </section>
            </>
          )}
          {isTauri && (
            <section>
              <h4 className="mb-4 text-sm font-bold text-fg flex items-center gap-1.5">
                <LinkIcon className="w-4 h-4 text-fg-faint" />
                رابط استيراد التكوين
              </h4>
              <ul className="list-disc pl-4 space-y-2">
                <li>في المتصفح أو في مكان آخر<strong className="text-tone-blue font-medium">نسخ رابط الاستيراد</strong>ثم عُد إلى العميل؛ سيُعلِمك بطلب الاستيراد، ولن يُنفَّذ إلا بعد التأكيد.</li>
                <li>انقر <code className="inline-code text-[0.85em]">gpt-image-playground://</code> الروابط التي تبدأ به يمكنها فتح العميل مباشرة مع طلب الاستيراد.</li>
              </ul>
            </section>
          )}
        </div>

        <div className="pt-4 border-t border-line flex justify-center">
          <a
            href="https://github.com/CookSleep/gpt_image_playground"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-sm font-medium text-fg-muted hover:text-fg transition-colors group"
          >
            <GithubIcon className="w-5 h-5 group-hover:scale-110 transition-transform" />
            @CookSleep
          </a>
        </div>
      </div>
    </div>
  )

  return hasDialogRoot ? createPortal(content, layer) : content
}
