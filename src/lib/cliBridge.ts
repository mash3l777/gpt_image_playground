import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { ApiProfile, AppSettings, InputImage, TaskParams, TaskRecord } from '../types'
import { isRecord } from './isRecord'
import { useSettingsDataTransfer } from './dataProgress'
import { getUnsupportedModelReason, parseCliParameterPatch, getInputImageProfile, partitionSupportedModels, resolveCliParams } from '../domain/image'
import {
  getImageProfileUnsupportedReason,
  getProfileModelListCheckRole,
  getProfileUnsupportedModelWarnings,
  type UnsupportedProfileModelWarning,
} from './modelSupportHelpers'
import {
  createDefaultOpenAIProfile,
  getCustomProviderDefinition,
  resolveApiProfileModel,
  splitModelList,
  switchApiProfileProvider,
  validateApiProfile,
} from '../providers/profileConfig'
import { APP_SETTINGS_SCOPE, getActiveApiProfile, normalizeSettings } from '../store/settingsSchema'
import { requestBrowserNotificationPermission } from './browserNotification'
import { ensureImageCached, ensureImageDimensionsCached } from './imageCache'
import { toReferenceImage } from './inputImages'
import { getGeneratedImageCount, getTaskLifecycle, getTaskOutputSlots } from './taskState'
import { getActualRatioAndResolution } from './size'
import { shouldUseApiProxy } from './devProxy'
import { builtinAdapters, fetchProviderModels } from '../providers/registry'
import { getProxySetting, setProxySetting } from './networkProxy'
import { getPresetProfileIds, isPresetConfigOnlyEnabled, isPresetProfileLocked, isPresetProviderLocked } from './presetConfig'
import {
  applyApiProfileDeletion,
  applyCustomProviderDeletion,
  buildCustomProvider,
  isSameModelListConnection,
  newId,
  prepareSettingsForCommit,
} from './settingsActions'
import { createInputImageFromFile, removeTaskOutput, submitTask, useStore, waitForTaskSettled } from '../store'

// 仅客户端：执行命令行发来的命令（Rust 侧见 src-tauri/src/cli.rs）。
// 命令直接操作应用里的设置、参数和历史，与用户在界面上操作的效果相同，结果立即反映到界面

interface CliRequest {
  id: number
  tool: string
  arguments: Record<string, unknown>
}

/** text 给人看，data 是 --json 的输出；files 是结果图片在应用数据目录中的路径，命令行按 --output 以 name 另外复制 */
interface CliReply {
  text: string
  data: unknown
  files?: Array<{ path: string, name: string }>
}

// get_settings 返回、update_settings 可修改的设置项。旧版单配置字段以启用中的 API 配置为准，
// API 配置、自定义服务商和启用的配置由各自的参数或工具修改
const SETTING_KEYS = (Object.keys(APP_SETTINGS_SCOPE) as Array<keyof AppSettings>).filter(
  (key) => (APP_SETTINGS_SCOPE[key] === 'sync' || APP_SETTINGS_SCOPE[key] === 'local') && key !== 'activeProfileId',
)

const PROFILE_FIELDS = {
  id: false,
  isDefault: false,
  description: false,
  providerDrafts: false,
  name: true,
  provider: true,
  baseUrl: true,
  apiKey: true,
  model: true,
  selectedModel: true,
  showInModelList: true,
  imageGenerationModel: true,
  timeout: true,
  apiMode: true,
  reasoningEffort: true,
  codexCli: true,
  apiProxy: true,
  responseFormatB64Json: true,
  streamImages: true,
  streamPartialImages: true,
  transparentBackgroundMethod: true,
  svgModel: true,
  svgReasoningEffort: true,
} as const satisfies Record<keyof ApiProfile, boolean>

const WRITABLE_PROFILE_FIELDS = new Set<string>(
  (Object.keys(PROFILE_FIELDS) as Array<keyof ApiProfile>).filter((key) => PROFILE_FIELDS[key]),
)

const text = (value: string): CliReply => ({ text: value, data: { message: value } })
const json = (value: unknown): CliReply => ({ text: JSON.stringify(value, null, 2), data: value })

function getSettings() {
  return normalizeSettings(useStore.getState().settings)
}

/** 与设置页保存时相同：整理后交给 store，返回实际保存的设置 */
function commit(next: AppSettings) {
  useStore.getState().setSettings(prepareSettingsForCommit(next))
  return getSettings()
}

