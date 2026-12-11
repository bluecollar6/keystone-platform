/** Opens a page of the product with a full load, so nothing kept in memory by the page before it is carried over. */
export function openPage(path: string): void {
  window.location.assign(path);
}

/** Loads this page afresh at the whole address it has, the part after # included (openPage would only jump to it). */
export function reloadPage(): void {
  window.location.reload();
}
