import {
  DEFAULT_PARAMS, MAX_INPUT_IMAGES, type ApiProfile, type AppMode, type AppSettings, type CustomProviderDefinition,
  type ImageCapabilityParameter, type ImageCapabilityRule, type ImageChoiceParameter, type ImageParameterControl,
  type ImageParameterLimit, type TaskParams,
} from '../../types'
import { getActiveApiProfile, getAgentImageApiProfile } from '../../store/settingsSchema'
import { getCustomProviderDefinition, resolveApiProfileModel } from '../../providers/profileConfig'
import { isPresetProfileLocked } from '../../lib/presetConfig'
import { calculateImageSize, normalizeImageSize, parseImageDimensions, SIZE_PATTERN, SIZE_RATIOS, SIZE_TIERS } from '../../lib/size'
import { customProviderSupportsNativeTransparentBackground, getCustomRequestCapabilities, type CustomRequestCapabilities } from './customCapabilities'
import { evaluateImageCapabilities, type CapabilityEvaluation, type ImageModelRule } from './capabilityRules'
import {
  DEFAULT_FAL_IMAGE_SIZE, getImageModelFamily, getImageModelFields, getSeedreamSize,
  resolveModelSpec, resolveSizePolicy, supportsResponsesApi, usesResponsesApi, type ImageModelFamily,
} from './modelCatalog'
import { getImageProfileUnsupportedReason } from '../../lib/modelSupportHelpers'
import {
  formatParameterOptionLabel, getImageSearchPreferences, GIF_FRAME_COUNT_RANGE, GIF_FRAME_DURATION_RANGE, IMAGE_BACKGROUNDS,
  IMAGE_PARAMETER_VALUES, IMAGE_SAFETY_TOLERANCES, IMAGE_THINKING_LEVELS, isVectorOrAnimatedFormat, OUTPUT_COMPRESSION_RANGE,
  OUTPUT_IMAGE_COUNT_RANGE, supportsOutputCompression,
} from './parameterSchema'

export function getInputImageLimitError(count: number, limit: number) {
  if (count > 0 && limit === 0) return 'لا يدعم تنسيق الإخراج هذا للنموذج الحالي الصور المرجعية. الرجاء إزالة الصور المرجعية أو تبديل التنسيقات.'
  return count > limit ? `يدعم النموذج الحالي حتى ${limit} من الصور المرجعية. أزل الصور الزائدة أو اختر نموذجًا آخر` : null
}

export function getInputImageProfile(state: {
  settings: AppSettings
  appMode: AppMode
  reusedTaskApiProfileId: string | null
  reusedTaskApiModel: string | null
}) {
  if (state.appMode === 'agent') return getAgentImageApiProfile(state.settings) ?? getActiveApiProfile(state.settings)
  const reused = state.settings.reuseTaskApiProfileTemporarily && state.reusedTaskApiProfileId
    ? state.settings.profiles.find((profile) => profile.id === state.reusedTaskApiProfileId)
    : undefined
  return reused
    ? resolveApiProfileModel(reused, state.reusedTaskApiModel ?? undefined, getCustomProviderDefinition(state.settings, reused.provider))
    : getActiveApiProfile(state.settings)
}

export interface ImageParameterContext {
  hasInputImages?: boolean
  inputImageCount?: number
  inputImageUrls?: (string | null)[]
  hasMask?: boolean
  agent?: boolean
  transparent?: boolean
  formatPolicy?: 'draft' | 'requested' | 'retry'
  explicitParams?: Partial<TaskParams>
  nativeTransparentBackground?: boolean
}

type ExecutionOptions = {
  request: CustomRequestCapabilities | undefined
  maxOutputImages?: number
  requestData: Record<string, unknown>
  rules: ImageModelRule[]
}

export function canSplitImageRequest(profile: ApiProfile, format: TaskParams['output_format'], output: ExecutionOptions) {
  const family = getImageModelFamily(profile)
  // 自定义渠道以请求模板和异步协议为准。
  const split = output.request
    ? output.maxOutputImages === undefined && !output.request.submit.taskIdPath && (profile.codexCli || format === 'svg')
    : profile.provider !== 'fal' && (
      profile.provider === 'google' || profile.provider === 'bytedance'
      || (profile.provider === 'new-api' && (family === 'gemini' || family === 'seedream'))
      || (!family && (profile.apiMode === 'responses' || profile.codexCli || format === 'svg'
        || (profile.streamImages === true && format !== 'gif')))
    )
  return split && !evaluateImageCapabilities(output.rules, { ...output.requestData, n: 1 }).validate()
}

export function getImageSizeMode(family: ImageModelFamily, request?: CustomRequestCapabilities) {
  if (request?.imageSize) return request.imageSize.mode
  const mode = getImageModelFields(family).sizeMode
  if (mode === 'seedream' && request && !request.pixelSize) return request.aspectRatio || request.resolution ? 'aspect-ratio' : 'pixels'
  return mode
}

