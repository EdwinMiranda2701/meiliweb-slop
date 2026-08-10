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
    <MapContainer
      :center="center"
      :zoom="2"
      class="col-span-8 size-full xl:col-span-9"
      style="height: 100%; z-index: 0"
      @zoomend="onZoomEnd">
      <OpenStreetMap>
        <ScaleControl />
        <template
          v-for="(document, rowIndex) of documents"
          :key="document[primaryKey] ?? `${requestGeneration}-${rowIndex}`">
          <Marker
            v-if="Object.keys(document).includes('_geo')"
            :position="document._geo"
            :icon
            @click="scrollToDocument(document, rowIndex)">
            <Popup>{{ document[nameField] }}</Popup>
          </Marker>
        </template>
      </OpenStreetMap>
    </MapContainer>
  </main>
</template>

<script setup lang="ts">
import DocumentCard from './DocumentCard.vue'
import { MapContainer, Marker, OpenStreetMap, Popup, ScaleControl } from 'vue3-leaflet'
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

type ZoomEndEvent = {
  bounds: {
    _northEast: {
      lat: number
      lng: number
    }
    _southWest: {
      lat: number
      lng: number
    }
  }
}

const props = defineProps<Props>()
const { nameField } = useFields(toRef(props, 'primaryKey'), toRef(props, 'fields'))
const center = ref([0, 0])
const documentId = (doc: any, rowIndex: number) =>
  `document-${doc[props.primaryKey] ?? `${props.requestGeneration}-${rowIndex}`}`
const scrollToDocument = (doc: any, rowIndex: number) => {
  document.getElementById(documentId(doc, rowIndex))?.scrollIntoView({ behavior: 'smooth' })
}
const onZoomEnd = ({ bounds }: ZoomEndEvent) => {
  if (!props.canFilterGeoDocuments) {
    return
  }
  const boundingBox = {
    topLeftCorner: Object.values(bounds._northEast) as [number, number],
    bottomRightCorner: Object.values(bounds._southWest) as [number, number],
  }
  props.appliedFilters.applyBoundingBox(boundingBox)
}

const icon = {
  iconUrl: '/pin.svg',
  iconSize: [38, 95],
  iconAnchor: [22, 60],
  popupAnchor: [0, -30],
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  shadowAnchor: [11, 40],
}
</script>
