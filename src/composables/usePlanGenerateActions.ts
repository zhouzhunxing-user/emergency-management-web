import { ElMessage, ElMessageBox } from 'element-plus'
import type { ComputedRef, Ref } from 'vue'
import {
  adjustPlanDisposal,
  cancelPlanEvent,
  closePlanEvent,
  deletePlanEvent,
  generatePlanDisposal,
  getPlanEvent,
  getPlanLinkOptions,
  pushPlanEvent,
  startPlanEvent,
} from '@/api/plan'
import type { EventOutcome } from '@/types/event'
import type {
  PlanDisposal,
  PlanDisposalAdjustRequest,
  PlanEvent,
  PlanEventDetail,
  PlanEventMatches,
  PlanLinkOptions,
  PlanMatchCandidate,
  PlanSimulatePushResult,
} from '@/types/plan'

/** 方案生成页事件动作：生成/调整/推送/作废/闭环/登记保存后刷新，行为与原页面一致 */
export function usePlanGenerateActions(options: {
  currentEvent: Ref<PlanEvent | undefined>
  detail: Ref<PlanEventDetail | undefined>
  matches: Ref<PlanEventMatches | undefined>
  events: Ref<PlanEvent[]>
  outcome: Ref<EventOutcome | undefined>
  selectedCandidateKey: Ref<string | undefined>
  selectedCandidate: ComputedRef<PlanMatchCandidate | undefined>
  disposal: ComputedRef<PlanDisposal | undefined>
  canEditOutcome: ComputedRef<boolean>
  submitting: Ref<boolean>
  adjustNote: Ref<string>
  adjustDialogVisible: Ref<boolean>
  linkOptions: Ref<PlanLinkOptions>
  loadDetail: (eventId: number) => Promise<void>
  loadMatches: () => Promise<void>
  loadEvents: () => Promise<void>
  loadKpi: () => Promise<void>
  selectEvent: (row: PlanEvent) => Promise<void>
}) {
  const {
    currentEvent,
    detail,
    matches,
    events,
    outcome,
    selectedCandidateKey,
    selectedCandidate,
    disposal,
    canEditOutcome,
    submitting,
    adjustNote,
    adjustDialogVisible,
    linkOptions,
    loadDetail,
    loadMatches,
    loadEvents,
    loadKpi,
    selectEvent,
  } = options

  async function onEventSaved(payload: { eventId: number; editing: boolean }) {
    if (payload.editing) {
      await loadEvents()
      await loadKpi()
      await loadDetail(payload.eventId)
      await loadMatches()
      return
    }
    await loadEvents()
    await loadKpi()
    const created = events.value.find((item) => item.eventId === payload.eventId)
    if (created) {
      await selectEvent(created)
    }
  }

  async function onSimulated(result: PlanSimulatePushResult) {
    await Promise.all([loadEvents(), loadKpi()])
    let created = events.value.find((item) => item.eventId === result.eventId)
    if (!created) {
      const fresh = await getPlanEvent(result.eventId)
      created = fresh.event
      events.value = [created, ...events.value.filter((item) => item.eventId !== result.eventId)]
    }
    await selectEvent(created)
  }

  async function doGenerate() {
    const eventId = currentEvent.value?.eventId
    if (!eventId) return
    const candidate = selectedCandidate.value
    if (!candidate) {
      ElMessage.warning('请先选择匹配的已发布预案或模板')
      return
    }
    const isReplace = !!disposal.value
    const sourceText = candidate.sourceType === 'PLAN' ? '已发布预案' : '已发布模板'
    const confirmed = await ElMessageBox.confirm(
      isReplace
        ? `将按所选${sourceText}「${candidate.name}」覆盖当前草稿方案，是否继续？`
        : `将基于所选${sourceText}「${candidate.name}」生成处置方案并自动关联人员与物资，是否继续？`,
      isReplace ? '切换并重新生成方案' : '生成处置方案',
      { type: 'warning' },
    ).catch(() => false)
    if (!confirmed) return
    submitting.value = true
    try {
      await generatePlanDisposal(eventId, {
        planId: candidate.sourceType === 'PLAN' ? candidate.planId : undefined,
        templateId: candidate.sourceType === 'TEMPLATE' ? candidate.templateId : undefined,
      })
      ElMessage.success('处置方案已生成')
      await loadDetail(eventId)
      await loadMatches()
      await loadEvents()
      await loadKpi()
    } catch {
      /* request 层提示 */
    } finally {
      submitting.value = false
    }
  }

  async function openAdjustDialog() {
    if (!disposal.value) return
    if (!linkOptions.value.materials.length && !linkOptions.value.staff.length) {
      try {
        linkOptions.value = await getPlanLinkOptions()
      } catch {
        linkOptions.value = { materials: [], staff: [], teams: [] }
      }
    }
    adjustDialogVisible.value = true
  }

  async function submitAdjustDialog(payload: PlanDisposalAdjustRequest) {
    const eventId = currentEvent.value?.eventId
    if (!eventId) return
    const badResource = (payload.resources || [])
      .filter((row) => String(row.name || '').trim())
      .find((row) => !Number(row.qty) || Number(row.qty) <= 0)
    if (badResource) {
      ElMessage.warning('请填写大于 0 的物资需求数量')
      return
    }
    submitting.value = true
    try {
      await adjustPlanDisposal(eventId, {
        note: payload.note?.trim() || undefined,
        nodes: payload.nodes,
        tasks: payload.tasks,
        resources: payload.resources,
        staff: payload.staff,
      })
      ElMessage.success('方案调整已保存')
      adjustDialogVisible.value = false
      await loadDetail(eventId)
    } catch {
      /* request 层提示 */
    } finally {
      submitting.value = false
    }
  }

  async function submitAdjust() {
    const eventId = currentEvent.value?.eventId
    if (!eventId) return
    if (!adjustNote.value.trim()) {
      ElMessage.warning('请填写调整说明')
      return
    }
    submitting.value = true
    try {
      await adjustPlanDisposal(eventId, { note: adjustNote.value.trim() })
      ElMessage.success('调整记录已保存')
      adjustNote.value = ''
      await loadDetail(eventId)
    } catch {
      /* request 层提示 */
    } finally {
      submitting.value = false
    }
  }

  async function doPush() {
    const eventId = currentEvent.value?.eventId
    if (!eventId) return
    const confirmed = await ElMessageBox.confirm(
      '确认推送处置方案？推送后方案不可再修改，并生成推送回执。',
      '确认并推送',
      { type: 'warning' },
    ).catch(() => false)
    if (!confirmed) return
    submitting.value = true
    try {
      const receipt = await pushPlanEvent(eventId)
      await ElMessageBox.alert(receipt || '处置方案已推送', '推送回执', {
        type: 'success',
      }).catch(() => undefined)
      await loadDetail(eventId)
      await loadEvents()
      await loadKpi()
    } catch {
      /* request 层提示 */
    } finally {
      submitting.value = false
    }
  }

  async function doStart() {
    const eventId = currentEvent.value?.eventId
    if (!eventId) return
    const res = await ElMessageBox.prompt(
      '适用于小微或暂无适用预案的事件，跳过方案生成直接进入处置与结果登记（选填处置说明）：',
      '无方案直处',
      { inputPlaceholder: '如：路巡人员现场已放锥桶警戒并清障' },
    ).catch(() => null)
    if (!res) return
    const note = res.value?.trim() || undefined
    submitting.value = true
    try {
      await startPlanEvent(eventId, note)
      ElMessage.success('已转入现场处置')
      await loadDetail(eventId)
      await loadEvents()
      await loadKpi()
    } catch {
      /* request 层提示 */
    } finally {
      submitting.value = false
    }
  }

  async function doCancelEvent() {
    const eventId = currentEvent.value?.eventId
    if (!eventId) return
    const res = await ElMessageBox.prompt(
      '作废后事件将标为「已作废」并释放占用人员、排除出统计与待办，请填写作废原因：',
      '误报作废',
      {
        type: 'warning',
        inputPlaceholder: '如：监控误报、重复登记',
        inputValidator: (value) => (value && value.trim() ? true : '请填写作废原因'),
      },
    ).catch(() => null)
    if (!res) return
    submitting.value = true
    try {
      await cancelPlanEvent(eventId, res.value.trim())
      ElMessage.success('事件已作废')
      await loadDetail(eventId)
      await loadEvents()
      await loadKpi()
    } catch {
      /* request 层提示 */
    } finally {
      submitting.value = false
    }
  }

  async function doDeleteEvent() {
    const event = currentEvent.value
    const eventId = event?.eventId
    if (!eventId) return
    const confirmed = await ElMessageBox.confirm(
      `确认删除已作废事件「${event.title}」？删除后将不再在列表中显示。`,
      '删除已作废事件',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' },
    ).catch(() => false)
    if (!confirmed) return
    submitting.value = true
    try {
      await deletePlanEvent(eventId)
      ElMessage.success('已作废事件已删除')
      currentEvent.value = undefined
      detail.value = undefined
      matches.value = undefined
      selectedCandidateKey.value = undefined
      await Promise.all([loadEvents(), loadKpi()])
      if (events.value.length) {
        await selectEvent(events.value[0])
      }
    } catch {
      /* request 层提示 */
    } finally {
      submitting.value = false
    }
  }

  async function doClose() {
    const eventId = currentEvent.value?.eventId
    if (!eventId) return
    const needAutoConfirm = !!outcome.value && outcome.value.confirmed !== 1 && canEditOutcome.value
    const message = !outcome.value
      ? '当前尚未登记处置结果，闭环后仍可随时补填。确认立即闭环该事件？'
      : needAutoConfirm
        ? '将同步确认当前处置结果并完成事件闭环（闭环后自动触发评估并计入统计），是否继续？'
        : '确认事件处置完成并闭环？闭环后将触发评估任务并可沉淀历史案例或预案模板。'
    const confirmed = await ElMessageBox.confirm(message, '事件闭环', { type: 'warning' }).catch(
      () => false,
    )
    if (!confirmed) return
    submitting.value = true
    try {
      await closePlanEvent(eventId, needAutoConfirm)
      ElMessage.success(needAutoConfirm ? '已确认处置结果并完成事件闭环' : '事件已闭环')
      await loadDetail(eventId)
      await loadEvents()
      await loadKpi()
    } catch {
      /* request 层提示 */
    } finally {
      submitting.value = false
    }
  }

  return {
    onEventSaved,
    onSimulated,
    doGenerate,
    openAdjustDialog,
    submitAdjustDialog,
    submitAdjust,
    doPush,
    doStart,
    doCancelEvent,
    doDeleteEvent,
    doClose,
  }
}