function getImageModelRules(profile: ApiProfile, request: CustomRequestCapabilities | undefined, edit: boolean, agent: boolean | undefined, transparent: boolean | undefined) {
  const spec = resolveModelSpec(profile, { maps: request?.maps, customImageSize: request?.imageSize })
  const { family, fields, sizeOptions: modelOptions } = spec
  const sizeMode = getImageSizeMode(family, request)
  const ratios = sizeMode !== 'pixels' && (!request || request.aspectRatio) ? modelOptions.ratios : []
  const resolutions = sizeMode !== 'pixels' && (!request || request.resolution) ? modelOptions.resolutions : []
  const canSetPixels = !request || (profile.codexCli ? request.maps('$prompt') : request.pixelSize)
  const sizePolicy = resolveSizePolicy(profile, sizeMode, {
    ...modelOptions, ratios, resolutions, hasCustomImageSize: Boolean(request?.imageSize),
    codexCliSize: profile.codexCli && (supportsResponsesApi(profile.provider) || Boolean(request)),
  })
  const isFal = profile.provider === 'fal'
  const hasExplicitSvg = Boolean(fields.formats?.includes('svg'))
  const codexCli = profile.codexCli && !isFal && !family
  const isResponses = usesResponsesApi(profile)
  const providerFormat = spec.fixedProviderOutputFormat
  const fixedOutputFormat: TaskParams['output_format'] | undefined = providerFormat && !transparent ? providerFormat : codexCli || !fields.output_format ? 'png' : undefined
  const outputFormat = codexCli ? 'تم تثبيت تنسيق إخراج Codex CLI على PNG' : providerFormat ? 'يتم تحديد تنسيق الإخراج بواسطة الواجهة'
    : fixedOutputFormat ? 'تم تثبيت تنسيق الإخراج للنموذج الحالي على PNG'
    : request && !request.maps('$params.output_format') ? 'لم يتم تعيين معلمة تنسيق الإخراج للواجهة الحالية' : undefined
  // Agent 的图片会进入对话上下文继续编辑，只用位图格式
  const bitmapReason = codexCli ? outputFormat : agent ? 'يمكن لوضع المساعد إخراج تنسيق الصورة النقطية فقط'
    : spec.supportsGptImage26Plus || hasExplicitSvg ? undefined
    : isResponses ? 'نموذج الصورة الحالي لا يدعم هذا التنسيق' : 'النموذج الحالي لا يدعم هذا التنسيق'
  const gif = bitmapReason ?? (fields.gif ? undefined : 'النموذج الحالي لا يدعم إخراج GIF')
  const svg = bitmapReason ?? (isFal && edit && !hasExplicitSvg ? 'تحرير الصورة المرجعية لـ fal.ai لا يدعم SVG' : undefined)
  const falAutoSize = isFal && !family && !edit
  const quality = request && !request.quality ? 'الواجهة الحالية لا تحدد معلمات الجودة' : !fields.quality ? 'النموذج الحالي لا يستخدم معايير الجودة'
    : !spec.supportsQuality ? 'النموذج الحالي لا يدعم معايير الجودة' : codexCli ? 'Codex CLI لا يدعم معلمات الجودة' : undefined
  const moderation = !fields.moderation ? 'النموذج الحالي لا يستخدم معلمات التدقيق' : isFal ? 'fal.ai لا يدعم معلمات التدقيق' : codexCli ? 'Codex CLI لا يدعم معلمات التدقيق' : request && !request.maps('$params.moderation') ? 'لا تقوم الواجهة الحالية بتعيين معلمات التدقيق' : undefined
  const safetyTolerance = !fields.safety_tolerance ? 'لا يستخدم النموذج الحالي معلمة تحمل الأمان' : request && !request.maps('$params.safety_tolerance') ? 'لا تقوم الواجهة الحالية بتعيين معلمات التسامح الأمني' : undefined
  const complexity = !fields.complexity ? 'النموذج الحالي لا يستخدم معلمات التعقيد' : codexCli ? 'Codex CLI لا يدعم معلمات التعقيد' : request && !request.maps('$params.complexity') ? 'لا تقوم الواجهة الحالية بتعيين معلمة التعقيد' : spec.supportsGptImage26Plus ? undefined
    : isResponses ? 'نموذج الصورة الحالي لا يدعم معلمة التعقيد' : 'النموذج الحالي لا يدعم معلمات التعقيد'
  const model = request?.model
  const rules: ImageModelRule[] = []
  function limit(key: ImageCapabilityParameter, values: false | ImageParameterLimit, reason: string, when?: ImageCapabilityRule['when']) {
    rules.push({ when, params: { [key]: values }, reason })
  }

  const formats = fields.formats ?? (!fields.output_format && fixedOutputFormat ? [fixedOutputFormat] : IMAGE_PARAMETER_VALUES.output_format)
  if (fixedOutputFormat) limit('output_format', { allowed: [fixedOutputFormat] }, outputFormat!)
  else if (fields.formats) limit('output_format', { allowed: formats }, `الطراز الحالي يدعم إخراج ${formats.map((value) => value.toUpperCase()).join('、')} فقط`)
  if (gif) limit('output_format', { excluded: ['gif'] }, gif)
  if (svg) limit('output_format', { excluded: ['svg'] }, svg)

  if (profile.codexCli && profile.provider !== 'fal') limit('mask', { allowed: [false] }, 'Codex CLI لا يدعم تحرير القناع')
  else if (!fields.mask) limit('mask', { allowed: [false] }, 'النموذج الحالي لا يدعم تحرير القناع')
  else {
    limit('mask', { allowed: [false] }, 'GIF لا يدعم تحرير القناع', { output_format: 'gif' })
    if (hasExplicitSvg) limit('mask', { allowed: [false] }, 'لا يدعم إخراج SVG تحرير القناع', { output_format: 'svg' })
    if (request && !request.mask) limit('mask', { allowed: [false] }, 'لم يُربط القناع بواجهة التحرير لهذا النموذج', { mode: 'edit' })
  }
  const pixelSize = 'يستخدم التكوين الحالي size لتعيين عرض وارتفاع محددين'
  const allowedRatios = sizeMode === 'seedream' ? [...ratios, 'custom'] : ratios
  limit('aspect_ratio', allowedRatios.length ? { allowed: allowedRatios } : false,
    sizeMode === 'pixels' ? pixelSize : ratios.length ? 'النموذج الحالي لا يدعم هذا المقياس' : 'لا تقوم الواجهة الحالية بتعيين معلمة المقياس')
  limit('resolution', resolutions.length ? { allowed: resolutions } : false,
    sizeMode === 'pixels' ? pixelSize : resolutions.length ? 'النموذج الحالي لا يدعم هذا القرار' : 'الواجهة الحالية لا تدعم معلمة الدقة')
  if (!canSetPixels && sizeMode !== 'aspect-ratio') limit('size', false, 'لم يُربط معامل الأبعاد بهذه الواجهة')
  if (request && request.inputLimit < MAX_INPUT_IMAGES) {
    limit('input_image_count', { max: request.inputLimit }, `تدعم الواجهة الحالية ما يصل إلى صور مرجعية ${request.inputLimit}.`, { mode: 'edit' })
  }
  if (falAutoSize) limit('size', { excluded: ['auto'] }, 'لا يدعم وضع الصور من نص للنموذج الحالي الأبعاد التلقائية.')
  if (quality) limit('quality', false, quality)
  if (complexity) limit('complexity', false, complexity)
  if (moderation) limit('moderation', false, moderation)
  limit('safety_tolerance', safetyTolerance ? false : { allowed: IMAGE_SAFETY_TOLERANCES }, safetyTolerance ?? 'النموذج الحالي لا يدعم هذا التسامح الأمني')
  if (!quality) {
    if (fields.qualityOptions) limit('quality', { allowed: fields.qualityOptions }, 'هذه الجودة غير مدعومة في النموذج الحالي')
    if (isFal) rules.push({ params: { quality: { excluded: ['auto'] } }, reason: 'fal.ai لا يدعم معلمات الجودة auto', allowSubmissionFallback: true })
    if (!spec.supportsExtendedQuality && !family) rules.push({
      params: { quality: { allowed: ['auto', 'low', 'medium', 'high'] } }, allowSubmissionFallback: true,
      reason: isFal && spec.supportsGptImage26Plus ? 'fal.ai\'s GPT Image 2.6 يدعم high فقط'
        : isResponses ? 'نموذج الصورة الحالي لا يدعم هذه الجودة' : 'هذه الجودة غير مدعومة في النموذج الحالي',
    })
  }

  const search = spec.searchSupport
  const thinking = spec.thinkingSupport
  if (search.googleSearch) limit('google_search', false, search.googleSearch)
  if (search.imageSearch) limit('image_search', false, search.imageSearch)
  if (hasExplicitSvg) {
    if (fields.google_search) limit('google_search', false, 'لا يدعم إخراج SVG أدوات البحث', { output_format: 'svg' })
    if (fields.image_search) limit('image_search', false, 'لا يدعم إخراج SVG أدوات البحث', { output_format: 'svg' })
    if (fields.background) {
      rules.push({
        when: { output_format: 'svg' },
        params: { background: false, transparent_output: { allowed: [false] } },
        reason: 'لا يدعم إخراج SVG خيار الخلفية',
      })
    }
  }
  limit('thinking_level', thinking.reason ? false : { allowed: ['auto', ...thinking.levels] }, thinking.reason ?? 'النموذج الحالي لا يدعم هذا المستوى من التفكير')
  const watermark = !fields.watermark ? 'النموذج الحالي لا يستخدم معلمات العلامة المائية' : request && !request.watermark ? 'الواجهة الحالية لا تقوم بتعيين معلمات العلامة المائية' : undefined
  if (watermark) limit('watermark', false, watermark)
  if (agent) {
    limit('background', family === 'seedream' ? { allowed: ['auto'] } : false, 'لا يوفر وضع المساعد خيار الخلفية')
    limit('transparent_output', { allowed: [false] }, 'لا يوفر وضع المساعد خيار خلفية شفافة')
  }
  // 原生 Grok 返回 JPEG，开启本地抠图后保存为 PNG。
  if (!providerFormat) rules.push({
    when: { output_format: 'jpeg' },
    params: { background: { excluded: ['transparent'] }, transparent_output: { allowed: [false] } },
    reason: 'JPEG لا يدعم الخلفية الشفافة',
  })
  // fal.ai Nano Banana 3 的原生透明背景只接受 output_format='png'；本地后处理仍支持 WebP。
  if (isFal && fields.background && family === 'gemini') rules.push({
    when: { output_format: 'webp' },
    params: { background: { excluded: ['transparent'] } },
    reason: 'الخلفية الشفافة الأصلية تدعم إخراج PNG فقط',
  })
  for (const [key, label, range] of [
    ['frame_count', 'عدد الإطارات', GIF_FRAME_COUNT_RANGE],
    ['frame_duration_ms', 'مدة كل إطار', GIF_FRAME_DURATION_RANGE],
  ] as const) {
    const reason = request && !request.maps(`$params.${key}`) ? `لم يتم تعيين الواجهة الحالية ${label}` : gif
    limit(key, reason ? false : range, reason ?? `يجب أن يكون ${label} عددًا صحيحًا من ${range.min} – ${range.max}`, { output_format: 'gif' })
    limit(key, false, `يمكن ضبط إخراج GIF فقط على ${label}`, { output_format: IMAGE_PARAMETER_VALUES.output_format.filter((format) => format !== 'gif') })
  }

  const compression = !fields.output_compression ? 'لا يستخدم النموذج الحالي معلمة نسبة الضغط' : profile.provider === 'fal' ? 'fal.ai لا يدعم معلمة معدل الضغط'
    : profile.codexCli ? 'Codex CLI لا يدعم معلمة معدل الضغط' : request && !request.maps('$params.output_compression') ? 'لا تقوم الواجهة الحالية بتعيين معلمة نسبة الضغط' : undefined
  if (compression) limit('output_compression', false, compression)
  else {
    limit('output_compression', false, 'فقط JPEG وWebP يدعمان نسبة الضغط', { output_format: IMAGE_PARAMETER_VALUES.output_format.filter((format) => !supportsOutputCompression(format)) })
    limit('output_compression', OUTPUT_COMPRESSION_RANGE, `يجب أن تكون نسبة الضغط عددًا صحيحًا من ${OUTPUT_COMPRESSION_RANGE.min} – ${OUTPUT_COMPRESSION_RANGE.max}`, { output_format: IMAGE_PARAMETER_VALUES.output_format.filter(supportsOutputCompression) })
  }

  if (profile.provider === 'fal') {
    limit('n', { max: 4 }, 'يمكن للواجهة الحالية إنشاء ما يصل إلى صور 4.')
    limit('n', { max: 1 }, 'يقوم SVG بإنشاء صور 1 على الأكثر', { output_format: 'svg' })
  }
  const max = spec.inputLimit
  // 服务商可为特定条件声明高于模型默认值的上限，编辑模板的容量仍单独生效。
  const inputRules = model?.capabilityRules?.filter(({ params }) => {
    const limit = params.input_image_count
    return limit === false || limit?.max !== undefined || limit?.allowed !== undefined
  })
  rules.push({
    params: { input_image_count: { max } }, reason: `يدعم النموذج الحالي حتى ${max} من الصور المرجعية`,
    unless: inputRules,
  })

  const modelCapability = evaluateImageCapabilities(rules, {})
  for (const disabled of [model?.disabledParameterValues, request?.submit.disabledParameterValues]) {
    if (!disabled) continue
    for (const key of Object.keys(disabled) as Array<keyof typeof disabled>) {
      const values = disabled[key]
      if (values) rules.push({ params: { [key]: { excluded: values } } })
    }
  }
  return {
    spec, modelOptions, sizePolicy, ratios, resolutions, canSetPixels, falAutoSize,
    formats, fixedOutputFormat, outputFormat, rules: rules.concat(model?.capabilityRules ?? []),
    modelCapability,
  }
}

