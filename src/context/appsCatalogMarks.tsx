/**
 * appsCatalogMarks - the four vector marks of the Koios-AI and verification tiles in the apps catalogue (the Sparkles,
 * Landmark and ShieldCheck icons in their own brand colour). A components-only file, split from appsCatalog.tsx so the
 * catalogue stays pure data (react-refresh wants components and data apart); the colours are seed DATA, not UI styling.
 */
import { Sparkles, Landmark, ShieldCheck } from 'lucide-react'

// Koios-AI tiles: the lucide Sparkles icon, each in its own brand colour (Danny 23-07).
/* eslint-disable no-restricted-syntax -- seed DATA hex: AI-app brand colours, not UI styling */
export const AiPlannerMark = ({ size = 24 }: { size?: number }) => <Sparkles size={size} color="#7C3AED" />
export const AiRecruiterMark = ({ size = 24 }: { size?: number }) => <Sparkles size={size} color="#DB2777" />
// Verificatie tiles (VERIFICATIE-TAB-1): no third-party brand logo to bundle for an
// official register lookup, so a plain vector mark stands in — same pattern as the
// Koios-AI tiles above.
export const KvkMark = ({ size = 24 }: { size?: number }) => <Landmark size={size} color="#0C4A6E" />
export const VatMark = ({ size = 24 }: { size?: number }) => <ShieldCheck size={size} color="#1E3A8A" />
/* eslint-enable no-restricted-syntax */
