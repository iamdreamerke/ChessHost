import { useSyncExternalStore } from 'react'
import { registerSW } from 'virtual:pwa-register'

/* Service worker (offline app shell) + "install as an app" prompt. */

interface BeforeInstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

interface PwaState { needRefresh: boolean; offlineReady: boolean; canInstall: boolean; installed: boolean }
let state: PwaState = { needRefresh: false, offlineReady: false, canInstall: false, installed: isStandalone() }
const listeners = new Set<() => void>()
const emit = (patch: Partial<PwaState>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()) }
let updateSW: ((reload?: boolean) => Promise<void>) | null = null
let deferred: BeforeInstallPromptEvent | null = null

export function isStandalone(): boolean {
  return typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true)
}
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !(window as unknown as { MSStream?: unknown }).MSStream

export function initPWA() {
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() { emit({ needRefresh: true }) },
    onOfflineReady() { emit({ offlineReady: true }) },
  })
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BeforeInstallPromptEvent; emit({ canInstall: true }) })
  window.addEventListener('appinstalled', () => { deferred = null; emit({ canInstall: false, installed: true }) })
}

export const applyUpdate = () => void updateSW?.(true)
export const dismissOfflineReady = () => emit({ offlineReady: false })
export async function install() {
  if (!deferred) return
  await deferred.prompt()
  const { outcome } = await deferred.userChoice
  deferred = null
  emit({ canInstall: false, installed: outcome === 'accepted' })
}

export const usePWA = () =>
  useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn) } }, () => state)
