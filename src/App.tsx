import { createPortal } from 'react-dom'
import { useEffect, useState } from 'react'
import { initStore, setPresetImportedSettings, syncCloudData, useStore } from './store'
import { isPresetConfigOnlyEnabled } from './lib/presetConfig'
import { hasSyncContentSelected, validateSyncConnectionConfig } from './lib/syncConfig'
import { clearUrlSettingParams, hasUrlSettingParams } from './lib/urlSettings'
import { createDefaultDeploymentProfile, hasDefaultPresetConfig } from './providers/profileConfig'
import { getCustomProviderConfigUrl, hasEmbeddedDefaultConfig, loadCustomProviderSettingsFromUrl, loadEmbeddedDefaultConfig } from './lib/customProviderConfigUrl'
import { createErrorDialog } from './lib/errorDialog'
import { setPresetConfig } from './lib/presetConfig'
import { useDockerApiUrlMigrationNotice } from './hooks/useDockerApiUrlMigrationNotice'
import { useAppFonts } from './hooks/useAppFonts'
import { useColorMode } from './hooks/useColorMode'
import { useCloseConfirm } from './hooks/useCloseConfirm'
import { promptImportLink, useImportLinks } from './hooks/useImportLinks'
import { useAutoUpdateCheck } from './hooks/useReleaseUpdates'
import { useSaveLocationPrompt } from './hooks/useSaveLocationPrompt'
import { usePrivacyModeShortcut } from './hooks/usePrivacyMode'
import Header from './components/Header'
import SearchBar from './components/SearchBar'
import TaskGrid from './components/TaskGrid'
import AgentWorkspace from './components/AgentWorkspace'
import InputBar from './components/InputBar'
import DetailModal from './components/DetailModal'
import Lightbox from './components/Lightbox'
import SettingsModal from './components/SettingsModal'
import UpdateModal from './components/UpdateModal'
import ConfirmDialog from './components/ConfirmDialog'
import DataProgressDialog from './components/DataProgressDialog'
import Toast from './components/Toast'
import DbBlockedNotice from './components/DbBlockedNotice'
import MaskEditorModal from './components/MaskEditorModal'
import SketchBoardModal from './components/SketchBoardModal'
import TitleBar from './components/TitleBar'
import ImageContextMenu from './components/ImageContextMenu'
import SupportPromptModal from './components/SupportPromptModal'
import AnnouncementModal from './components/AnnouncementModal'
import { preloadMarkdownRenderer } from './components/MarkdownRenderer'
import { SKILL_LABEL } from './components/settings/SkillSettingsSection'
import { FavoriteCollectionPickerModal, FavoriteCollectionsView, ManageCollectionsModal } from './components/FavoriteCollections'
import { showStartupNotices, type NoticeSection } from './components/startupNotice'
import { useGlobalClickSuppression } from './lib/clickSuppression'
import { takeDataDirNotice } from './lib/dbTauri'
import { installCliBridge } from './lib/cliBridge'
import { isTauri, TITLEBAR_HEIGHT } from './lib/platform'
import { setSaveToDefaultDir } from './lib/saveFile'
import { setTauriLogEnabled } from './lib/tauriLog'
import { getSkillInfo, installSkill } from './lib/tauriSkill'
import { getTauriStorageLoadError } from './lib/tauriStorage'

let defaultConfigImportStarted = false

