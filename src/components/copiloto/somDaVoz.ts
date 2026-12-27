// ─── O som da digitação por voz (23/12) ────────────────────────────────────────
//
// Dois toques curtos e baixos, como no Claude Code: subindo ao começar a ouvir e descendo ao pausar ou
// descartar. Sintetizados na hora (sem arquivo de som): duas notas senoidais com ataque e queda suaves.

let contexto: AudioContext | null = null

const NOTAS = { comecar: [587.33, 880], parar: [880, 587.33] } as const

/** Toca o som; falha em silêncio (navegador sem áudio, aba sem permissão de som). */
export function tocarSomDaVoz(tipo: keyof typeof NOTAS): void {
  try {
    if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') return
    contexto ??= new AudioContext()
    const ctx = contexto
    if (ctx.state === 'suspended') void ctx.resume()
    const t0 = ctx.currentTime + 0.01
    NOTAS[tipo].forEach((freq, i) => {
      const inicio = t0 + i * 0.075
      const osc = ctx.createOscillator()
      const volume = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      volume.gain.setValueAtTime(0, inicio)
      volume.gain.linearRampToValueAtTime(0.07, inicio + 0.012)
      volume.gain.exponentialRampToValueAtTime(0.0001, inicio + 0.16)
      osc.connect(volume).connect(ctx.destination)
      osc.start(inicio)
      osc.stop(inicio + 0.18)
    })
  } catch {
    /* sem som: segue sem ele */
  }
}
