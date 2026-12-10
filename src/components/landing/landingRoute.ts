// صفحة العرض التعريفية لتوليد الصور تُخدم على المسار /image-generation،
// ويصبح الاستوديو نفسه أعمق منها على /image-generation/studio.
// كل المسارات الأخرى (بما فيها الجذر / وعميل Tauri) تبقى على الاستوديو كي لا يتأثر نشر قائم.

const LANDING_SEGMENT = 'image-generation'

/** هل يشير المسار المعطى إلى صفحة العرض؟ آخر مقطع هو image-generation (غير حساسة لحالة الأحرف، مع إمكانية شرطة أخيرة) */
export function isLandingPath(pathname: string): boolean {
  return pathname.replace(/\/+$/, '').toLowerCase().endsWith(`/${LANDING_SEGMENT}`)
}

/**
 * مدخل الاستوديو: مسار نسبي يُحسب بالنسبة إلى عنوان الصفحة الحالية،
 * فيكون /image-generation ← /image-generation/studio، ويعمل أيضًا إذا رُكِّب الموقع تحت مجلد فرعي.
 */
export const STUDIO_HREF = 'studio'
