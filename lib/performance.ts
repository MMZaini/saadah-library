// Debounce utility for search (with cancel support)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DebouncedFunction<T extends (...args: any[]) => any> = ((
  ...args: Parameters<T>
) => void) & {
  cancel: () => void
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const debounce = <T extends (...args: any[]) => any>(
  func: T,
  wait: number,
): DebouncedFunction<T> => {
  let timeout: NodeJS.Timeout | null = null

  const debounced = (...args: Parameters<T>) => {
    if (timeout) clearTimeout(timeout)
    timeout = setTimeout(() => func(...args), wait)
  }

  debounced.cancel = () => {
    if (timeout) {
      clearTimeout(timeout)
      timeout = null
    }
  }

  return debounced as DebouncedFunction<T>
}

// Throttle utility for scroll events: runs on the leading edge, and once more on
// the trailing edge (with the latest arguments) if calls arrived during the window,
// so the final event of a burst is never dropped.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const throttle = <T extends (...args: any[]) => any>(
  func: T,
  limit: number,
): ((...args: Parameters<T>) => void) => {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pendingArgs: Parameters<T> | null = null

  const startWindow = () => {
    timer = setTimeout(() => {
      timer = null
      if (pendingArgs) {
        const args = pendingArgs
        pendingArgs = null
        func(...args)
        startWindow()
      }
    }, limit)
  }

  return (...args: Parameters<T>) => {
    if (timer) {
      pendingArgs = args
      return
    }
    func(...args)
    startWindow()
  }
}
