<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Search } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import { flattenMenus } from '@/utils/menu'

interface CommandEntry {
  path: string
  title: string
  group: string
}

const router = useRouter()
const authStore = useAuthStore()
const visible = ref(false)
const keyword = ref('')
const activeIndex = ref(0)
const inputRef = ref<globalThis.HTMLInputElement | null>(null)
const listRef = ref<globalThis.HTMLDivElement | null>(null)

const entries = computed<CommandEntry[]>(() => {
  const menus = flattenMenus(authStore.userInfo?.menus || [])
  return menus
    .filter(({ node }) => Boolean(node.route))
    .map(({ node, parentName }) => ({
      path: node.route as string,
      title: node.menuName,
      group: parentName || '',
    }))
})

const filtered = computed<CommandEntry[]>(() => {
  const key = keyword.value.trim().toLowerCase()
  if (!key) return entries.value
  return entries.value.filter((item) => `${item.title} ${item.group}`.toLowerCase().includes(key))
})

watch(filtered, () => {
  activeIndex.value = 0
})

function open() {
  visible.value = true
  keyword.value = ''
  activeIndex.value = 0
  void nextTick(() => inputRef.value?.focus())
}

function close() {
  visible.value = false
}

function toggle() {
  if (visible.value) close()
  else open()
}

function move(step: number) {
  const total = filtered.value.length
  if (!total) return
  activeIndex.value = (activeIndex.value + step + total) % total
  void nextTick(() => {
    const el = listRef.value?.querySelector<globalThis.HTMLElement>(`[data-index="${activeIndex.value}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  })
}

function choose(item?: CommandEntry) {
  const target = item || filtered.value[activeIndex.value]
  if (!target) return
  close()
  void router.push(target.path)
}

function onKeydown(event: globalThis.KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    toggle()
    return
  }
  if (!visible.value) return
  if (event.key === 'Escape') {
    close()
    return
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    move(1)
    return
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault()
    move(-1)
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    choose()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

defineExpose({ open, close, toggle })
</script>

<template>
  <Teleport to="body">
    <Transition name="cmdk-fade">
      <div v-if="visible" class="cmdk-mask" @click.self="close">
        <div class="cmdk" role="dialog" aria-modal="true" aria-label="菜单搜索">
          <div class="cmdk__head">
            <el-icon :size="16" aria-hidden="true"><Search /></el-icon>
            <input
              ref="inputRef"
              v-model="keyword"
              class="cmdk__input"
              placeholder="搜索菜单、页面…"
              aria-label="搜索菜单或页面"
              autocomplete="off"
            />
            <kbd>ESC</kbd>
          </div>
          <div ref="listRef" class="cmdk__list">
            <button
              v-for="(item, index) in filtered"
              :key="item.path"
              type="button"
              class="cmdk__item"
              :class="{ 'is-active': index === activeIndex }"
              :data-index="index"
              :aria-label="`打开 ${item.title}`"
              @mouseenter="activeIndex = index"
              @click="choose(item)"
            >
              <span class="cmdk__item-main">
                <b>{{ item.title }}</b>
                <small v-if="item.group">{{ item.group }}</small>
              </span>
              <span class="cmdk__item-path">{{ item.path }}</span>
            </button>
            <div v-if="!filtered.length" class="cmdk__empty">没有匹配的菜单</div>
          </div>
          <div class="cmdk__foot">
            <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
            <span><kbd>Enter</kbd> 打开</span>
            <span><kbd>Ctrl</kbd> + <kbd>K</kbd> 随时唤起</span>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.cmdk-mask {
  position: fixed;
  z-index: 3000;
  inset: 0;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 14vh 16px 16px;
  background: rgb(15 27 42 / 42%);
  backdrop-filter: blur(4px);
}

.cmdk {
  width: min(580px, 100%);
  overflow: hidden;
  border: 1px solid rgb(255 255 255 / 70%);
  border-radius: 14px;
  background: var(--panel);
  box-shadow: 0 30px 80px -20px rgb(15 23 42 / 50%);
}

.cmdk__head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--line-2);
  color: var(--ink-4);
}

.cmdk__input {
  min-width: 0;
  flex: 1;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--ink);
  font-size: 15px;
}

.cmdk__input::placeholder {
  color: var(--ink-muted);
}

kbd {
  display: inline-flex;
  min-width: 20px;
  height: 20px;
  align-items: center;
  justify-content: center;
  padding: 0 5px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--thead);
  color: var(--ink-4);
  font-family: var(--num-font);
  font-size: 10.5px;
  line-height: 1;
}

.cmdk__list {
  max-height: 360px;
  overflow-y: auto;
  padding: 8px;
}

.cmdk__item {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.cmdk__item.is-active {
  background: var(--primary-soft);
}

.cmdk__item-main {
  display: flex;
  min-width: 0;
  align-items: baseline;
  gap: 8px;
}

.cmdk__item-main b {
  color: var(--ink);
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
}

.cmdk__item.is-active .cmdk__item-main b {
  color: var(--primary);
  font-weight: 600;
}

.cmdk__item-main small {
  color: var(--ink-4);
  font-size: 11.5px;
  white-space: nowrap;
}

.cmdk__item-path {
  color: var(--ink-5);
  font-family: var(--num-font);
  font-size: 11px;
}

.cmdk__empty {
  padding: 26px;
  color: var(--ink-4);
  font-size: 12.5px;
  text-align: center;
}

.cmdk__foot {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 9px 16px;
  border-top: 1px solid var(--line-2);
  background: var(--surface-subtle);
  color: var(--ink-4);
  font-size: 11px;
}

.cmdk__foot span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.cmdk-fade-enter-active,
.cmdk-fade-leave-active {
  transition: opacity 0.15s ease;
}

.cmdk-fade-enter-from,
.cmdk-fade-leave-to {
  opacity: 0;
}
</style>