/** 输出的 API 配置：不含密钥，只说明是否已填写 */
function describeProfile(settings: AppSettings, profile: ApiProfile) {
  const { apiKey, providerDrafts, ...rest } = profile
  return {
    ...rest,
    apiKeySet: Boolean(apiKey.trim()),
    models: splitModelList(profile.model),
    active: profile.id === settings.activeProfileId,
    preset: getPresetProfileIds().has(profile.id),
    locked: isPresetProfileLocked(profile.id),
  }
}

/** 图片文件在应用数据目录中的路径；name 是 --output 复制时用的文件名，同一任务多张时加序号 */
async function imageFiles(ids: string[], fileNameBase: string) {
  const paths = await invoke<Array<string | null>>('image_paths', { ids })
  return paths.flatMap((path, idx) => {
    if (!path) return []
    const order = ids.length > 1 ? `-${String(idx + 1).padStart(2, '0')}` : ''
    return [{ path, name: `${fileNameBase}${order}${path.slice(path.lastIndexOf('.'))}` }]
  })
}

async function describeTaskOutputs(task: TaskRecord) {
  return Promise.all(getTaskOutputSlots(task).map(async (slot) => {
    if (slot.remoteOutput) return { index: slot.requestIndex + 1, url: slot.remoteOutput.url, download_error: slot.remoteOutput.downloadError }
    if (!slot.imageId) return { index: slot.requestIndex + 1, error: slot.error }
    const dimensions = await ensureImageDimensionsCached(slot.imageId)
    const actual = getActualRatioAndResolution(dimensions ? `${dimensions.width}x${dimensions.height}` : undefined, task.params)
    return {
      index: slot.requestIndex + 1,
      image_id: slot.imageId,
      width: dimensions?.width ?? null,
      height: dimensions?.height ?? null,
      aspect_ratio: actual.aspect_ratio ?? null,
      resolution: actual.resolution ?? null,
    }
  }))
}