function getChoiceOptions<K extends ImageChoiceParameter>(
  key: K,
  values: readonly TaskParams[K][],
  valueReason: CapabilityEvaluation['valueReason'],
) {
  return values.map((value) => {
    const label = formatParameterOptionLabel(key, value)
    const disabledReason = valueReason(key, value)
    return { value, label, disabledReason }
  })
}

function getImageFormatOptions(formats: readonly TaskParams['output_format'][], formatReason: string | undefined, fixedOutputFormat: TaskParams['output_format'] | undefined, valueReason: CapabilityEvaluation['valueReason']) {
  const options = getChoiceOptions('output_format', formats, valueReason)
  if (!formatReason) return options
  const fixed = fixedOutputFormat ?? options.find((option) => !option.disabledReason)?.value
  return options.map((option) => option.value === fixed || option.disabledReason && !fixedOutputFormat ? option : { ...option, disabledReason: `الواجهة الحالية لا تدعم إخراج ${option.value.toUpperCase()}` })
}

function getImageDetailChoices(qualityOptions: readonly TaskParams['quality'][] | undefined, params: TaskParams, disabledReason: CapabilityEvaluation['disabledReason'], qualityFallback: TaskParams['quality'], valueReason: CapabilityEvaluation['valueReason']) {
  function resolve<K extends 'quality' | 'complexity' | 'moderation'>(
    key: K,
    values: readonly TaskParams[K][],
    fallback: TaskParams[K],
  ) {
    const options = getChoiceOptions(key, values, valueReason)
    if (disabledReason(key)) return { options, value: undefined, error: undefined, requestedError: undefined }
    const selected = options.find((option) => option.value === params[key])
    const allowed = options.filter((option) => !option.disabledReason)
    const value = selected && !selected.disabledReason ? selected.value
      : allowed.find((option) => option.value === fallback)?.value ?? allowed[0]?.value ?? fallback
    const error = !allowed.length ? `لا توجد خيارات ${key} متاحة للواجهة الحالية` : undefined
    const requestedError = valueReason(key, params[key], true) ? selected?.disabledReason ?? `لا تدعم الواجهة الحالية ${key}=${params[key]}` : undefined
    return { options, value, error, requestedError }
  }

  return {
    quality: resolve('quality', qualityOptions ?? IMAGE_PARAMETER_VALUES.quality, qualityOptions ? 'auto' : qualityFallback),
    complexity: resolve('complexity', IMAGE_PARAMETER_VALUES.complexity, 'auto'),
    moderation: resolve('moderation', IMAGE_PARAMETER_VALUES.moderation, 'auto'),
  }
}

