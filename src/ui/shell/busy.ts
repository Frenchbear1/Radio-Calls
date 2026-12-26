import { create } from 'zustand'
/** True while someone is on the frequency. Updates and other interruptions wait for it. */
export const useOnAir = create<{ onAir: boolean }>(() => ({ onAir: false }))
export const setOnAir = (onAir: boolean) => useOnAir.setState({ onAir })
