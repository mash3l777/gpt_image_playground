import { useStore } from '../../store'
import { FavoriteCollectionListModal } from './FavoriteCollectionListModal'

export function ManageCollectionsModal() {
  const open = useStore((s) => s.isManageCollectionsModalOpen)
  const closeManage = useStore((s) => s.closeManageCollectionsModal)

  return (
    <FavoriteCollectionListModal
      open={open}
      onClose={closeManage}
      title="إدارة المجموعات"
      description="在这里管理你的收藏夹列表及排序。"
    />
  )
}
