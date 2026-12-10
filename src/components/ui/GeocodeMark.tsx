/**
 * GeocodeMark — the Stadia Maps mark for every geocoding surface: the geocode
 * workflow module (editor node + picker) and the geocoding card on the
 * Koppelingen tab of candidate, customer, location and vacancy. An own-design
 * vector mark, a map pin standing on a folded map, drawn in-house like
 * ShiftManagerMark / HelloFlexMark (MAPS-STADIA-BRAND-1, Danny 10-12 "met juiste
 * icon"; replaces the neutral compass of GEO-OPENCAGE-ICON-1). No downloaded
 * logo file: a brand's own vector only lands when Danny supplies it. Props
 * mirror the lucide icon contract (`size`, `color`) so it drops in anywhere an
 * icon fits; `color` paints the pin and the map, `cut` fills the pin head.
 */
import { BrandMarkSvg, type BrandMarkProps } from './brandMarkSvg'

// Stadia Maps mark: pin on a folded map, colour-themeable via the icon's own contract.
export default function GeocodeMark({ size = 24, color = 'currentColor', cut = 'none', title = 'Stadia Maps', ...rest }: BrandMarkProps) {
  return (
    <BrandMarkSvg size={size} title={title} {...rest}>
      {/* Folded map: a trapezoid seen in perspective, the ground the pin stands on */}
      <path d="M12 88 L30 74 H66 L84 88 Z" stroke={color} strokeWidth="7" strokeLinejoin="round" fill="none" />
      {/* Pin: teardrop outline with its tip on the map */}
      <path d="M48 74 C48 74 22 48 22 32 A26 26 0 0 1 74 32 C74 48 48 74 48 74 Z" stroke={color} strokeWidth="8" strokeLinejoin="round" fill={cut} />
      {/* Pin head: the located point */}
      <circle cx="48" cy="32" r="9" fill={color} />
    </BrandMarkSvg>
  )
}
