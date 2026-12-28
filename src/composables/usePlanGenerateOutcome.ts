import { ref, type Ref } from 'vue'
import { getEventOutcome } from '@/api/event'
import type { EventOutcome } from '@/types/event'
import type { PlanEvent } from '@/types/plan'

/** 方案生成页处置结果：加载、登记弹窗开关与保存后刷新 */
export function usePlanGenerateOutcome(options: {
  currentEvent: Ref<PlanEvent | undefined>
  loadDetail: (eventId: number) => Promise<void>
  loadEvents: () => Promise<void>
}) {
  const { currentEvent, loadDetail, loadEvents } = options
  const outcome = ref<EventOutcome>()
  const outcomeDialog = ref(false)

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

  async function onOutcomeSaved(eventId: number) {
    await loadDetail(eventId)
    await loadEvents()
  }

  return {
    outcome,
    outcomeDialog,
    loadOutcome,
    openOutcome,
    onOutcomeSaved,
  }
}
