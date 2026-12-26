/// <reference types="vite-plugin-pwa/react" />
import { useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Icon, IconButton } from '../kit'
import { useOnAir } from './busy'

/** Corner prompt when a new release is ready. Never shows or reloads while someone is transmitting. */
export function UpdatePrompt() {
  const onAir = useOnAir((s) => s.onAir)
  const [working, setWorking] = useState(false)
  const { needRefresh: [ready, setReady], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return
      const check = () => { if (navigator.onLine && document.visibilityState === 'visible') reg.update().catch(() => {}) }
      setInterval(check, 30 * 60_000)
      document.addEventListener('visibilitychange', check)
    },
  })
  if (!ready || onAir) return null
  return (
    <div className="update" role="status">
      <button type="button" disabled={working} onClick={() => { setWorking(true); void updateServiceWorker(true); setTimeout(() => location.reload(), 4000) }}>
        <Icon name="update" /><span>{working ? 'Updating' : 'Update ready'}</span>
      </button>
      {!working && <IconButton icon="close" label="Update later" onClick={() => setReady(false)} />}
    </div>
  )
}