function getModeOptions(profile: ApiProfile, provider: CustomProviderDefinition | null, params: TaskParams, edit: boolean, context: ImageParameterContext = {}) {
  const request = getCustomRequestCapabilities(provider, profile, edit, getImageModelFamily(profile))
  const model = getImageModelRules(profile, request, edit, context.agent, !context.agent && params.transparent_output)
  const { spec, rules, sizePolicy, modelOptions, ratios, resolutions } = model
  const { family, fields } = spec
  const searchPreferences = getImageSearchPreferences(params)
  const sizeMode = sizePolicy.mode
  const codexCliSize = sizePolicy.codexCliSize
  const count = edit ? Math.max(1, context.inputImageCount ?? 1) : 0
  const mapped = (key: keyof TaskParams) => !request || request.maps(`$params.${key}`)
  const ratioUsesSize = sizeMode === 'aspect-ratio' && request?.maps('$params.size')
  const ratioOnlyUsesSize = ratioUsesSize && !request?.maps('$params.aspect_ratio')
  // 草稿包含各模型共用的默认值，能力规则只读取本次操作实际使用的参数。
  function evaluate(aspect_ratio: string | undefined, resolution: string | undefined, inputSize = params.size) {
    const input = { ...params, aspect_ratio, resolution, size: inputSize }
    const gif = input.output_format === 'gif'
    const compressed = supportsOutputCompression(input.output_format)
    const background = family === 'seedream' ? context.agent ? 'auto' : input.background ?? 'auto'
      : fields.background && !context.agent ? input.background ?? (input.transparent_output ? 'transparent' : 'auto') : undefined
    const transparent = background === undefined ? input.transparent_output : background === 'transparent'
    const mapsBackground = mapped('background')
    const pixels = normalizeImageSize(input.size) || DEFAULT_PARAMS.size
    function resolveDimensions(disabledReason?: (key: string) => string | undefined) {
      const sizeDisabled = disabledReason?.('size')
      const custom = sizeMode === 'seedream' && aspect_ratio === 'custom' && !sizeDisabled
      const ratio = custom || !disabledReason?.('aspect_ratio') && aspect_ratio !== 'custom' ? aspect_ratio : undefined
      const tier = disabledReason?.('resolution') || custom ? undefined : resolution
      const size = sizeDisabled || sizeMode === 'aspect-ratio' || !model.canSetPixels ? 'auto'
        : sizeMode === 'seedream' ? getSeedreamSize({ ...input, aspect_ratio: ratio, resolution: tier })
        : codexCliSize ? sizePolicy.normalizePixels(pixels)
        : model.falAutoSize && pixels === 'auto' ? DEFAULT_FAL_IMAGE_SIZE : pixels
      const concrete = Boolean(parseImageDimensions(size))
      const pixelsOnly = request && !mapped('size') && request.maps('$size.pixels')
      const invalidSize = sizeMode === 'pixels' && size !== 'auto' && !concrete && (!request || pixelsOnly || codexCliSize || SIZE_PATTERN.test(size))
        ? 'يجب أن يكون size بعرض وارتفاع محددين صالحين (مثل 1536x1024)' : undefined
      const requestSize = sizeDisabled ? undefined : sizeMode === 'aspect-ratio' ? ratioUsesSize ? ratio : undefined
        : !profile.codexCli && (mapped('size') || pixelsOnly && concrete) ? size : undefined
      return {
        size, invalidSize, promptSize: codexCliSize && size !== 'auto' ? size : undefined,
        dimensions: { aspect_ratio: ratio, resolution: tier },
        fields: { size: requestSize, aspect_ratio: ratio, resolution: tier },
      }
    }
    const native = context.nativeTransparentBackground ?? (profile.transparentBackgroundMethod === 'api' || isVectorOrAnimatedFormat(input.output_format))
    const singleImage = Boolean(request && !mapped('n'))
    function requestFacts(values: Partial<TaskParams>, dimensions: ReturnType<typeof resolveDimensions>, disabledReason?: (key: string) => string | undefined) {
      const fieldsForRules = {
        ...dimensions.fields,
        quality: model.modelCapability.disabledReason('quality') ? undefined : values.quality,
        moderation: model.modelCapability.disabledReason('moderation') ? undefined : values.moderation,
        safety_tolerance: fields.safety_tolerance && mapped('safety_tolerance') ? values.safety_tolerance : undefined,
        complexity: model.modelCapability.disabledReason('complexity') || values.complexity === 'auto' ? undefined : values.complexity,
        output_compression: compressed && mapped('output_compression') ? input.output_compression ?? undefined : undefined,
        frame_count: gif && mapped('frame_count') ? input.frame_count : undefined,
        frame_duration_ms: gif && mapped('frame_duration_ms') ? input.frame_duration_ms : undefined,
        background: mapsBackground ? values.background : undefined,
        transparent_output: context.agent ? undefined : Boolean(values.transparent_output),
        watermark: fields.watermark && mapped('watermark') ? input.watermark ?? false : undefined,
        google_search: fields.google_search && mapped('google_search') ? values.google_search : undefined,
        image_search: fields.image_search && mapped('image_search') ? values.image_search : undefined,
        thinking_level: fields.thinking_level && mapped('thinking_level') ? values.thinking_level : undefined,
      }
      return {
        mode: edit ? 'edit' : 'generate', input_image_count: count, mask: Boolean(edit && context.hasMask),
        n: context.agent || singleImage ? 1 : values.n, output_format: input.output_format,
        ...Object.fromEntries(Object.entries(fieldsForRules).filter(([key, value]) => value !== undefined && !disabledReason?.(key))),
      }
    }
    const draft: Record<string, unknown> = requestFacts({
      ...input, ...searchPreferences, background: background === 'transparent' && !native ? 'opaque' : background,
    }, resolveDimensions())
    function evaluatePass(facts: Record<string, unknown>) {
      let capability = evaluateImageCapabilities(rules, facts)
      const canSplit = canSplitImageRequest(profile, input.output_format, { request, rules, requestData: facts, maxOutputImages: capability.maxOutputImages })
      if (singleImage && !canSplit) {
        const single: ImageModelRule = { params: { n: { max: 1 } }, reason: 'لا تقوم الواجهة الحالية بتعيين معلمة كمية الصورة، ويمكن إنشاء صور 1 فقط في المرة الواحدة.' }
        capability = evaluateImageCapabilities([...rules, single], facts)
      }
      const localBackground = !native && fields.background && mapsBackground
        ? (['opaque', 'auto'] as const).find((value) => !capability.valueReason('background', value)) : undefined
      function disabledReason(key: string) {
        const viaSize = key === 'aspect_ratio' && (ratioOnlyUsesSize || sizeMode === 'seedream' && !mapped('aspect_ratio'))
          || key === 'resolution' && sizeMode === 'seedream' && !mapped('resolution') && !request?.maps('$resolution.upper') && !request?.maps('$resolution.lower')
        return capability.disabledReason(key) ?? (viaSize ? capability.disabledReason('size') : undefined)
      }
      function valueReason(key: string, value: unknown, forSubmission = false) {
        const actual = key === 'background' && value === 'transparent' && localBackground ? localBackground : value
        // auto 是省略参数的选项；请求本身按实际提交的备选值校验。
        const omittedAuto = !forSubmission && value === 'auto' && (key === 'complexity' || key === 'thinking_level')
        return capability.valueReason(key, actual, forSubmission) ?? (omittedAuto ? capability.valueReason(key, undefined) : undefined) ?? (key === 'aspect_ratio' && ratioUsesSize && (ratioOnlyUsesSize || !capability.disabledReason('size'))
          ? capability.valueReason('size', value, forSubmission) : undefined)
      }
      const transparentReason = valueReason('transparent_output', true) ?? (!native && !localBackground && fields.background && mapsBackground ? 'لا تحتوي الواجهة الحالية على خيار خلفية متاح لمعالجة الشفافية الأصلية'
        : valueReason('background', 'transparent') ?? (isVectorOrAnimatedFormat(input.output_format) && !mapsBackground
          ? 'لم يتم ربط $params.background بالمزوّد المخصّص. أوقف الخلفية الشفافة أو استخدم PNG أو WebP عند تعذّر توليد SVG أو GIF بخلفية شفافة' : undefined))
      const backgroundOptions = IMAGE_BACKGROUNDS.filter((value) => !(transparentReason && value === 'transparent') && !valueReason('background', value))
      const selectedBackground = capability.disabledReason('background') ? undefined : background && backgroundOptions.includes(background) ? background
        : background === 'transparent' && backgroundOptions.includes('opaque') ? 'opaque' : background ? backgroundOptions[0] : undefined
      const requestBackground = context.nativeTransparentBackground && !transparentReason && fields.background ? 'transparent'
        : selectedBackground === 'transparent' && !native ? localBackground : selectedBackground
      const qualityFallback = model.modelCapability.valueReason('quality', 'auto') || model.modelCapability.valueReason('quality', input.quality) ? 'high' : 'auto'
      const choices = getImageDetailChoices(fields.qualityOptions, input, disabledReason, qualityFallback, valueReason)
      const thinkingReason = capability.disabledReason('thinking_level')
      const levels = thinkingReason ? [] : IMAGE_THINKING_LEVELS.filter((level) => level !== 'auto' && !valueReason('thinking_level', level))
      const thinking = { levels, reason: thinkingReason }
      const thinkingLevel = levels.find((level) => level === input.thinking_level) ?? (valueReason('thinking_level', 'auto') ? levels[0] : undefined)
      const safetyToleranceReason = capability.disabledReason('safety_tolerance')
      const safetyToleranceOptions = safetyToleranceReason ? [] : IMAGE_SAFETY_TOLERANCES.filter((value) => !valueReason('safety_tolerance', value))
      const safetyTolerance = safetyToleranceReason ? undefined
        : safetyToleranceOptions.find((value) => value === input.safety_tolerance)
          ?? safetyToleranceOptions.find((value) => value === '4')
          ?? safetyToleranceOptions[0]
      const count = context.agent ? 1 : Math.min(OUTPUT_IMAGE_COUNT_RANGE.max, capability.maxOutputImages ?? OUTPUT_IMAGE_COUNT_RANGE.max, Math.max(OUTPUT_IMAGE_COUNT_RANGE.min, Math.trunc(input.n) || DEFAULT_PARAMS.n))
      const selectedTransparent = selectedBackground ? selectedBackground === 'transparent' : transparent
      function searchValue(key: 'google_search' | 'image_search') {
        const preferred = draft[key]
        if (typeof preferred !== 'boolean') return undefined
        if (capability.disabledReason(key)) return undefined
        if (capability.valueReason(key, preferred) && !capability.valueReason(key, !preferred)) return !preferred
        return preferred
      }
      const searchValues = { google_search: searchValue('google_search'), image_search: searchValue('image_search') }
      const dimensions = resolveDimensions(disabledReason)
      const next: Record<string, unknown> = requestFacts({
        ...searchValues, n: count, quality: choices.quality.value, moderation: choices.moderation.value,
        safety_tolerance: safetyTolerance, complexity: choices.complexity.value, background: requestBackground,
        transparent_output: selectedTransparent && !transparentReason, thinking_level: thinkingLevel,
      }, dimensions, disabledReason)
      return {
        dimensions, capability, choices, searchValues, disabledReason, valueReason, count, canSplit,
        background: selectedBackground, backgroundOptions, requestBackground, transparent: selectedTransparent,
        transparentReason, thinking, thinkingLevel, safetyTolerance, safetyToleranceReason, safetyToleranceOptions, next,
      }
    }
    let facts = draft
    let final = evaluatePass(facts)
    // 禁用字段和收窄后的数量会影响条件匹配，最多再按规整后的参数重算两轮。
    for (let pass = 0; pass < 2; pass++) {
      const changed = Object.keys(facts).length !== Object.keys(final.next).length
        || Object.keys(final.next).some((key) => facts[key] !== final.next[key])
      if (!changed) break
      facts = final.next
      final = evaluatePass(facts)
    }
    const ratioError = aspect_ratio && !final.disabledReason('aspect_ratio') ? final.valueReason('aspect_ratio', aspect_ratio) : undefined
    const resolutionError = resolution && !final.disabledReason('resolution') ? final.valueReason('resolution', resolution) : undefined
    return {
      ...final.dimensions, ratioError, resolutionError, dimensionError: ratioError ?? resolutionError,
      requestData: facts, capability: final.capability, choices: final.choices, searchValues: final.searchValues,
      disabledReason: final.disabledReason, valueReason: final.valueReason, count: final.count, canSplit: final.canSplit,
      requestedBackground: background, requestedTransparent: transparent,
      background: final.background, backgroundOptions: final.backgroundOptions, requestBackground: final.requestBackground,
      transparent: final.transparent, transparentReason: final.transparentReason,
      thinking: final.thinking, thinkingLevel: final.thinkingLevel,
      safetyTolerance: final.safetyTolerance, safetyToleranceReason: final.safetyToleranceReason, safetyToleranceOptions: final.safetyToleranceOptions,
    }
  }
  const ratio = sizeMode === 'seedream' && params.aspect_ratio === 'custom' ? 'custom'
    : ratios.find((value) => value === params.aspect_ratio) ?? ratios[0]
  const resolution = ratio === 'custom' ? undefined : resolutions.find((value) => value === params.resolution?.toUpperCase())
    ?? (resolutions.length ? sizePolicy.defaultResolution : undefined)
  const requested = evaluate(ratio, resolution)
  let selected = requested
  // 整理草稿时只替换受限的尺寸选项，保留用作条件的比例或档位。
  if (requested.dimensionError && context.formatPolicy !== 'requested') {
    for (const aspect of requested.ratioError ? ratios : [ratio]) {
      const tiers = aspect === 'custom' ? [undefined] : requested.resolutionError ? resolutions : [resolution]
      for (const tier of tiers) {
        const candidate = evaluate(aspect, tier)
        if (!candidate.dimensionError) {
          selected = candidate
          break
        }
      }
      if (!selected.dimensionError) break
    }
  }
  const formatLockReason = selected.disabledReason('output_format') ?? model.outputFormat
  const correctedExplicitSize = (ratio === params.aspect_ratio && ratio !== selected.dimensions.aspect_ratio)
    || (resolution === params.resolution?.toUpperCase() && resolution !== selected.dimensions.resolution)
  const requestedDimensionError = correctedExplicitSize && !context.agent && context.formatPolicy !== 'retry' ? requested.dimensionError : undefined
  const formats = getImageFormatOptions(model.formats, formatLockReason, model.fixedOutputFormat, selected.valueReason)
  function resolveSizeSelection(next: Partial<TaskParams>, selecting?: 'ratio' | 'tier') {
    const aspect = next.aspect_ratio ?? selected.dimensions.aspect_ratio
    const tier = aspect === 'custom' ? undefined : next.resolution ?? selected.dimensions.resolution
    const candidate = next.size === selected.size && aspect === selected.dimensions.aspect_ratio && tier === selected.dimensions.resolution
      ? selected : evaluate(aspect, tier, next.size)
    const error = (next.size === 'auto' && model.falAutoSize ? candidate.valueReason('size', 'auto') : undefined) ?? candidate.invalidSize ?? candidate.dimensionError ?? candidate.disabledReason('size')
      ?? (next.aspect_ratio && next.aspect_ratio !== 'custom' && (!selecting || next.aspect_ratio !== 'auto') ? candidate.disabledReason('aspect_ratio') : undefined)
      ?? (selecting === 'tier' || next.resolution && selecting !== 'ratio' ? candidate.disabledReason('resolution') : undefined)
      ?? candidate.capability.valueReason('size', candidate.promptSize ?? candidate.requestData.size)
    return { params: { size: candidate.size, ...candidate.dimensions }, error }
  }
  return {
    ...selected, family, modelFields: fields, request, sizePolicy, modelOptions, providerFormat: spec.fixedProviderOutputFormat,
    formatLockReason, requestedDimensionError, formats, resolveSizeSelection,
  }
}

