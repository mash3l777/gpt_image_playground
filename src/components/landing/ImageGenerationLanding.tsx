import type { ReactNode, SVGProps } from 'react'
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css'
import '@fontsource/ibm-plex-sans-arabic/latin-400.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css'
import '@fontsource/ibm-plex-sans-arabic/latin-700.css'
import { STUDIO_HREF } from './landingRoute'

// ===== أيقونات القدرات (خطوط بسيطة بلون النص الحالي) =====

function EditSparkIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <rect x="3" y="5" width="14" height="14" rx="2.5" />
      <path d="M3 15.5l4-4 3.5 3.5L14 11l3 3" />
      <circle cx="9" cy="9" r="1.4" />
      <path d="M19 3.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" fill="currentColor" stroke="none" />
    </svg>
  )
}

function TextToImageIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M4 6h11M4 10h8M4 14h6" />
      <rect x="13" y="12" width="8" height="8" rx="2" />
      <path d="M17 6l.7 1.8L19.5 8.5l-1.8.7L17 11l-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor" stroke="none" />
    </svg>
  )
}

function VectorIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M5 17C8 7 16 7 19 17" />
      <rect x="3" y="15" width="4" height="4" rx="1" fill="currentColor" stroke="none" />
      <rect x="17" y="15" width="4" height="4" rx="1" fill="currentColor" stroke="none" />
      <rect x="10.5" y="8" width="3" height="3" rx="1" fill="var(--card, #fff)" stroke="currentColor" />
    </svg>
  )
}

function ArabicGlyphIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <text x="12" y="17.5" textAnchor="middle" fontSize="16" fontWeight={700} fill="currentColor">ع</text>
    </svg>
  )
}

function ArrowLeftIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M19 12H5m0 0l6-6m-6 6l6 6" />
    </svg>
  )
}

function SparkleMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M12 2.5l2.2 6.3 6.3 2.2-6.3 2.2L12 19.5l-2.2-6.3-6.3-2.2 6.3-2.2z" fill="currentColor" />
      <path d="M19 15.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z" fill="currentColor" opacity="0.7" />
    </svg>
  )
}

// ===== رسوم السيناريوهات (SVG مضمّن، بلا ملفات خارجية) =====

function HealthPosterArt() {
  return (
    <svg viewBox="0 0 400 250" className="h-full w-full" role="img" aria-label="ملصق حملة صحية توضيحي بعنوان عربي">
      <defs>
        <linearGradient id="hg-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ecfeff" />
          <stop offset="1" stopColor="#ccfbf1" />
        </linearGradient>
      </defs>
      <rect width="400" height="250" fill="url(#hg-bg)" />
      {/* ظل البطاقة ثم البطاقة نفسها */}
      <rect x="116" y="32" width="180" height="200" rx="12" fill="#0f766e" opacity="0.18" />
      <rect x="110" y="26" width="180" height="200" rx="12" fill="#ffffff" />
      {/* شريط علوي */}
      <path d="M110 38a12 12 0 0 1 12-12h156a12 12 0 0 1 12 12v42H110z" fill="#0d9488" />
      <circle cx="200" cy="47" r="15" fill="#ffffff" />
      <path d="M197 40h6v4h4v6h-4v4h-6v-4h-4v-6h4z" fill="#0d9488" />
      {/* عنوان عربي داخل الملصق */}
      <text x="200" y="112" textAnchor="middle" fontSize="26" fontWeight={700} fill="#134e4a">افحص الآن</text>
      <rect x="140" y="130" width="120" height="7" rx="3.5" fill="#99f6e4" />
      <rect x="158" y="147" width="84" height="7" rx="3.5" fill="#99f6e4" />
      <rect x="148" y="164" width="104" height="7" rx="3.5" fill="#99f6e4" />
      <rect x="150" y="188" width="100" height="24" rx="12" fill="#ccfbf1" />
      <text x="200" y="204" textAnchor="middle" fontSize="12" fontWeight={700} fill="#0f766e">سجّل في عيادتك</text>
      {/* عناصر زخرفية حول الملصق */}
      <circle cx="66" cy="70" r="16" fill="#5eead4" opacity="0.5" />
      <circle cx="330" cy="180" r="22" fill="#2dd4bf" opacity="0.35" />
      <path d="M58 176l4.5 9.5 9.5 4.5-9.5 4.5L58 204l-4.5-9.5-9.5-4.5 9.5-4.5z" fill="#14b8a6" opacity="0.55" />
    </svg>
  )
}

