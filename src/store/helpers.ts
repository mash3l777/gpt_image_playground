import type { ApiMode, ApiProfile, AppSettings, TaskRecord } from '../types'
import { DEFAULT_SETTINGS, getActiveApiProfile, normalizeSettings } from './settingsSchema'
import { getImageModelFamily, supportsResponsesApi, usesNativeGeminiTextApi } from '../domain/image/modelCatalog'
import { isNetworkRecoverableError } from '../providers/httpTemplate'
import { getProfileById } from '../providers/profileConfig'
import { getTaskPromptText } from '../lib/promptImageMentions'
import { storeImage, storeImageWithSize } from '../lib/db'
import { showBrowserNotification } from '../lib/browserNotification'
import { cacheImage } from '../lib/imageCache'
import { normalizeFavoritePatch } from '../lib/favoriteState'
import type { CallApiResult } from '../providers/imagePipeline'
import type { AgentApiResultImage } from '../lib/agentApi'
import { removeKeyedBackgroundFromDataUrl } from '../lib/transparentImage'
import { getGalleryResultFields, deriveAgentImageActualParams, getGeneratedImageCount, getTaskLifecycle } from '../lib/taskState'
import { getReferencedImageIds } from '../lib/imageReferences'
import { FetchConnectError, isTauri } from '../lib/platform'
import { isPrivacyHiddenTask } from '../lib/privacyMode'
import {
  activeBatch, deleteStoredImage,
  countSuccessfulOutputImages, isAgentTask, SUPPORT_PROMPT_IMAGE_THRESHOLD, useStore, type AppState,
} from './state'
import { putTask } from './persistence'

const TIMEOUT_STREAMING_HINT = 'يمكن أيضًا تفعيل «البث المباشر» ورفع «صور الخطوات الوسطى المطلوبة» للحفاظ على الاتصال.'
const TIMEOUT_PARTIAL_IMAGES_ZERO_HINT = 'واجهة البث الرسمية لا ترسل نبضات؛ وعدد «صور الخطوات الوسطى المطلوبة» حاليًا 0، وقد ينقطع الاتصال لعدم نقل البيانات. يُنصح برفعه إلى 2 أو 3.'
const TIMEOUT_PARTIAL_IMAGES_LOW_HINT = 'يمكن أيضًا رفع «صور الخطوات الوسطى المطلوبة» للحفاظ على الاتصال وتجنب الانقطاع عند طول الفترة دون نقل بيانات.'

export type TimeoutStreamingHintProfile = Pick<ApiProfile, 'provider' | 'model' | 'apiMode' | 'streamImages' | 'streamPartialImages'>

function getTimeoutStreamingHint(profile?: TimeoutStreamingHintProfile | null) {
  if (!profile || !supportsResponsesApi(profile.provider) || getImageModelFamily(profile) || usesNativeGeminiTextApi(profile)) return ''
  const partialImages = profile.streamPartialImages ?? DEFAULT_SETTINGS.streamPartialImages ?? 0
  if (profile.streamImages !== true) return TIMEOUT_STREAMING_HINT
  if (partialImages === 0) return TIMEOUT_PARTIAL_IMAGES_ZERO_HINT
  return partialImages < 3 ? TIMEOUT_PARTIAL_IMAGES_LOW_HINT : ''
}

export function createOpenAITimeoutError(timeoutSeconds: number, profile?: TimeoutStreamingHintProfile | null) {
  return `请求超时：超过 ${timeoutSeconds} 秒仍未完成，请稍后重试或提高超时时间。${getTimeoutStreamingHint(profile)}`
}

// 失败通知用独立 tag，避免与成功通知互相覆盖
export function showTaskCompletionNotification(title: string, body: string, tag = 'task-completion') {
  const settings = normalizeSettings(useStore.getState().settings)
  if (!settings.taskCompletionNotification) return
  showBrowserNotification(title, { body, tag })
}

