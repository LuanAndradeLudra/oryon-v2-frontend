// O gráfico de linha do chat, com as mesmas peças do gráfico do documento. Os números em texto ficam no nome do bloco.

import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts'
import { Quadro } from '../BlocosDoDocumento'
import { valorCurto, type Formato } from '../documentos'
import type { ResultadoDaLeitura } from './ponte'
import { valorDoBloco } from './texto'

const ALTURA = 190
const EIXO = { tick: { fill: 'var(--tx2)', fontSize: 12 }, tickLine: false, axisLine: false } as const
const DICA = { background: 'var(--menu)', border: '1px solid var(--menu-borda)', borderRadius: 8, color: 'var(--tx)', fontSize: 13 }
const NOME_DA_SERIE: Record<string, string> = { valor: 'No período', anterior: 'Antes' }

export default function GraficoDeLinha({ pontos, formato, comAntes }: { pontos: NonNullable<ResultadoDaLeitura['pontos']>; formato: Formato; comAntes: boolean }) {
  return (
    <div aria-hidden="true">
      {/* Sem dado é buraco na linha, nunca zero. */}
      <Quadro altura={ALTURA}>
        <LineChart data={pontos} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer={false}>
          <CartesianGrid stroke="var(--borda)" vertical={false} />
          <XAxis dataKey="rotulo" interval="preserveStartEnd" minTickGap={48} {...EIXO} />
          <YAxis width={44} tickCount={3} tickFormatter={(v: number) => valorCurto(v, formato)} {...EIXO} />
          <Tooltip contentStyle={DICA} formatter={(v, nome) => [typeof v === 'number' ? valorDoBloco(v, formato) : 'Sem dado', NOME_DA_SERIE[String(nome)] ?? '']} />
          {comAntes && <Line dataKey="anterior" stroke="var(--tx3)" strokeWidth={1.5} strokeDasharray="4 4" dot={false} connectNulls={false} isAnimationActive={false} />}
          <Line dataKey="valor" stroke="var(--brand)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
        </LineChart>
      </Quadro>
    </div>
  )
}
