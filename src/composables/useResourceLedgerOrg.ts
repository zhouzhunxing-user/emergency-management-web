import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import {
  deleteOrgLink,
  deleteResourceOrg,
  downloadResourceOrgTemplate,
  exportResourceOrgs,
  importResourceOrgs,
  listOrgLinks,
  listResourceOrgs,
} from '@/api/resource'
import type { EmergencyOrg, EmergencyOrgLink } from '@/types/resource'
import { downloadBlob } from '@/utils/download'

export function useResourceLedgerOrg(canImport: () => boolean) {
  const orgKeyword = ref('')
  const orgType = ref('')
  const orgAudit = ref('')
  const orgs = ref<EmergencyOrg[]>([])
  const allOrgs = ref<EmergencyOrg[]>([])
  const orgPage = ref(1)
  const orgPageSize = ref(20)
  const pagedOrgs = computed(() =>
    orgs.value.slice((orgPage.value - 1) * orgPageSize.value, orgPage.value * orgPageSize.value),
  )
  const orgDialog = ref(false)
  const editingOrg = ref<EmergencyOrg>()
  const orgLinks = ref<EmergencyOrgLink[]>([])
  const linkDialog = ref(false)
  const editingLink = ref<EmergencyOrgLink>()

  function reset() {
    orgs.value = []
    allOrgs.value = []
    orgLinks.value = []
    orgDialog.value = false
    linkDialog.value = false
    editingOrg.value = undefined
    editingLink.value = undefined
  }

  function resetOrgs() {
    orgKeyword.value = ''
    orgType.value = ''
    orgAudit.value = ''
    void loadOrgs()
  }

  async function loadOrgs() {
    orgPage.value = 1
    try {
      orgs.value = await listResourceOrgs({
        keyword: orgKeyword.value.trim(),
        orgType: orgType.value,
        auditStatus: orgAudit.value,
      })
    } catch {
      orgs.value = []
    }
  }

  async function loadAllOrgs() {
    try {
      allOrgs.value = await listResourceOrgs({})
    } catch {
      allOrgs.value = []
    }
  }

  async function loadOrgLinks() {
    try {
      orgLinks.value = await listOrgLinks()
    } catch {
      orgLinks.value = []
    }
  }

  function openOrgCreate() {
    editingOrg.value = undefined
    orgDialog.value = true
  }

  function openOrgEdit(row: EmergencyOrg) {
    editingOrg.value = row
    orgDialog.value = true
  }

  async function removeOrg(row: EmergencyOrg) {
    const confirmed = await ElMessageBox.confirm(`确认删除「${row.orgName}」？`, '删除机构', {
      type: 'warning',
    }).catch(() => false)
    if (!confirmed) return
    try {
      await deleteResourceOrg(row.emergencyOrgId)
      ElMessage.success('已删除')
      await Promise.all([loadOrgs(), loadAllOrgs()])
    } catch {
      /* request 层提示 */
    }
  }

  async function exportOrgs() {
    try {
      const blob = await exportResourceOrgs()
      saveBlob(blob, '应急机构.csv')
    } catch {
      /* request 层提示 */
    }
  }

  async function downloadTemplate() {
    try {
      const blob = await downloadResourceOrgTemplate()
      saveBlob(blob, '应急机构导入模板.csv')
    } catch {
      /* request 层提示 */
    }
  }

  async function importOrgs(options: UploadRequestOptions) {
    if (!canImport()) return
    try {
      const count = await importResourceOrgs(options.file)
      ElMessage.success(`已导入 ${count} 个机构，待审核`)
      await Promise.all([loadOrgs(), loadAllOrgs()])
    } catch {
      /* request 层提示 */
    }
  }

  function openLink(row?: EmergencyOrgLink) {
    editingLink.value = row
    linkDialog.value = true
  }

  async function removeLink(row: EmergencyOrgLink) {
    const confirmed = await ElMessageBox.confirm(`确认删除「${row.linkName}」？`, '删除协同', {
      type: 'warning',
    }).catch(() => false)
    if (!confirmed) return
    try {
      await deleteOrgLink(row.linkId)
      ElMessage.success('已删除')
      await loadOrgLinks()
    } catch {
      /* request 层提示 */
    }
  }

  function saveBlob(blob: globalThis.Blob, fileName: string) {
    downloadBlob(blob, fileName)
  }

  return {
    orgKeyword,
    orgType,
    orgAudit,
    orgs,
    allOrgs,
    orgPage,
    orgPageSize,
    pagedOrgs,
    orgDialog,
    editingOrg,
    orgLinks,
    linkDialog,
    editingLink,
    reset,
    resetOrgs,
    loadOrgs,
    loadAllOrgs,
    loadOrgLinks,
    openOrgCreate,
    openOrgEdit,
    removeOrg,
    exportOrgs,
    downloadTemplate,
    importOrgs,
    openLink,
    removeLink,
  }
}
