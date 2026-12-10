import { useStore } from '../../store'
import { FavoriteCollectionListModal } from './FavoriteCollectionListModal'

export function ManageCollectionsModal() {
  const open = useStore((s) => s.isManageCollectionsModalOpen)
  const closeManage = useStore((s) => s.closeManageCollectionsModal)

  return (
    <FavoriteCollectionListModal
      open={open}
      onClose={closeManage}
      title="إدارة مجموعات المفضلة"
      description="إدارة قائمة المفضلة لديك والفرز هنا."
    />
  )
}