async function generateImage(requestId: number, args: Record<string, unknown>): Promise<CliReply> {
  const prompts = (Array.isArray(args.prompts) ? args.prompts : [args.prompt])
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
  if (!prompts.length) throw new Error('لا يمكن أن تكون كلمة المطالبة فارغة')

  // submitTask 遇到这些情况只在界面上提示，这里先检查，把原因交给命令行
  const state = useStore.getState()
  const settings = normalizeSettings(state.settings)
  const profile = getActiveApiProfile(settings)
  const customProvider = getCustomProviderDefinition(settings, profile.provider)
  const profileError = validateApiProfile(profile, customProvider)
  if (profileError) throw new Error(`تكوين API الذي تم تمكينه بواسطة التطبيق غير مكتمل: ${profileError}`)
  const unsupportedReason = getImageProfileUnsupportedReason(profile, { customProvider })
  if (unsupportedReason) throw new Error(unsupportedReason)
  if (state.batchProgress) throw new Error('يقوم التطبيق بإرسال المهام على دفعات، يرجى الانتظار حتى اكتمالها والمحاولة مرة أخرى')

  const references = Array.isArray(args.reference_images) ? args.reference_images : []
  const { patch, spec, error } = resolveCliParams(args, settings, profile, state.params, {
    inputImageCount: references.length,
  })
  if (error) throw new Error(error)
  const inputImages: InputImage[] = []
  const inputImageUrls: (string | null)[] = []
  for (const item of references) {
    if (typeof item !== 'string') throw new Error('هناك عناصر غير معروفة في الصورة المرجعية')
    if (item.startsWith('data:')) {
      // 与在应用里上传图片相同
      const blob = await (await fetch(item)).blob()
      const image = await createInputImageFromFile(new File([blob], 'image', { type: blob.type }))
      if (!image) throw new Error('هناك صورة لا يمكن التعرف عليها في الصورة المرجعية')
      inputImages.push(image)
      inputImageUrls.push(null)
      continue
    }
    const dataUrl = await ensureImageCached(item)
    if (!dataUrl) throw new Error(`لا يمكن العثور على الصورة الموجودة في الصورة المرجعية ID: ${item}`)
    const image = await toReferenceImage(item, dataUrl)
    inputImages.push(image)
    inputImageUrls.push(state.imageSourceUrls[image.id] ?? null)
  }

  const urlError = spec.output.request?.inputUrlError(inputImageUrls)
  if (urlError) throw new Error(urlError)
  if (Object.keys(patch).length) useStore.getState().setParams(patch)
  const taskIds = await submitTask({ input: { prompts, inputImages, inputImageUrls, settings, prepared: spec } })
  if (!taskIds.length) throw new Error('لم يقم التطبيق بإنشاء مهمة. يرجى الرجوع إلى المطالبات في التطبيق لمعرفة السبب.')
  // 命令行中途被中断时，凭这些 ID 用 history 查结果
  await invoke('cli_progress', { id: requestId, text: `المهمة المقدمة: ${taskIds.join('、')}` })
  await Promise.all(taskIds.map((id) => waitForTaskSettled(id)))
  const tasks = taskIds.map((id) => useStore.getState().tasks.find((task) => task.id === id))

  const files: Array<{ path: string, name: string }> = []
  const lines: string[] = []
  const results = []
  for (const [idx, task] of tasks.entries()) {
    const label = tasks.length > 1 ? `[${idx + 1}] ` : ''
    if (!task) {
      lines.push(`تم حذف مهمة ${label} ${taskIds[idx]} قبل اكتمالها`)
      results.push({ task_id: taskIds[idx], status: 'deleted' })
      continue
    }
    if (task.status === 'error' || !getGeneratedImageCount(task)) {
      const error = task.error || 'لم يتم إرجاع أي صور'
      lines.push(`مهمة ${label} فشلت ${task.id}: ${error}`)
      results.push({ task_id: task.id, status: 'error', error })
      continue
    }
    const taskFiles = await imageFiles(task.outputImages, `task-${task.id}`)
    files.push(...taskFiles)
    const failed = task.outputErrors?.length ? '(فشل جزئي)' : ''
    lines.push(`مهمة ${label}، ${task.id} أكملت ${failed}، الصورة:`, ...taskFiles.map((file) => `  ${file.path}`), ...(task.remoteOutputs ?? []).map((output) => `  لم يتم التنزيل: ${output.url}`))
    results.push({ task_id: task.id, status: 'done', image_ids: task.outputImages, files: taskFiles.map((file) => file.path), failed_images: task.outputErrors?.length ?? 0, outputs: await describeTaskOutputs(task) })
  }
  if (taskIds.length < prompts.length) lines.push(`توقف إرسال الدفعة، وبدأ فقط ${taskIds.length} / ${prompts.length}`)
  if (!files.length && !tasks.some((task) => task?.status === 'done' && task.remoteOutputs?.length)) throw new Error(lines.join('\n'))
  return { text: lines.join('\n'), data: { tasks: results, submitted: taskIds.length, requested: prompts.length, files: files.map((file) => file.path) }, files }
}

async function listHistory(args: Record<string, unknown>) {
  const limit = Math.min(50, Math.max(1, Math.floor(Number(args.limit) || 10)))
  const offset = Math.max(0, Math.floor(Number(args.offset) || 0))
  const ids = Array.isArray(args.task_ids) ? args.task_ids.map(String) : null
  const all = useStore.getState().tasks
  const tasks = ids ? all.filter((task) => ids.includes(task.id)) : all.slice(offset, offset + limit)
  const missing = ids?.filter((id) => !all.some((task) => task.id === id)) ?? []
  return json({
    total: all.length,
    ...(missing.length ? { missing } : {}),
    tasks: await Promise.all(tasks.map(async (task) => ({
      task_id: task.id,
      status: getTaskLifecycle(task),
      prompt: task.prompt,
      params: task.params,
      profile: task.apiProfileName,
      model: task.apiModel,
      created_at: new Date(task.createdAt).toISOString(),
      reference_image_ids: task.inputImageIds,
      image_ids: task.outputImages,
      outputs: await describeTaskOutputs(task),
      files: (await imageFiles(task.outputImages, `task-${task.id}`)).map((file) => file.path),
      error: task.error,
    }))),
  })
}