function getFormatError(options: ReturnType<typeof getImageFormatOptions>, format: TaskParams['output_format']) {
  const option = options.find((item) => item.value === format)
  return option ? option.disabledReason : `الواجهة الحالية لا تدعم إخراج ${format.toUpperCase()}`
}

export function getImageOutputOptions(settings: AppSettings, profile: ApiProfile, params: TaskParams, context: ImageParameterContext = {}) {
  if (context.transparent !== undefined) {
    params = {
      ...params, transparent_output: context.transparent,
      background: context.transparent ? 'transparent' : params.background === 'transparent' ? 'opaque' : params.background,
    }
  }
  const provider = getCustomProviderDefinition(settings, profile.provider)
  const editing = getModeOptions(profile, provider, params, true, context)
  const hasInputImages = context.inputImageCount !== undefined ? context.inputImageCount > 0 : Boolean(context.hasInputImages)
  const mode = hasInputImages ? editing : getModeOptions(profile, provider, params, false, context)
  const { family, request } = mode
  // 固定格式的接口由模型决定普通位图格式，显式选项仍按原值校验。
  const formatOptions = mode.formats
  const useFixedFormat = context.formatPolicy !== undefined || mode.capability.disabledReason('output_format')
    || mode.providerFormat && (params.output_format === 'png' || params.output_format === 'jpeg')
  const fixedFormat = useFixedFormat && mode.formatLockReason ? formatOptions.find((option) => !option.disabledReason)?.value : undefined
  const requested = fixedFormat && !context.explicitParams?.output_format && !isVectorOrAnimatedFormat(params.output_format) && !isVectorOrAnimatedFormat(fixedFormat)
    ? fixedFormat : params.output_format
  const requestedFormatError = getFormatError(formatOptions, requested)
  const editFormatError = getFormatError(editing.formats, requested)
  const checkDraft = context.formatPolicy === 'draft' && !context.agent
  const referencesUnsupported = checkDraft && Boolean(editFormatError) && (hasInputImages
    ? !getFormatError(getModeOptions(profile, provider, params, false).formats, requested) : !requestedFormatError)
  const keepDraftFormat = checkDraft && requestedFormatError && (referencesUnsupported || !mode.formatLockReason)
  const format = context.formatPolicy !== 'requested' && !keepDraftFormat && (requestedFormatError || family === 'seedream' && requested === 'jpeg' && mode.requestedTransparent)
    ? formatOptions.find((option) => !option.disabledReason)?.value ?? 'png' : requested
  const allowBitmapFallback = context.formatPolicy === 'retry' && !isVectorOrAnimatedFormat(requested) && !isVectorOrAnimatedFormat(format)
  const formatError = allowBitmapFallback || (context.agent && !context.explicitParams?.output_format) ? getFormatError(formatOptions, format) : requestedFormatError
  const effectiveParams = format === params.output_format ? params : { ...params, output_format: format }
  const current = effectiveParams === params ? mode : getModeOptions(profile, provider, effectiveParams, hasInputImages, context)
  const editMode = hasInputImages ? current : effectiveParams === params ? editing : getModeOptions(profile, provider, effectiveParams, true, context)
  const editSupport = resolveEditSupport(editMode, format)
  const { range, maxOutputImages } = current.capability
  const disabledReason = current.disabledReason
  const {
    choices, valueReason, background: selectedBackground, backgroundOptions, requestBackground, transparentReason,
    thinking, thinkingLevel, safetyTolerance, safetyToleranceReason, safetyToleranceOptions,
  } = current
  const compressionReason = disabledReason('output_compression')
  const limit = Math.min(OUTPUT_IMAGE_COUNT_RANGE.max, maxOutputImages ?? OUTPUT_IMAGE_COUNT_RANGE.max)
  const search = { googleSearch: disabledReason('google_search'), imageSearch: disabledReason('image_search') }
  const watermarkReason = disabledReason('watermark')
  const urlError = context.inputImageUrls && request?.inputUrlError(context.inputImageUrls)
  const explicit = context.explicitParams ?? (context.agent ? {} : undefined)
  const detailError = (['quality', 'complexity', 'moderation'] as const).map((key) =>
    choices[key].error ?? (!explicit || explicit[key] !== undefined ? choices[key].requestedError : undefined),
  ).find(Boolean)
  const parameterError = current.invalidSize ?? (current.promptSize ? current.valueReason('size', current.promptSize) : undefined) ?? detailError ?? current.dimensionError ?? current.requestedDimensionError
    ?? (current.requestedBackground && !context.agent && !disabledReason('background') && !backgroundOptions.length ? 'لا توجد خيارات خلفية متاحة للواجهة الحالية' : undefined)
    ?? (!thinking.reason && !thinking.levels.length && valueReason('thinking_level', 'auto') ? 'لا توجد مستويات تفكير متاحة للواجهة الحالية' : undefined)
    ?? (!safetyToleranceReason && !safetyToleranceOptions.length ? 'لا تتوفر أية خيارات للتسامح الأمني للواجهة الحالية' : undefined)
  return {
    provider, family, fields: current.modelFields, request, canSplit: current.canSplit, concurrent: current.count > 1 && current.canSplit,
    sizeMode: current.sizePolicy.mode, sizePolicy: current.sizePolicy, codexCliSize: current.sizePolicy.codexCliSize, modelOptions: current.modelOptions,
    dimensions: current.dimensions, size: current.size, promptSize: current.promptSize, resolveSizeSelection: current.resolveSizeSelection,
    sizeError: (next: Partial<TaskParams>) => current.resolveSizeSelection(next).error, formatLockReason: current.formatLockReason,
    ...editSupport, choices, parameterError, urlError, format, formatError, formatOptions, referencesUnsupported,
    background: selectedBackground, backgroundOptions, requestBackground, transparent: current.transparent,
    transparentReason, compressionReason, count: current.count, limit,
    valueReason, disabledReason, range, requestData: current.requestData,
    capabilityError: current.capability.validate(), searchValues: current.searchValues, search, thinking, thinkingLevel,
    safetyTolerance, safetyToleranceReason, watermarkReason,
    paramSupport: {
      thinking: thinking.levels.length > 0, complexity: !disabledReason('complexity'),
      disabled: (['size', 'quality', 'moderation', 'safety_tolerance', 'background', 'watermark', 'output_compression', 'frame_count', 'frame_duration_ms'] as const)
        .filter((key) => disabledReason(key) || key === 'size' && current.sizePolicy.mode === 'aspect-ratio'),
    },
  }
}

