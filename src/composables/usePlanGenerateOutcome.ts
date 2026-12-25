import { ref, type Ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { confirmEventOutcome, getEventOutcome } from '@/api/event'
import type { EventOutcome } from '@/types/event'
import type { PlanEvent } from '@/types/plan'

/** 方案生成页处置结果：加载、登记弹窗开关、确认与保存后刷新 */
export function usePlanGenerateOutcome(options: {
  currentEvent: Ref<PlanEvent | undefined>
  loadDetail: (eventId: number) => Promise<void>
  loadEvents: () => Promise<void>
}) {
  const { currentEvent, loadDetail, loadEvents } = options
  const outcome = ref<EventOutcome>()
  const outcomeDialog = ref(false)
  const outcomeSaving = ref(false)

  async function loadOutcome(eventId: number) {
    try {
      outcome.value = (await getEventOutcome(eventId)) || undefined
    } catch {
      outcome.value = undefined
    }
  }

  function openOutcome() {
    if (!currentEvent.value) return
    outcomeDialog.value = true
  }

  async function confirmOutcome() {
    const outcomeId = outcome.value?.outcomeId
    const eventId = currentEvent.value?.eventId
    if (!outcomeId || !eventId) return
    const confirmed = await ElMessageBox.confirm(
      '确认处置结果？确认后可用于评估与统计。',
      '确认处置结果',
      { type: 'warning' },
    ).catch(() => false)
    if (!confirmed) return
    outcomeSaving.value = true
    try {
      await confirmEventOutcome(outcomeId)
      ElMessage.success('处置结果已确认')
      await loadDetail(eventId)
    } catch {
      /* request 层提示 */
    } finally {
      outcomeSaving.value = false
    }
  }

  async function onOutcomeSaved(eventId: number) {
    await loadDetail(eventId)
    await loadEvents()
  }

  return {
    outcome,
    outcomeDialog,
    outcomeSaving,
    loadOutcome,
    openOutcome,
    confirmOutcome,
    onOutcomeSaved,
  }
}
