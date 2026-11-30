<script setup lang="ts">
defineOptions({ name: 'FridgeBarcodeModal' })

import { Camera, CameraOff, Check, Loader2, ScanBarcode, Sparkles, Undo2, Zap } from '@lucide/vue'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import Button from '@/components/ui/Button.vue'
import ModalDialog from '@/components/ui/ModalDialog.vue'
import {
  addFridgeItem,
  deleteFridgeItem,
  lookupFridgeBarcode,
  type FridgeBarcodeProduct,
  type FridgeItem,
} from '@/fridge/api'
import { FRIDGE_ZONES, type FridgeZone } from '@/fridge/helpers'

const modalOpen = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  added: [item: FridgeItem]
}>()

const zoneLabelById = new Map(FRIDGE_ZONES.map((z) => [z.id, z.label]))

const videoRef = ref<HTMLVideoElement | null>(null)
const cameraState = ref<'idle' | 'starting' | 'active' | 'error'>('idle')
const cameraError = ref('')
const burstMode = ref(true)
const manualCode = ref('')
const lookingUp = ref(false)
const lookupError = ref('')
const flashSuccess = ref(false)
let scanUidSeq = 1
const scannedHistory = shallowRef<
  Array<{
    uid: string
    product: FridgeBarcodeProduct
    savedItem: FridgeItem | null
    zone: FridgeZone
  }>
>([])
const savedCount = computed(() => scannedHistory.value.filter((entry) => entry.savedItem).length)

let activeStream: MediaStream | null = null
let rafId: number | null = null
let flashTimer: ReturnType<typeof setTimeout> | null = null
let zxingControls: { stop: () => void } | null = null
let lastScannedCode = ''
let lastScannedAt = 0

type BarcodeDetectorLike = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>
}

function stopCamera() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
  if (zxingControls) {
    try {
      zxingControls.stop()
    } catch {
      // ignore cleanup errors
    }
    zxingControls = null
  }
  if (activeStream) {
    for (const track of activeStream.getTracks()) {
      track.stop()
    }
    activeStream = null
  }
  if (videoRef.value) {
    videoRef.value.srcObject = null
  }
  cameraState.value = 'idle'
}

async function handleDetectedCode(rawCode: string) {
  const code = rawCode.replace(/\D/g, '')
  if (code.length < 8 || code.length > 14) return
  const now = Date.now()
  if (code === lastScannedCode && now - lastScannedAt < 3500) return
  if (lookingUp.value) return

  lastScannedCode = code
  lastScannedAt = now
  lookingUp.value = true
  lookupError.value = ''

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(45)
  }

  try {
    const product = await lookupFridgeBarcode(code)
    flashSuccess.value = true
    if (flashTimer !== null) clearTimeout(flashTimer)
    flashTimer = setTimeout(() => {
      flashSuccess.value = false
      flashTimer = null
    }, 550)

    const uid = `${code}-${scanUidSeq++}`
    if (burstMode.value) {
      const res = await addFridgeItem({
        name: product.name,
        quantity: product.quantity,
        unit: product.unit,
        zone: product.zone,
      })
      scannedHistory.value = [
        { uid, product, savedItem: res.item, zone: res.item.zone },
        ...scannedHistory.value.slice(0, 7),
      ]
      emit('added', res.item)
    } else {
      scannedHistory.value = [
        { uid, product, savedItem: null, zone: product.zone },
        ...scannedHistory.value.slice(0, 7),
      ]
    }
  } catch (cause) {
    lookupError.value =
      cause instanceof Error ? cause.message : `Produit introuvable pour le code ${code}.`
  } finally {
    lookingUp.value = false
  }
}