// 隐私模式中丢弃进入前已开始的任务和对话的提示与通知，退出后也不补发
export function isTaskHiddenByPrivacyMode(task: TaskRecord) {
  return isPrivacyHiddenTask(useStore.getState().privacyMode, task)
}

export function isConversationHiddenByPrivacyMode(conversationId: string) {
  return Boolean(useStore.getState().privacyMode?.hiddenConversationIds.has(conversationId))
}

export function showTaskFailureNotification(task: TaskRecord) {
  // Agent 任务由所在回合统一通知，批量任务在整批结束时汇总失败数量
  if (isAgentTask(task) || activeBatch?.taskIds.has(task.id) || isTaskHiddenByPrivacyMode(task)) return
  showTaskCompletionNotification('فشل توليد الصورة', 'يرجى العودة إلى التطبيق لعرض التفاصيل.', 'task-failure')
}

export function skipSupportPromptForImportedData(tasks: TaskRecord[]) {
  const count = countSuccessfulOutputImages(tasks)
  useStore.setState((state) => {
    if (state.supportPromptDismissed) return {}
    if (count <= SUPPORT_PROMPT_IMAGE_THRESHOLD) {
      return { supportPromptSkippedForImportedData: false }
    }
    if (state.supportPromptOpen) return {}
    return { supportPromptSkippedForImportedData: true }
  })
}

export function showSupportPromptForExistingLocalData(tasks: TaskRecord[]) {
  const count = countSuccessfulOutputImages(tasks)
  useStore.setState((state) => {
    if (state.supportPromptDismissed || state.supportPromptOpen) return {}
    if (count <= SUPPORT_PROMPT_IMAGE_THRESHOLD) {
      return { supportPromptSkippedForImportedData: false }
    }
    if (state.supportPromptSkippedForImportedData) return {}
    return { supportPromptOpen: true }
  })
}

function maybeOpenSupportPrompt(previousTasks: TaskRecord[], nextTasks: TaskRecord[], taskId: string) {
  const state = useStore.getState()
  if (state.supportPromptDismissed || state.supportPromptOpen || state.supportPromptSkippedForImportedData) return

  const previousTask = previousTasks.find((task) => task.id === taskId)
  const nextTask = nextTasks.find((task) => task.id === taskId)
  if (!nextTask || previousTask?.status === 'done' || nextTask.status !== 'done' || getGeneratedImageCount(nextTask) === 0) return

  const previousCount = countSuccessfulOutputImages(previousTasks)
  const nextCount = countSuccessfulOutputImages(nextTasks)
  if (previousCount <= SUPPORT_PROMPT_IMAGE_THRESHOLD && nextCount > SUPPORT_PROMPT_IMAGE_THRESHOLD) {
    useStore.setState({ supportPromptOpen: true })
  }
}

export function getCodexCliPromptKey(settings: AppSettings): string {
  const profile = getActiveApiProfile(settings)
  return `${profile.baseUrl}\n${profile.apiKey}`
}

export function taskHasOutputErrors(task: Pick<TaskRecord, 'outputErrors'>) {
  return Boolean(task.outputErrors?.length)
}

export function taskMatchesFilterStatus(task: TaskRecord, filterStatus: AppState['filterStatus']) {
  if (filterStatus === 'all') return true
  const phase = getTaskLifecycle(task)
  if (filterStatus === 'error') return phase === 'error' || (phase === 'done' && taskHasOutputErrors(task))
  if (phase === 'recovering') return filterStatus === 'running'
  return phase === filterStatus
}

export function taskMatchesSearchQuery(task: TaskRecord, query: string) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const prompt = getTaskPromptText(task.prompt || '', task.inputImageIds.length).toLowerCase()
  const paramStr = JSON.stringify(task.params).toLowerCase()
  const errorStr = [task.error, ...(task.outputErrors ?? []).map((item) => item.error)].filter(Boolean).join('\n').toLowerCase()
  return prompt.includes(q) || paramStr.includes(q) || errorStr.includes(q)
}

