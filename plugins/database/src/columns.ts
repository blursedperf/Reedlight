/** A database's columns: their widths. */

/** A heading or cell of a column given a width by hand: that wide, its values cut short with … when they are longer. */
export function sizeCell(el: HTMLElement, width: number): void {
	el.addClass('is-sized');
	el.style.width = el.style.minWidth = el.style.maxWidth = `${width}px`;
}
