/**
 * Feature flags, read from Vite env vars at build time.
 *
 * VITE_FACTORY_APP: "true" turns on the factory app (ASH-33): a 640 KB Wi-Fi + OTA downloader
 * that holding BOOT goes back to (ASH-32). It is off for now, which gives pictures more room.
 * Turn it on in Vercel (Settings → Environment Variables) or in .env.local, then rebuild.
 */
export const FACTORY_APP_ENABLED = import.meta.env.VITE_FACTORY_APP === 'true'

/**
 * VITE_WIFI: "true" turns Wi-Fi back on: sending over Wi-Fi, setting up the screen's Wi-Fi after a
 * USB send, finding the screen by name and reading its log over Wi-Fi. It is off for now, so
 * everything goes over USB. The screen's firmware has a matching switch, ESPER_WIFI in
 * firmware/main/Kconfig.projbuild: turn both on together, since a screen built without Wi-Fi never
 * joins one. Read when used (not once at load) so tests can turn it on and off.
 */
export function wifiEnabled(): boolean {
  return import.meta.env.VITE_WIFI === 'true'
}