function OmanBoatArt() {
  return (
    <svg viewBox="0 0 400 250" className="h-full w-full" role="img" aria-label="قارب شُوي عماني تقليدي يبحر عند الغروب">
      <defs>
        <linearGradient id="boat-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff7ed" />
          <stop offset="0.55" stopColor="#fed7aa" />
          <stop offset="1" stopColor="#fdba74" />
        </linearGradient>
        <linearGradient id="boat-sea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7dd3fc" />
          <stop offset="1" stopColor="#075985" />
        </linearGradient>
      </defs>
      <rect width="400" height="160" fill="url(#boat-sky)" />
      <circle cx="292" cy="96" r="40" fill="#fb923c" opacity="0.25" />
      <circle cx="292" cy="96" r="26" fill="#fb923c" />
      {/* طيور بعيدة */}
      <path d="M84 62q6-6 12 0M96 62q6-6 12 0" fill="none" stroke="#9a3412" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
      <rect y="150" width="400" height="100" fill="url(#boat-sea)" />
      {/* القارب: بدلة وشراع مثلث */}
      <path d="M148 70 Q196 108 224 146 L148 152 Z" fill="#fffbeb" stroke="#e7e5e4" strokeWidth="1.5" />
      <path d="M148 70 L148 152" stroke="#78350f" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M92 158 C118 186 182 186 208 158 L196 178 C170 192 130 192 104 178 Z" fill="#92400e" />
      <path d="M92 158 C118 178 182 178 208 158" fill="none" stroke="#7c2d12" strokeWidth="3" />
      {/* انعكاسات الماء */}
      <g fill="#e0f2fe" opacity="0.55">
        <rect x="120" y="200" width="52" height="4" rx="2" />
        <rect x="186" y="212" width="38" height="4" rx="2" />
        <rect x="250" y="196" width="60" height="4" rx="2" />
        <rect x="70" y="222" width="44" height="4" rx="2" />
        <rect x="300" y="224" width="46" height="4" rx="2" />
      </g>
    </svg>
  )
}

function PotteryArt() {
  return (
    <svg viewBox="0 0 400 250" className="h-full w-full" role="img" aria-label="جرة فخارية على منصة بخلفية محايدة">
      <defs>
        <linearGradient id="pot-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fafaf9" />
          <stop offset="1" stopColor="#e7e5e4" />
        </linearGradient>
        <linearGradient id="pot-body" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ea580c" />
          <stop offset="1" stopColor="#9a3412" />
        </linearGradient>
      </defs>
      <rect width="400" height="250" fill="url(#pot-bg)" />
      {/* ظل ومنصة */}
      <ellipse cx="200" cy="206" rx="86" ry="9" fill="#000000" opacity="0.08" />
      <rect x="96" y="192" width="208" height="14" rx="7" fill="#d4d4d8" />
      {/* غصن زخرفي خلف الجرة */}
      <path d="M216 78 Q236 52 258 46" fill="none" stroke="#4d7c0f" strokeWidth="2.5" strokeLinecap="round" />
      <ellipse cx="240" cy="56" rx="9" ry="4.5" fill="#65a30d" transform="rotate(-32 240 56)" />
      <ellipse cx="256" cy="47" rx="9" ry="4.5" fill="#65a30d" transform="rotate(-18 256 47)" />
      {/* الجرة */}
      <path d="M186 74 L214 74 L214 90 C240 102 246 128 246 146 C246 178 226 192 200 192 C174 192 154 178 154 146 C154 128 160 102 186 90 Z" fill="url(#pot-body)" />
      <ellipse cx="200" cy="74" rx="14" ry="5" fill="#7c2d12" />
      <path d="M172 112 Q162 142 172 168" fill="none" stroke="#fdba74" strokeWidth="6" strokeLinecap="round" opacity="0.55" />
      <rect x="162" y="138" width="76" height="4" rx="2" fill="#7c2d12" opacity="0.35" />
      <rect x="166" y="150" width="68" height="4" rx="2" fill="#7c2d12" opacity="0.25" />
    </svg>
  )
}

