import { describe, expect, it } from 'vitest'
import {
  capCanvasScale,
  isPdfCancellation,
  scanViewerFitWidth,
  SCAN_VIEWER_MAX_FIT_WIDTH,
} from '../../lib/scan-viewer'

describe('scan canvas pixel cap', () => {
  it('leaves canvases within the budget at the requested scale', () => {
    expect(capCanvasScale(600, 800, 2, 4_000_000)).toBe(2)
  })

  it('scales oversized canvases down to exactly the budget', () => {
    const scale = capCanvasScale(1000, 1400, 6, 4_000_000)
    expect(scale).toBeLessThan(6)
    expect(1000 * scale * (1400 * scale)).toBeCloseTo(4_000_000, 0)
  })
})

describe('scan viewer fit width', () => {
  it('uses the measured content width as-is (padding is already excluded)', () => {
    expect(scanViewerFitWidth(342)).toBe(342)
    expect(scanViewerFitWidth(800.5)).toBe(800.5)
  })

  it('caps the fitted width on large screens', () => {
    expect(scanViewerFitWidth(4000)).toBe(SCAN_VIEWER_MAX_FIT_WIDTH)
  })

  it('is 0 until the container has been measured', () => {
    expect(scanViewerFitWidth(0)).toBe(0)
    expect(scanViewerFitWidth(Number.NaN)).toBe(0)
  })
})

describe('pdf render cancellation detection', () => {
  it('treats aborts, cancelled renders and destroyed documents as cancellations', () => {
    expect(isPdfCancellation(new DOMException('Aborted', 'AbortError'))).toBe(true)
    expect(isPdfCancellation(Object.assign(new Error('x'), { name: 'AbortException' }))).toBe(true)
    expect(
      isPdfCancellation(
        Object.assign(new Error('Rendering cancelled, page 3'), {
          name: 'RenderingCancelledException',
        }),
      ),
    ).toBe(true)
    expect(isPdfCancellation(new Error('Transport destroyed'))).toBe(true)
    expect(isPdfCancellation(new Error('Worker was destroyed'))).toBe(true)
    expect(isPdfCancellation(new Error('Page was destroyed.'))).toBe(true)
    expect(isPdfCancellation(new Error('Worker was terminated.'))).toBe(true)
  })

  it('reports genuine render failures', () => {
    expect(isPdfCancellation(new Error('Could not acquire a 2D canvas context'))).toBe(false)
    expect(
      isPdfCancellation(Object.assign(new Error('bad'), { name: 'InvalidPDFException' })),
    ).toBe(false)
    expect(isPdfCancellation(null)).toBe(false)
    expect(isPdfCancellation('Transport destroyed')).toBe(false)
  })
})
