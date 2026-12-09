/**
 * GeocodeMark — a neutral lucide Compass icon for the geocode workflow module
 * (Stadia geocoding; GEO-OPENCAGE-ICON-1 kept the compass: neutral icon, no branded logo).
 * "address → point on the map" semantics via the compass/location glyph.
 * Props mirror the lucide icon contract (`size`, `color`) so it drops in anywhere
 * an icon fits.
 */
import { Compass } from 'lucide-react'
import type { LucideProps } from 'lucide-react'

interface GeocodeMarkProps extends Omit<LucideProps, 'ref'> {
  title?: string
}

// Geocoding mark: lucide Compass, colour-themeable via the icon's own contract.
export default function GeocodeMark({ size = 24, color = 'currentColor', title = 'Stadia', ...rest }: GeocodeMarkProps) {
  return (
    <span role="img" aria-label={title} title={title} style={{ display: 'inline-flex', alignItems: 'center' }}>
      <Compass size={size} color={color} {...rest} />
    </span>
  )
}