async function confirmSingleAdd(index: number) {
  const entry = scannedHistory.value[index]
  if (!entry || entry.savedItem) return
  try {
    const res = await addFridgeItem({
      name: entry.product.name,
      quantity: entry.product.quantity,
      unit: entry.product.unit,
      zone: entry.zone,
    })
    const next = [...scannedHistory.value]
    next[index] = { ...entry, savedItem: res.item }
    scannedHistory.value = next
    emit('added', res.item)
  } catch (cause) {
    lookupError.value = cause instanceof Error ? cause.message : 'Ajout impossible.'
  }
}

async function undoAdded(index: number) {
  const entry = scannedHistory.value[index]
  if (!entry?.savedItem) return
  try {
    await deleteFridgeItem(entry.savedItem.id)
    scannedHistory.value = scannedHistory.value.filter((_, idx) => idx !== index)
    emit('added', entry.savedItem)
  } catch {
    // ignore
  }
}

async function startCamera() {
  if (cameraState.value === 'starting' || cameraState.value === 'active') return
  cameraError.value = ''

  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    cameraState.value = 'error'
    cameraError.value =
      'Caméra indisponible dans ce navigateur. Utilisez la saisie manuelle du code-barres ci-dessous.'
    return
  }

  cameraState.value = 'starting'
  try {
    const NativeDetector = (
      window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike
      }
    ).BarcodeDetector

    if (NativeDetector) {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      activeStream = stream
      if (!videoRef.value) {
        stopCamera()
        return
      }
      videoRef.value.srcObject = stream
      await videoRef.value.play()
      cameraState.value = 'active'

      const detector = new NativeDetector({
        formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
      })

      const scanLoop = async () => {
        if (cameraState.value !== 'active' || !videoRef.value) return
        if (videoRef.value.readyState >= 2 && !lookingUp.value) {
          try {
            const barcodes = await detector.detect(videoRef.value)
            const first = barcodes[0]?.rawValue
            if (first) {
              void handleDetectedCode(first)
            }
          } catch {
            // frame decode skipped
          }
        }
        rafId = requestAnimationFrame(() => void scanLoop())
      }
      rafId = requestAnimationFrame(() => void scanLoop())
      return
    }

    // Universal fallback via lazy-loaded @zxing/browser (iOS Safari, Firefox, etc.)
    const { BrowserMultiFormatReader } = await import('@zxing/browser')
    if (!videoRef.value) {
      cameraState.value = 'idle'
      return
    }
    const reader = new BrowserMultiFormatReader()
    const controls = await reader.decodeFromConstraints(
      { video: { facingMode: { ideal: 'environment' } }, audio: false },
      videoRef.value,
      (result) => {
        if (result) {
          void handleDetectedCode(result.getText())
        }
      },
    )
    zxingControls = controls
    cameraState.value = 'active'
  } catch (cause) {
    stopCamera()
    cameraState.value = 'error'
    cameraError.value =
      cause instanceof Error && cause.name === 'NotAllowedError'
        ? 'Accès caméra refusé. Autorisez la caméra ou saisissez le code EAN manuellement.'
        : 'Impossible de démarrer la caméra. Saisissez le code-barres ci-dessous.'
  }
}

function submitManualCode() {
  const cleaned = manualCode.value.trim()
  if (!cleaned) return
  manualCode.value = ''
  void handleDetectedCode(cleaned)
}

