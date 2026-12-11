// Read-only twin of LookupValueMark for a view-only user: same face, no picker behind it.
import { createElement } from 'react'
import type { ComponentType } from 'react'
import { ValueMarkTrigger } from './IconPickerControl'

// The mark renders inert (no click, no focus), so a user without the write right never gets a picker.
export default function StaticValueMark({ color, icon, icons, resolve, label }: {
  color: string; icon?: string | null; icons?: string[] | null
  resolve?: (name?: string | null) => unknown; label: string
}) {
  const hasIcons = Boolean(icons && icons.length && resolve)
  const iconEl = hasIcons && resolve ? createElement(resolve(icon) as ComponentType<{ size?: number }>, { size: 14 }) : null
  return (
    <span inert style={{ display: 'inline-flex', flexShrink: 0 }}>
      <ValueMarkTrigger iconEl={iconEl} color={color} ariaLabel={label} onClick={() => {}} />
    </span>
  )
}
