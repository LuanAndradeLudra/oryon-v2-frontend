// ─── De onde vieram os números (QUA-2; contrato da onda 1, §7) ───────────────
//
// A mesma linha na resposta e na folha do artefato. O selo só aparece quando a conferência do gateway
// passou. Sem ela (conversa antiga, resposta sem números), a tela diz só o que foi consultado e quando.

import { cn } from '@/lib/utils'
import { fontesDoTurno, type FonteDaConferencia, type TurnoNaTela } from './estado'
import { IconeC5 } from './IconesDoCopiloto'
import { diaEHora } from './quando'

const MAX_SEM_FONTE = 8
const entreAspas = (l: string[]) => l.slice(0, MAX_SEM_FONTE).map((x) => `“${x}”`).join(', ') + (l.length > MAX_SEM_FONTE ? ` e mais ${l.length - MAX_SEM_FONTE}` : '')

/** "Métricas (1 a 30/11), Campanhas · lido em 06/12 às 14h10": as lidas no mesmo minuto vão juntas. */
function frasesDasFontes(fontes: FonteDaConferencia[]): string {
  const porMomento = new Map<string, Set<string>>()
  for (const f of fontes) {
    const lido = diaEHora(f.lidoEm)
    porMomento.set(lido, (porMomento.get(lido) ?? new Set()).add(f.periodo ? `${f.rotulo} (${f.periodo})` : f.rotulo))
  }
  return [...porMomento].map(([lido, nomes]) => `${[...nomes].join(', ')}${lido ? ` · lido em ${lido}` : ''}`).join('; ')
}

export function OrigemDosNumeros({ t }: { t: TurnoNaTela }) {
  const c = t.conferencia
  const consultadas = fontesDoTurno(t)
  const quando = diaEHora(t.inicioEm)
  const fontes = c?.fontes.length
    ? frasesDasFontes(c.fontes)
    : consultadas.length ? `Consultei ${consultadas.join(', ')}${quando ? ` · ${quando}` : ''}` : ''
  const passou = c?.estado === 'conferida' && c.conferidos > 0
  const ressalva = c?.estado === 'com_ressalva'
  if (!fontes && !passou && !ressalva) return null
  return (
    <div className={cn('c5-origem', ressalva && 'c5-ressalva')}>
      {(passou || ressalva) && <IconeC5 nome={passou ? 'conferido' : 'espera'} tamanho={14} />}
      <span>
        {passou && <span className="c5-linha-o">Conferi {c.conferidos} {c.conferidos === 1 ? 'número' : 'números'} com os dados lidos.</span>}
        {ressalva && <span className="c5-linha-o">{c.semFonte.length ? `Não achei de onde ${c.semFonte.length === 1 ? 'veio' : 'vieram'} ${entreAspas(c.semFonte)}.` : 'Parte dos números ficou sem origem nos dados lidos.'} Confira antes de usar.</span>}
        {fontes && <span className="c5-linha-o">{fontes}</span>}
      </span>
    </div>
  )
}
