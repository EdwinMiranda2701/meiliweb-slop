<template>
  <main class="grid h-full grid-cols-12 overflow-hidden">
    <div class="col-span-4 h-full space-y-6 overflow-auto px-4 pb-4 xl:col-span-3">
      <DocumentCard
        v-for="(document, rowIndex) of documents"
        :indexUid="indexUid"
        :document
        :primary-key="primaryKey"
        :key="document[primaryKey] ?? `${requestGeneration}-${rowIndex}`"
        :id="documentId(document, rowIndex)"
        class="w-full" />
    </div>
    <div ref="mapElement" class="col-span-8 size-full xl:col-span-9" style="height: 100%; z-index: 0" />
  </main>
</template>

<script setup lang="ts">
import DocumentCard from './DocumentCard.vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { toDisplayString } from 'vue'
import { useFields } from '~/composables'
import { AppliedFilters } from '~/utils'

type Props = {
  indexUid: string
  primaryKey: string
  documents: Array<any>
  fields: Array<string>
  appliedFilters: AppliedFilters
  canFilterGeoDocuments: boolean
  requestGeneration: number
  showScore?: boolean
}

const props = defineProps<Props>()
const { nameField } = useFields(toRef(props, 'primaryKey'), toRef(props, 'fields'))
const documentId = (doc: any, rowIndex: number) =>
  `document-${doc[props.primaryKey] ?? `${props.requestGeneration}-${rowIndex}`}`
const scrollToDocument = (doc: any, rowIndex: number) => {
  document.getElementById(documentId(doc, rowIndex))?.scrollIntoView({ behavior: 'smooth' })
}
const onZoomEnd = () => {
  if (!props.canFilterGeoDocuments) {
    return
  }
  const bounds = map.getBounds()
  const boundingBox = {
    topLeftCorner: [bounds.getNorth(), bounds.getEast()] as [number, number],
    bottomRightCorner: [bounds.getSouth(), bounds.getWest()] as [number, number],
  }
  props.appliedFilters.applyBoundingBox(boundingBox)
}

const icon = L.icon({
  iconUrl: '/pin.svg',
  iconSize: [38, 95],
  iconAnchor: [22, 60],
  popupAnchor: [0, -30],
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  shadowAnchor: [11, 40],
})
const markers = L.layerGroup()
watch(
  [() => props.documents, nameField],
  ([documents, nameField]) => {
    markers.clearLayers()
    documents.forEach((doc, rowIndex) => {
      if (!doc._geo) return
      const marker = L.marker(doc._geo, { icon }).on('click', () => scrollToDocument(doc, rowIndex))
      const popup = Object.assign(document.createElement('div'), { textContent: toDisplayString(doc[nameField]) })
      if (popup.textContent.trim()) marker.bindPopup(popup)
      markers.addLayer(marker)
    })
  },
  { immediate: true },
)

const mapElement = useTemplateRef('mapElement')
let map: any
onMounted(() => {
  map = L.map(mapElement.value).setView([0, 0], 2)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map)
  L.control.scale().addTo(map)
  markers.addTo(map)
  map.on('zoomend', onZoomEnd)
})
onUnmounted(() => {
  // Leaflet 1.9 ends an in-flight zoom animation from a timer that throws once the map is removed.
  if (map) map._animatingZoom = false
  map?.remove()
})
</script>