function MergeRefsArt() {
  return (
    <svg viewBox="0 0 400 250" className="h-full w-full" role="img" aria-label="دمج مرجعين: دلو ومنارة في مشهد واحد">
      <defs>
        <linearGradient id="mg-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f8fafc" />
          <stop offset="1" stopColor="#e2e8f0" />
        </linearGradient>
        <clipPath id="mg-tower">
          <path d="M100 80 L124 80 L131 150 L93 150 Z" />
        </clipPath>
        <clipPath id="mg-lh-band">
          <path d="M323 158 L349 158 L351 210 L321 210 Z" />
        </clipPath>
      </defs>
      <rect width="400" height="250" fill="url(#mg-bg)" />
      {/* مرجع 1: دلو (أعلى اليمين) */}
      <rect x="290" y="28" width="92" height="86" rx="10" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
      <circle cx="298" cy="36" r="10" fill="#3b82f6" />
      <text x="298" y="40" textAnchor="middle" fontSize="11" fontWeight={700} fill="#ffffff">1</text>
      <path d="M314 58 L358 58 L350 98 L322 98 Z" fill="#60a5fa" />
      <rect x="310" y="52" width="52" height="9" rx="4.5" fill="#2563eb" />
      <path d="M318 52 Q336 34 354 52" fill="none" stroke="#1d4ed8" strokeWidth="3" strokeLinecap="round" />
      {/* مرجع 2: منارة (أسفل اليمين) */}
      <rect x="290" y="136" width="92" height="86" rx="10" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
      <circle cx="298" cy="144" r="10" fill="#3b82f6" />
      <text x="298" y="148" textAnchor="middle" fontSize="11" fontWeight={700} fill="#ffffff">2</text>
      <path d="M327 158 L345 158 L349 208 L323 208 Z" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.5" />
      <rect x="324" y="170" width="24" height="9" fill="#ef4444" clipPath="url(#mg-lh-band)" />
      <rect x="325" y="188" width="22" height="9" fill="#ef4444" clipPath="url(#mg-lh-band)" />
      <rect x="324" y="150" width="24" height="8" rx="2" fill="#334155" />
      <circle cx="336" cy="146" r="4.5" fill="#fbbf24" />
      <path d="M331 146 L312 140 L312 152 Z" fill="#fde68a" opacity="0.85" />
      <path d="M341 146 L360 140 L360 152 Z" fill="#fde68a" opacity="0.85" />
      {/* سهم الدمج */}
      <rect x="230" y="98" width="42" height="22" rx="11" fill="#3b82f6" />
      <text x="251" y="113" textAnchor="middle" fontSize="12" fontWeight={700} fill="#ffffff">دمج</text>
      <path d="M278 139 H222" stroke="#64748b" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M222 139 l11 -6.5 v13 z" fill="#64748b" />
      {/* النتيجة: منارة داخل دلو (يسار) */}
      <rect x="26" y="44" width="176" height="164" rx="12" fill="#ffffff" stroke="#3b82f6" strokeWidth="2" />
      <path d="M104 62 L70 50 L70 74 Z" fill="#fde68a" opacity="0.9" />
      <path d="M120 62 L154 50 L154 74 Z" fill="#fde68a" opacity="0.9" />
      <rect x="98" y="70" width="28" height="9" rx="2.5" fill="#334155" />
      <circle cx="112" cy="64" r="6" fill="#fbbf24" />
      <path d="M100 80 L124 80 L131 150 L93 150 Z" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.5" />
      <g clipPath="url(#mg-tower)">
        <rect x="90" y="96" width="44" height="11" fill="#ef4444" />
        <rect x="90" y="120" width="44" height="11" fill="#ef4444" />
      </g>
      <ellipse cx="112" cy="150" rx="50" ry="10" fill="#2563eb" />
      <path d="M62 150 L80 198 L144 198 L162 150 Z" fill="#3b82f6" />
      <path d="M132 152 L144 198 L162 150 Z" fill="#2563eb" opacity="0.7" />
      {/* بريق النتيجة */}
      <path d="M52 74l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2z" fill="#f59e0b" />
      <path d="M172 96l1.6 4.4 4.4 1.6-4.4 1.6-1.6 4.4-1.6-4.4-4.4-1.6 4.4-1.6z" fill="#f59e0b" opacity="0.8" />
    </svg>
  )
}

// ===== محتوى الصفحة =====

type Feature = {
  Icon: (props: SVGProps<SVGSVGElement>) => ReactNode
  iconClass: string
  title: string
  description: string
}

