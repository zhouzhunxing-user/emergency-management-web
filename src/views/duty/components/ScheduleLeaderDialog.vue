<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { getDutyLeaderCandidates, setDutyGroupLeader } from '@/api/dutySchedule'
import type { DutyGroup, DutyLeaderCandidate } from '@/types/dutySchedule'

const props = defineProps<{
  group: DutyGroup | undefined
}>()

const emit = defineEmits<{
  saved: []
}>()

const visible = defineModel<boolean>({ required: true })

const leaderUserId = ref<number>()
const leaderCandidates = ref<DutyLeaderCandidate[]>([])

watch(visible, async (value) => {
  if (!value || !props.group) return
  leaderUserId.value = props.group.leaderId || undefined
  try {
    leaderCandidates.value = await getDutyLeaderCandidates(props.group.groupId)
  } catch {
    leaderCandidates.value = []
  }
})

async function saveLeader() {
  if (!props.group || !leaderUserId.value) {
    ElMessage.warning('请选择组长')
    return
  }
  try {
    await setDutyGroupLeader(props.group.groupId, leaderUserId.value)
    visible.value = false
    ElMessage.success('组长设置已更新')
    emit('saved')
  } catch {
    return
  }
}
</script>

<template>
  <el-dialog v-model="visible" title="设置班组长" width="420px" append-to-body>
    <div class="leader-dialog-body">
      <p v-if="group">
        为 {{ group.groupName }} 指定组长，组长会显示在排班表中。
      </p>
      <el-select v-model="leaderUserId" placeholder="选择组长" class="full-width">
        <el-option
          v-for="candidate in leaderCandidates"
          :key="candidate.userId"
          :label="candidate.nickName"
          :value="candidate.userId"
        />
      </el-select>
    </div>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" @click="saveLeader">保存</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.leader-dialog-body p {
  margin: 0 0 14px;
  color: var(--ink-3);
  font-size: 13px;
}

.full-width {
  width: 100%;
}
</style>
