/** DOM side of the exploded view: each label registers its line and text box. */
export interface LabelEls { line: SVGPolylineElement | null; dot: SVGGElement | null; text: HTMLElement | null }
export const labelEls: Record<string, LabelEls> = {}
export const labelLayer: { el: HTMLElement | null } = { el: null }