async function getImage(args: Record<string, unknown>): Promise<CliReply> {
  const imageId = typeof args.image_id === 'string' ? args.image_id.trim() : ''
  const taskId = typeof args.task_id === 'string' ? args.task_id.trim() : ''
  const tasks = useStore.getState().tasks
  const task = imageId ? tasks.find((item) => item.outputImages.includes(imageId)) : tasks.find((item) => item.id === taskId)
  const ids = imageId ? [imageId] : task?.outputImages ?? []
  const files = await imageFiles(ids, task ? `task-${task.id}` : `image-${imageId.slice(0, 12)}`)
  if (!files.length) throw new Error(imageId || !taskId ? 'لا يمكن العثور على هذه الصورة' : 'لا يمكن العثور على هذه المهمة أو أنها لا تحتوي على صورة')
  return { text: files.map((file) => file.path).join('\n'), data: { image_ids: ids, files: files.map((file) => file.path) }, files }
}

async function deleteTaskResult(args: Record<string, unknown>) {
  const task = useStore.getState().tasks.find((item) => item.id === args.task_id)
  if (!task) throw new Error('لا يمكن العثور على هذه المهمة')
  if (task.status !== 'done') throw new Error('يمكن حذف نتائج المهام المكتملة فقط')
  if (typeof args.index !== 'number' || !Number.isSafeInteger(args.index) || args.index < 1) throw new Error('يجب أن يكون الرقم التسلسلي الناتج عددًا صحيحًا يبدأ من 1')
  const outputs = getTaskOutputSlots(task)
  const output = outputs.find((slot) => slot.requestIndex + 1 === args.index)
  if (!output) throw new Error('لا يمكن العثور على هذه النتيجة، يرجى استخدام history للتحقق من الرقم التسلسلي الحالي')
  if (outputs.length <= 1) throw new Error('لا يمكن حذف النتيجة الأخيرة بشكل فردي، يرجى حذف المهمة بأكملها في التطبيق')
  if (!await removeTaskOutput(task.id, output)) throw new Error('فشل الحذف، يرجى استخدام history للتحقق من النتائج الحالية والمحاولة مرة أخرى.')
  return { text: 'تم حذف النتيجة', data: { task_id: task.id, deleted_index: args.index }, files: [] }
}

function describeParameters(args: Record<string, unknown>) {
  const settings = getSettings()
  if (args.all && (args.profile_id !== undefined || args.model !== undefined)) throw new Error('لا يمكن استخدام --all في نفس الوقت مع --profile و--model')
  const selected = settings.profiles.find((profile) => profile.id === (args.profile_id ?? settings.activeProfileId))
  if (!args.all && !selected) throw new Error(`لم يتم العثور على تكوين API: ${args.profile_id}`)
  const draft = useStore.getState().params
  const count = args.input_image_count ?? (args.has_input_images ? 1 : 0)
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) throw new Error('يجب أن يكون عدد الصور المرجعية عددًا صحيحًا غير سالب')
  if (args.has_input_images && args.input_image_count !== undefined) throw new Error('لا يمكن استخدام --with-images في نفس الوقت مع --input-count')
  const context = { inputImageCount: count }
  const patch = parseCliParameterPatch(args)
  const profiles = args.all ? settings.profiles : [selected!]
  return {
    active_profile_id: settings.activeProfileId,
    context: { has_input_images: count > 0, ...(args.input_image_count !== undefined ? { input_image_count: count } : {}), output_format: draft.output_format, ...patch },
    profiles: profiles.map((profile) => {
      const provider = getCustomProviderDefinition(settings, profile.provider)
      const models = args.all ? splitModelList(profile.model) : [args.model ?? resolveApiProfileModel(profile, undefined, provider).model]
      if (models.some((model) => typeof model !== 'string' || !splitModelList(profile.model).includes(model))) throw new Error(`النموذج ليس في التكوين ${profile.name}`)
      return {
        id: profile.id, name: profile.name, provider: profile.provider,
        models: (models as string[]).map((model) => {
          const resolved = resolveApiProfileModel(profile, model, provider)
          const result = resolveCliParams(args, settings, resolved, draft, context, patch)
          const unavailableReason = result.error
          const spec = result.spec
          const keys = Object.keys(spec.controls) as Array<keyof TaskParams>
          const maskReason = spec.output.maskDisabledReason
          const urlPositions = [...spec.output.urlSlots ?? []].filter((idx) => idx < spec.output.inputImageLimit).map((idx) => idx + 1)
          return {
            model, size_mode: spec.sizePolicy.mode,
            ...(unavailableReason ? { unavailable_reason: unavailableReason } : {}),
            parameters: Object.fromEntries(keys.map((key) => {
              const control = spec.controls[key]
              const value = result.explicitError && args[key] !== undefined ? result.patch[key] : spec.params[key]
              return [key, {
                type: control.type, value: value ?? (control.type === 'boolean' ? false : key === 'thinking_level' ? 'auto' : null), visible: control.visible, enabled: !control.disabledReason,
                ...(control.disabledReason ? { disabled_reason: control.disabledReason } : {}),
                ...(control.options ? { options: control.options.map((option) => ({ value: control.type === 'boolean' ? option.value === 'true' : option.value, label: option.label, enabled: !control.disabledReason && !option.disabledReason, ...(option.disabledReason ? { disabled_reason: option.disabledReason } : {}) })) } : {}),
                ...(control.min !== undefined ? { min: control.min, max: control.max } : {}),
                ...(control.allowedValues ? { allowed_values: control.allowedValues } : {}),
                ...(control.nullable !== undefined ? { nullable: control.nullable } : {}),
                ...(control.hint ? { hint: control.hint } : {}),
              }]
            })),
            reference_images: { max: spec.output.inputImageLimit, ...(urlPositions.length ? { url_required_positions: urlPositions } : {}) },
            mask: { enabled: !maskReason, ...(maskReason ? { disabled_reason: maskReason } : {}) },
          }
        }),
      }
    }),
  }
}

