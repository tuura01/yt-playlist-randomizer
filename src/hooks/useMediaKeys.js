import { useEffect, useRef } from 'react'

// Nearly silent WAV, so this page (not the YouTube iframe) owns the media keys.
// Not pure silence: Firefox may not count that as sound.
function silentWavUrl(seconds = 10, rate = 8000) {
    const n = seconds * rate * 2 // 16-bit samples
    const buf = new ArrayBuffer(44 + n)
    const v = new DataView(buf)
    const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))

    str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE')
    str(12, 'fmt '); v.setUint32(16, 16, true)
    v.setUint16(20, 1, true); v.setUint16(22, 1, true)
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true)
    v.setUint16(32, 2, true); v.setUint16(34, 16, true)
    str(36, 'data'); v.setUint32(40, n, true)
    // a faint 20 Hz sine: too low and quiet to hear, but just above
    // Firefox's audibility threshold (-72 dB, about 8 in 16-bit)
    for (let i = 0; i < n / 2; i++) {
        v.setInt16(44 + i * 2, Math.round(10 * Math.sin(2 * Math.PI * 20 * i / rate)), true)
    }

    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))
}

function useMediaKeys(player, handlePrev, handleNext, title) {
    const audioRef = useRef(null)
    const reclaimRef = useRef(null)
    const resumeRef = useRef(null)
    // always point at the latest handlers, which close over the current index
    const actions = useRef({})
    actions.current = { handlePrev, handleNext, player }

    useEffect(() => {
        const audio = new Audio(silentWavUrl())
        audio.loop = true
        audioRef.current = audio

        // autoplay is blocked until the user has clicked the page
        const unlock = () => audio.play().catch(() => {})
        document.addEventListener('click', unlock, { once: true })

        const ms = navigator.mediaSession
        if (ms) {
            ms.setActionHandler('play', () => { unlock(); actions.current.player?.playVideo() })
            ms.setActionHandler('pause', () => { audio.pause(); actions.current.player?.pauseVideo() })
            ms.setActionHandler('previoustrack', () => actions.current.handlePrev())
            ms.setActionHandler('nexttrack', () => actions.current.handleNext())
        }

        return () => {
            document.removeEventListener('click', unlock)
            clearTimeout(reclaimRef.current)
            clearTimeout(resumeRef.current)
            audio.pause()
        }
    }, [])

    useEffect(() => {
        if (navigator.mediaSession && title) {
            navigator.mediaSession.metadata = new window.MediaMetadata({ title })
        }
    }, [title])

    // call from the YouTube player's onStateChange
    return (state) => {
        clearTimeout(reclaimRef.current)
        clearTimeout(resumeRef.current)
        const ms = navigator.mediaSession

        if (state === 2) { // paused
            audioRef.current?.pause()
            if (ms) ms.playbackState = 'paused'
            return
        }

        const reclaim = () => {
            audioRef.current?.pause()
            resumeRef.current = setTimeout(() => audioRef.current?.play().catch(() => {}), 100)
            reclaimRef.current = setTimeout(reclaim, 500)
        }
        reclaimRef.current = setTimeout(reclaim, 100)
        if (ms) ms.playbackState = 'playing'
    }
}

export default useMediaKeys
