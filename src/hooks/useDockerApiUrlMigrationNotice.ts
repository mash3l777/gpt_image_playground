import { useEffect } from 'react'
import { useStore } from '../store'
import { readRuntimeEnv } from '../lib/runtimeEnv'

const NOTICE_KEY = 'docker-api-url-migration-notice-v1'

export function useDockerApiUrlMigrationNotice() {
  const setConfirmDialog = useStore((s) => s.setConfirmDialog)

  useEffect(() => {
    if (readRuntimeEnv(import.meta.env.VITE_DOCKER_DEPLOYMENT) !== 'true') return
    if (readRuntimeEnv(import.meta.env.VITE_DOCKER_LEGACY_API_URL_USED) !== 'true') return
    if (localStorage.getItem(NOTICE_KEY) === 'true') return

    const dismiss = () => {
      localStorage.setItem(NOTICE_KEY, 'true')
    }

    setConfirmDialog({
      title: 'تغييرات تكوين نشر Docker',
      message: 'يحتوي الإصدار الحالي على متغيرات البيئة Docker `API_URL` انقسم إلى `DEFAULT_API_URL` و `API_PROXY_URL`。\n\n`DEFAULT_API_URL` يستخدم فقط لعنوان API الافتراضي في إعدادات الواجهة الأمامية؛`API_PROXY_URL` هدف إعادة توجيه الوكيل API لـ Nginx داخل الحاوية فقط.\n\nلتجنب الإبطال مباشرة بعد الترقية، القديم `API_URL` سيتم استخدامه تلقائيًا كقيمة سفلية لمتغيرين جديدين في نفس الوقت. يوصى بتحديث تكوين docker run أو docker-compose في المستقبل لاستخدام المتغيرات الجديدة بشكل صريح.',
      confirmText: 'حسنًا',
      showCancel: false,
      icon: 'info',
      minConfirmDelayMs: 3000,
      action: dismiss,
      cancelAction: dismiss,
    })
  }, [setConfirmDialog])
}
