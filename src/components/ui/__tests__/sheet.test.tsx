import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Sheet, SheetContent, SheetTitle } from '../sheet'

const render_ = (props: { wide?: boolean } = {}) => {
  const { unmount } = render(
    <Sheet open>
      <SheetContent {...props}><SheetTitle>Title</SheetTitle></SheetContent>
    </Sheet>
  )
  const panel = document.querySelector('[data-slot="sheet-content"]')!
  const result = {
    panel: panel.className.split(' '),
    column: screen.getByText('Title').parentElement!.className.split(' '),
  }
  unmount()
  return result
}

describe('SheetContent', () => {
  it('fills the screen with a readable column in the middle', () => {
    const { panel, column } = render_()
    expect(panel).toContain('w-full')
    expect(panel.filter((c) => c.includes('max-w-'))).toEqual([])
    expect(column).toContain('max-w-3xl')
  })

  it('gives side-by-side screens a wider column', () => {
    expect(render_({ wide: true }).column).toContain('max-w-7xl')
  })
})
