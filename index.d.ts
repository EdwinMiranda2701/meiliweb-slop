declare module 'jwt-encode' {
  const sign: (data: any, key: string) => string
  export default sign
}

declare module '@fontsource-variable/dm-sans'
declare module 'leaflet'

declare module 'file-size' {
  const filesize: (bytes: number) => { human: () => string }
  export default filesize
}

declare module 'sortablejs' {
  type SortableEvent = { item: HTMLElement; from: HTMLElement; oldIndex: number; newIndex: number }
  type Handler = (event: SortableEvent) => void
  const Sortable: { create(element: HTMLElement, options: { onStart?: Handler; onEnd?: Handler }): { destroy(): void } }
  export default Sortable
}
