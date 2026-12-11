// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CustomProviderDefinition } from '../../types'
import { useStore } from '../../store'
import CustomProviderModal from './CustomProviderModal'

const initial = useStore.getState()
const provider = { id: 'example', name: 'مثال', submit: { path: 'generate' } }
const readText = vi.fn<() => Promise<string>>()
let root: Root
let layer: HTMLDivElement

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { readText } }))
  layer = document.createElement('div')
  layer.id = 'app-dialogs'
  document.body.append(layer)
  root = createRoot(document.createElement('div'))
  useStore.setState({ showToast: vi.fn() })
})

afterEach(() => {
  act(() => root.unmount())
  layer.remove()
  useStore.setState(initial, true)
  vi.unstubAllGlobals()
})

function render(provider: CustomProviderDefinition | null = null) {
  act(() => root.render(<CustomProviderModal draft={initial.settings} activeProfile={initial.settings.profiles[0]}
    provider={provider} commitSettings={vi.fn()} onImportSettings={vi.fn()} onClose={vi.fn()} />))
}

async function click(label: string) {
  const button = Array.from(layer.querySelectorAll('button')).find((button) => button.textContent === label)!
  await act(async () => button.click())
}

it.each([
  ['إنشاء واستخدام', null, 'لا يمكن إنشاء مزود خدمة مخصص'],
  ['حفظ التعديلات', provider, 'لا يمكن حفظ مزود الخدمة المخصص'],
] as const)('手动编辑无效 Manifest 后点击「%s」显示错误原因', async (button, editing, title) => {
  render(editing)
  const field = layer.querySelector('textarea')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, '{}')
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await click(button)
  expect(useStore.getState().confirmDialog).toMatchObject({
    title, message: 'تكوين مزود الخدمة المخصص غير صالح。', icon: 'error', confirmText: 'فهمت', showCancel: false,
  })
  expect(useStore.getState().showToast).not.toHaveBeenCalled()
})

it.each([
  ['{', 'صيغة JSON غير صالحة。'],
  ['{}', 'تعذر التعرف على JSON؛ الصق تكوين مزود خدمة مخصص。'],
  [JSON.stringify({ ...provider, id: 'new-api' }), '自定义服务商的 id「new-api」与内置服务商冲突，请修改自定义服务商 ID 及其引用，或直接使用对应的内置服务商。'],
])('剪贴板导入 %s 时在弹窗中显示完整原因', async (json, message) => {
  render()
  readText.mockResolvedValueOnce(json)
  await click('لصق من الحافظة واستيراد')
  expect(useStore.getState().confirmDialog).toMatchObject({
    title: 'لا يمكن استيراد مزود خدمة مخصص', message, icon: 'error', confirmText: 'فهمت', showCancel: false,
  })
  expect(useStore.getState().showToast).not.toHaveBeenCalled()
})

it.each([
  ['', 'الحافظة فارغة'],
  [new DOMException('Permission denied', 'NotAllowedError'), 'لا يمكن قراءة الحافظة؛ اسمح للمتصفح بالوصول إليها أو الصق مباشرة في حقل الإدخال'],
] as const)('剪贴板为空或无权限时只显示短提示 %s', async (result, message) => {
  render()
  if (typeof result === 'string') readText.mockResolvedValueOnce(result)
  else readText.mockRejectedValueOnce(result)
  await click('لصق من الحافظة واستيراد')
  expect(useStore.getState().showToast).toHaveBeenCalledExactlyOnceWith(message, 'error')
  expect(useStore.getState().confirmDialog).toBeNull()
})