watch(
  modalOpen,
  (isOpen) => {
    if (isOpen) {
      lookupError.value = ''
      void startCamera()
    } else {
      stopCamera()
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  if (flashTimer !== null) {
    clearTimeout(flashTimer)
    flashTimer = null
  }
  stopCamera()
})
</script>

<template>
  <ModalDialog
    v-model:open="modalOpen"
    title="Scanner un code-barres"
    badge="Open Food Facts"
    close-label="Fermer le scanner"
  >
    <div class="scanner">
      <div class="scanner__mode-bar">
        <label class="scanner__burst-toggle">
          <input v-model="burstMode" type="checkbox" />
          <Zap :size="15" aria-hidden="true" />
          <span>Mode rafale (ajout automatique dès le scan)</span>
        </label>
        <span v-if="scannedHistory.length" class="scanner__count">
          {{ savedCount }} ajouté(s)
        </span>
      </div>

      <div
        class="scanner__viewport"
        :class="{
          'is-active': cameraState === 'active',
          'is-flash': flashSuccess,
        }"
      >
        <video ref="videoRef" class="scanner__video" autoplay playsinline muted />

        <div v-if="cameraState === 'active'" class="scanner__reticle" aria-hidden="true">
          <span class="scanner__corner scanner__corner--tl" />
          <span class="scanner__corner scanner__corner--tr" />
          <span class="scanner__corner scanner__corner--bl" />
          <span class="scanner__corner scanner__corner--br" />
          <span class="scanner__laser" />
        </div>

        <div v-if="cameraState === 'starting'" class="scanner__overlay" role="status">
          <Loader2 :size="24" class="scanner__spin" aria-hidden="true" />
          <span>Activation de la caméra…</span>
        </div>

        <div v-else-if="cameraState === 'error'" class="scanner__overlay">
          <CameraOff :size="26" aria-hidden="true" />
          <p>{{ cameraError }}</p>
          <Button type="button" variant="secondary" @click="startCamera">
            <Camera :size="15" aria-hidden="true" />
            Réessayer la caméra
          </Button>
        </div>

        <div v-if="lookingUp" class="scanner__lookup-pill" role="status">
          <Loader2 :size="14" class="scanner__spin" aria-hidden="true" />
          Recherche Open Food Facts…
        </div>
      </div>

      <form class="scanner__manual" @submit.prevent="submitManualCode">
        <label class="sr-only" for="manual-ean-input">Saisir un code-barres EAN</label>
        <input
          id="manual-ean-input"
          v-model="manualCode"
          type="text"
          inputmode="numeric"
          pattern="[0-9]*"
          placeholder="Ou saisir un code EAN (ex. 3017620422003)…"
        />
        <Button type="submit" variant="secondary" :disabled="manualCode.trim().length < 8">
          <ScanBarcode :size="16" aria-hidden="true" />
          Chercher
        </Button>
      </form>

      <p v-if="lookupError" class="scanner__error" role="alert">{{ lookupError }}</p>

      <ul v-if="scannedHistory.length" class="scanner__history">
        <li v-for="(entry, idx) in scannedHistory" :key="entry.uid" class="scanner__card">
          <img
            v-if="entry.product.imageUrl"
            :src="entry.product.imageUrl"
            :alt="entry.product.name"
            class="scanner__thumb"
            loading="lazy"
            decoding="async"
          />
          <div class="scanner__card-body">
            <strong>{{ entry.product.name }}</strong>
            <div class="scanner__card-meta">
              <span v-if="entry.product.quantity">
                {{ entry.product.quantity }}
                {{ entry.product.unit ?? '' }}
              </span>
              <span class="scanner__zone-tag">
                <Sparkles :size="11" aria-hidden="true" />
                {{ zoneLabelById.get(entry.zone) }}
              </span>
            </div>
          </div>

          <div v-if="entry.savedItem" class="scanner__card-status">
            <span class="scanner__ok">
              <Check :size="14" aria-hidden="true" />
              Ajouté
            </span>
            <button
              type="button"
              class="scanner__undo"
              aria-label="Annuler l’ajout"
              @click="undoAdded(idx)"
            >
              <Undo2 :size="14" aria-hidden="true" />
            </button>
          </div>
          <Button v-else type="button" @click="confirmSingleAdd(idx)">Ajouter</Button>
        </li>
      </ul>
    </div>
  </ModalDialog>
</template>

<style scoped>
.scanner {
  display: grid;
  gap: var(--q-space-3);
}

.scanner__mode-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--q-space-2);
}

.scanner__burst-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
  font-weight: 700;
  cursor: pointer;
}

.scanner__count {
  padding: 0.15rem 0.55rem;
  border-radius: var(--q-radius-control);
  background: var(--q-shoot);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 800;
}

