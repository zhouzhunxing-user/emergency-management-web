import { computed, ref, type Ref } from 'vue'
import { getPlanEventMatches } from '@/api/plan'
import type { PlanEvent, PlanEventMatches, PlanMatchCandidate } from '@/types/plan'

/** 方案生成页预案匹配：候选加载与默认选中逻辑，行为与原页面一致 */
export function usePlanGenerateMatch(currentEvent: Ref<PlanEvent | undefined>) {
  const matchesLoading = ref(false)
  const matches = ref<PlanEventMatches>()
  const selectedCandidateKey = ref<string>()
  const selectedCandidate = computed<PlanMatchCandidate | undefined>(() =>
    matches.value?.candidates.find((item) => item.candidateKey === selectedCandidateKey.value),
  )

  async function loadMatches() {
    const eventId = currentEvent.value?.eventId
    if (!eventId) return
    matchesLoading.value = true
    try {
      const data = await getPlanEventMatches(eventId)
      matches.value = data
      const linkedPlanId = data.event.linkedPlanId
      const linkedTemplateId = data.event.linkedTemplateId
      const byPlan = linkedPlanId
        ? data.candidates.find((item) => item.sourceType === 'PLAN' && item.planId === linkedPlanId)
        : undefined
      const byTemplate = linkedTemplateId
        ? data.candidates.find(
            (item) => item.sourceType === 'TEMPLATE' && item.templateId === linkedTemplateId,
          )
        : undefined
      selectedCandidateKey.value =
        byPlan?.candidateKey ?? byTemplate?.candidateKey ?? data.candidates[0]?.candidateKey
    } catch {
      matches.value = undefined
    } finally {
      matchesLoading.value = false
    }
  }

  return { matches, matchesLoading, selectedCandidateKey, selectedCandidate, loadMatches }
}
