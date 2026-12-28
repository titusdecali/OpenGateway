import { describe, expect, it } from 'vitest'
import { callMoney, count, DASH, money, perMillion } from '../src/format'

describe('format', () => {
  it('retains fractional cents for individual attempts', () => {
    expect(callMoney(0.052)).toBe('$0.052')
    expect(callMoney(0.0000123456)).toBe('$0.0000123456')
    expect(callMoney(0)).toBe('$0.00')
    expect(callMoney(1e-11)).toBe('<$0.0000000001')
  })
  it('prints money with two decimals and separators', () => {
    expect(money(1204.5)).toBe('$1,204.50')
    expect(money(0)).toBe('$0.00')
    expect(money(-3.5)).toBe('-$3.50')
  })
  it('keeps two significant digits under one cent', () => {
    expect(money(0.000024)).toBe('$0.000024')
    expect(money(0.0051)).toBe('$0.0051')
  })
  it('prints a dash for a missing value and a zero for a zero', () => {
    expect(money(null)).toBe(DASH)
    expect(count(undefined)).toBe(DASH)
    expect(count(0)).toBe('0')
    expect(count(12480)).toBe('12,480')
  })
  it('prints catalog prices per million tokens', () => {
    expect(perMillion(1.25)).toBe('$1.25 / 1M')
  })
})
