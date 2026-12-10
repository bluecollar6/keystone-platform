/** Opens a page of the product with a full load, so nothing kept in memory by the page before it is carried over. */
export function openPage(path: string): void {
  window.location.assign(path);
}
