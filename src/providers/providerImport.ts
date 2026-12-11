import type { AgentApiConfigMode, ApiProfile, CustomProviderDefinition, PresetAgentConfig, PresetConfig } from '../types'
import { isRecord } from '../lib/isRecord'
import { getProfileUnsupportedModelWarnings, hasSupportedAgentTextModel } from '../lib/modelSupportHelpers'
import { getCustomProviderIds, normalizeCustomProviderDefinition, normalizeCustomProviderDefinitions, SUB2API_PROVIDER, validateCustomProviderIds, validateCustomProviderTaskMappings } from './customProviderSchema'
import { BUILT_IN_PROVIDER_IDS, createImportedProfileId, createPresetProfileId, normalizeApiProfile } from './profileConfig'

export function validateDeploymentProviderIds(input: unknown) {
  validateCustomProviderIds(input)
  if (!Array.isArray(input)) return []
  return input.map((item) => {
    if (!isRecord(item)) throw new Error('يجب أن تكون تكوينات مزودي الخدمة في ملف النشر كائنات')
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    const label = name ? `「${name}」` : ''
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (!id) throw new Error(`部署服务商${label}缺少 id`)
    const provider = normalizeCustomProviderDefinition(item)
    if (!provider) throw new Error(`部署服务商${label}的 Manifest 无效`)
    return provider
  })
}

export function normalizeDeploymentProfileEntries(input: unknown, customProviderIds: Set<string>, nativeTransparentProviderIds = new Set<string>(), deploymentConfig = false) {
  if (input !== undefined && !Array.isArray(input)) throw new Error('يجب أن تكون profiles مصفوفة')
  const records = input ?? []
  const usedIds = new Set<string>()
  for (const record of records) {
    if (!isRecord(record)) throw new Error('يجب أن يكون تكوين API كائنًا')
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    const label = name ? `「${name}」` : ''
    const id = typeof record.id === 'string' ? record.id.trim() : ''
    if (typeof record.provider !== 'string' || (!BUILT_IN_PROVIDER_IDS.has(record.provider) && !customProviderIds.has(record.provider))) {
      throw new Error(`تكوين API${label || (id ? `「${id}」` : '')}يشير إلى مزود خدمة مخصص غير موجود「${record.provider ?? ''}」`)
    }
    if (id && usedIds.has(id)) throw new Error(`API 配置${label}的 id「${id}」重复`)
    if (id) usedIds.add(id)
    const baseUrl = typeof record.baseUrl === 'string' ? record.baseUrl.trim() : ''
    if (baseUrl && (baseUrl.startsWith('[') || baseUrl.includes(']('))) {
      throw new Error('يحتوي JSON على روابط Markdown؛ الصق نصًا عاديًا')
    }

    if (typeof record.apiMode === 'string' && record.apiMode !== 'images' && record.apiMode !== 'responses') {
      throw new Error('صيغة apiMode غير صالحة؛ يجب أن تكون images أو responses')
    }
  }
  if (deploymentConfig && records.length > 1 && records.filter((record) => record.isDefault === true).length !== 1) {
    throw new Error('عند احتواء ملف النشر على عدة تكوينات API، يجب ضبط isDefault: true على عنصر واحد فقط')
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
    throw new Error('لا يمكن أن تكون agent.apiConfigMode سوى off أو native أو hybrid')
  }
  const mode = value.apiConfigMode as AgentApiConfigMode | undefined
  if (value.textProfileId !== undefined) {
    const textProfile = profiles.find((p) => p.id === value.textProfileId)
    if (!textProfile || !hasSupportedAgentTextModel(textProfile, mode)) {
      throw new Error(mode === 'hybrid'
        ? `agent.textProfileId「${value.textProfileId}」يجب أن يشير إلى تكوين Responses API أو Google أو New API يتضمن نموذجًا نصيًا`
        : `agent.textProfileId「${value.textProfileId}」يجب أن يشير إلى تكوين Responses API يتضمن نموذجًا نصيًا`)
    }
  }
  if (value.imageProfileId !== undefined && !profiles.some((p) => p.id === value.imageProfileId)) {
    throw new Error(`agent.imageProfileId「${value.imageProfileId}」引用的配置不存在`)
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
  const fieldName = firstField === 'imageGenerationModel' ? 'نموذج الصور' : firstField === 'svgModel' ? 'نموذج كتابة SVG' : 'النموذج'
  const detail = warnings
    .filter((item) => item.field === firstField)
    .map((item) => `${item.model}（${item.reason}）`)
    .join('、')
  throw new Error(`تكوين API${label}يتضمن ${fieldName} غير مدعوم：${detail}`)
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
    throw new Error('صيغة JSON غير صالحة')
  }

  if (isRecord(record) && 'settings' in record) record = record.settings
  if (!isRecord(record)) throw new Error('يجب أن تكون الجذر JSON كائنًا')

  // 包裹结构：profiles 可独立于自定义服务商配置导入。
  if ('profiles' in record || 'customProviders' in record) {
    if (!options.deploymentConfig) validateCustomProviderIds(record.customProviders)
    const customProviders = options.deploymentConfig
      ? validateDeploymentProviderIds(record.customProviders)
      : normalizeCustomProviderDefinitions(record.customProviders)
    if (!options.deploymentConfig && Array.isArray(record.customProviders) && record.customProviders.length > 0 && !customProviders.length) {
      throw new Error('لا توجد تكوينات مزودين صالحة في مصفوفة customProviders')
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

  throw new Error('تعذر التعرف على JSON؛ الصق تكوين مزود خدمة مخصص.')
}
