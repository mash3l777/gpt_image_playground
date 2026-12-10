import { describe, expect, it } from 'vitest'
import { createDefaultOpenAIProfile } from '../../providers/profileConfig'
import {
  getUnsupportedModelReason, isGeminiTextModel, isSeedream55Plus, isSeedreamModel,
  normalizeModelId, parseGptImageVersion, partitionSupportedModels,
} from './modelSupport'

describe('getUnsupportedModelReason', () => {
  it.each([
    ['openai', 'gpt-image-1', 'يدعم فقط GPT Image 2 ونماذج الصور أعلاه'],
    ['openai', 'gpt-image-1.5', 'يدعم فقط GPT Image 2 ونماذج الصور أعلاه'],
    ['openai', 'gpt-image-1-mini', 'يدعم فقط GPT Image 2 ونماذج الصور أعلاه'],
    ['fal', 'openai/gpt-image-1/edit', 'يدعم فقط GPT Image 2 ونماذج الصور أعلاه'],
    ['custom-example', 'gpt-image-1', 'يدعم فقط GPT Image 2 ونماذج الصور أعلاه'],
    ['openai', 'dall-e-2', 'نماذج DALL·E غير مدعومة'],
    ['openai', 'dall-e-3', 'نماذج DALL·E غير مدعومة'],
    ['custom-example', 'openai/dall-e-3', 'نماذج DALL·E غير مدعومة'],
  ])('拒绝过旧 GPT Image 与 DALL·E 模型：%s / %s', (provider, model, expected) => {
    expect(getUnsupportedModelReason(provider, model)).toBe(expected)
  })

  it.each([
    ['google', 'imagen-3.0-generate-002', 'تم إيقاف إنتاج Google. سلسلة Imagen، يرجى استخدام Nano Banana بدلاً من ذلك.'],
    ['fal', 'fal-ai/imagen4/preview', 'تم إيقاف إنتاج Google. سلسلة Imagen، يرجى استخدام Nano Banana بدلاً من ذلك.'],
    ['custom-example', 'google/imagen-3', 'تم إيقاف إنتاج Google. سلسلة Imagen، يرجى استخدام Nano Banana بدلاً من ذلك.'],
    ['google', 'gemini-2.5-flash-image', 'يدعم فقط Gemini 3 (Nano Banana Pro/2/3) ونماذج الصور أعلاه'],
    ['google', 'gemini-2.0-flash-exp-image-generation', 'يدعم فقط Gemini 3 (Nano Banana Pro/2/3) ونماذج الصور أعلاه'],
    ['google', 'nano-banana', 'يدعم فقط Gemini 3 (Nano Banana Pro/2/3) ونماذج الصور أعلاه'],
    ['google', 'nano-banana-preview', 'يدعم فقط Gemini 3 (Nano Banana Pro/2/3) ونماذج الصور أعلاه'],
    ['fal', 'google/nano-banana', 'يدعم فقط Gemini 3 (Nano Banana Pro/2/3) ونماذج الصور أعلاه'],
    ['fal', 'fal-ai/nano-banana', 'يدعم فقط Gemini 3 (Nano Banana Pro/2/3) ونماذج الصور أعلاه'],
    ['fal', 'fal-ai/nano-banana/edit', 'يدعم فقط Gemini 3 (Nano Banana Pro/2/3) ونماذج الصور أعلاه'],
    ['google', 'gemini-1.5-pro', 'يدعم فقط Gemini 3 والنماذج النصية أعلاه'],
    ['google', 'gemini-2.0-flash', 'يدعم فقط Gemini 3 والنماذج النصية أعلاه'],
    ['google', 'gemini-2.5-pro', 'يدعم فقط Gemini 3 والنماذج النصية أعلاه'],
    ['new-api', 'models/gemini-2.5-flash', 'يدعم فقط Gemini 3 والنماذج النصية أعلاه'],
  ])('拒绝过旧或下线的 Gemini / Imagen 模型：%s / %s', (provider, model, expected) => {
    expect(getUnsupportedModelReason(provider, model)).toBe(expected)
  })

  it.each([
    ['bytedance', 'doubao-seedream-3-0-t2i-250415', 'يدعم فقط Seedream 5.5 والنماذج أعلاه'],
    ['bytedance', 'doubao-seedream-4-0', 'يدعم فقط Seedream 5.5 والنماذج أعلاه'],
    ['bytedance', 'doubao-seedream-4-5-251128', 'يدعم فقط Seedream 5.5 والنماذج أعلاه'],
    ['bytedance', 'doubao-seedream-5-0-260128', 'يدعم فقط Seedream 5.5 والنماذج أعلاه'],
    ['fal', 'bytedance/seedream/v4.5/text-to-image', 'يدعم فقط Seedream 5.5 والنماذج أعلاه'],
    ['custom-example', 'seedream-5.0', 'يدعم فقط Seedream 5.5 والنماذج أعلاه'],
    ['bytedance', 'doubao-1.5-pro', 'يدعم بائعو Bytedance الطرازات Seedream 5.5 والإصدارات الأحدث فقط'],
    ['bytedance', 'gpt-image-2.6-sunburst', 'يدعم بائعو Bytedance الطرازات Seedream 5.5 والإصدارات الأحدث فقط'],
    ['bytedance', 'custom-model', 'يدعم بائعو Bytedance الطرازات Seedream 5.5 والإصدارات الأحدث فقط'],
  ])('拒绝过旧 Seedream 与字节跳动非 Seedream 模型：%s / %s', (provider, model, expected) => {
    expect(getUnsupportedModelReason(provider, model)).toBe(expected)
  })

  it.each([
    ['xai', 'grok-2-image', 'يدعم فقط Grok Imagine Image 2.0 ونماذج الصور أعلاه'],
    ['xai', 'grok-2-image-1212', 'يدعم فقط Grok Imagine Image 2.0 ونماذج الصور أعلاه'],
    ['openai', 'xai/grok-2-image', 'يدعم فقط Grok Imagine Image 2.0 ونماذج الصور أعلاه'],
    ['xai', 'grok-imagine-image-1', 'يدعم فقط Grok Imagine Image 2.0 ونماذج الصور أعلاه'],
    ['xai', 'grok-imagine-image-1.0', 'يدعم فقط Grok Imagine Image 2.0 ونماذج الصور أعلاه'],
    ['fal', 'xai/grok-imagine-image/v1.0/text-to-image', 'يدعم فقط Grok Imagine Image 2.0 ونماذج الصور أعلاه'],
    ['xai', 'grok-4', 'يدعم مورد xAI فقط نماذج الصور Grok Imagine Image 2.0 وما فوق'],
    ['xai', 'grok-imagine-video', 'يدعم مورد xAI فقط نماذج الصور Grok Imagine Image 2.0 وما فوق'],
    ['xai', 'custom-model', 'يدعم مورد xAI فقط نماذج الصور Grok Imagine Image 2.0 وما فوق'],
  ])('拒绝过旧 Grok 图像与 xAI 非图像模型：%s / %s', (provider, model, expected) => {
    expect(getUnsupportedModelReason(provider, model)).toBe(expected)
  })

  it.each([
    'gpt-3.5-turbo',
    'gpt-4',
    'gpt-4-turbo',
    'gpt-4-vision-preview',
    'gpt-4o',
    'gpt-4o-mini',
    'gpt-4.1',
    'gpt-4.1-mini',
    'chatgpt-4o-latest',
    'o1',
    'o1-mini',
    'o3',
    'o3-mini',
    'o4-mini',
    'openai/gpt-4o',
  ])('拒绝过旧文本模型：%s', (model) => {
    expect(getUnsupportedModelReason('openai', model)).toBe('نماذج النص القديمة غير مدعومة، يرجى استخدام GPT-5 والنماذج النصية أعلاه.')
    expect(getUnsupportedModelReason('custom-example', model)).toBe('نماذج النص القديمة غير مدعومة، يرجى استخدام GPT-5 والنماذج النصية أعلاه.')
  })

  it.each([
    'whisper-1',
    'tts-1',
    'tts-1-hd',
    'gpt-4o-mini-tts',
    'gemini-2.5-flash-preview-tts',
    'gemini-2.0-flash-live-001',
    'gemini-live-2.5-flash',
    'gpt-4o-transcribe',
    'text-embedding-3-small',
    'gemini-embedding-001',
    'omni-moderation-latest',
    'veo-2.0-generate-001',
    'veo-3.0',
    'lyria-002',
    'genie-2',
    'aqa',
    'babbage-002',
    'davinci-002',
    'learnlm-2.0-flash',
    'gemma-3-27b-it',
  ])('拒绝非文本/非图像专用模型：%s', (model) => {
    expect(getUnsupportedModelReason('openai', model)).toBe('هذا النموذج ليس نموذجًا مدعومًا لإنشاء النصوص أو الصور')
    expect(getUnsupportedModelReason('google', model)).toBe('هذا النموذج ليس نموذجًا مدعومًا لإنشاء النصوص أو الصور')
  })

  it.each([
    'gpt-image-2.6-sunburst',
    'gpt-6.2-sol',
    'grok-imagine-image-2.0',
    'doubao-seedream-5-5-261028',
    'claude-sonnet-4',
    'custom-model',
  ])('Google 供应商拒绝非 Gemini 3+ 模型：%s', (model) => {
    expect(getUnsupportedModelReason('google', model)).toBe('يدعم موفرو Google فقط نماذج Gemini 3 والنماذج النصية أو الصورية أعلاه')
  })

  it.each([
    ['openai', 'gpt-image-2'],
    ['openai', 'gpt-image-2.5-sunburst'],
    ['openai', 'gpt-image-2.6-sunburst'],
    ['openai', 'gpt-image-2.6-example'],
    ['openai', 'gpt-image-3'],
    ['openai', 'gpt-5'],
    ['openai', 'gpt-6.2-sol'],
    ['google', 'gemini-3-pro'],
    ['google', 'gemini-4-hydrogen'],
    ['google', 'gemini-5'],
    ['google', 'gemini-3-pro-image'],
    ['google', 'gemini-3.1-flash-image'],
    ['google', 'gemini-3.1-flash-lite-image'],
    ['google', 'gemini-nano-banana-2.1'],
    ['google', 'gemini-nano-banana-3'],
    ['google', 'gemini-example-image'],
    ['google', 'gemini-image'],
    ['fal', 'google/nano-banana-3'],
    ['fal', 'fal-ai/nano-banana-3/edit'],
    ['fal', 'fal-ai/nano-banana-2/edit'],
    ['fal', 'fal-ai/nano-banana/v2/edit'],
    ['fal', 'nano-banana-v3'],
    ['fal', 'fal-ai/nano-banana-pro/edit'],
    ['fal', 'xai/grok-imagine-image'],
    ['fal', 'xai/grok-imagine-image/edit'],
    ['fal', 'xai/grok-imagine-image/quality/edit'],
    ['fal', 'xai/grok-imagine-image/v2.0/text-to-image'],
    ['fal', 'xai/grok-imagine-image/v2.1/text-to-image'],
    ['xai', 'grok-imagine-image'],
    ['xai', 'grok-imagine-image-2.0'],
    ['xai', 'grok-imagine-image-2.1'],
    ['xai', 'grok-imagine-v2.0'],
    ['xai', 'xai/grok-imagine/v2.0/text-to-image'],
    ['bytedance', 'doubao-seedream-5-5-261028'],
    ['bytedance', 'seedream-5-5'],
    ['bytedance', 'seedream-6'],
    ['fal', 'bytedance/seedream/v6.0/text-to-image'],
    ['custom-example', 'flux-pro'],
    ['custom-example', 'midjourney-v7'],
    ['custom-example', 'custom-model'],
    ['custom-example', 'gemini-nano-banana-example'],
    ['new-api', 'gemini-4-hydrogen'],
  ])('放行受支持模型、未来版本和合法示例名：%s / %s', (provider, model) => {
    expect(getUnsupportedModelReason(provider, model)).toBeNull()
  })

  it('按 role 区分文本与图像角色校验', () => {
    expect(getUnsupportedModelReason('google', 'gemini-4-hydrogen', { role: 'text' })).toBeNull()
    expect(getUnsupportedModelReason('google', 'gemini-4-hydrogen', { role: 'image' })).toBe('هذا النموذج عبارة عن نموذج نصي ولا يدعم إنشاء الصور بشكل مباشر.')
    expect(getUnsupportedModelReason('google', 'gemini-example', { role: 'image' })).toBe('هذا النموذج عبارة عن نموذج نصي ولا يدعم إنشاء الصور بشكل مباشر.')
    expect(getUnsupportedModelReason('google', 'gemini-nano-banana-3', { role: 'image' })).toBeNull()
    expect(getUnsupportedModelReason('google', 'gemini-nano-banana-3', { role: 'text' })).toBe('هذا النموذج عبارة عن نموذج صورة وهو غير مدعوم للاستخدام كنموذج نصي.')
    expect(getUnsupportedModelReason(createDefaultOpenAIProfile({ model: 'gpt-image-1' }))).toBe('يدعم فقط GPT Image 2 ونماذج الصور أعلاه')
  })

  it('拦截常见中转别名、Grok 视频与 1.x、且自定义服务商顶层 imageSize 不跳过文本角色校验', () => {
    expect(getUnsupportedModelReason('openai', 'dalle-3')).toBe('نماذج DALL·E غير مدعومة')
    expect(getUnsupportedModelReason('openai', 'dalle3')).toBe('نماذج DALL·E غير مدعومة')
    expect(getUnsupportedModelReason('xai', 'grok-imagine-1')).toBe('يدعم فقط Grok Imagine Image 2.0 ونماذج الصور أعلاه')
    expect(getUnsupportedModelReason('xai', 'grok-imagine-1.5')).toBe('يدعم فقط Grok Imagine Image 2.0 ونماذج الصور أعلاه')
    expect(getUnsupportedModelReason('xai', 'grok-imagine-image-1.0.1')).toBe('يدعم فقط Grok Imagine Image 2.0 ونماذج الصور أعلاه')
    expect(getUnsupportedModelReason('xai', 'grok-imagine-2-video')).toBe('يدعم مورد xAI فقط نماذج الصور Grok Imagine Image 2.0 وما فوق')
    expect(getUnsupportedModelReason('fal', 'xai/grok-imagine-video/text-to-video')).toBe('هذا النموذج ليس نموذجًا مدعومًا لإنشاء النصوص أو الصور')
    expect(getUnsupportedModelReason('fal', 'xai/grok-imagine/v2.0/text-to-video')).toBe('هذا النموذج ليس نموذجًا مدعومًا لإنشاء النصوص أو الصور')
    expect(getUnsupportedModelReason('openai', 'grok-video')).toBe('هذا النموذج ليس نموذجًا مدعومًا لإنشاء النصوص أو الصور')
    expect(getUnsupportedModelReason('openai', 'grok-imagine-2-video', { role: 'text' })).toBe('هذا النموذج ليس نموذجًا مدعومًا لإنشاء النصوص أو الصور')
    expect(getUnsupportedModelReason('fal', 'xai/grok-imagine-image/v1.0.1/text-to-image')).toBe('يدعم فقط Grok Imagine Image 2.0 ونماذج الصور أعلاه')

    const customWithSize = {
      id: 'custom-sized',
      name: 'Sized',
      imageSize: { mode: 'pixels' as const },
      submit: { path: 'generate' },
    }
    expect(getUnsupportedModelReason('custom-sized', 'gpt-4o', { role: 'text', customProvider: customWithSize })).toBe('نماذج النص القديمة غير مدعومة، يرجى استخدام GPT-5 والنماذج النصية أعلاه.')
    expect(getUnsupportedModelReason('custom-sized', 'gpt-image-2', { role: 'text', customProvider: customWithSize })).toBe('هذا النموذج عبارة عن نموذج صورة وهو غير مدعوم للاستخدام كنموذج نصي.')

    expect(getUnsupportedModelReason('openai', 'nano-banana1')).toBe('يدعم فقط Gemini 3 (Nano Banana Pro/2/3) ونماذج الصور أعلاه')
    expect(getUnsupportedModelReason('google', 'nano-banana3', { role: 'text' })).toBe('هذا النموذج عبارة عن نموذج صورة وهو غير مدعوم للاستخدام كنموذج نصي.')
  })

  it('三段版本号 Seedream 与覆盖 imageSize 的自定义服务商判定准确', () => {
    expect(getUnsupportedModelReason('bytedance', 'doubao-seedream-5.5.1')).toBeNull()
    expect(getUnsupportedModelReason('bytedance', 'doubao-seedream-4.5.1')).toBe('يدعم فقط Seedream 5.5 والنماذج أعلاه')
    expect(getUnsupportedModelReason('openai', 'seedream-4.5.1')).toBe('يدعم فقط Seedream 5.5 والنماذج أعلاه')

    const customWithSize = {
      id: 'custom-sized',
      name: 'Sized',
      imageSize: { mode: 'pixels' as const },
      submit: { path: 'generate' },
    }
    const customWithoutSize = {
      id: 'custom-builtin',
      name: 'Builtin',
      submit: { path: 'generate' },
    }
    const customWithOverrideSize = {
      id: 'custom-override',
      name: 'Override',
      submit: { path: 'generate' },
      modelOverrides: [{ models: ['gpt-image-1*'], imageSize: { mode: 'pixels' as const }, submit: { path: 'legacy' } }],
    }
    expect(getUnsupportedModelReason('custom-sized', 'gpt-image-1', { customProvider: customWithSize })).toBeNull()
    expect(getUnsupportedModelReason('custom-override', '  gpt-image-1.5  ', { customProvider: customWithOverrideSize })).toBeNull()
    expect(getUnsupportedModelReason('custom-builtin', 'gpt-image-1', { customProvider: customWithoutSize })).toBe('يدعم فقط GPT Image 2 ونماذج الصور أعلاه')
  })
})

