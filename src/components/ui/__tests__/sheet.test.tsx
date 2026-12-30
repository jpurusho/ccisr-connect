import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi, afterEach } from 'vitest'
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
  it('covers the page area with a readable column in the middle', () => {
    const { panel, column } = render_()
    expect(panel).toEqual(expect.arrayContaining(['absolute', 'inset-0']))
    expect(panel.filter((c) => c.includes('max-w-'))).toEqual([])
    expect(column).toContain('max-w-3xl')
  })

  it('gives side-by-side screens a wider column', () => {
    expect(render_({ wide: true }).column).toContain('max-w-7xl')
  })
})

describe('a panel inside the page', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  function open(onOpenChange = vi.fn()) {
    document.body.innerHTML = '<a href="/elsewhere">Elsewhere</a><main id="main-content"></main><div id="page-panel"></div>'
    const view = render(
      <Sheet open onOpenChange={onOpenChange}>
        <SheetContent><SheetTitle>Title</SheetTitle><input aria-label="Name" /></SheetContent>
      </Sheet>
    )
    return { view, onOpenChange }
  }

  it('opens in the page area, with a Back button that closes it', () => {
    const { onOpenChange } = open()
    expect(document.getElementById('page-panel')!.textContent).toContain('Title')
    expect(document.getElementById('main-content')!.hasAttribute('inert')).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onOpenChange.mock.calls[0][0]).toBe(false)
  })

  it('asks before a menu link throws away typing', () => {
    open()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const link = screen.getByText('Elsewhere')

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'typed' } })
    expect(fireEvent.click(link)).toBe(false)
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('stays open when you click elsewhere, such as the top bar', () => {
    const { onOpenChange } = open()
    fireEvent.pointerDown(document.body)
    fireEvent.mouseDown(document.body)
    fireEvent.click(document.body)
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('frees the page again when it closes', () => {
    const { view } = open()
    view.unmount()
    expect(document.getElementById('main-content')!.hasAttribute('inert')).toBe(false)
  })
})
