// ─── O tema, sem sair do Copiloto (23/12) ──────────────────────────────────────
//
// Um botão de ícone ao lado de Configurações: troca entre claro e escuro na hora, pelo mesmo tema da plataforma
// (`useTheme`, guardado e avisado às outras telas). No "automático", troca para o oposto do que está aparecendo.

import { Moon, Sun } from 'lucide-react-original'
import { useTheme } from '@/hooks/useTheme'

const temaNaTela = (): 'light' | 'dark' => (document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark')

export function BotaoDoTema() {
  const { theme, setTheme } = useTheme()
  const atual = theme === 'auto' ? temaNaTela() : theme
  const proximo = atual === 'light' ? 'dark' : 'light'
  const rotulo = proximo === 'light' ? 'Usar o tema claro' : 'Usar o tema escuro'
  return (
    <button type="button" className="c5-icbt c5-tema" onClick={() => setTheme(proximo)} aria-label={rotulo} title={rotulo}>
      {proximo === 'light' ? <Sun size={16} strokeWidth={1.8} aria-hidden /> : <Moon size={16} strokeWidth={1.8} aria-hidden />}
    </button>
  )
}
