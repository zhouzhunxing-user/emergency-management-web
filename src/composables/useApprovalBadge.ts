import { ref } from 'vue'
import { getApprovalTodoCount } from '@/api/approval'

/** 全局共享的「待我审批」红点计数，供侧边栏菜单角标与审批面板实时联动 */
export const approvalTodoCount = ref(0)

export function setApprovalTodoCount(count: number) {
  approvalTodoCount.value = Math.max(0, Number(count) || 0)
}

export async function refreshApprovalTodoCount() {
  try {
    const res = await getApprovalTodoCount()
    setApprovalTodoCount(res?.count ?? 0)
  } catch {
    /* 静默降级，不打断页面主流程 */
  }
}
