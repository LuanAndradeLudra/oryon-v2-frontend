import { useEffect, type MutableRefObject, type RefObject } from 'react'
import type { criarCanal } from './canalNavegador'

// A página remota tem as proporções do espaço disponível, inclusive depois de arrastar a divisória.
export function useTamanhoDoNavegador({ area, canal, finalizar, conversaId, guia, zoom, trabalhando }: {
  area: RefObject<HTMLDivElement | null>
  canal: MutableRefObject<ReturnType<typeof criarCanal> | null>
  finalizar: MutableRefObject<(() => void) | null>
  conversaId?: string | null
  guia: number
  zoom: number
  trabalhando?: boolean
}) {
  useEffect(() => {
    const el = area.current
    if (!el || !conversaId || !guia || trabalhando || typeof ResizeObserver === 'undefined') return
    let timer: ReturnType<typeof setTimeout>
    let ultimo = 0, vivo = true, enviando = false
    const preferencia = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    let pendente: { largura: number; altura: number; movimentoReduzido: boolean } | null = null
    let dimensoes = ''
    async function ajustar() {
      if (enviando || !pendente || !vivo || !canal.current) return
      enviando = true
      ultimo = Date.now()
      const proximo = pendente
      pendente = null
      try {
        await canal.current.enviar('tamanho', { guia: guia, ...proximo })
      } catch {
        if (!pendente && vivo) pendente = proximo
        ultimo = Date.now() + 900
      } finally {
        enviando = false
        if (pendente && vivo) agendar()
      }
    }
    function agendar() {
      clearTimeout(timer)
      timer = setTimeout(ajustar, Math.max(0, ultimo + 65 - Date.now()))
    }
    function redimensionar({ width, height }: DOMRectReadOnly) {
      if (width < 1 || height < 1) return
      const fator = Math.min(1440 / width, 1080 / height, 100 / zoom)
      const largura = Math.max(320, Math.round(width * fator)), altura = Math.max(240, Math.round(height * fator))
      const movimentoReduzido = preferencia?.matches ?? false
      const chave = [largura, altura, movimentoReduzido].join('/')
      if (dimensoes === chave) return
      dimensoes = chave
      finalizar.current?.()
      pendente = { largura, altura, movimentoReduzido }
      agendar()
    }
    const mudou = () => redimensionar(el.getBoundingClientRect())
    const observer = new ResizeObserver(([entrada]) => redimensionar(entrada.contentRect))
    observer.observe(el)
    preferencia?.addEventListener?.('change', mudou)
    return () => {
      vivo = false
      observer.disconnect()
      preferencia?.removeEventListener?.('change', mudou)
      clearTimeout(timer)
    }
  }, [conversaId, guia, zoom, trabalhando])
}