const FEATURES: Feature[] = [
  {
    Icon: EditSparkIcon,
    iconClass: 'bg-tint-purple text-tone-purple',
    title: 'Qwen-Image-Edit 2511',
    description: 'تحرير ودمج بفهم عميق: عدّل صورًا قائمة، وأزل أو أضف عناصر، وادمج مراجع متعددة في مشهد واحد مع الحفاظ على الأسلوب.',
  },
  {
    Icon: TextToImageIcon,
    iconClass: 'bg-tint-blue text-tone-blue',
    title: 'Qwen-Image',
    description: 'توليد صور عالية التفاصيل من سطر وصف واحد، بالعربية أو الإنجليزية، وبجودة تصلح للنشر.',
  },
  {
    Icon: VectorIcon,
    iconClass: 'bg-tint-green text-tone-green',
    title: 'مخرجات SVG',
    description: 'اطلب شعارًا أو رسمًا تخطيطيًا أو أيقومة، واستلمها متجهًا يُكبَّر إلى أي حجم دون فقدان جودة.',
  },
  {
    Icon: ArabicGlyphIcon,
    iconClass: 'bg-tint-amber text-tone-amber',
    title: 'نص وأوامر بالعربية',
    description: 'اكتب الأوامر بالعربية الفصحى، واحصل على نصوص عربية داخل الصور باتصال حروفها وتشكيلها السليم.',
  },
]

type Scenario = {
  chip: string
  title: string
  description: string
  prompt: string
  Art: () => ReactNode
}

const SCENARIOS: Scenario[] = [
  {
    chip: 'توليد من النص',
    title: 'ملصق حملة صحية',
    description: 'حوِّل فكرة الحملة إلى ملصق توعوي جاهز للنشر: عنوان عربي بارز، ورمز قَلبي، ولوحة ألوان مطمئنة.',
    prompt: 'ملصق حملة توعية بفحص السكري، تصميم مسطح بألوان فيروزية وبيضاء، مع عنوان عربي كبير «افحص الآن».',
    Art: HealthPosterArt,
  },
  {
    chip: 'توليد من النص',
    title: 'قارب عماني تراثي',
    description: 'مشاهد بحرية أصيلة من التراث العماني: قوارب الشُّوي الشراعية وقت الغروب، بأجواء ماء ودافء.',
    prompt: 'قارب شُوي عماني تقليدي يبحر عند الغروب، سماء متدرجة دافئة، وتفاصيل دقيقة للأشرعة والحبال.',
    Art: OmanBoatArt,
  },
  {
    chip: 'تصوير منتجات',
    title: 'صورة منتج فخاري',
    description: 'صورة استوديو افتراضية لمنتجاتك: جرة فخارية على خلفية محايدة بإضاءة ناعمة وظل هادئ، من دون تصوير فعلي.',
    prompt: 'جرة فخارية مصنوعة يدويًا على خلفية رمادية محايدة، إضاءة استوديو ناعمة من الأعلى، وظل لطيف.',
    Art: PotteryArt,
  },
  {
    chip: 'تحرير متعدد المراجع',
    title: 'دمج مرجعين: دلو ومنارة',
    description: 'أرفق صورتين — دلو طلاء ومنارة بحرية — وادمج عنصرَيهما في مشهد واحد متجانس الإضاءة والأسلوب.',
    prompt: 'ادمج عناصر الصورتين المرفقتين: ضع المنارة داخل الدلو بإضاءة موحدة وظلال متسقة.',
    Art: MergeRefsArt,
  },
]