async function describeSettings() {
  const settings = getSettings()
  return {
    settings: Object.fromEntries(SETTING_KEYS.map((key) => [key, settings[key] ?? null])),
    params: useStore.getState().params,
    active_profile_id: settings.activeProfileId,
    profiles: settings.profiles.map((profile) => describeProfile(settings, profile)),
    custom_providers: settings.customProviders,
    proxy: await getProxySetting(),
    preset_config_only: isPresetConfigOnlyEnabled(),
  }
}

async function updateSettings(args: Record<string, unknown>) {
  const settings = getSettings()
  const patch = isRecord(args.settings) ? args.settings : {}
  const unknown = Object.keys(patch).filter((key) => !(SETTING_KEYS as string[]).includes(key))
  if (unknown.length) throw new Error(`لا توجد عناصر الإعداد هذه، أو لا يمكن تعديلها هنا: ${unknown.join('、')}`)
  const activeId = typeof args.active_profile_id === 'string' ? args.active_profile_id : undefined
  if (activeId !== undefined) {
    if (!settings.profiles.some((profile) => profile.id === activeId)) throw new Error(`لم يتم العثور على تكوين API: ${activeId}`)
    if (isPresetConfigOnlyEnabled() && !getPresetProfileIds().has(activeId)) throw new Error('يُسمح للتطبيقات فقط باستخدام تكوينات API المعدة مسبقًا')
  }
  const nextSettings = normalizeSettings({ ...settings, ...patch, activeProfileId: activeId ?? settings.activeProfileId })
  const state = useStore.getState()
  const profile = getInputImageProfile({
    settings: nextSettings, appMode: state.appMode, reusedTaskApiModel: state.reusedTaskApiModel,
    reusedTaskApiProfileId: activeId === undefined ? state.reusedTaskApiProfileId : null,
  })
  const params = isRecord(args.params)
    ? resolveCliParams(args.params, nextSettings, profile, state.params, { inputImageCount: state.inputImages.length, hasMask: Boolean(state.maskDraft), agent: state.appMode === 'agent' })
    : undefined
  if (params?.explicitError) throw new Error(params.explicitError)
  // 与设置页相同：开启任务完成通知前先取得通知权限
  if (patch.taskCompletionNotification === true && !settings.taskCompletionNotification) {
    const result = await requestBrowserNotificationPermission()
    if (!result.ok) throw new Error('لا يسمح النظام بالإشعارات ولا يمكنه تمكين إشعارات إكمال المهمة.')
  }
  if (isRecord(args.proxy)) {
    const proxy = { ...await getProxySetting(), ...args.proxy }
    if (proxy.mode !== 'system' && proxy.mode !== 'none' && proxy.mode !== 'custom') throw new Error('proxy.mode يمكن أن يكون system، none، custom فقط')
    if (typeof proxy.url !== 'string') throw new Error('يجب أن يكون proxy.url سلسلة')
    await setProxySetting({ mode: proxy.mode, url: proxy.url })
  }

  if (Object.keys(patch).length || activeId !== undefined) {
    if (activeId !== undefined) useStore.getState().setReusedTaskApiProfile(null)
    commit({ ...settings, ...patch, ...(activeId !== undefined ? { activeProfileId: activeId } : {}) } as AppSettings)
  }
  if (params && Object.keys(params.patch).length) useStore.getState().setParams(params.patch)

  const saved = await describeSettings()
  return json({
    settings: Object.fromEntries(Object.keys(patch).map((key) => [key, saved.settings[key as keyof typeof saved.settings]])),
    params: saved.params,
    active_profile_id: saved.active_profile_id,
    proxy: saved.proxy,
  })
}

