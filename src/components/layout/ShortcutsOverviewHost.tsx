/**
 * ShortcutsOverviewHost — mounts the keyboard-shortcut overview once at the app
 * root and toggles it with Cmd/Ctrl+/ from every screen, the pop-out windows
 * included (SNELTOETSEN-1-REST-1). Escape and the close button close it through
 * FloatingPanel's own contract.
 */
import { useState } from 'react'
import ShortcutsOverview from '@/components/ui/ShortcutsOverview'
import { useShortcut } from '@/hooks/useShortcut'

// Owns the open flag; the same chord opens and closes the overview.
export default function ShortcutsOverviewHost() {
  const [open, setOpen] = useState(false)
  useShortcut('overview.open', () => setOpen(o => !o))
  return <ShortcutsOverview open={open} onClose={() => setOpen(false)} />
}
