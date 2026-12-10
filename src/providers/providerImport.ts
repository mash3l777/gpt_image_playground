import type { AgentApiConfigMode, ApiProfile, CustomProviderDefinition, PresetAgentConfig, PresetConfig } from '../types'
import { isRecord } from '../lib/isRecord'
import { getProfileUnsupportedModelWarnings, hasSupportedAgentTextModel } from '../lib/modelSupportHelpers'
import { getCustomProviderIds, normalizeCustomProviderDefinition, normalizeCustomProviderDefinitions, SUB2API_PROVIDER, validateCustomProviderIds, validateCustomProviderTaskMappings } from './customProviderSchema'
import { BUILT_IN_PROVIDER_IDS, createImportedProfileId, createPresetProfileId, normalizeApiProfile } from './profileConfig'

export function validateDeploymentProviderIds(input: unknown) {
  validateCustomProviderIds(input)
  if (!Array.isArray(input)) return []
  return input.map((item) => {
    if (!isRecord(item)) throw new Error('يجب أن يكون تكوين موفر الخدمة في ملف النشر كائنًا')
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    const label = name ? `「${name}」` : ''
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (!id) throw new Error(`موفر خدمة النشر ${label} يفتقر إلى id`)
    const provider = normalizeCustomProviderDefinition(item)
    if (!provider) throw new Error(`موفر خدمة النشر Manifest الخاص بـ ${label} غير صالح`)
    return provider
  })
}

export function normalizeDeploymentProfileEntries(input: unknown, customProviderIds: Set<string>, nativeTransparentProviderIds = new Set<string>(), deploymentConfig = false) {
  if (input !== undefined && !Array.isArray(input)) throw new Error('يجب أن يكون profiles مصفوفة')
  const records = input ?? []
  const usedIds = new Set<string>()
  for (const record of records) {
    if (!isRecord(record)) throw new Error('يجب أن يكون تكوين API كائنًا')
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    const label = name ? `「${name}」` : ''
    const id = typeof record.id === 'string' ? record.id.trim() : ''
    if (typeof record.provider !== 'string' || (!BUILT_IN_PROVIDER_IDS.has(record.provider) && !customProviderIds.has(record.provider))) {
      throw new Error(`يشير إعداد API${label || (id ? `「${id}」` : '')} إلى مزوّد مخصّص غير موجود «${record.provider ?? ''}»`)
    }
    if (id && usedIds.has(id)) throw new Error(`معرّف الإعداد «${id}» مكرّر في إعدادات API${label}`)
    if (id) usedIds.add(id)
    const baseUrl = typeof record.baseUrl === 'string' ? record.baseUrl.trim() : ''
    if (baseUrl && (baseUrl.startsWith('[') || baseUrl.includes(']('))) {
      throw new Error('يحتوي JSON على رابط Markdown، يرجى لصق نص عادي')
    }

    if (typeof record.apiMode === 'string' && record.apiMode !== 'images' && record.apiMode !== 'responses') {
      throw new Error('تنسيق apiMode غير صالح، يجب أن يكون images أو responses')
    }
  }
  if (deploymentConfig && records.length > 1 && records.filter((record) => record.isDefault === true).length !== 1) {
    throw new Error('عندما يحتوي ملف النشر على تكوينات API متعددة، يجب أن يكون هناك إعداد واحد فقط isDefault: true')
  }

  return records.map((record) => {
    const rawId = typeof record.id === 'string' ? record.id.trim() : ''
    const fallback = nativeTransparentProviderIds.has(record.provider as string) ? { transparentBackgroundMethod: 'api' as const } : undefined
    const provider = record.provider as string
    const id = rawId || (deploymentConfig
      ? createPresetProfileId(provider, record, usedIds)
      : createImportedProfileId(provider, usedIds))
    return { source: record, profile: normalizeApiProfile({ ...record, id }, fallback, customProviderIds, nativeTransparentProviderIds) }
  })
}

export interface ImportedProviderSettings extends PresetConfig {
  presetProfileFields?: Record<string, string[]>
}