async function fetchProfileModels(args: Record<string, unknown>) {
  const settings = getSettings()
  const id = args.id ?? settings.activeProfileId
  const profile = settings.profiles.find((item) => item.id === id)
  if (!profile) throw new Error(`لم يتم العثور على تكوين API: ${id}`)
  const append = args.append === true
  if (append && isPresetProfileLocked(profile.id)) throw new Error('تم قفل تكوين API المحدد مسبقًا ولا يمكن إضافة النماذج.')

  const customProvider = getCustomProviderDefinition(settings, profile.provider)
  const mapping = customProvider?.modelList
  let catalog: string[]
  try {
    catalog = await fetchProviderModels(profile, shouldUseApiProxy(profile.apiProxy), AbortSignal.timeout(profile.timeout * 1000), mapping)
  } catch (err) {
    console.warn('فشل الحصول على قائمة النماذج', err)
    throw err
  }
  const { supported, unsupported } = partitionSupportedModels(profile, catalog, { role: getProfileModelListCheckRole(profile), customProvider })
  let models = supported
  if (append) {
    if (useSettingsDataTransfer.getState().mode) {
      throw new Error('يقوم التطبيق بمزامنة البيانات أو استيرادها وتصديرها، يرجى المحاولة مرة أخرى لاحقًا.')
    }
    const latest = getSettings()
    const currentCustomProvider = getCustomProviderDefinition(latest, profile.provider)
    const currentMapping = currentCustomProvider?.modelList
    const current = latest.profiles.find((item) => item.id === id)
    if (!current || !isSameModelListConnection({ ...profile, modelList: mapping }, { ...current, modelList: currentMapping })) {
      throw new Error('تم تغيير تكوين API، برجاء الحصول على قائمة الطرازات مرة أخرى')
    }
    const selected = args.models ?? supported
    const available = new Set(catalog)
    if (!Array.isArray(selected) || selected.some((model) => typeof model !== 'string' || !available.has(model))) {
      throw new Error('النموذج المحدد غير موجود في القائمة التي أعادها المورد')
    }
    const currentRole = getProfileModelListCheckRole(current)
    const checked = partitionSupportedModels(current, selected as string[], { role: currentRole, customProvider: currentCustomProvider })
    if (checked.unsupported.length) {
      const detail = checked.unsupported.map((item) => `${item.model}（${item.reason}）`).join('、')
      throw new Error(`النموذج المحدد غير مدعوم: ${detail}`)
    }
    const existingSupported = partitionSupportedModels(current, splitModelList(current.model), { role: currentRole, customProvider: currentCustomProvider }).supported
    models = splitModelList([...existingSupported, ...checked.supported].join(','))
    if (!checked.supported.length || !models.length) {
      throw new Error('لا توجد نماذج معتمدة لإلحاقها')
    }
    saveApiProfile({ id, profile: { model: models.join(', ') } })
  }
  const lines = [
    ...models,
    ...(unsupported.length
      ? [
          ...(models.length ? [''] : []),
          'تمت تصفية النماذج غير المدعومة التالية:',
          ...unsupported.map((item) => `${item.model}（${item.reason}）`),
        ]
      : []),
  ]
  return { text: lines.join('\n'), data: { profile_id: id, models, unsupported_models: unsupported } }
}