function resolveEditSupport(editing: ReturnType<typeof getModeOptions>, format: TaskParams['output_format']) {
  const formatError = getFormatError(editing.formats, format)
  const inputImageLimit = formatError ? 0 : editing.capability.maxInputImages
  const maskDisabledReason = editing.capability.valueReason('mask', true) ?? formatError ?? (inputImageLimit === 0 ? 'تنسيق الإخراج الحالي لا يدعم الصور المرجعية' : undefined)
  return { inputImageLimit, maskDisabledReason, urlSlots: editing.request?.urlSlots }
}

export function getImageEditSupport(profile: ApiProfile, params: TaskParams, settings: AppSettings, agent = false, inputImageCount = 1) {
  return getImageOutputOptions(settings, profile, params, { agent, inputImageCount, formatPolicy: 'draft' })
}

/** 按实际提交方式校验用户选择，再生成任务和请求共用的参数。 */
export function prepareImageRequest(settings: AppSettings, profile: ApiProfile, params: TaskParams, count: number, agent = false, nativeTransparentBackground?: boolean, hasMask = false) {
  return resolveImageSpec(settings, profile, params, { inputImageCount: count, hasMask, agent, nativeTransparentBackground })
}

export function prepareAgentImageRequest(settings: AppSettings, profile: ApiProfile, params: TaskParams, count: number, hasMask: boolean, inputImageUrls?: (string | null)[]) {
  return resolveImageSpec(settings, profile, params, { inputImageCount: count, inputImageUrls, hasMask, agent: true })
}

