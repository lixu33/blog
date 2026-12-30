import { ref, useId } from 'vue'

// StepTabs / LayerStack 共用的 WAI-ARIA tabs 键盘逻辑：
// 方向键循环切换，Home/End 到首尾；roving tabindex（只让当前 tab 进 Tab 序列）。
export function useTablist(count: () => number) {
  const active = ref(0)
  const uid = useId()
  const tabs = ref<HTMLButtonElement[]>([])

  function select(i: number, focus = false) {
    active.value = i
    if (focus) tabs.value[i]?.focus()
  }

  function onKeydown(e: KeyboardEvent) {
    const n = count()
    let next: number | null = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (active.value + 1) % n
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (active.value - 1 + n) % n
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = n - 1
    if (next === null) return
    e.preventDefault()
    select(next, true)
  }

  return { active, uid, tabs, select, onKeydown }
}
