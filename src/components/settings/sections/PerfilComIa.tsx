import { useState } from 'react'
import { SectionHeader } from '../SectionHeader'
import { SettingsSection } from '../SettingsSection'
import { Switch } from '@/components/ui/Switch'
import { Banner } from '@/components/ui/Banner'
import { ConfirmModal } from '@/components/ui/Modal'
import { useToast } from '@/hooks/useToast'
import { api } from '@/services/api'
import { usePerfilComIa, definirPerfilComIa } from '@/hooks/usePerfilComIa'

// ─── Configurações › Perfil com IA (Política de Privacidade, A2) ────────────
// O perfil do contato gerado por IA (resumo, dores, interesses, objeções,
// próxima ação) nasce DESLIGADO: em clínica o contato é paciente e o que a IA
// deduz das conversas pode ser dado de saúde. Quem liga é o administrador do
// Cliente, que responde pelos dados como controlador. Salva por
// PATCH /organizations/current, que registra quem mudou na Auditoria.

export function PerfilComIa() {
  const { toast } = useToast()
  const { ligado, tenantId } = usePerfilComIa()
  const [confirmarLigar, setConfirmarLigar] = useState(false)
  const [salvando, setSalvando] = useState(false)

  const salvar = async (valor: boolean) => {
    if (!tenantId) return
    setSalvando(true)
    try {
      await api.patch('/organizations/current', { aiContactProfileEnabled: valor })
      definirPerfilComIa(tenantId, valor)
      setConfirmarLigar(false)
      toast(valor ? 'Perfil com IA ligado.' : 'Perfil com IA desligado. Nenhum perfil novo será gerado.', 'success')
    } catch {
      toast('Não foi possível salvar. Tente de novo.', 'error')
    } finally {
      setSalvando(false)
    }
  }

  const alternar = (valor: boolean) => {
    // Ligar é decisão do controlador: confirma. Desligar vale na hora.
    if (valor) setConfirmarLigar(true)
    else void salvar(false)
  }

  return (
    <div>
      <SectionHeader
        title="Perfil com IA"
        description="Resumo de cada contato escrito pela IA a partir das conversas."
      />

      <SettingsSection
        title="Gerar o perfil dos contatos"
        description="Desligado, a IA não lê as conversas para montar perfis."
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="perfil-com-ia" className="text-sm font-medium text-surface-100">
              Perfil com IA
            </label>
            {ligado === null ? (
              <span role="status" className="text-xs text-surface-400">Carregando…</span>
            ) : (
              <Switch
                id="perfil-com-ia"
                checked={ligado}
                onChange={alternar}
                disabled={salvando}
              />
            )}
          </div>

          <div className="flex flex-col gap-2 text-xs text-surface-300 leading-relaxed">
            <p>
              Ligado, quando uma conversa é resolvida, quando uma etapa do funil é confirmada ou quando alguém clica em
              "Analisar com IA" no contato, a IA lê o nome, o telefone e as últimas mensagens do contato e escreve um
              resumo, dores, interesses, objeções e a próxima ação sugerida.
            </p>
            <p>
              Desligado, nenhum perfil novo é gerado. Os perfis que já existem continuam no contato.
            </p>
          </div>

          <Banner variant="warning">
            <p className="leading-snug">
              Em clínicas e consultórios o contato é paciente, e o que a IA deduz das conversas pode ser dado de saúde
              (LGPD, art. 11). Ligue só se a sua empresa, como controladora dos dados, tiver base legal para esse uso.
            </p>
          </Banner>
        </div>
      </SettingsSection>

      <ConfirmModal
        open={confirmarLigar}
        onClose={() => setConfirmarLigar(false)}
        onConfirm={() => void salvar(true)}
        title="Ligar o perfil com IA?"
        description="A IA passa a ler as conversas dos contatos para montar o perfil de cada um. A decisão fica registrada na Auditoria em seu nome."
        confirmLabel="Ligar"
        loading={salvando}
      />
    </div>
  )
}
