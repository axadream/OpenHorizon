/* How code outside a row finds the timeline list and its rows. */

export const TIMELINE_LIST_ID = 'timeline-list';

/** The one row button in the Tab order. */
export const ACTIVE_ROW_SELECTOR = `#${TIMELINE_LIST_ID} [data-row-main][tabindex="0"]`;

export const rowDomId = (id: string): string => `article-${id}`;

/** The row's primary button. */
export function rowButton(id: string): HTMLElement | null {
  return document.getElementById(rowDomId(id))?.querySelector<HTMLElement>('[data-row-main]') ?? null;
}

/** Where the action sheet opens when there is no pointer: near the row's left edge, mid height. */
export function rowAnchor(id: string): { x: number; y: number } {
  const rect = document.getElementById(rowDomId(id))?.getBoundingClientRect();
  return rect ? { x: rect.left + 24, y: rect.top + rect.height / 2 } : { x: 0, y: 0 };
}