describe('基础模型识别辅助函数', () => {
  it('normalizeModelId 统一去空白、转小写并移除 models/ 前缀', () => {
    expect(normalizeModelId('  models/Gemini-3-Pro  ')).toBe('gemini-3-pro')
    expect(normalizeModelId('OPENAI/GPT-IMAGE-2.6/sunburst')).toBe('openai/gpt-image-2.6/sunburst')
  })

  it('parseGptImageVersion 解析 GPT Image 主次版本', () => {
    expect(parseGptImageVersion('gpt-image-2')).toEqual({ major: 2, minor: 0 })
    expect(parseGptImageVersion('gpt-image-2.5-flare')).toEqual({ major: 2, minor: 5 })
    expect(parseGptImageVersion('OPENAI/GPT-IMAGE-2.10/edit')).toEqual({ major: 2, minor: 10 })
    expect(parseGptImageVersion('my-gpt-image-2.6-proxy')).toEqual({ major: 2, minor: 6 })
    expect(parseGptImageVersion('dall-e-3')).toBeNull()
  })

  it('isSeedreamModel 仅识别家族，isSeedream55Plus 负责 5.5+ 版本准入', () => {
    for (const model of ['doubao-seedream-4-0', 'seedream-5.4', 'bytedance/seedream/v5.0/text-to-image']) {
      expect(isSeedreamModel(model)).toBe(true)
      expect(isSeedream55Plus(model)).toBe(false)
    }
    for (const model of ['doubao-seedream-5-5-261028', 'seedream-5.10', 'bytedance/seedream/v6.0/text-to-image']) {
      expect(isSeedreamModel(model)).toBe(true)
      expect(isSeedream55Plus(model)).toBe(true)
    }
    for (const model of ['notseedream-v5.5', 'gpt-image-2.6-sunburst']) {
      expect(isSeedreamModel(model)).toBe(false)
      expect(isSeedream55Plus(model)).toBe(false)
    }
  })

  it('isGeminiTextModel 统一识别 Gemini 3+ 文本模型与示例名', () => {
    for (const model of ['gemini-3-pro', 'models/gemini-3.1-flash', 'gemini-4-hydrogen', 'gemini-example']) {
      expect(isGeminiTextModel(model)).toBe(true)
    }
    for (const model of ['gemini-2.5-pro', 'gemini-3-pro-image', 'gemini-nano-banana-3', 'gemini-3-flash-tts', 'gpt-6.2-sol']) {
      expect(isGeminiTextModel(model)).toBe(false)
    }
  })
})

describe('partitionSupportedModels', () => {
  it('将模型列表拆分为受支持与不受支持两组并保持顺序', () => {
    const result = partitionSupportedModels('google', [
      'gemini-nano-banana-3',
      'imagen-3.0-generate-002',
      'gemini-4-hydrogen',
      'gemini-2.5-flash-image',
      'veo-3.0',
    ])
    expect(result.supported).toEqual(['gemini-nano-banana-3', 'gemini-4-hydrogen'])
    expect(result.unsupported).toEqual([
      { model: 'imagen-3.0-generate-002', reason: 'تم إيقاف إنتاج Google. سلسلة Imagen، يرجى استخدام Nano Banana بدلاً من ذلك.' },
      { model: 'gemini-2.5-flash-image', reason: 'يدعم فقط Gemini 3 (Nano Banana Pro/2/3) ونماذج الصور أعلاه' },
      { model: 'veo-3.0', reason: 'هذا النموذج ليس نموذجًا مدعومًا لإنشاء النصوص أو الصور' },
    ])
  })
})
