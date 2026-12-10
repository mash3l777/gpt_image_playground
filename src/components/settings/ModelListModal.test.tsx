// @vitest-environment jsdom

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultOpenAIProfile } from '../../providers/profileConfig'
import { fetchProviderModels } from '../../providers/registry'
import { useStore } from '../../store'
import ConfirmDialog from '../ConfirmDialog'
import ModelListModal from './ModelListModal'

vi.mock('../../providers/registry', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../providers/registry')>(),
  fetchProviderModels: vi.fn(),
}))

vi.mock('../ViewportTooltip', () => ({
  default: ({ visible, children }: { visible: boolean; children: ReactNode }) => visible ? <span data-tooltip>{children}</span> : null,
}))

describe('ModelListModal', () => {
  let container: HTMLDivElement
  let root: Root
  let onSave: ReturnType<typeof vi.fn<(models: string[]) => void>>
  let onClose: ReturnType<typeof vi.fn<() => void>>

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    onSave = vi.fn()
    onClose = vi.fn()
    useStore.setState({ confirmDialog: null })
    for (const id of ['app-dialogs', 'confirm-dialogs']) {
      const layer = document.createElement('div')
      layer.id = id
      document.body.appendChild(layer)
    }
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    for (const id of ['app-dialogs', 'confirm-dialogs']) document.getElementById(id)?.remove()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  async function renderModal(models: string[], profile = createDefaultOpenAIProfile({ provider: 'google', model: 'gemini-nano-banana-2.1' })) {
    vi.mocked(fetchProviderModels).mockResolvedValueOnce(models)
    await act(async () => {
      root.render(<><ModelListModal profile={profile} onClose={onClose} onSave={onSave} /><ConfirmDialog /></>)
    })
    await act(async () => {
      await Promise.resolve()
    })
  }

  it('将不支持的模型排在支持模型下方、置灰禁用，并在悬停时显示原因', async () => {
    await renderModal([
      'imagen-3.0-generate-002',
      'gemini-3.1-flash-image',
      'veo-2.0-generate-001',
      'gemini-3-pro',
    ])

    const labels = Array.from(document.body.querySelectorAll('label input[type="checkbox"]')).map((input) => ({
      text: input.closest('label')?.textContent ?? '',
      checked: (input as HTMLInputElement).checked,
      disabled: (input as HTMLInputElement).disabled,
      className: input.closest('label')?.className ?? '',
    }))

    expect(labels.map((item) => item.text)).toEqual([
      'gemini-3.1-flash-image',
      'gemini-3-pro',
      'imagen-3.0-generate-002',
      'veo-2.0-generate-001',
    ])
    expect(labels.map((item) => item.checked)).toEqual([true, true, false, false])
    expect(labels.map((item) => item.disabled)).toEqual([false, false, true, true])
    expect(labels[2].className).toContain('opacity-50')
    expect(labels[2].className).toContain('cursor-not-allowed')

    // 悬停不支持的模型时展示 ViewportTooltip 原因
    const unsupportedWrapper = document.body.querySelectorAll('label input[type="checkbox"]')[2].closest('label')!.parentElement!
    act(() => {
      unsupportedWrapper.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    })
    expect(document.body.querySelector('[data-tooltip]')?.textContent).toContain('Imagen')

    // 搜索过滤后仍然保持支持模型在前、不支持模型在后
    const search = document.body.querySelector<HTMLInputElement>('input[type="search"]')!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, '0')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const filtered = Array.from(document.body.querySelectorAll('label input[type="checkbox"]')).map((input) => input.closest('label')?.textContent)
    expect(filtered).toEqual(['imagen-3.0-generate-002', 'veo-2.0-generate-001'])

    // 清空搜索后点「清除」再点「全选」，只勾选受支持的模型
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, '')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const button = (text: string) => Array.from(document.body.querySelectorAll('button')).find((el) => el.textContent === text)!
    act(() => button('واضح').click())
    expect(Array.from(document.body.querySelectorAll<HTMLInputElement>('label input[type="checkbox"]')).map((el) => el.checked)).toEqual([false, false, false, false])
    act(() => button('تحديد الكل').click())
    expect(Array.from(document.body.querySelectorAll<HTMLInputElement>('label input[type="checkbox"]')).map((el) => el.checked)).toEqual([true, true, false, false])
  })

  it('文本列表默认只填入支持模型，粘贴不支持模型时弹窗拦截并支持清理后保存', async () => {
    await renderModal(['imagen-3.0-generate-002', 'gemini-3.1-flash-image'])

    const button = (text: string) => Array.from(document.body.querySelectorAll('button')).find((el) => el.textContent === text)!
    act(() => button('قائمة النص').click())
    const textarea = document.body.querySelector<HTMLTextAreaElement>('textarea[aria-label="قائمة النماذج"]')!
    expect(textarea.value).toBe('gemini-3.1-flash-image')

    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, 'gemini-3.1-flash-image\nimagen-3.0-generate-002\nveo-2.0-generate-001')
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => button('حفظ').click())
    expect(onSave).not.toHaveBeenCalled()
    expect(useStore.getState().confirmDialog?.title).toBe('يحتوي على نماذج غير مدعومة')
    expect(document.body.textContent).toContain('imagen-3.0-generate-002')
    expect(document.body.textContent).toContain('veo-2.0-generate-001')

    // 点击「返回修改」不保存
    act(() => button('العودة إلى التعديل').click())
    expect(onSave).not.toHaveBeenCalled()
    expect(useStore.getState().confirmDialog).toBeNull()

    // 再次保存并点击「移除不支持的模型并保存」
    act(() => button('حفظ').click())
    act(() => button('قم بإزالة النماذج غير المدعومة وحفظها').click())
    expect(onSave).toHaveBeenCalledExactlyOnceWith(['gemini-3.1-flash-image'])
  })

  it('文本列表粘贴不支持模型后切回卡片列表同步过滤已选，全不支持确认框按 ESC 仅关确认框', async () => {
    await renderModal(['gemini-3.1-flash-image'])
    const button = (text: string) => Array.from(document.body.querySelectorAll('button')).find((el) => el.textContent === text)

    // 切到文本列表粘贴一个受支持 + 一个不支持模型，再切回卡片列表
    act(() => button('قائمة النص')!.click())
    const textarea = document.body.querySelector<HTMLTextAreaElement>('textarea[aria-label="قائمة النماذج"]')!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, 'gemini-3.1-flash-image\nimagen-3.0-generate-002')
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => button('قائمة البطاقات')!.click())
    expect(document.body.textContent).toContain('المحدد 1 نماذج')
    const checkboxes = Array.from(document.body.querySelectorAll<HTMLInputElement>('label input[type="checkbox"]'))
    expect(checkboxes.map((el) => [el.closest('label')?.textContent, el.checked, el.disabled])).toEqual([
      ['gemini-3.1-flash-image', true, false],
      ['imagen-3.0-generate-002', false, true],
    ])

    // 切回文本列表只留不支持模型，点击保存只显示「返回修改」，按 ESC 只关确认框不关 ModelListModal
    act(() => button('قائمة النص')!.click())
    const textarea2 = document.body.querySelector<HTMLTextAreaElement>('textarea[aria-label="قائمة النماذج"]')!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea2, 'imagen-3.0-generate-002')
      textarea2.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => button('حفظ')!.click())
    expect(useStore.getState().confirmDialog?.title).toBe('يحتوي على نماذج غير مدعومة')
    expect(button('قم بإزالة النماذج غير المدعومة وحفظها')).toBeUndefined()
    expect(button('العودة إلى التعديل')).toBeDefined()

    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(useStore.getState().confirmDialog).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    expect(document.body.querySelector('[aria-label="الحصول على قائمة النماذج"]')).not.toBeNull()
  })
})
