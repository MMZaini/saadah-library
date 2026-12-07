/**
 * The full-height tools — the scan studio and the narrator PDF viewer — size
 * themselves to the viewport between the TopBar and the mobile BottomNav, so
 * nothing may add height below them (the BottomNav spacer, the footer).
 *
 * Takes a pathname with the /read base path already stripped.
 */
export function isFullScreenToolPath(pathname: string): boolean {
  if (pathname === '/scans' || pathname.startsWith('/scans/')) return true
  return pathname.startsWith('/narrators/') && pathname.endsWith('/pdf')
}
