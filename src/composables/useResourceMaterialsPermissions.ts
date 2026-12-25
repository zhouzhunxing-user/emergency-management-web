import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'

/** 物资管理页权限派生：与页面原有判断保持完全一致 */
export function useResourceMaterialsPermissions() {
  const authStore = useAuthStore()
  const can = (permission: string) => authStore.hasPermission(permission)
  const readOnly = computed(() => authStore.readOnly)
  const canWrite = (permission: string) => !readOnly.value && can(permission)
  const canMaterialCreate = computed(() => canWrite('resource:material:create'))
  const canMaterialEdit = computed(() => canWrite('resource:material:edit'))
  const canMaterialDelete = computed(() => canWrite('resource:material:delete'))
  const canMaterialExport = computed(() => can('resource:material:export'))
  const canMaterialImport = computed(() => canWrite('resource:material:import'))
  const canStockIn = computed(() => canWrite('resource:stock:in'))
  const canStockOut = computed(() => canWrite('resource:stock:out'))
  const canStockApprove = computed(() => canWrite('resource:stock:approve'))
  const canTransferCreate = computed(() => canWrite('resource:transfer:create'))
  const canTransferApprove = computed(() => canWrite('resource:transfer:approve'))
  const canTransferOutbound = computed(() => canWrite('resource:transfer:outbound'))
  const canTransferSign = computed(() => canWrite('resource:transfer:sign'))
  const canTransferReturn = computed(() => canWrite('resource:transfer:return'))
  const canTransferException = computed(() => canWrite('resource:transfer:exception'))
  const canCheckCreate = computed(() => canWrite('resource:check:create'))
  const canCheckApprove = computed(() => canWrite('resource:check:approve'))
  const currentOrgId = computed(() => authStore.userInfo?.currentOrgId)
  const currentUserId = computed(() => authStore.userInfo?.user.userId)
  const canWarehouseManage = computed(() => canWrite('resource:warehouse:edit'))
  const canCategoryManage = computed(() => canWrite('resource:category:edit'))

  return {
    authStore,
    readOnly,
    canMaterialCreate,
    canMaterialEdit,
    canMaterialDelete,
    canMaterialExport,
    canMaterialImport,
    canStockIn,
    canStockOut,
    canStockApprove,
    canTransferCreate,
    canTransferApprove,
    canTransferOutbound,
    canTransferSign,
    canTransferReturn,
    canTransferException,
    canCheckCreate,
    canCheckApprove,
    currentOrgId,
    currentUserId,
    canWarehouseManage,
    canCategoryManage,
  }
}