export function showCodexCliPrompt(force = false, reason = 'تمت إعادة صياغة التوجيه الذي أرجعته الواجهة') {
  const state = useStore.getState()
  const settings = state.settings
  const promptKey = getCodexCliPromptKey(settings)
  if (!force && (settings.codexCli || state.dismissedCodexCliPrompts.includes(promptKey))) return
  const promptRewriteGuardMessage = settings.allowPromptRewrite
    ? 'سُمح للنموذج بإعادة صياغة التوجيه وتحسينه بالفعل؛ لذا لن تُضاف مطالبة منع إعادة الصياغة.'
    : 'كما يُضاف في بداية نص التوجيه طلب موجز بمنع إعادة الصياغة؛ لتجنب إعادة كتابة النموذج التوجيه وإبعاده عن المعنى الأصلي.'

  state.setConfirmDialog({
    title: 'تم اكتشاف Codex CLI API',
    message: `${reason}，当前 API 来源很可能是 Codex CLI。\n\n是否开启 Codex CLI 兼容模式？开启后会禁用在此处无效的质量参数，并在 Images API 多图生成时使用并发请求，解决该 API 数量参数无效的问题。${promptRewriteGuardMessage}`,
    confirmText: 'تفعيل',
    action: () => {
      const state = useStore.getState()
      state.dismissCodexCliPrompt(promptKey)
      state.setSettings({ codexCli: true })
    },
    cancelAction: () => useStore.getState().dismissCodexCliPrompt(promptKey),
  })
}

export function getTaskApiProfile(settings: AppSettings, task: TaskRecord): ApiProfile | null {
  return getProfileById(settings, task.apiProfileId, task.apiModel)
}

export function getTaskApiProfileName(task: TaskRecord) {
  return task.apiProfileName || task.apiModel || 'تكوين غير معروف'
}

export { isNetworkRecoverableError }

function isApiRequestNetworkError(err: unknown): boolean {
  if (err instanceof FetchConnectError) return true
  if (err instanceof TypeError) {
    const message = err.message.toLowerCase()
    return /failed to fetch|fetch failed|load failed|networkerror|network request failed/i.test(message)
  }
  return false
}

function getApiModeApiName(apiMode: ApiMode) {
  return apiMode === 'responses' ? 'Responses API' : 'Image API'
}

export function getApiRequestNetworkErrorHint(
  err: unknown,
  createdAt: number,
  usesApiProxy: boolean,
  profile?: TimeoutStreamingHintProfile | null,
): string | null {
  if (!isApiRequestNetworkError(err)) return null

  const elapsedSeconds = Math.max(0, (Date.now() - createdAt) / 1000)

  // 客户端的连接错误已由 Rust 侧给出具体原因，只有兜底的“无法连接到服务器”仍追加通用提示；
  // 超时、域名解析等发生在建立连接时，与网关超时无关，只有连接被重置或未响应就关闭才可能是等待较久后被网关断开
  if (err instanceof FetchConnectError && !err.message.startsWith('لا يمكن الاتصال بالخادم')) {
    if (elapsedSeconds <= 15 || !/^(连接被服务器重置|服务器未返回响应就关闭了连接)/.test(err.message)) return null
  }

  if (elapsedSeconds <= 15) {
    // 客户端忽略已保存的代理设置
    if (usesApiProxy && !isTauri) {
      return 'تلميح: فشل الطلب فورًا؛ تحقق من تشغيل وكيل API.'
    }
    const unsupportedApiHint = profile && supportsResponsesApi(profile.provider) && !getImageModelFamily(profile) && !usesNativeGeminiTextApi(profile)
      ? `\n· API 不支持 ${getApiModeApiName(profile.apiMode)}`
      : ''
    // 客户端不受跨域限制，不提示跨域原因
    const corsHint = isTauri ? '' : '\n· لا تدعم الواجهة طلبات عبر النطاقات في المتصفح؛ استخدم نسخة Docker أو النسخة المحلية مع تكوين وكيل API'
    return `تلميح: طلب فشل فورًا، الأسباب المحتملة:\n· تعذر الوصول إلى خادم API أو العنوان غير صحيح؛ تحقق من صحة عنوان API وتشغيل الخدمة ${unsupportedApiHint}${corsHint}`
  }

  if (elapsedSeconds >= 55 && elapsedSeconds <= 75) {
    return `提示：请求等待约 60 秒后被断开，这通常是 Nginx 等反向代理的默认超时，而非接口本身报错。可调大代理的超时时间（如 proxy_read_timeout），或降低图片尺寸/质量后重试。${getTimeoutStreamingHint(profile)}`
  }

  if (elapsedSeconds >= 110 && elapsedSeconds <= 140) {
    return `提示：请求等待约 120 秒后被断开，这通常是 Cloudflare 等 CDN/网关的超时限制，而非接口本身报错。如果使用 Cloudflare，可考虑升级套餐或使用不经过 CDN 的直连地址。${getTimeoutStreamingHint(profile)}`
  }

  return `提示：请求等待较长时间后被断开，通常是反向代理或网关的超时限制，而非接口本身报错。可检查代理超时设置，或降低图片尺寸/质量后重试。${getTimeoutStreamingHint(profile)}`
}

