import { type Ref } from 'vue'
import { ElMessage } from 'element-plus'
import { confirmPlanEvent } from '@/api/plan'
import type { PlanEvent } from '@/types/plan'

/** 方案生成页级别确认：内联确认区与调整级别弹窗共用同一份表单与提交逻辑 */
export function usePlanGenerateConfirm(options: {
  currentEvent: Ref<PlanEvent | undefined>
  confirmForm: { level: string; impactDegree: string }
  submitting: Ref<boolean>
  levelDialogVisible: Ref<boolean>
  reloadAfterConfirm: (eventId: number) => Promise<void>
}) {
  const { currentEvent, confirmForm, submitting, levelDialogVisible, reloadAfterConfirm } = options

  function openLevelDialog() {
    if (!currentEvent.value) return
    confirmForm.level = currentEvent.value.level || ''
    confirmForm.impactDegree = currentEvent.value.impactDegree || ''
    levelDialogVisible.value = true
  }

  async function submitConfirm() {
    const eventId = currentEvent.value?.eventId
    if (!eventId) return
    if (!confirmForm.level && !confirmForm.impactDegree) {
      ElMessage.warning('请填写事件级别或影响程度')
      return
    }
    submitting.value = true
    try {
      await confirmPlanEvent(
        eventId,
        confirmForm.level || undefined,
        confirmForm.impactDegree || undefined,
      )
      ElMessage.success(
        currentEvent.value?.status === 'PENDING'
          ? '事件级别已确认，可重新匹配预案'
          : '事件级别已调整并写入时间线留痕',
      )
      levelDialogVisible.value = false
      await reloadAfterConfirm(eventId)
    } catch {
      /* request 层提示 */
    } finally {
      submitting.value = false
    }
  }

  return { openLevelDialog, submitConfirm }
}
