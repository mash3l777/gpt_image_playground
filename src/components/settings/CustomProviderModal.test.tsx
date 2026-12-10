// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CustomProviderDefinition } from '../../types'
import { useStore } from '../../store'
import CustomProviderModal from './CustomProviderModal'

const initial = useStore.getState()
const provider = { id: 'example', name: '示例', submit: { path: 'generate' } }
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
  ['إنشاء واستخدام', null, 'غير قادر على إنشاء موفر مخصص'],
  ['حفظ التغييرات', provider, 'غير قادر على حفظ الموفر المخصص'],
] as const)('手动编辑无效 Manifest 后点击「%s」显示错误原因', async (button, editing, title) => {
  render(editing)
  const field = layer.querySelector('textarea')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, '{}')
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await click(button)
  expect(useStore.getState().confirmDialog).toMatchObject({
    title, message: 'تكوين موفر الخدمة المخصصة غير صالح.', icon: 'error', confirmText: 'حسنًا', showCancel: false,
  })
  expect(useStore.getState().showToast).not.toHaveBeenCalled()
})

it.each([
  ['{', 'تنسيق JSON غير صالح.'],
  ['{}', 'لم يتم التعرف على JSON. الرجاء لصق تكوين موفر الخدمة المخصص.'],
  [JSON.stringify({ ...provider, id: 'new-api' }), 'معرّف المزوّد «new-api» يتعارض مع مزوّد مدمج. عدّل معرّف المزوّد المخصّص والمراجع إليه أو استخدم المزوّد المدمج مباشرة.'],
])('剪贴板导入 %s 时在弹窗中显示完整原因', async (json, message) => {
  render()
  readText.mockResolvedValueOnce(json)
  await click('لصق من الحافظة والاستيراد')
  expect(useStore.getState().confirmDialog).toMatchObject({
    title: 'غير قادر على استيراد مزود الخدمة المخصص', message, icon: 'error', confirmText: 'حسنًا', showCancel: false,
  })
  expect(useStore.getState().showToast).not.toHaveBeenCalled()
})

it.each([
  ['', 'الحافظة فارغة'],
  [new DOMException('Permission denied', 'NotAllowedError'), 'غير قادر على قراءة الحافظة، يرجى السماح للمتصفح بالوصول إلى الحافظة، أو اللصق مباشرة في مربع الإدخال'],
] as const)('剪贴板为空或无权限时只显示短提示 %s', async (result, message) => {
  render()
  if (typeof result === 'string') readText.mockResolvedValueOnce(result)
  else readText.mockRejectedValueOnce(result)
  await click('لصق من الحافظة والاستيراد')
  expect(useStore.getState().showToast).toHaveBeenCalledExactlyOnceWith(message, 'error')
  expect(useStore.getState().confirmDialog).toBeNull()
})