export function getRawErrorPayload(err: unknown): Pick<Partial<TaskRecord>, 'rawImageUrls' | 'rawResponsePayload'> {
  if (!(err instanceof Error)) return {}

  const rawImageUrls = 'rawImageUrls' in err ? (err as { rawImageUrls?: unknown }).rawImageUrls : undefined
  const rawResponsePayload = 'rawResponsePayload' in err ? (err as { rawResponsePayload?: unknown }).rawResponsePayload : undefined
  return {
    rawImageUrls: Array.isArray(rawImageUrls) && rawImageUrls.length ? rawImageUrls.filter((url): url is string => typeof url === 'string') : undefined,
    rawResponsePayload: typeof rawResponsePayload === 'string' ? rawResponsePayload : undefined,
  }
}

function createReferencedImageIdsReader() {
  let lastTasks: AppState['tasks'] | undefined
  let lastInputImages: AppState['inputImages'] | undefined
  let lastGalleryDraft: AppState['galleryInputDraft'] | undefined
  let lastAgentDrafts: AppState['agentInputDrafts'] | undefined
  let lastConversations: AppState['agentConversations'] | undefined
  let lastPrivacyMode: AppState['privacyMode'] | undefined
  let ids: Set<string> | null = null

  return () => {
    const state = useStore.getState()
    if (
      ids
      && lastTasks === state.tasks
      && lastInputImages === state.inputImages
      && lastGalleryDraft === state.galleryInputDraft
      && lastAgentDrafts === state.agentInputDrafts
      && lastConversations === state.agentConversations
      && lastPrivacyMode === state.privacyMode
    ) {
      return ids
    }
    lastTasks = state.tasks
    lastInputImages = state.inputImages
    lastGalleryDraft = state.galleryInputDraft
    lastAgentDrafts = state.agentInputDrafts
    lastConversations = state.agentConversations
    lastPrivacyMode = state.privacyMode
    ids = getReferencedImageIds(state)
    return ids
  }
}

export async function deleteUnreferencedImageIds(
  imageIds: Iterable<string>,
  options?: { onError?: (imageId: string, err: unknown) => void },
) {
  const candidates = Array.from(new Set(Array.from(imageIds).filter(Boolean)))
  if (candidates.length === 0) return

  const getStillUsed = createReferencedImageIdsReader()

  for (const imgId of candidates) {
    if (getStillUsed().has(imgId)) continue
    try {
      await deleteStoredImage(imgId)
    } catch (err) {
      if (!options?.onError) throw err
      options.onError(imgId, err)
    }
  }
}

