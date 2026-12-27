import { ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { deleteExpert, exportExpertDirectory, listExperts } from '@/api/resource'
import type { EmergencyExpert } from '@/types/resource'
import { downloadBlob } from '@/utils/download'

export function useResourceLedgerExpert() {
  const experts = ref<EmergencyExpert[]>([])
  // 全量专家：不受专家页签搜索/审核状态/分页影响，专供队伍专家下拉
  const allExperts = ref<EmergencyExpert[]>([])
  const expertKeyword = ref('')
  const expertField = ref('')
  const expertAudit = ref('')
  const expertPage = ref(1)
  const expertPageSize = ref(20)
  const expertTotal = ref(0)
  const expertDialog = ref(false)
  const editingExpert = ref<EmergencyExpert>()

  function reset() {
    experts.value = []
    allExperts.value = []
    expertDialog.value = false
    editingExpert.value = undefined
  }

  async function loadExperts(reset = true) {
    if (reset) expertPage.value = 1
    try {
      const page = await listExperts({
        keyword: expertKeyword.value.trim(),
        field: expertField.value.trim(),
        auditStatus: expertAudit.value,
        page: expertPage.value,
        pageSize: expertPageSize.value,
      })
      experts.value = page.records
      expertTotal.value = page.total
    } catch {
      experts.value = []
      expertTotal.value = 0
    }
  }

  /** 全量专家（大页拉取），失败静默降级为当前已选值兜底 */
  async function loadAllExperts() {
    try {
      const page = await listExperts({ page: 1, pageSize: 500 })
      allExperts.value = page.records
    } catch {
      allExperts.value = []
    }
  }

  function openExpert(row?: EmergencyExpert) {
    editingExpert.value = row
    expertDialog.value = true
  }

  async function removeExpert(row: EmergencyExpert) {
    const confirmed = await ElMessageBox.confirm(`确认删除专家「${row.expertName}」？`, '删除专家', {
      type: 'warning',
    }).catch(() => false)
    if (!confirmed) return
    try {
      await deleteExpert(row.expertId)
      ElMessage.success('已删除')
      await Promise.all([loadExperts(), loadAllExperts()])
    } catch {
      /* request 层提示 */
    }
  }

  async function exportExperts(format: 'CSV' | 'EXCEL' | 'WORD' | 'PDF' = 'EXCEL') {
    try {
      const blob = await exportExpertDirectory(format)
      const ext =
        format === 'EXCEL' ? 'xlsx' : format === 'WORD' ? 'docx' : format === 'PDF' ? 'pdf' : 'csv'
      downloadBlob(blob, `应急专家通讯录.${ext}`)
    } catch {
      /* request 层提示 */
    }
  }

  return {
    experts,
    allExperts,
    expertKeyword,
    expertField,
    expertAudit,
    expertPage,
    expertPageSize,
    expertTotal,
    expertDialog,
    editingExpert,
    reset,
    loadExperts,
    loadAllExperts,
    openExpert,
    removeExpert,
    exportExperts,
  }
}
