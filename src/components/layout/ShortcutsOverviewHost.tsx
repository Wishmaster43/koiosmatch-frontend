/**
 * ShortcutsOverviewHost — mounts the keyboard-shortcut overview once at the app
 * root and toggles it with Cmd/Ctrl+/ from every screen, the pop-out windows
 * included (SNELTOETSEN-1-REST-1). Escape and the close button close it through
 * FloatingPanel's own contract; while it is open every other binding pauses.
 */
import { useEffect, useState } from 'react'
import ShortcutsOverview from '@/components/ui/ShortcutsOverview'
import { setShortcutOverviewOpen, useShortcut } from '@/hooks/useShortcut'

// Owns the open flag; the same chord opens and closes the overview.
export default function ShortcutsOverviewHost() {
  const [open, setOpen] = useState(false)
  useShortcut('overview.open', () => setOpen(o => !o))
  // Pauses the page's own bindings while the overview is open, and releases them on close or unmount.
  useEffect(() => {
    setShortcutOverviewOpen(open)
    return () => setShortcutOverviewOpen(false)
  }, [open])
  return <ShortcutsOverview open={open} onClose={() => setOpen(false)} />
}