export async function persistTaskStreamPartialImage(taskId: string, dataUrl: string, isCurrentExecution?: () => boolean) {
  try {
    const imgId = await storeImage(dataUrl, 'generated')
    cacheImage(imgId, dataUrl)

    const latestTask = useStore.getState().tasks.find((task) => task.id === taskId)
    if (!latestTask || latestTask.status === 'done' || (isCurrentExecution && !isCurrentExecution())) {
      await deleteUnreferencedImageIds([imgId])
      return
    }

    const currentIds = latestTask.streamPartialImageIds || []
    if (currentIds.includes(imgId)) return
    updateTaskInStore(taskId, { streamPartialImageIds: [...currentIds, imgId] })
  } catch (err) {
    console.error(err)
  }
}

export function updateTaskInStore(taskId: string, patch: Partial<TaskRecord>) {
  const { tasks, setTasks, defaultFavoriteCollectionId } = useStore.getState()
  const updated = tasks.map((t) =>
    t.id === taskId ? { ...t, ...normalizeFavoritePatch(t, patch, defaultFavoriteCollectionId) } : t,
  )
  const task = updated.find((t) => t.id === taskId)
  setTasks(updated)
  maybeOpenSupportPrompt(tasks, updated, taskId)
  if (task) putTask(task)
}

export async function storeGalleryResult(task: TaskRecord, profile: ApiProfile, result: CallApiResult) {
  const outputIds: string[] = []
  const transparentOriginalImageIds: string[] = []
  const storedImageIds: string[] = []

  try {
    for (const dataUrl of result.images) {
      let outputDataUrl = dataUrl
      if (task.transparentOutput) {
        const original = await storeImageWithSize(dataUrl, 'generated')
        storedImageIds.push(original.id)
        cacheImage(original.id, dataUrl)

        try {
          outputDataUrl = task.params.output_format === 'webp'
            ? await removeKeyedBackgroundFromDataUrl(dataUrl, undefined, 'webp', task.params.output_compression)
            : await removeKeyedBackgroundFromDataUrl(dataUrl)
          transparentOriginalImageIds.push(original.id)
        } catch (err) {
          console.warn('فشلت المعالجة اللاحقة للخلفية الشفافة؛ أُعيد إلى المخرجات الأصلية', err)
          outputIds.push(original.id)
          transparentOriginalImageIds.push('')
          continue
        }
      }

      const stored = await storeImageWithSize(outputDataUrl, 'generated')
      storedImageIds.push(stored.id)
      cacheImage(stored.id, outputDataUrl)
      outputIds.push(stored.id)
    }

    return {
      ...getGalleryResultFields(task, profile, result, outputIds),
      transparentOriginalImages: transparentOriginalImageIds.length ? transparentOriginalImageIds : undefined,
    }
  } catch (err) {
    await deleteUnreferencedImageIds(storedImageIds)
    throw err
  }
}

export async function storeAgentImageResult(image: AgentApiResultImage) {
  const actualParams = deriveAgentImageActualParams(image.actualParams)
  if ('url' in image) return {
    actualParams, outputImages: [], searchGrounding: image.searchGrounding,
    remoteOutputs: [{ requestIndex: 0, url: image.url, downloadError: image.downloadError, actualParams, revisedPrompt: image.revisedPrompt }],
  }
  const stored = await storeImageWithSize(image.dataUrl, 'generated')
  cacheImage(stored.id, image.dataUrl)
  return {
    actualParams, outputImages: [stored.id], searchGrounding: image.searchGrounding,
    downloadedImageUrls: image.sourceUrl ? [image.sourceUrl] : undefined,
    actualParamsByImage: { [stored.id]: actualParams },
    revisedPromptByImage: image.revisedPrompt ? { [stored.id]: image.revisedPrompt } : undefined,
  }
}