export function normalizeParamsForSettings(params: TaskParams, settings: AppSettings, context: ImageParameterContext = {}) {
  return resolveImageSpec(settings, getActiveApiProfile(settings), params, context).params
}

export function resolveImageSpec(settings: AppSettings, profile: ApiProfile, params: TaskParams, context: ImageParameterContext = {}) {
  const customProvider = getCustomProviderDefinition(settings, profile.provider)
  const resolvedProfile = resolveApiProfileModel(profile, undefined, customProvider)
  const output = getImageOutputOptions(settings, resolvedProfile, params, context)
  const unsupportedReason = getImageProfileUnsupportedReason(resolvedProfile, { customProvider, outputFormat: output.format })
  const normalized: TaskParams = {
    ...params, ...output.dimensions,
    quality: output.choices.quality.value ?? 'auto',
    complexity: output.choices.complexity.value ?? 'auto',
    moderation: output.choices.moderation.value ?? 'auto',
    safety_tolerance: output.safetyTolerance,
    size: output.size,
    ...output.searchValues,
    thinking_level: output.thinkingLevel,
    background: output.background,
    transparent_output: output.transparent && !output.transparentReason,
    output_format: output.format,
    output_compression: output.compressionReason ? null : params.output_compression,
    watermark: output.fields.watermark && !output.watermarkReason ? params.watermark ?? false : undefined,
    n: output.count,
  }
  const maskError = context.hasMask && output.maskDisabledReason
  const error = unsupportedReason
    ?? (maskError ? `${maskError}، يرجى إزالة القناع أو تبديل النموذج/التنسيق` : undefined) ?? output.formatError ?? output.parameterError
    ?? getInputImageLimitError(context.inputImageCount ?? Number(Boolean(context.hasInputImages)), output.inputImageLimit) ?? output.urlError ?? output.capabilityError ?? null
  const preferred = getImageSearchPreferences(params)
  const overrides: Pick<TaskParams, 'google_search' | 'image_search'> = {}
  for (const key of ['google_search', 'image_search'] as const) {
    if (normalized[key] !== undefined && normalized[key] !== preferred[key]) overrides[key] = preferred[key]
  }
  // 混合 Agent 每次调用工具时才确定参考图，当前面板的取值仅用于预览。
  const draftChanges: Partial<TaskParams> = context.agent && settings.agentApiConfigMode === 'hybrid' ? {} : Object.fromEntries(
    (Object.keys(normalized) as Array<keyof TaskParams>).filter((key) => key !== 'google_search' && key !== 'image_search' && params[key] !== normalized[key])
      .map((key) => [key, normalized[key]]),
  )
  // 提交和恢复任务只需要请求参数，打开面板时才逐项校验尺寸候选。
  let controls: Record<keyof TaskParams, ImageParameterControl> | undefined
  return {
    output, sizePolicy: output.sizePolicy, resolveSizeSelection: output.resolveSizeSelection, sizeError: output.sizeError,
    get controls() { return controls ??= buildControls(resolvedProfile, output, context) },
    params: normalized, draftChanges, searchPreferences: Object.keys(overrides).length ? overrides : undefined, error,
  }
}

