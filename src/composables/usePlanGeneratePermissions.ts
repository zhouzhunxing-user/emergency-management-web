import { computed, type Ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import type { PlanScopeSummary } from '@/types/plan'

/** 方案生成页权限判定：集中维护按钮可见性与只读约束，行为与原页面一致 */
export function usePlanGeneratePermissions(scopeSummary: Ref<PlanScopeSummary | undefined>) {
  const authStore = useAuthStore()
  const can = (permission: string) => authStore.hasPermission(permission)
  const writable = computed(() => !authStore.readOnly)
  const canCreateEvent = computed(() => writable.value && can('plan:event:create'))
  /** 模拟外部推送入口：仅联调环境开启且具备登记事件权限时显示 */
  const canSimulatePush = computed(() => canCreateEvent.value && !!scopeSummary.value?.demoEnabled)
  const canEditEvent = computed(
    () =>
      writable.value &&
      (can('plan:event:create') || can('plan:event:confirm') || can('plan:event:generate')),
  )
  const canConfirm = computed(() => writable.value && can('plan:event:confirm'))
  const canGenerate = computed(() => writable.value && can('plan:event:generate'))
  const canPush = computed(() => writable.value && can('plan:event:push'))
  const canStartEvent = computed(
    () =>
      writable.value &&
      (can('plan:event:close') || can('plan:event:push') || can('plan:event:generate')),
  )
  const canCancelEvent = computed(
    () =>
      writable.value &&
      (can('plan:event:close') || can('plan:event:confirm') || can('plan:event:create')),
  )
  const canClose = computed(() => writable.value && can('plan:event:close'))
  const canEditOutcome = computed(() => writable.value && can('event:outcome:edit'))
  /** 过程附件上传权限：战时处置与调度环节均可上传现场视频、调度指令、轨迹等附件 */
  const canEventUpload = computed(
    () =>
      writable.value &&
      (can('plan:event:generate') || can('plan:event:push') || can('plan:event:close')),
  )
  const canTraceView = computed(() => can('plan:trace:view'))

  return {
    can,
    writable,
    canCreateEvent,
    canSimulatePush,
    canEditEvent,
    canConfirm,
    canGenerate,
    canPush,
    canStartEvent,
    canCancelEvent,
    canClose,
    canEditOutcome,
    canEventUpload,
    canTraceView,
  }
}
