// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TaskRecord } from '../types'

const calls = vi.hoisted(() => [] as string[])
const installUpdate = vi.hoisted(() => vi.fn(async () => { calls.push('install') }))
const downloadUpdate = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => {}))
const getReadyUpdate = vi.hoisted(() => vi.fn(async (): Promise<string | null> => null))

vi.mock('../lib/clientUpdate', () => ({
  downloadUpdate,
  getReadyUpdate,
  installUpdate,
}))
vi.mock('../lib/tauriStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/tauriStorage')>()),
  flushTauriStorageBeforeExit: vi.fn(async () => { calls.push('flush') }),
}))

const { requestClientUpdateInstall, startClientUpdateDownload, startClientUpdateInstall, useClientUpdate } = await import('./useClientUpdate')
const { useStore } = await import('../store')

const runningTask = { id: 't', status: 'running', prompt: 'p' } as TaskRecord

describe('client update install', () => {
  beforeEach(() => {
    calls.length = 0
    installUpdate.mockClear()
    downloadUpdate.mockClear()
    useClientUpdate.setState({ status: 'ready', readyVersion: '1.2.0' })
    useStore.setState({ tasks: [], agentConversations: [], batchProgress: null, confirmDialog: null, toast: null })
  })

  it('安装前先写入尚未保存的设置', async () => {
    await startClientUpdateInstall()
    expect(calls).toEqual(['flush', 'install'])
  })

  it('没有进行中的操作且已下载最新版本时直接安装', async () => {
    requestClientUpdateInstall('1.2.0')
    await vi.waitFor(() => expect(installUpdate).toHaveBeenCalled())
    expect(useStore.getState().confirmDialog).toBeNull()
  })

  it('有进行中的任务或批量未全部开始时先确认，确认后才安装', async () => {
    useStore.setState({ tasks: [runningTask] })
    requestClientUpdateInstall('1.2.0')
    const dialog = useStore.getState().confirmDialog
    expect(dialog?.message).toContain('مقاطعة هذه العمليات')
    expect(installUpdate).not.toHaveBeenCalled()
    dialog?.action?.()
    await vi.waitFor(() => expect(calls).toEqual(['flush', 'install']))

    useStore.setState({ tasks: [], batchProgress: { total: 3, started: 1, finished: 0 }, confirmDialog: null })
    requestClientUpdateInstall('1.2.0')
    expect(useStore.getState().confirmDialog?.title).toBe('تثبيت التحديثات')
  })

  it('已下载的版本过旧时，取消保留安装包，也可改为下载新版本', async () => {
    requestClientUpdateInstall('1.3.0')
    const buttons = useStore.getState().confirmDialog?.buttons ?? []
    expect(buttons.map((b) => b.label)).toEqual(['إلغاء', 'تحميل النسخة الجديدة', 'متابعة التثبيت'])
    buttons[0].action()
    expect(useClientUpdate.getState()).toMatchObject({ status: 'ready', readyVersion: '1.2.0' })
    expect(installUpdate).not.toHaveBeenCalled()
    buttons[1].action()
    expect(downloadUpdate).toHaveBeenCalledWith('1.3.0', expect.any(Function))
  })

  it('已下载的版本过旧且有进行中的操作时，提醒会中断并以警示色显示“继续安装”', () => {
    useStore.setState({ tasks: [runningTask] })
    requestClientUpdateInstall('1.3.0')
    const dialog = useStore.getState().confirmDialog
    expect(dialog?.message.split('\n\n')).toEqual(['أحدث إصدار هو v 1.3.0، والإصدار الذي تم تنزيله هو v 1.2.0. ', 'توجد حالياً مهمة أو عملية بيانات قيد التقدم.', 'سيؤدي تثبيت التحديث إلى إيقاف تشغيل العميل ومقاطعة هذه العمليات.'])
    expect(dialog?.buttons?.find((b) => b.label === 'متابعة التثبيت')?.tone).toBe('warning')
  })

  it('下载失败后用错误提示显示原因，并按磁盘上的实际情况显示安装包状态', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    downloadUpdate.mockRejectedValueOnce(new Error('网络错误'))
    getReadyUpdate.mockResolvedValueOnce('1.2.0')
    await startClientUpdateDownload('1.3.0')
    expect(useClientUpdate.getState()).toMatchObject({ status: 'ready', readyVersion: '1.2.0' })
    expect(useStore.getState().toast).toMatchObject({ message: '网络错误', type: 'error' })
  })

  it('安装失败后用错误提示显示原因，按钮恢复为可重试', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    installUpdate.mockRejectedValueOnce(new Error('安装程序文件被占用，请稍后重试'))
    getReadyUpdate.mockResolvedValueOnce('1.2.0')
    await startClientUpdateInstall()
    expect(useClientUpdate.getState().status).toBe('ready')
    expect(useStore.getState().toast).toMatchObject({ message: '安装程序文件被占用，请稍后重试', type: 'error' })
  })
})
