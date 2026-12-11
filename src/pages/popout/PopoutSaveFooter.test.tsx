// SNELTOETSEN-1-REST-1 — the pop-out window's Cmd/Ctrl+S now binds through the shared registry (textPopout.save).
import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import '@/i18n'
import PopoutSaveFooter from './PopoutSaveFooter'

describe('PopoutSaveFooter keyboard save', () => {
  it('saves on Cmd+S and on Ctrl+S and stops the browser save dialog', () => {
    const onSave = vi.fn().mockResolvedValue(true)
    render(<PopoutSaveFooter dirty onSave={onSave} />)
    expect(fireEvent.keyDown(window, { key: 's', metaKey: true })).toBe(false)
    expect(fireEvent.keyDown(window, { key: 's', ctrlKey: true })).toBe(false)
    expect(onSave).toHaveBeenCalledTimes(2)
  })

  it('does not save on Cmd+Shift+S (the editor\'s strike, as a Mac and as Windows report it), on a held-down repeat or on a plain s', () => {
    const onSave = vi.fn().mockResolvedValue(true)
    render(<PopoutSaveFooter dirty onSave={onSave} />)
    fireEvent.keyDown(window, { key: 's', metaKey: true, shiftKey: true })
    fireEvent.keyDown(window, { key: 'S', ctrlKey: true, shiftKey: true })
    fireEvent.keyDown(window, { key: 's', metaKey: true, repeat: true })
    fireEvent.keyDown(window, { key: 's' })
    expect(onSave).not.toHaveBeenCalled()
  })
})
