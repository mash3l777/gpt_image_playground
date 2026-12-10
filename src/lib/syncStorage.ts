import { FetchConnectError, isTauri } from './platform'
import { throwIfAborted } from './serverSentEvents'

export interface SyncStorage {
  readonly protocol: 'webdav' | 's3'
  testConnection(signal?: AbortSignal): Promise<void>
  get(key: string, signal?: AbortSignal): Promise<Uint8Array | null>
  put(key: string, data: Uint8Array, contentType?: string, signal?: AbortSignal): Promise<void>
  head(key: string, signal?: AbortSignal): Promise<boolean>
  delete(key: string, signal?: AbortSignal): Promise<void>
  list(prefix: string, signal?: AbortSignal): Promise<string[]>
  listRecursive(prefix: string, signal?: AbortSignal): Promise<string[]>
}

export class SyncStorageError extends Error {
  readonly status?: number
  readonly retryable: boolean

  constructor(message: string, opts?: { status?: number; retryable?: boolean }) {
    super(message)
    this.name = 'SyncStorageError'
    this.status = opts?.status
    this.retryable = opts?.retryable ?? false
  }
}

const SAFE_KEY_SEGMENT = /^[a-zA-Z0-9._-]+$/

/** 校验并规范化同步存储内部的相对路径，阻止路径穿越与非法字符 */
export function normalizeRemoteKey(key: string): string {
  const parts = key.replace(/\\/g, '/').split('/').filter(Boolean)
  if (!parts.length) throw new SyncStorageError('لا يمكن أن يكون مسار المزامنة فارغًا')
  for (const part of parts) {
    if (part === '.' || part === '..' || !SAFE_KEY_SEGMENT.test(part)) {
      throw new SyncStorageError(`يحتوي مسار المزامنة على أجزاء غير قانونية: ${part}`)
    }
  }
  return parts.join('/')
}

export function normalizeRemotePrefix(prefix: string): string {
  const trimmed = prefix.trim().replace(/^\/+|\/+$/g, '')
  if (!trimmed) return ''
  return normalizeRemoteKey(trimmed)
}

export function formatHttpError(protocol: 'webdav' | 's3', status: number, action: string): SyncStorageError {
  const label = protocol === 's3' ? 'S3' : 'WebDAV'
  if (status === 401 || status === 403) {
    return new SyncStorageError(`فشلت مصادقة ${label} أو الأذونات غير كافية (HTTP ${status})، يرجى التحقق من بيانات الاعتماد وأذونات التخزين.`, { status })
  }
  if (status === 404) {
    return new SyncStorageError(`${label} مسار الوجهة أو الحاوية غير موجودة (HTTP 404).`, { status })
  }
  if (status === 429 || status === 503 || status === 500 || status === 502 || status === 504) {
    return new SyncStorageError(`خادم ${label} غير متاح مؤقتًا أو يقوم بتشغيل التقييد الحالي (HTTP ${status})، يرجى المحاولة مرة أخرى لاحقًا.`, { status, retryable: true })
  }
  return new SyncStorageError(`فشل ${label} ${action} (HTTP ${status}).`, { status })
}

export function formatNetworkError(protocol: 'webdav' | 's3', err: unknown): SyncStorageError {
  if (err instanceof SyncStorageError) return err
  if (err instanceof FetchConnectError) {
    return new SyncStorageError(err.message || 'غير قادر على الاتصال بخادم المزامنة.', { retryable: true })
  }
  if (!isTauri && err instanceof TypeError) {
    if (protocol === 'webdav') {
      return new SyncStorageError(
        'غير قادر على الاتصال بخادم WebDAV، ربما لا يمكن الوصول إلى العنوان أو لم يتم تكوين الخادم باستخدام نطاق المتصفح المشترك (CORS). عادةً لا يدعم WebDAV لأقراص الشبكة العامة الاتصال المباشر من صفحة الويب. يوصى باستخدام عميل سطح المكتب، أو وكيل عكسي في نفس المجال، أو استخدام وحدة تخزين متوافقة مع S3 بدلاً من ذلك.',
      )
    }
    return new SyncStorageError(
      'غير قادر على الاتصال بخادم S3، إما أن عنوان نقطة النهاية غير قابل للوصول، أو أنه لم يتم تكوين المجموعة بقواعد المجال المشترك (CORS) التي تسمح بالموقع الحالي.',
    )
  }
  const msg = err instanceof Error ? err.message : String(err)
  return new SyncStorageError(msg || 'فشل طلب الشبكة.', { retryable: true })
}

export function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted) || (err instanceof DOMException && err.name === 'AbortError')
}

export function parseXmlDocument(xmlText: string, errorMessage: string): Document {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new SyncStorageError(errorMessage)
  }
  return doc
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException('تم إلغاء الطلب', 'AbortError'))
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal?.reason ?? new DOMException('تم إلغاء الطلب', 'AbortError'))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export async function withSyncRetry<T>(fn: () => Promise<T>, signal?: AbortSignal, maxAttempts = 3): Promise<T> {
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    throwIfAborted(signal)
    try {
      return await fn()
    } catch (err) {
      if (isAbortError(err, signal)) throw err
      lastError = err
      const retryable = err instanceof SyncStorageError && err.retryable
      if (!retryable || attempt >= maxAttempts) throw err
      await sleep(300 * 2 ** (attempt - 1), signal)
    }
  }
  throw lastError
}