export default function App() {
  const appMode = useStore((s) => s.appMode)
  const filterFavorite = useStore((s) => s.filterFavorite)
  const activeFavoriteCollectionId = useStore((s) => s.activeFavoriteCollectionId)
  const writeLogFile = useStore((s) => s.settings.writeLogFile)
  const saveLocationMode = useStore((s) => s.settings.saveLocationMode)
  const autoCheckUpdate = useStore((s) => s.settings.autoCheckUpdate)
  const privacyModeEpoch = useStore((s) => s.privacyModeEpoch)
  const settingsModalEpoch = useStore((s) => s.settingsModalEpoch)
  const [startupImportDone, setStartupImportDone] = useState(false)
  useDockerApiUrlMigrationNotice()
  useAppFonts()
  useColorMode()
  useGlobalClickSuppression()
  useCloseConfirm()
  useSaveLocationPrompt()
  useAutoUpdateCheck(autoCheckUpdate)
  usePrivacyModeShortcut()
  // 运行中的链接导入要等启动时的预置配置写入完，否则会被启动流程覆盖
  useImportLinks(startupImportDone)

  useEffect(() => {
    if (isTauri) return installCliBridge()
  }, [])

  useEffect(() => {
    if (!isTauri) return
    // 安装的 Skill 是复制过去的，不会随客户端升级；启动时把内容已过时的更新为当前版本，未安装的不处理
    void getSkillInfo()
      .then(async (info) => {
        const outdated = info.skills.filter((s) => s.state === 'outdated')
        if (!outdated.length) return
        // 各处分别更新，一处失败不影响另一处；失败时原有的 Skill 保持不变
        const failed: string[] = []
        for (const s of outdated) {
          try {
            await installSkill(s.id)
          } catch (err) {
            console.warn(`فشل التحديث التلقائي لـ ${SKILL_LABEL[s.id]} لـ Skill:`, err)
            failed.push(SKILL_LABEL[s.id])
          }
        }
        useStore.getState().showToast(
          failed.length ? `فشل التحديث التلقائي لـ Skill (${failed.join('、')})، يمكنك التحديث يدويًا في "الإعدادات → Skill"` : 'تم تحديث Skill إلى الإصدار الحالي',
          failed.length ? 'error' : 'success',
        )
      })
      .catch((err) => console.warn('فشل في قراءة حالة تثبيت Skill:', err))
  }, [])

  useEffect(() => {
    if (!('requestIdleCallback' in window)) {
      const timer = setTimeout(preloadMarkdownRenderer, 1_000)
      return () => clearTimeout(timer)
    }
    const id = window.requestIdleCallback(preloadMarkdownRenderer, { timeout: 3_000 })
    return () => window.cancelIdleCallback(id)
  }, [])

  useEffect(() => {
    if (!isTauri) return
    // 启动时的提示合并到一个弹窗中，避免后到的覆盖先到的：存储无法使用的原因，以及更改数据目录的结果
    void takeDataDirNotice()
      .catch((err) => {
        console.error('فشل في قراءة موجه دليل البيانات:', err)
        return { notices: [], custom: false }
      })
      .then(({ notices, custom }) => {
        const state = useStore.getState()
        const success = notices.find((notice) => notice.kind === 'success')
        if (success) state.showToast(success.message, 'success')
        const sections: NoticeSection[] = []
        const err = getTauriStorageLoadError()
        if (err) {
          // unavailable 涵盖目录不可写、数据库版本过高、版本信息损坏、无法打开数据库等，按 Rust 侧的说明区分建议
          const unavailable = err.code === 'unavailable'
          const advice = !unavailable
            ? 'حدث خطأ أثناء قراءة الإعدادات. قد تكون قاعدة البيانات تالفة. يمكنك محاولة تصدير النسخة الاحتياطية في "الإعدادات → إدارة البيانات" أولاً، ثم الإبلاغ عن المشكلة.'
            : err.message.includes('غير قابل للكتابة')
              ? custom
                ? 'يرجى تغيير دليل البيانات إلى موقع لديه إذن الكتابة في "الإعدادات → إدارة البيانات".'
                : 'قد يتم تثبيته في موقع يتطلب حقوق المسؤول، مثل C:\\Program Files. يمكنك إعادة التثبيت إلى موقع آخر أو تغيير دليل البيانات في "الإعدادات → إدارة البيانات".'
              : err.message.includes('أحدث من إصدار التطبيق')
                ? 'يتم إنشاء دليل البيانات بواسطة إصدار أحدث من العميل. يرجى الترقية إلى أحدث إصدار من العميل قبل فتحه.'
                : 'قد تكون قاعدة البيانات مشغولة ببرامج أخرى أو تالفة. أغلق البرامج ذات الصلة، وأعد تشغيلها وحاول مرة أخرى.'
          sections.push({
            title: 'تعذّر حفظ البيانات',
            message: unavailable
              ? 'لا يمكن استخدام دليل البيانات. لن يتم حفظ هذا التغيير.'
              : 'فشل في قراءة الإعدادات. الإعدادات الحالية هي الإعدادات الافتراضية. لن يتم حفظ هذا التغيير.',
            details: [`السبب: ${err.message}`, advice],
          })
        }
        sections.push(...notices.filter((notice) => notice.kind === 'warning'))
        showStartupNotices(sections)
      })
  }, [])

  useEffect(() => {
    if (isTauri) setTauriLogEnabled(writeLogFile)
  }, [writeLogFile])

  useEffect(() => {
    // 网页版始终由浏览器下载，忽略备份中带来的该设置
    setSaveToDefaultDir(isTauri && saveLocationMode === 'default')
  }, [saveLocationMode])

  useEffect(() => {
    if (defaultConfigImportStarted) return
    defaultConfigImportStarted = true

    // 链接中的设置参数先取出留待确认，再立即从地址栏清除，避免刷新后再次提示或密钥留在地址栏
    const searchParams = new URLSearchParams(window.location.search)
    const importParams = hasUrlSettingParams(searchParams) ? new URLSearchParams(searchParams) : null
    if (importParams) {
      clearUrlSettingParams(searchParams)
      const nextSearch = searchParams.toString()
      window.history.replaceState(null, '', `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`)
    }

    const customProviderConfigUrl = getCustomProviderConfigUrl()
    const embeddedDefaultConfig = hasEmbeddedDefaultConfig()
    void initStore(async () => {
      const state = useStore.getState()
      const importedSettings = embeddedDefaultConfig
        ? loadEmbeddedDefaultConfig()
        : customProviderConfigUrl
          ? await loadCustomProviderSettingsFromUrl(customProviderConfigUrl)
          : hasDefaultPresetConfig()
            ? { customProviders: [], profiles: [{ ...createDefaultDeploymentProfile(), isDefault: true }] }
            : null
      setPresetConfig(importedSettings)

      if (importedSettings) {
        await setPresetImportedSettings(importedSettings)
      } else if (state.previousPresetConfig) {
        await setPresetImportedSettings({ customProviders: [], profiles: [] })
      }

      const syncedState = useStore.getState()
      if (!importedSettings) {
        useStore.setState({ dismissedPresetProfileIds: [], dismissedPresetProviderIds: [] })
        if (syncedState.settings.profiles.some((profile) => profile.isDefault)) {
          syncedState.setSettings({
            profiles: syncedState.settings.profiles.map((profile) => profile.isDefault ? { ...profile, isDefault: undefined } : profile),
          })
        }
      }
    })
      .then(() => {
        if (importParams) {
          promptImportLink(importParams, true)
          return
        }
        const state = useStore.getState()
        if (
          state.syncConfig.enabled
          && state.syncConfig.autoSyncOnStartup
          && !state.confirmDialog
          && !validateSyncConnectionConfig(state.syncConfig)
          && hasSyncContentSelected(state.syncConfig, isPresetConfigOnlyEnabled())
        ) {
          void syncCloudData({ reason: 'startup' })
        }
      })
      .catch((error) => {
        console.warn('فشل تحميل التكوين عند بدء التشغيل', error)
        setPresetConfig(useStore.getState().previousPresetConfig)
        useStore.getState().setConfirmDialog(createErrorDialog('فشل تحميل التكوين المسبق', error, 'فشل تحميل التكوين أثناء بدء التشغيل وتم الاحتفاظ بالتكوين الأصلي المعين مسبقًا.'))
      })
      .finally(() => {
        // 不等待用户确认，客户端的剪贴板和 deep link 监听依赖它
        setStartupImportDone(true)
      })
  }, [])

  useEffect(() => {
    const preventPageImageDrag = (e: DragEvent) => {
      if ((e.target as HTMLElement | null)?.closest('img')) {
        e.preventDefault()
      }
    }

    document.addEventListener('dragstart', preventPageImageDrag)
    return () => document.removeEventListener('dragstart', preventPageImageDrag)
  }, [])

  // 进入隐私模式时重新挂载带有内部弹窗或菜单的组件，直接丢弃其中未保存的内容
  return (
    <>
      <div data-page-scroll>
        <Header />
        {appMode === 'agent' ? (
          <AgentWorkspace />
        ) : (
          <main data-home-main data-drag-select-surface className="pb-48">
            <div className="safe-area-x max-w-7xl mx-auto">
              <SearchBar />
              {filterFavorite && !activeFavoriteCollectionId ? <FavoriteCollectionsView /> : <TaskGrid />}
            </div>
          </main>
        )}
      </div>
      <InputBar key={`input-${privacyModeEpoch}`} />
      <DetailModal key={`detail-${privacyModeEpoch}`} />
      <Lightbox key={`lightbox-${privacyModeEpoch}`} />
      <SettingsModal key={`settings-${settingsModalEpoch}`} />
      <UpdateModal />
      <DataProgressDialog />
      <ConfirmDialog />
      <SupportPromptModal />
      {/* 等启动时的任务加载和预置配置导入完成，再按图片数量等条件筛选公告 */}
      <AnnouncementModal ready={startupImportDone} />
      <FavoriteCollectionPickerModal />
      <ManageCollectionsModal />
      <MaskEditorModal key={`mask-${privacyModeEpoch}`} />
      <SketchBoardModal key={`sketch-${privacyModeEpoch}`} />
      <ImageContextMenu key={`menu-${privacyModeEpoch}`} />
      {createPortal(<>
        <Toast />
        <DbBlockedNotice />
        {TITLEBAR_HEIGHT > 0 && <TitleBar />}
      </>, document.body)}
    </>
  )
}
