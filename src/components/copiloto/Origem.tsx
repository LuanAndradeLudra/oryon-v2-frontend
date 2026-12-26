// ─── De onde vieram os números (QUA-2; contrato da onda 1, §7) ───────────────
//
// A mesma linha na resposta e na folha do artefato. O selo só aparece quando a conferência do gateway
// passou. Sem ela (conversa antiga, resposta sem números), a tela diz só o que foi consultado e quando.

import { cn } from '@/lib/utils'
import { fontesDoTurno, type FonteDaConferencia, type PerguntaDoConferente, type TurnoNaTela } from './estado'
import { IconeC5 } from './IconesDoCopiloto'
import { diaEHora } from './quando'

const MAX_SEM_FONTE = 8

/** Onda 4, §6: o que o segundo modelo apontou, na pergunta que ele respondeu. */
const PONTO_A_CONFERIR: Record<PerguntaDoConferente, string> = {
  base: 'Não ficou claro de onde sai a base deste cálculo',
  causa: 'A causa apontada não está nos dados que li',
  contradicao: 'Isto parece contradizer outro trecho da resposta',
  janela_24h: 'Pode estar fora da janela de 24 horas do WhatsApp',
}
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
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

/** Até isto a lista de fontes cabe numa linha e fica à mostra. */
const LISTA_CURTA = 90
const rotuloDasFontes = (n: number) => (n === 1 ? 'De onde vieram: 1 fonte' : `De onde vieram: ${n} fontes`)

export function OrigemDosNumeros({ t }: { t: TurnoNaTela }) {
  const c = t.conferencia
  const consultadas = fontesDoTurno(t)
  const quando = diaEHora(t.inicioEm)
  const fontes = c?.fontes.length
    ? frasesDasFontes(c.fontes)
    : consultadas.length ? `Consultei ${consultadas.join(', ')}${quando ? ` · ${quando}` : ''}` : ''
  const passou = c?.estado === 'conferida' && c.conferidos > 0
  const ressalva = c?.estado === 'com_ressalva'
  const sentido = c?.sentido ?? []
  const achados = c?.achados ?? []
  const estimados = c?.estimados ?? []
  if (!fontes && !passou && !ressalva && !sentido.length && !achados.length && !estimados.length) return null
  return (
    <div className={cn('c5-origem', ressalva && 'c5-ressalva')}>
      {(passou || ressalva) && <IconeC5 nome={passou ? 'conferido' : 'espera'} tamanho={14} />}
      <span>
        {passou && <span className="c5-linha-o">Conferi {c.conferidos} {c.conferidos === 1 ? 'número' : 'números'} com os dados lidos.</span>}
        {estimados.length > 0 && <span className="c5-linha-o">{estimados.length === 1 ? 'É estimativa, com a suposição dita no texto' : 'São estimativas, com a suposição dita no texto'}: {entreAspas(estimados)}.</span>}
        {ressalva && <span className="c5-linha-o">{[c.semFonte.length ? `Não achei de onde ${c.semFonte.length === 1 ? 'veio' : 'vieram'} ${entreAspas(c.semFonte)}.` : sentido.length || achados.length ? '' : 'Parte dos números ficou sem origem nos dados lidos.', 'Confira antes de usar.'].filter(Boolean).join(' ')}</span>}
        {/* A conferência por código (auditoria de 22/12) entra na mesma lista do conferente: o que ficou, e o certo quando se sabe. */}
        {(sentido.length > 0 || achados.length > 0) && (
          <span className="c5-linha-o">
            Pontos a conferir
            <ul className="c5-pontos">
              {sentido.map((p, i) => <li key={`s${i}`}>{PONTO_A_CONFERIR[p.pergunta]}: “<bdi>{p.trecho}</bdi>”</li>)}
              {achados.map((a, i) => <li key={`a${i}`}><bdi>{maiuscula(a.problema)}</bdi>{a.correcao && <>: <bdi>{a.correcao}</bdi></>}.</li>)}
            </ul>
          </span>
        )}
        {/* Auditoria de UX (17/12, L4): a lista de fontes passava de 3 linhas cinza; longa, fica recolhida, a um clique. */}
        {fontes && (fontes.length <= LISTA_CURTA
          ? <span className="c5-linha-o">{fontes}</span>
          : <details className="c5-linha-o c5-fontes-det"><summary>{rotuloDasFontes(c?.fontes.length || consultadas.length)}</summary>{fontes}</details>)}
      </span>
    </div>
  )
}