export function normalizePresetAgent(value: unknown, profiles: ApiProfile[]): PresetAgentConfig | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) throw new Error('يجب أن يكون agent كائنًا')
  if (value.apiConfigMode !== undefined && value.apiConfigMode !== 'off' && value.apiConfigMode !== 'native' && value.apiConfigMode !== 'hybrid') {
    throw new Error('يجب أن يكون agent.apiConfigMode off أو native أو hybrid')
  }
  const mode = value.apiConfigMode as AgentApiConfigMode | undefined
  if (value.textProfileId !== undefined) {
    const textProfile = profiles.find((p) => p.id === value.textProfileId)
    if (!textProfile || !hasSupportedAgentTextModel(textProfile, mode)) {
      throw new Error(mode === 'hybrid'
        ? `يجب أن يشير agent.textProfileId "${value.textProfileId}" إلى تكوين Responses أو API أو Google أو New API الذي يحتوي على نموذج نصي`
        : `يجب أن يشير agent.textProfileId "${value.textProfileId}" إلى تكوين Responses API الذي يحتوي على نموذج النص`)
    }
  }
  if (value.imageProfileId !== undefined && !profiles.some((p) => p.id === value.imageProfileId)) {
    throw new Error(`التكوين المشار إليه بواسطة agent.imageProfileId "${value.imageProfileId}" غير موجود`)
  }
  return {
    ...(value.apiConfigMode !== undefined ? { apiConfigMode: value.apiConfigMode as AgentApiConfigMode } : {}),
    ...(value.textProfileId !== undefined ? { textProfileId: value.textProfileId as string } : {}),
    ...(value.imageProfileId !== undefined ? { imageProfileId: value.imageProfileId as string } : {}),
  }
}

function validateImportedProfileModels(profile: ApiProfile, customProvider: CustomProviderDefinition | null) {
  const warnings = getProfileUnsupportedModelWarnings(profile, customProvider)
  if (!warnings.length) return
  const label = profile.name.trim() ? `「${profile.name.trim()}」` : ''
  const firstField = warnings[0].field
  const fieldName = firstField === 'imageGenerationModel' ? 'نموذج الصورة' : firstField === 'svgModel' ? 'نموذج الكتابة SVG' : 'نموذج'
  const detail = warnings
    .filter((item) => item.field === firstField)
    .map((item) => `${item.model}（${item.reason}）`)
    .join('、')
  throw new Error(`تكوين API يحتوي ${label} على ${fieldName} غير مدعوم: ${detail}`)
}

function stripMarkdownCodeFence(text: string): string {
  const trimmed = text.trim()
  const match = trimmed.match(/^```[^\r\n]*\r?\n([\s\S]*?)\r?\n```$/)
  return match ? match[1].trim() : trimmed
}

export function importCustomProviderSettingsFromJson(
  jsonText: string,
  existingProviders: CustomProviderDefinition[] = [],
  options: { deploymentConfig?: boolean } = {},
): ImportedProviderSettings {
  let record: unknown
  try {
    record = JSON.parse(stripMarkdownCodeFence(jsonText))
  } catch {
    throw new Error('تنسيق JSON غير صالح')
  }

  if (isRecord(record) && 'settings' in record) record = record.settings
  if (!isRecord(record)) throw new Error('يجب أن تكون العقدة الجذرية JSON كائنًا')

  // 包裹结构：profiles 可独立于自定义服务商配置导入。
  if ('profiles' in record || 'customProviders' in record) {
    if (!options.deploymentConfig) validateCustomProviderIds(record.customProviders)
    const customProviders = options.deploymentConfig
      ? validateDeploymentProviderIds(record.customProviders)
      : normalizeCustomProviderDefinitions(record.customProviders)
    if (!options.deploymentConfig && Array.isArray(record.customProviders) && record.customProviders.length > 0 && !customProviders.length) {
      throw new Error('لا يوجد تكوين صالح لموفر الخدمة في صفيف customProviders')
    }
    validateCustomProviderTaskMappings(customProviders)
    const { customProviderIds, nativeTransparentProviderIds } = getCustomProviderIds(customProviders)
    const profileEntries = normalizeDeploymentProfileEntries(record.profiles, customProviderIds, nativeTransparentProviderIds, options.deploymentConfig)
    const profiles = profileEntries.map((entry) => entry.profile)
    for (const profile of profiles) {
      const customProvider = profile.provider === 'sb2api-async'
        ? SUB2API_PROVIDER
        : customProviders.find((item) => item.id === profile.provider) ?? null
      validateImportedProfileModels(profile, customProvider)
    }
    if (!options.deploymentConfig) return { customProviders, profiles }

    const agent = normalizePresetAgent(record.agent, profiles)
    return {
      customProviders,
      profiles,
      ...(agent ? { agent } : {}),
      ...(profileEntries.length
        ? { presetProfileFields: Object.fromEntries(profileEntries.map((entry) => [entry.profile.id, Object.keys(entry.source)])) }
        : {}),
    }
  }

  // 单个 Manifest 对象：{name, submit, ...}
  const direct = options.deploymentConfig
    ? validateDeploymentProviderIds([record])[0]
    : normalizeCustomProviderDefinition(record, new Set(existingProviders.map((item) => item.id)))
  if (direct) {
    validateCustomProviderTaskMappings([direct])
    return { customProviders: [direct], profiles: [] }
  }

  throw new Error('لم يتم التعرف على JSON. الرجاء لصق تكوين موفر الخدمة المخصص.')
}