function saveApiProfile(args: Record<string, unknown>) {
  if (!isRecord(args.profile)) throw new Error('يجب أن يكون profile كائنًا')
  const fields = args.profile
  const unknown = Object.keys(fields).filter((key) => !WRITABLE_PROFILE_FIELDS.has(key))
  if (unknown.length) throw new Error(`لا يحتوي تكوين API على هذه الحقول، أو لا يمكن تعديله: ${unknown.join('、')}`)
  const settings = getSettings()
  const id = typeof args.id === 'string' ? args.id : ''
  const existing = settings.profiles.find((profile) => profile.id === id)
  if (id && !existing) throw new Error(`لم يتم العثور على تكوين API: ${id}`)
  if (!existing && isPresetConfigOnlyEnabled()) throw new Error('يُسمح للتطبيقات فقط باستخدام تكوينات API المعدة مسبقًا ولا يمكنها إنشاء تكوينات جديدة.')
  // 锁定的预置配置在设置页也只能填写 API Key 和切换模型
  if (existing && isPresetProfileLocked(existing.id) && Object.keys(fields).some((key) => key !== 'apiKey' && key !== 'selectedModel')) {
    throw new Error('تم قفل تكوين API المحدد مسبقًا ولا يمكن تعديله إلا لـ apiKey وselectedModel')
  }

  const base = existing ?? createDefaultOpenAIProfile({ id: newId('openai'), name: 'التكوين الجديد' })
  const provider = typeof fields.provider === 'string' ? fields.provider : base.provider
  const customProvider = getCustomProviderDefinition(settings, provider)
  if (!builtinAdapters.has(provider) && !customProvider) throw new Error(`لا يوجد مزود الخدمة هذا: ${provider}`)
  const switched = provider === base.provider ? base : switchApiProfileProvider(base, provider, customProvider ?? undefined)
  const profile = { ...switched, ...fields, provider } as ApiProfile
  const changedTarget = fields.provider !== undefined || fields.apiMode !== undefined
  if ((fields.model !== undefined || changedTarget) && typeof profile.model !== 'string') {
    throw new Error('يجب أن يكون model سلسلة')
  }
  const checkedFields = new Set<UnsupportedProfileModelWarning['field']>([
    ...(fields.model !== undefined || changedTarget ? ['model' as const] : []),
    ...(fields.imageGenerationModel !== undefined || (changedTarget && profile.apiMode === 'responses') ? ['imageGenerationModel' as const] : []),
    ...(fields.svgModel !== undefined || changedTarget ? ['svgModel' as const] : []),
  ])
  if (checkedFields.size) {
    const profileToCheck: ApiProfile = {
      ...profile,
      model: typeof profile.model === 'string' ? profile.model : '',
      imageGenerationModel: typeof profile.imageGenerationModel === 'string' ? profile.imageGenerationModel : '',
      svgModel: typeof profile.svgModel === 'string' ? profile.svgModel : undefined,
    }
    const warnings = getProfileUnsupportedModelWarnings(profileToCheck, customProvider, {
      checkImageGenerationModel: fields.imageGenerationModel !== undefined || profile.apiMode === 'responses',
    }).filter((item) => checkedFields.has(item.field))
    if (warnings.length) {
      const firstField = warnings[0].field
      const detail = warnings
        .filter((item) => item.field === firstField)
        .map((item) => `${item.model}（${item.reason}）`)
        .join('、')
      throw new Error(firstField === 'model' ? `يحتوي model على نماذج غير مدعومة: ${detail}` : `${firstField} غير مدعوم: ${detail}`)
    }
  }
  if (fields.selectedModel !== undefined) {
    const selected = String(fields.selectedModel)
    const models = splitModelList(profile.model)
    if (!models.includes(selected)) {
      throw new Error(`يجب أن يكون selectedModel أحد النماذج في هذا التكوين: ${models.join('、')}`)
    }
    const selectedReason = getUnsupportedModelReason(profile, selected, { role: getProfileModelListCheckRole(profile), customProvider })
    if (selectedReason) throw new Error(`selectedModel غير مدعوم: ${selected} (${selectedReason})`)
  }

  const activate = args.activate === true || (!existing && args.activate !== false)
  if (activate) useStore.getState().setReusedTaskApiProfile(null)
  const saved = commit({
    ...settings,
    profiles: existing ? settings.profiles.map((item) => item.id === profile.id ? profile : item) : [...settings.profiles, profile],
    activeProfileId: activate ? profile.id : settings.activeProfileId,
  })
  const result = saved.profiles.find((item) => item.id === profile.id)
  if (!result) throw new Error('لم يحفظ التطبيق تكوين API هذا')
  return json(describeProfile(saved, result))
}

