import '@fontsource-variable/dm-sans'
import 'tippy.js/dist/tippy.css'

import { createHead } from '@unhead/vue/client'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import VueTippy from 'vue-tippy'

import App from '~/App.vue'
import { createCredentialsGuard } from '~/middleware/credentials-check.global'
import { router } from '~/router'
import { showError } from '~/runtime/app'

const app = createApp(App)
const pinia = createPinia()
const head = createHead()
app.use(pinia)
app.use(router)
app.use(head)
app.use(VueTippy)

app.directive('focus', {
  mounted: (element: HTMLElement, { value = true }) => nextTick(() => value && element.focus()),
})

router.beforeEach(createCredentialsGuard(pinia))
router.onError(showError)
app.config.errorHandler = showError

app.mount('#app')
