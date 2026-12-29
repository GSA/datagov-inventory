/** Scrolls the selected row into the pane's view when none of it shows. */
export function revealSelected(pane: HTMLElement | null) {
  const item = pane?.querySelector<HTMLElement>('[aria-selected="true"], [aria-current="page"]')
  if (!pane || !item) return
  if (item.offsetTop + item.offsetHeight <= pane.scrollTop || item.offsetTop >= pane.scrollTop + pane.clientHeight) {
    pane.scrollTop = item.offsetTop - item.offsetHeight
  }
}