function deleteApiProfile(args: Record<string, unknown>) {
  const id = String(args.id ?? '')
  const state = useStore.getState()
  const block = applyApiProfileDeletion(getSettings(), id, {
    reusedTaskApiProfileId: state.reusedTaskApiProfileId,
    clearReusedTaskApiProfile: () => state.setReusedTaskApiProfile(null),
    dismissPresetProfile: state.dismissPresetProfile,
    commit,
  })
  if (block) throw new Error(block)
  const saved = getSettings()
  return text(`تمت إزالة تكوين API، الممكّن حاليًا: ${getActiveApiProfile(saved).name} (${saved.activeProfileId})`)
}

function saveCustomProvider(args: Record<string, unknown>) {
  if (!isRecord(args.provider)) throw new Error('يجب أن يكون provider كائنًا')
  const settings = getSettings()
  const id = typeof args.id === 'string' ? args.id : null
  if (id && !settings.customProviders.some((item) => item.id === id)) throw new Error(`لم يتم العثور على مزود الخدمة المخصصة: ${id}`)
  if (isPresetConfigOnlyEnabled() || (id && isPresetProviderLocked(id))) throw new Error('لا يمكن تعديل موفر الخدمة المعين مسبقًا')
  const provider = buildCustomProvider(args.provider, settings.customProviders, id)
  if (!id) useStore.getState().restorePresetProvider(provider.id)
  commit({
    ...settings,
    customProviders: id
      ? settings.customProviders.map((item) => item.id === id ? provider : item)
      : [...settings.customProviders, provider],
  })
  return text(`تم حفظ مزود الخدمة المخصص "${provider.name}"، id: ${provider.id}`)
}

function deleteCustomProvider(args: Record<string, unknown>) {
  const id = String(args.id ?? '')
  const block = applyCustomProviderDeletion(getSettings(), id, {
    dismissPresetProvider: useStore.getState().dismissPresetProvider,
    commit,
  })
  if (block) throw new Error(block)
  return text('تمت إزالة موفر الخدمة المخصص وتم تحويل تكوين API الذي يستخدمه مرة أخرى إلى الواجهة المتوافقة مع OpenAI')
}

const CLI_WRITE_TOOLS = new Set([
  'generate_image',
  'delete_task_result',
  'update_settings',
  'save_api_profile',
  'delete_api_profile',
  'save_custom_provider',
  'delete_custom_provider',
])

async function runTool(request: CliRequest): Promise<CliReply> {
  const args = isRecord(request.arguments) ? request.arguments : {}
  const isWriteTool = CLI_WRITE_TOOLS.has(request.tool)
    || (request.tool === 'fetch_profile_models' && Boolean(args.append))
  if (isWriteTool && useSettingsDataTransfer.getState().mode) {
    throw new Error('يقوم التطبيق بمزامنة البيانات أو استيرادها وتصديرها، يرجى المحاولة مرة أخرى لاحقًا.')
  }
  switch (request.tool) {
    case 'generate_image':
      return generateImage(request.id, args)
    case 'list_history':
      return listHistory(args)
    case 'get_image':
      return getImage(args)
    case 'delete_task_result':
      return deleteTaskResult(args)
    case 'get_settings':
      return json(await describeSettings())
    case 'get_parameters':
      return json(describeParameters(args))
    case 'update_settings':
      return updateSettings(args)
    case 'fetch_profile_models':
      return fetchProfileModels(args)
    case 'save_api_profile':
      return saveApiProfile(args)
    case 'delete_api_profile':
      return deleteApiProfile(args)
    case 'save_custom_provider':
      return saveCustomProvider(args)
    case 'delete_custom_provider':
      return deleteCustomProvider(args)
    default:
      throw new Error(`أمر غير معروف: ${request.tool}`)
  }
}

/** 接收 Rust 侧转来的命令行命令，执行后回传结果；返回注销监听的函数 */
export function installCliBridge() {
  const unlisten = listen<CliRequest>('cli-request', ({ payload }) => {
    runTool(payload).then(
      (result) => invoke('cli_respond', { id: payload.id, result }),
      (err) => invoke('cli_respond', { id: payload.id, error: err instanceof Error ? err.message : String(err) }),
    ).catch((err) => console.error('فشل في إرجاع نتائج سطر الأوامر:', err))
  })
  unlisten
    .then(() => invoke('cli_ready', { ready: true }))
    .catch((err) => console.error('فشل في تسجيل مستمع طلب سطر الأوامر:', err))
  return () => {
    void unlisten.then((stop) => stop())
  }
}
