export const registerHome = () => {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator)
    void navigator.serviceWorker
      .register('/home-offline.js', { updateViaCache: 'none' })
      .catch(() => {
        // vx-bot/NOTE: The online app remains usable if storage is unavailable.
      })
}