function CtaButton({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <a
      href={STUDIO_HREF}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-base font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 active:scale-[0.98] ${className}`}
    >
      {children}
      <ArrowLeftIcon className="h-4 w-4 shrink-0" />
    </a>
  )
}

export default function ImageGenerationLanding() {
  return (
    <div
      dir="rtl"
      lang="ar"
      className="relative min-h-screen bg-background text-fg-body"
      style={{ fontFamily: "'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, sans-serif" }}
    >
      {/* توهج علوي خفيف يعمل في الوضعين الفاتح والداكن */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[26rem] bg-gradient-to-b from-blue-500/10 via-blue-500/[0.04] to-transparent" />

      <div className="relative safe-area-x mx-auto max-w-6xl">
        {/* الشريط العلوي */}
        <header className="flex items-center justify-between py-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-cyan-400 text-white shadow-sm">
              <SparkleMark className="h-5 w-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-base font-bold text-fg">حرفة</span>
              <span className="block text-xs text-fg-muted">استوديو الصور</span>
            </span>
          </div>
          <a
            href={STUDIO_HREF}
            className="rounded-lg px-3 py-1.5 text-sm font-medium text-fg-secondary transition hover:bg-fill hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
          >
            دخول الاستوديو
          </a>
        </header>

        {/* المقدمة */}
        <section className="pb-14 pt-10 text-center sm:pb-16 sm:pt-14">
          <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-line bg-card px-3.5 py-1.5 text-xs font-medium text-fg-secondary shadow-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-tone-blue" aria-hidden="true" />
            مدعوم بنماذج Qwen-Image للصور
          </p>
          <h1 className="mx-auto mt-5 max-w-3xl text-balance text-3xl font-bold leading-snug text-fg sm:text-5xl sm:leading-tight">
            اكتب بالعربية… واحصل على صورة
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-pretty text-base leading-8 text-fg-secondary sm:text-lg">
            استوديو يولّد الصور من الوصف النصي، ويحرّرها بدمج المراجع، ويستخرج الرسومات متجهات SVG، ويفهم العربية ويرسم نصها داخل الصور بخط سليم.
          </p>
          <div className="mt-8 flex flex-col items-center gap-3">
            <CtaButton className="btn-primary shadow-md shadow-blue-500/25 hover:shadow-lg">
              افتح الاستوديو وابدأ التوليد
            </CtaButton>
            <p className="text-xs text-fg-muted">لا حاجة لأي إعداد إضافي للتجربة — اكتب وصفًا بالعربية واضغط توليد.</p>
          </div>
        </section>

        {/* قدرات النماذج */}
        <section aria-labelledby="landing-features" className="py-12 sm:py-14">
          <h2 id="landing-features" className="text-center text-2xl font-bold text-fg sm:text-3xl">قدرات النماذج</h2>
          <p className="mx-auto mt-2 max-w-xl text-center text-sm leading-7 text-fg-secondary sm:text-base">
            أربع قدرات يغطيها الاستوديو ضمن تدفق عمل واحد: من الفكرة إلى الصورة إلى المتجه.
          </p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ Icon, iconClass, title, description }) => (
              <li key={title} className="rounded-2xl border border-line bg-card p-5 shadow-sm transition hover:shadow-float">
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${iconClass}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-sm font-bold text-fg">{title}</h3>
                <p className="mt-1.5 text-sm leading-7 text-fg-secondary">{description}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* سيناريوهات جاهزة */}
        <section aria-labelledby="landing-scenarios" className="py-12 sm:py-14">
          <h2 id="landing-scenarios" className="text-center text-2xl font-bold text-fg sm:text-3xl">سيناريوهات جاهزة للتجربة</h2>
          <p className="mx-auto mt-2 max-w-xl text-center text-sm leading-7 text-fg-secondary sm:text-base">
            أمثلة واقعية من الاستخدام اليومي — انسخ أيًا منها إلى حقل الأوامر في الاستوديو وجرّبه.
          </p>
          <div className="mt-8 grid gap-5 sm:grid-cols-2">
            {SCENARIOS.map(({ chip, title, description, prompt, Art }) => (
              <article key={title} className="overflow-hidden rounded-2xl border border-line bg-card shadow-sm transition hover:shadow-float">
                <div className="aspect-[8/5] w-full overflow-hidden border-b border-line bg-fill-subtle">
                  <Art />
                </div>
                <div className="p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-fg">{title}</h3>
                    <span className="rounded-full bg-fill px-2.5 py-1 text-[11px] font-medium text-fg-secondary">{chip}</span>
                  </div>
                  <p className="mt-2 text-sm leading-7 text-fg-secondary">{description}</p>
                  <p className="mt-3 rounded-xl bg-fill-subtle px-3 py-2.5 text-start text-[13px] leading-6 text-fg-secondary">
                    <span className="font-semibold text-fg-muted">مثال لأمر التوليد: </span>
                    {prompt}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* دعوة أخيرة إلى الاستوديو */}
        <section className="py-12 sm:py-16">
          <div className="rounded-3xl bg-gradient-to-bl from-blue-600 to-blue-500 px-6 py-12 text-center text-white shadow-float sm:px-12">
            <h2 className="text-2xl font-bold sm:text-3xl">جاهز لصنع صورتك الأولى؟</h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-blue-50 sm:text-base">
              افتح الاستوديو، اكتب أمرًا بالعربية، وأرفق مراجعك إن لزم، وشاهد النتيجة تتولد.
            </p>
            <div className="mt-7">
              <CtaButton className="bg-white text-blue-600 shadow-md hover:bg-blue-50">
                ابدأ الآن في الاستوديو
              </CtaButton>
            </div>
          </div>
        </section>

        {/* التذييل */}
        <footer className="border-t border-line py-7 text-center text-xs leading-6 text-fg-muted">
          <p>حرفة · استوديو الصور — مدعوم بنماذج Qwen-Image وQwen-Image-Edit 2511.</p>
          <p className="mt-1">الرسوم في هذه الصفحة توضيحية؛ الصور الحقيقية تولّدها النماذج داخل الاستوديو.</p>
        </footer>
      </div>
    </div>
  )
}