function buildControls(profile: ApiProfile, output: ReturnType<typeof getImageOutputOptions>, context: ImageParameterContext) {
  const fields = output.fields
  const provider = output.provider
  const request = output.request
  const sizeMode = output.sizeMode
  const modelOptions = output.modelOptions
  const search = output.search
  const thinking = output.thinking
  const transparentReason = output.transparentReason
  const localBackground = profile.transparentBackgroundMethod === 'local' && (output.format === 'png' || output.format === 'webp')
  const localBackgroundHint = !localBackground ? undefined
    : !isPresetProfileLocked(profile.id) && (!provider || customProviderSupportsNativeTransparentBackground(provider, profile.model))
      ? 'يعتمد حاليًا على المعالجة اللاحقة المحلية، ويمكن تغييره في "الإعدادات → تكوين API"'
      : 'يعتمد حاليًا على المعالجة اللاحقة المحلية'
  const showTransparent = !transparentReason
  const parameters: Record<keyof TaskParams, ImageParameterControl> = {
    size: {
      type: 'string', visible: sizeMode !== 'aspect-ratio',
      disabledReason: sizeMode === 'aspect-ratio' ? 'يستخدم التكوين الحالي aspect_ratio وresolution' : output.disabledReason('size'),
      options: sizeMode === 'aspect-ratio' ? [] : [
        { label: 'auto', value: 'auto', disabledReason: sizeMode === 'seedream' ? output.resolveSizeSelection({ size: 'auto', aspect_ratio: 'auto' }, 'ratio').error : output.sizeError({ size: 'auto' }) },
        ...(sizeMode === 'seedream' ? modelOptions.resolutions.map((value) => ({ label: value, value, disabledReason: output.resolveSizeSelection({ size: value, aspect_ratio: 'auto', resolution: value }, 'tier').error }))
          : SIZE_TIERS.filter((tier) => output.sizePolicy.resolutions.includes(tier)).flatMap((tier) => SIZE_RATIOS.flatMap((ratio) => {
            const value = calculateImageSize(tier, ratio.value)
            return value ? [{ label: `${tier} ${ratio.label}`, value, disabledReason: output.sizeError({ size: value }) }] : []
          }))),
      ],
      hint: sizeMode === 'aspect-ratio' ? undefined : `يمكن إدخال العرض والارتفاع المحددين، مثل 1536x1024؛ options هو خيار شائع. ${output.sizePolicy.limitText}`,
    },
    aspect_ratio: {
      type: 'enum', visible: sizeMode !== 'pixels',
      disabledReason: sizeMode === 'pixels' ? 'يستخدم التكوين الحالي size لتعيين عرض وارتفاع محددين'
        : request && !request.aspectRatio ? 'لا تقوم الواجهة الحالية بتعيين معلمة المقياس' : output.disabledReason('aspect_ratio'),
      options: sizeMode === 'pixels' ? [] : modelOptions.ratios.map((value) => ({ label: value, value, disabledReason: output.valueReason('aspect_ratio', value) })),
    },
    resolution: {
      type: 'enum', visible: sizeMode !== 'pixels',
      disabledReason: sizeMode === 'pixels' ? 'يستخدم التكوين الحالي size لتعيين عرض وارتفاع محددين' : !modelOptions.resolutions.length || request && !request.resolution ? 'الواجهة الحالية لا تدعم معلمة الدقة' : output.disabledReason('resolution'),
      options: sizeMode === 'pixels' ? [] : modelOptions.resolutionChoices.map((value) => ({ label: value, value, disabledReason: modelOptions.resolutions.includes(value) ? output.valueReason('resolution', value) : 'النموذج الحالي لا يدعم هذا القرار' })),
    },
    quality: {
      type: 'enum', visible: Boolean(fields.quality),
      disabledReason: output.disabledReason('quality'),
      options: output.choices.quality.options,
    },
    output_format: {
      type: 'enum', visible: Boolean(fields.output_format),
      disabledReason: output.referencesUnsupported && output.formatError ? undefined : output.formatLockReason,
      options: output.formatOptions,
    },
    n: { type: 'integer', visible: true, min: OUTPUT_IMAGE_COUNT_RANGE.min, max: output.limit, disabledReason: context.agent ? 'في وضع المساعد، يتم تحديد الكمية تلقائيًا بواسطة النموذج بناءً على الأوصاف النصية.' : output.disabledReason('n') },
    complexity: { type: 'enum', visible: Boolean(fields.complexity), options: output.choices.complexity.options, disabledReason: output.disabledReason('complexity') },
    output_compression: {
      type: 'integer', visible: Boolean(fields.output_compression) && (!output.compressionReason || !showTransparent), ...OUTPUT_COMPRESSION_RANGE, nullable: !output.valueReason('output_compression', null),
      disabledReason: output.compressionReason,
    },
    moderation: { type: 'enum', visible: Boolean(fields.moderation), options: output.choices.moderation.options, disabledReason: output.disabledReason('moderation') },
    safety_tolerance: {
      type: 'enum', visible: Boolean(fields.safety_tolerance), disabledReason: output.safetyToleranceReason,
      hint: fields.safety_tolerance ? '1 هو الأكثر صرامة، 6 هو الأكثر مرونة، الافتراضي هو 4' : undefined,
      options: IMAGE_SAFETY_TOLERANCES.map((value) => ({ label: value, value, disabledReason: output.valueReason('safety_tolerance', value) })),
    },
    transparent_output: { type: 'boolean', visible: !fields.background && !context.agent, disabledReason: transparentReason, hint: !fields.background ? 'قم بإنشاء خلفية شفافة باستخدام المعالجة اللاحقة المحلية' : undefined },
    background: {
      type: 'enum', visible: Boolean(fields.background) && !context.agent, hint: localBackgroundHint,
      disabledReason: !fields.background ? 'يقوم التكوين الحالي بتعيين خلفية شفافة من خلال transparent_output' : context.agent ? 'لا يوفر وضع المساعد خيار الخلفية' : output.disabledReason('background'),
      options: IMAGE_BACKGROUNDS.map((value) => ({
        label: formatParameterOptionLabel('background', value),
        value,
        disabledReason: value === 'transparent' ? (transparentReason ?? output.valueReason('background', value)) : output.valueReason('background', value),
      })),
    },
    watermark: { type: 'boolean', visible: Boolean(fields.watermark), disabledReason: output.watermarkReason },
    google_search: { type: 'boolean', visible: Boolean(fields.google_search), disabledReason: search.googleSearch },
    image_search: { type: 'boolean', visible: Boolean(fields.image_search), disabledReason: search.imageSearch },
    thinking_level: {
      type: 'enum', visible: Boolean(fields.thinking_level), disabledReason: thinking.reason,
      options: IMAGE_THINKING_LEVELS.map((value) => ({ label: value, value, disabledReason: output.valueReason('thinking_level', value) })),
    },
    frame_count: {
      type: 'integer', visible: Boolean(fields.gif) && output.format === 'gif' && !output.disabledReason('frame_count'),
      ...GIF_FRAME_COUNT_RANGE,
      disabledReason: output.disabledReason('frame_count'),
    },
    frame_duration_ms: {
      type: 'integer', visible: Boolean(fields.gif) && output.format === 'gif' && !output.disabledReason('frame_duration_ms'),
      ...GIF_FRAME_DURATION_RANGE,
      disabledReason: output.disabledReason('frame_duration_ms'),
    },
  }
  for (const [key, label] of [['n', 'عدد الصور المنتجة'], ['output_compression', 'معدل الضغط'], ['frame_count', 'عدد الإطارات'], ['frame_duration_ms', 'مدة كل إطار']] as const) {
    const control = parameters[key]
    if (control.disabledReason) continue
    const range = output.range(key, control.min!, control.max!)
    control.min = range.min
    control.max = range.max
    control.allowedValues = range.allowedValues
    if (range.min === undefined) control.disabledReason = `لا توجد ${label}s متاحة في ظل الظروف الحالية`
  }
  for (const key of ['watermark', 'transparent_output', 'google_search', 'image_search'] as const) {
    parameters[key].options = [false, true].map((value) => ({ label: String(value), value: String(value), disabledReason: output.valueReason(key, value) }))
  }
  return parameters
}
