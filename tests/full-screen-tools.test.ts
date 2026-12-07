import { describe, expect, it } from 'vitest'
import { isFullScreenToolPath } from '@/lib/full-screen-tools'

describe('isFullScreenToolPath', () => {
  it('matches the scan studio and the narrator PDF viewer', () => {
    expect(isFullScreenToolPath('/scans')).toBe(true)
    expect(isFullScreenToolPath('/scans/anything')).toBe(true)
    expect(isFullScreenToolPath('/narrators/khoei-v8-4671/pdf')).toBe(true)
  })

  it('leaves ordinary pages alone', () => {
    expect(isFullScreenToolPath('/')).toBe(false)
    expect(isFullScreenToolPath('/scansx')).toBe(false)
    expect(isFullScreenToolPath('/narrators')).toBe(false)
    expect(isFullScreenToolPath('/narrators/khoei-v8-4671')).toBe(false)
    expect(isFullScreenToolPath('/al-kafi/volume/1/chapter/1/0')).toBe(false)
    expect(isFullScreenToolPath('/bookmarks')).toBe(false)
  })
})
