import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../select'

describe('Select', () => {
  it('shows the chosen option’s label, not its stored value', () => {
    render(
      <Select value="date_range">
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="month">Month</SelectItem>
          {['date_range'].map((v) => <SelectItem key={v} value={v}>Date Range</SelectItem>)}
        </SelectContent>
      </Select>
    )
    expect(screen.getByRole('combobox').textContent).toMatch(/^Date Range/)
  })
})
