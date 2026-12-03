/**
 * IntegrationTestResults.test — dual (SM-CREDS-2) and legacy render paths.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import i18n from '@/i18n'
import { sectionTitleStyle } from '@/components/ui/typography'
import IntegrationTestResults, { ResultLine } from './IntegrationTestResults'

const t = (key: string | string[], opts?: Record<string, unknown>) => i18n.t(key, { ns: 'settings', ...opts }) as string

describe('IntegrationTestResults', () => {
  it('renders one line per API for a dual result, one ok one failed', () => {
    render(
      <IntegrationTestResults
        t={t}
        result={{
          ok: false,
          results: {
            token_api: { ok: true, connected_as: 'Bureau X' },
            company_api: { ok: false, reason_code: 'not_configured', message: 'No auth token set.' },
          },
          correlation_id: 'corr-1',
        }}
      />,
    )
    expect(screen.getByText(t('integrations.connection.tokenApiTitle'))).toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.companyApiTitle'))).toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.testOk', { name: 'Bureau X' }))).toBeInTheDocument()
    expect(screen.getByText(new RegExp(t('integrations.reason.not_configured')))).toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.correlation', { id: 'corr-1' }))).toBeInTheDocument()
  })

  it('renders the legacy single success callout', () => {
    render(<IntegrationTestResults t={t} result={{ ok: true, connected_as: 'Bureau Y', details: {} }} />)
    expect(screen.getByText(t('integrations.connection.testOk', { name: 'Bureau Y' }))).toBeInTheDocument()
  })

  it('renders the legacy single failure callout with reason/message/correlation', () => {
    render(
      <IntegrationTestResults
        t={t}
        result={{ ok: false, reason_code: 'auth_failed', message: 'Invalid API key.', correlation_id: 'corr-2' }}
      />,
    )
    expect(screen.getByText(t('integrations.reason.auth_failed'))).toBeInTheDocument()
    expect(screen.getByText('Invalid API key.')).toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.correlation', { id: 'corr-2' }))).toBeInTheDocument()
  })

  it('renders titles through the SectionTitle atom without a local weight override', () => {
    render(
      <IntegrationTestResults
        t={t}
        result={{
          ok: false,
          results: {
            token_api: { ok: true, connected_as: 'Bureau X' },
            company_api: { ok: false, reason_code: 'auth_failed' },
          },
        }}
      />,
    )
    const title = screen.getByText(t('integrations.connection.tokenApiTitle'))
    expect(title).toHaveInlineStyle({ fontWeight: String(sectionTitleStyle.fontWeight) })
    expect(title.tagName).toBe('DIV')
    expect(screen.getByText(t('integrations.connection.companyApiTitle'))).toBeInTheDocument()
    expect(screen.getByText(new RegExp(t('integrations.reason.auth_failed')))).toBeInTheDocument()
  })

  // The failure sentence joins reason and server message through the ICU key, never an em dash.
  it('joins reason and message through testFailedDetail on a dual failure', () => {
    render(
      <IntegrationTestResults
        t={t}
        result={{ ok: false, results: {
          token_api: { ok: true, connected_as: 'Bureau X' },
          company_api: { ok: false, reason_code: 'auth_failed', message: 'Bad secret' },
        } }}
      />,
    )
    const expected = t('integrations.connection.testFailedDetail', { reason: t('integrations.reason.auth_failed'), message: 'Bad secret' })
    expect(screen.getByText(expected)).toBeInTheDocument()
    expect(expected).not.toContain('\u2014')
  })

  // A cap hit is a warning alert with the translated title; a network failure stays danger.
  it('renders limit_reached as a warning alert and unreachable as danger', () => {
    const { unmount } = render(<IntegrationTestResults t={t} result={{ ok: false, reason_code: 'limit_reached', message: 'Cap hit', correlation_id: 'corr-3' }} />)
    expect(screen.getByRole('alert')).toHaveAttribute('data-variant', 'warning')
    expect(screen.getByText(t('integrations.reason.limit_reached'))).toBeInTheDocument()
    unmount()
    render(<IntegrationTestResults t={t} result={{ ok: false, reason_code: 'unreachable', message: 'down', correlation_id: 'corr-5' }} />)
    expect(screen.getByRole('alert')).toHaveAttribute('data-variant', 'danger')
  })

  // SM-TEST-PER-BLOCK-1: the per-block line keeps the cap hit calm (warning, not danger) and can drop its title.
  it('paints a limit_reached block line as a warning and hides the title when asked', () => {
    const { container, unmount } = render(
      <ResultLine titleKey="integrations.connection.tokenApiTitle" outcome={{ ok: false, reason_code: 'limit_reached', message: 'Cap hit' }} t={t} showTitle={false} />,
    )
    expect(container.querySelector('[data-tone]')).toHaveAttribute('data-tone', 'warning')
    expect(screen.queryByText(t('integrations.connection.tokenApiTitle'))).not.toBeInTheDocument()
    expect(screen.getByText(t('integrations.connection.testFailedDetail', { reason: t('integrations.reason.limit_reached'), message: 'Cap hit' }))).toBeInTheDocument()
    unmount()
    render(<ResultLine titleKey="integrations.connection.tokenApiTitle" outcome={{ ok: false, reason_code: 'unreachable', message: 'down' }} t={t} />)
    expect(document.querySelector('[data-tone]')).toHaveAttribute('data-tone', 'danger')
    expect(screen.getByText(t('integrations.connection.tokenApiTitle'))).toBeInTheDocument()
  })

  // An empty correlation id renders no reference line; a real id still does.
  it('renders the reference line only when a correlation id exists', () => {
    const prefix = t('integrations.connection.correlation', { id: 'X' }).replace('X', '')
    const { rerender } = render(<IntegrationTestResults t={t} result={{ ok: false, reason_code: 'unreachable', message: 'down', correlation_id: '' }} />)
    expect(screen.queryByText((c) => c.startsWith(prefix))).not.toBeInTheDocument()
    rerender(<IntegrationTestResults t={t} result={{ ok: false, reason_code: 'unreachable', message: 'down', correlation_id: 'corr-4' }} />)
    expect(screen.getByText(t('integrations.connection.correlation', { id: 'corr-4' }))).toBeInTheDocument()
  })
})
