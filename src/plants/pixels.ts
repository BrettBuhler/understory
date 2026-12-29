/** A painted picture, before it becomes a texture. Four bytes per pixel. Plain data, so it can come from another thread. */
export interface Pixels { data: Uint8Array<ArrayBuffer>; width: number; height: number }
