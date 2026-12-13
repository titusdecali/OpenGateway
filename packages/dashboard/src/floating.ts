import { onBeforeUnmount, type Ref } from 'vue'

// Keeps a dropdown menu fully on screen, whatever it sits inside.
// The menu is a popover, so the browser draws it in the top layer: no frame, panel or table that
// clips its own overflow can cut it off, and inside a side panel it still draws above the panel.
// Its place is worked out from the trigger each time it opens, on scroll and on resize: below the
// trigger when there is room, else above; lined up with the trigger's start or end edge, then
// pushed back inside the window.

/** Space kept between the menu and the window edge, and between the menu and its trigger. */
const EDGE_GAP_PX = 8
const TRIGGER_GAP_PX = 4
/** A menu never squeezes below this, even in a short window: three rows still show. */
const MIN_MENU_HEIGHT_PX = 120

export interface FloatingOptions {
  /** 'start': the menu's left edge meets the trigger's left edge. 'end': right edges meet. */
  align: 'start' | 'end'
  /** Make the menu at least as wide as the trigger (a select's list). */
  matchWidth?: boolean
  /** The tallest the menu may be when there is room; it scrolls inside past this. */
  maxHeight?: number
}

export function useFloating(trigger: Ref<HTMLElement | null>, menu: Ref<HTMLElement | null>, opts: FloatingOptions) {
  function place() {
    const t = trigger.value
    const m = menu.value
    if (!t || !m) return
    const r = t.getBoundingClientRect()
    if (opts.matchWidth) m.style.minWidth = `${r.width}px`
    const cap = opts.maxHeight ?? Number.POSITIVE_INFINITY
    m.style.maxHeight = Number.isFinite(cap) ? `${cap}px` : ''
    const w = m.offsetWidth
    const h = m.offsetHeight
    const vw = document.documentElement.clientWidth
    const vh = window.innerHeight
    const below = vh - r.bottom - TRIGGER_GAP_PX - EDGE_GAP_PX
    const above = r.top - TRIGGER_GAP_PX - EDGE_GAP_PX
    const up = h > below && above > below
    const top = up ? Math.max(EDGE_GAP_PX, r.top - TRIGGER_GAP_PX - h) : r.bottom + TRIGGER_GAP_PX
    const wanted = opts.align === 'end' ? r.right - w : r.left
    const left = Math.min(Math.max(EDGE_GAP_PX, wanted), Math.max(EDGE_GAP_PX, vw - w - EDGE_GAP_PX))
    m.style.top = `${top}px`
    m.style.left = `${left}px`
    // Never taller than the room on the side it opens to; the list scrolls inside instead.
    m.style.maxHeight = `${Math.min(cap, Math.max(MIN_MENU_HEIGHT_PX, up ? above : below))}px`
    m.dataset.side = up ? 'top' : 'bottom'
  }

  // The menu scrolling its own list must not re-place it: that would reset its height mid-scroll.
  function onMove(e: Event) {
    if (e.target instanceof Node && menu.value?.contains(e.target)) return
    place()
  }

  let hideTimer: ReturnType<typeof setTimeout> | null = null

  /** Puts the menu in the top layer and places it. Call before adding the class that fades it in. */
  function show() {
    const m = menu.value
    if (!m) return
    if (hideTimer !== null) { clearTimeout(hideTimer); hideTimer = null }
    // Re-adding it puts it on top of anything opened since, such as a side panel.
    if (m.matches?.(':popover-open')) m.hidePopover?.()
    m.showPopover?.()
    place()
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
  }

  /** Takes the menu out of the top layer once its fade-out (exitMs) has played. */
  function hide(exitMs: number) {
    window.removeEventListener('scroll', onMove, true)
    window.removeEventListener('resize', onMove)
    if (hideTimer !== null) clearTimeout(hideTimer)
    hideTimer = setTimeout(() => {
      hideTimer = null
      const m = menu.value
      if (m?.matches?.(':popover-open')) m.hidePopover?.()
    }, exitMs)
  }

  onBeforeUnmount(() => {
    window.removeEventListener('scroll', onMove, true)
    window.removeEventListener('resize', onMove)
    if (hideTimer !== null) clearTimeout(hideTimer)
  })

  return { show, hide, place }
}