.scanner__viewport {
  position: relative;
  aspect-ratio: 16 / 10;
  border: 2px solid var(--q-forest);
  border-radius: var(--q-radius-card);
  overflow: hidden;
  background: var(--q-forest);
}

.scanner__viewport.is-flash {
  box-shadow: inset 0 0 0 6px var(--q-shoot);
}

.scanner__video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.scanner__reticle {
  position: absolute;
  inset: 18% 14%;
  pointer-events: none;
}

.scanner__corner {
  position: absolute;
  width: 1.4rem;
  height: 1.4rem;
  border-color: var(--q-shoot);
  border-style: solid;
  border-width: 0;
}

.scanner__corner--tl {
  top: 0;
  left: 0;
  border-top-width: 3px;
  border-left-width: 3px;
}

.scanner__corner--tr {
  top: 0;
  right: 0;
  border-top-width: 3px;
  border-right-width: 3px;
}

.scanner__corner--bl {
  bottom: 0;
  left: 0;
  border-bottom-width: 3px;
  border-left-width: 3px;
}

.scanner__corner--br {
  bottom: 0;
  right: 0;
  border-bottom-width: 3px;
  border-right-width: 3px;
}

.scanner__laser {
  position: absolute;
  left: 6%;
  right: 6%;
  top: 50%;
  height: 2px;
  background: var(--q-tomato);
  animation: scanner-sweep 2.1s ease-in-out infinite;
}

@keyframes scanner-sweep {
  0%,
  100% {
    transform: translateY(-2.4rem);
  }
  50% {
    transform: translateY(2.4rem);
  }
}

.scanner__overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--q-space-3);
  padding: var(--q-space-4);
  background: var(--q-sage);
  color: var(--q-forest);
  text-align: center;
  font-size: var(--q-type-body-small);
  font-weight: 600;
}

.scanner__overlay p {
  margin: 0;
  max-width: 30ch;
}

.scanner__lookup-pill {
  position: absolute;
  bottom: var(--q-space-3);
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.75rem;
  border-radius: var(--q-radius-control);
  background: var(--q-shoot);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 800;
}

.scanner__spin {
  animation: scanner-spin 0.9s linear infinite;
}

@keyframes scanner-spin {
  to {
    transform: rotate(360deg);
  }
}

.scanner__manual {
  display: flex;
  gap: var(--q-space-2);
}

.scanner__manual input {
  flex: 1;
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-3);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
  font-variant-numeric: tabular-nums;
}

.scanner__error {
  margin: 0;
  padding: var(--q-space-2) var(--q-space-3);
  border: 1px solid var(--q-tomato);
  border-radius: var(--q-radius-control);
  background: var(--q-peach);
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
  font-weight: 700;
}

.scanner__history {
  display: grid;
  gap: var(--q-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.scanner__card {
  display: flex;
  align-items: center;
  gap: var(--q-space-3);
  padding: var(--q-space-2) var(--q-space-3);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
}

.scanner__thumb {
  width: 2.75rem;
  height: 2.75rem;
  border-radius: var(--q-radius-control);
  object-fit: cover;
  flex-shrink: 0;
}

.scanner__card-body {
  display: grid;
  gap: 0.2rem;
  flex: 1;
  min-width: 0;
}

.scanner__card-body strong {
  font-size: var(--q-type-body-small);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.scanner__card-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  font-size: var(--q-type-metadata);
  color: var(--q-leaf);
  font-weight: 700;
}

.scanner__zone-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.08rem 0.4rem;
  border-radius: var(--q-radius-control);
  background: var(--q-shoot);
  color: var(--q-forest);
}

.scanner__card-status {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.scanner__ok {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 800;
}

.scanner__undo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--q-touch-target);
  height: var(--q-touch-target);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-peach);
  color: var(--q-forest);
  cursor: pointer;
}

@media (prefers-reduced-motion: reduce) {
  .scanner__laser,
  .scanner__spin {
    animation: none;
  }
}
</style>
