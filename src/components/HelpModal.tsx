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
                  <ul className="list-disc ps-4 space-y-2">
                    <li>يستخدم الوضع الأصلي تكوين Responses API؛ يمكن العثور على واجهات الصور الأخرى في<strong className="font-semibold">"الإعدادات ← إعدادات المساعد"</strong>قم بالتبديل "استخدام تكوين API المستقل" إلى<strong className="font-semibold">«مختلط»</strong>الوضع، حيث يقود نموذج النص نموذج صورة عشوائيًا.</li>
                    <li>إذا كنت بحاجة إلى Agent للبحث في الإنترنت أو قراءة محتوى الويب، فيمكنك ذلك<strong className="font-semibold">"الإعدادات ← إعدادات المساعد"</strong>قم بتشغيل "بحث الشبكة" (يجب أن يكون مدعومًا بالنموذج والواجهة المستخدمة).</li>
                    <li>إدخال <strong className="text-tone-blue font-medium">@</strong> يمكن الرجوع إلى الصور المرجعية أو الصور التي تم إنشاؤها في الجولات السابقة؛ سوف يشير Agent أيضًا إلى الصور الموجودة في السياق بمفرده.</li>
                    <li>بعد إعادة إرسال رسالة المستخدم أو تحريرها، يمكنك تبديل الفروع على بطاقة المستخدم. بعد إعادة إنشاء الردود، يمكنك التبديل بين ردود مختلفة على نفس الرسالة الموجودة على بطاقة النموذج.</li>
                    <li>تتم مزامنة الصور التي تم إنشاؤها مع المعرض؛ لا يؤدي حذف محادثة إلى حذف المهام الموجودة في المعرض بشكل افتراضي.</li>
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
                  اختيار متعدد المفضلة
                </h4>
                <div className="space-y-4">
                  {isMobile ? (
                    <p>على بطاقة المفضلة<strong className="text-tone-blue font-medium">حرك لليسار أو لليمين</strong>لتحديد أو إلغاء تحديد البطاقة.</p>
                  ) : (
                    <ul className="list-disc ps-4 space-y-2">
                      <li>استخدام الماوس في مساحة فارغة<strong className="text-tone-blue font-medium">سحب وإسقاط التحديد</strong>بطاقة المفضلة.</li>
                      <li>اضغط مع الاستمرار <kbd className="kbd-key">Ctrl</kbd> أو <kbd className="kbd-key">⌘</kbd> وانقر على البطاقة لإضافة أو إزالة العناصر الفردية.</li>
                      <li>سيؤدي التحقق من البطاقة المحددة مرة أخرى إلى إلغاء تحديدها.</li>
                      <li>انقر على أي مساحة فارغة خارج البطاقة لإلغاء كافة التحديدات.</li>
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
                  <p>بعد تحديد مفضلة واحدة أو أكثر، سيظهر شريط التشغيل في أسفل الصفحة، يدعم ذلك<strong className="text-fg-muted font-medium">إلغاء التحديد</strong>、<strong className="text-tone-blue font-medium">حدد كافة المفضلة</strong>、<strong className="text-tone-purple font-medium">عكس المفضلة</strong>、<strong className="text-tone-green font-medium">تنزيل العناصر المحددة</strong>، و<strong className="text-tone-red font-medium">حذف العناصر المحددة</strong>。</p>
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
                  مهام الاختيار من متعدد
                </h4>
                <div className="space-y-4">
                  <p>على بطاقة المهمة التاريخية<strong className="text-tone-blue font-medium">حرك لليسار أو لليمين</strong>لتحديد أو إلغاء تحديد البطاقة.</p>
                </div>
              </section>
              <section>
                <h4 className="mb-4 text-sm font-bold text-fg flex items-center gap-1.5">
                  <CheckIcon className="w-4 h-4 text-fg-faint" />
                  عمليات جماعية
                </h4>
                <div className="space-y-4">
                  <p>بعد تحديد مهمة واحدة أو أكثر، سيظهر شريط العمليات في أسفل الصفحة، يدعم ذلك<strong className="text-fg-muted font-medium">إلغاء التحديد</strong>、<strong className="text-tone-blue font-medium">حدد كافة المهام</strong>、<strong className="text-tone-purple font-medium">مهمة اختيار العداد</strong>、<strong className="text-tone-yellow font-medium">تحرير المفضلة</strong>、<strong className="text-tone-green font-medium">تنزيل العناصر المحددة</strong>، و<strong className="text-tone-red font-medium">حذف العناصر المحددة</strong>。</p>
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
                  مهام الاختيار من متعدد
                </h4>
                <div className="space-y-4">
                  <ul className="list-disc ps-4 space-y-2">
                    <li>استخدام الماوس في مساحة فارغة<strong className="text-tone-blue font-medium">سحب وإسقاط التحديد</strong>。</li>
                    <li>اضغط مع الاستمرار <kbd className="kbd-key">Ctrl</kbd> أو <kbd className="kbd-key">⌘</kbd> وانقر على البطاقة لإضافة أو إزالة العناصر الفردية.</li>
                    <li>سيؤدي التحقق من البطاقة المحددة مرة أخرى إلى إلغاء تحديدها.</li>
                    <li>انقر على أي مساحة فارغة خارج البطاقة لإلغاء كافة التحديدات.</li>
                  </ul>
                </div>
              </section>
              <section>
                <h4 className="mb-4 text-sm font-bold text-fg flex items-center gap-1.5">
                  <CheckIcon className="w-4 h-4 text-fg-faint" />
                  عمليات جماعية
                </h4>
                <div className="space-y-4">
                  <p>بعد تحديد مهمة واحدة أو أكثر، سيظهر شريط العمليات في أسفل الصفحة، يدعم ذلك<strong className="text-fg-muted font-medium">إلغاء التحديد</strong>、<strong className="text-tone-blue font-medium">حدد كافة المهام</strong>、<strong className="text-tone-purple font-medium">مهمة اختيار العداد</strong>、<strong className="text-tone-yellow font-medium">تحرير المفضلة</strong>、<strong className="text-tone-green font-medium">تنزيل العناصر المحددة</strong>، و<strong className="text-tone-red font-medium">حذف العناصر المحددة</strong>。</p>
                </div>
              </section>
            </>
          )}
          {isTauri && (
            <section>
              <h4 className="mb-4 text-sm font-bold text-fg flex items-center gap-1.5">
                <LinkIcon className="w-4 h-4 text-fg-faint" />
                استيراد رابط التكوين
              </h4>
              <ul className="list-disc ps-4 space-y-2">
                <li>في المتصفح أو في أي مكان آخر<strong className="text-tone-blue font-medium">انسخ رابط الاستيراد</strong>بعد التبديل مرة أخرى إلى العميل، سيطالب العميل بالاستيراد، وسيتم استيراده بعد التأكيد.</li>
                <li>انقر <code className="inline-code text-[0.85em]">gpt-image-playground://</code> يمكن للارتباط الموجود في البداية أن يثير العميل مباشرة ويطالبه بالاستيراد.</li>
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
