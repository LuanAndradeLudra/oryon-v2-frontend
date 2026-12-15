// O painel escrito pelo Copiloto no Dashboard (contrato §7), com o Copiloto ao lado: o pedido vira
// código (mostrado chegando, seção por seção), o código roda na caixa isolada e os números passam pela
// ponte. Versões: desfazer, refazer, voltar a qualquer uma e "ver código" para conferência. Celular: só
// consulta (a tela, sem Copiloto e sem edição), como os outros painéis.

import { useRef, useState, type ReactNode } from 'react'
import { Code2, History, MoreHorizontal, Pencil, Redo2, RefreshCw, Trash2, Undo2, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dropdown, DropdownItem } from '@/components/ui/Dropdown'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { CabecalhoDoPainel } from '@/components/dashboard/CabecalhoDoPainel'
import { Marca } from '@/components/copiloto/Marca'
import { useIsMobile } from '@/hooks/useIsMobile'
import type { AbaDoPainel } from '@/lib/abaDoPainel'
import { horaDeBrasilia } from '../regras'
import { CopilotoLateral, type PassoVisivelNoLado } from '../painel/CopilotoLateral'
import { podeDesfazer, podeRefazer, type Escritos, type PainelEscrito } from './armazenamento'
import { PEDIDO_DO_ACEITE } from './exemploAceite'
import { EM_DESENVOLVIMENTO, useModoDaEscrita } from './modoDev'
import { ultimasLinhas } from './progresso'
import { TelaEscrita } from './TelaEscrita'
import { usePedidoEscrito } from './usePedidoEscrito'
import '../direcoes/direcoes.css'
import '../painel/painelA.css'
import './escrita.css'

const EXEMPLOS_DE_AJUSTE = ['Troque o mapa de calor por uma rosca', 'Ponha a taxa de resolução em destaque', 'Mude o período para 90 dias']

interface Props {
  painel: PainelEscrito
  escritos: Escritos
  aba: AbaDoPainel
  onAba: (a: AbaDoPainel) => void
  topo?: ReactNode
  /** O painel saiu: o Dashboard volta ao Agora e oferece desfazer. */
  aoExcluir: (p: PainelEscrito) => void
}

export function ZonaDoEscrito({ painel, escritos, aba, onAba, topo, aoExcluir }: Props) {
  const celular = useIsMobile()
  const { modo, mudar, gerador, leitor } = useModoDaEscrita()
  const fluxo = usePedidoEscrito({
    painel: () => escritos.vivo(painel.painel),
    gerador,
    leitor,
    origem: modo.gerador === 'exemplo' ? 'exemplo' : 'gateway',
    aplicar: escritos.aplicar,
  })
  const escrevendo = fluxo.fase === 'escrevendo'
  const [lateral, setLateral] = useState(true)
  const campo = useRef<HTMLTextAreaElement>(null)
  const focarCampo = () => { setLateral(true); requestAnimationFrame(() => campo.current?.focus()) }
  const [recarga, setRecarga] = useState(0)
  const [janela, setJanela] = useState<'codigo' | 'nome' | null>(null)
  const [nome, setNome] = useState(painel.titulo)
  const [menu, setMenu] = useState<'versoes' | 'painel' | null>(null)

  const n = painel.versoes.length
  const versao = painel.versoes[painel.atual] ?? null
  const id = painel.painel

  const pedir = (t: string) => { setLateral(true); void fluxo.pedir(t) }

  // ─── O Copiloto ao lado: as seções já escritas e a da vez ───
  const passos: PassoVisivelNoLado[] = fluxo.secoes.map((s, i) => ({ id: `s${i}`, fazendo: `Seção “${s}”`, feito: `Seção “${s}”` }))
  if (escrevendo) {
    const kb = Math.max(1, Math.round(fluxo.parcial.length / 1024))
    passos.push({ id: 'escrevendo', fazendo: fluxo.parcial ? `Escrevendo a tela… (${kb} KB)` : 'Escrevendo a tela… (lendo o que a conta tem)', feito: null })
  } else if (fluxo.desfecho) {
    passos.push({ id: 'fim', fazendo: 'Aplicando', feito: fluxo.desfecho === 'aplicada' ? 'Tela aplicada' : 'Não aplicada: a versão anterior continua' })
  }

  const extra = (
    <>
      {escrevendo && fluxo.parcial && <pre className="esc-trecho" aria-hidden="true">{ultimasLinhas(fluxo.parcial).join('\n')}</pre>}
      {escrevendo && <button type="button" className="dv-bt esc-cancelar" onClick={fluxo.cancelar}><X size={14} />Cancelar</button>}
      {!escrevendo && !!fluxo.resposta?.alertas.length && (
        <div className="esc-alertas" role="note">
          <b>Para conferir</b>
          <ul>{fluxo.resposta.alertas.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      )}
    </>
  )

  const controles = !celular && (
    <>
      <Button variant="neutral" size="sm" iconOnly aria-label="Desfazer (versão anterior)" title="Desfazer (versão anterior)" disabled={escrevendo || !podeDesfazer(painel)} onClick={() => escritos.irPara(id, painel.atual + 1)}><Undo2 className="w-3.5 h-3.5" aria-hidden /></Button>
      <Button variant="neutral" size="sm" iconOnly aria-label="Refazer (versão seguinte)" title="Refazer (versão seguinte)" disabled={escrevendo || !podeRefazer(painel)} onClick={() => escritos.irPara(id, painel.atual - 1)}><Redo2 className="w-3.5 h-3.5" aria-hidden /></Button>
      <Dropdown
        open={menu === 'versoes'}
        onClose={() => setMenu(null)}
        align="right"
        className="w-80"
        anchor={<Button variant="neutral" size="sm" disabled={escrevendo || !n} aria-haspopup="menu" aria-expanded={menu === 'versoes'} onClick={() => setMenu((m) => (m === 'versoes' ? null : 'versoes'))} leftIcon={<History className="w-3.5 h-3.5" aria-hidden />}>Versões</Button>}
      >
        {painel.versoes.map((v, i) => (
          <DropdownItem key={v.id} active={i === painel.atual} onClick={() => { setMenu(null); escritos.irPara(id, i) }}>
            <span className="esc-versao"><span className="esc-versao-hora">{horaDeBrasilia(v.em)}</span><span className="esc-versao-pedido">{v.pedido}</span></span>
          </DropdownItem>
        ))}
        <DropdownItem active={painel.atual === n} onClick={() => { setMenu(null); escritos.irPara(id, n) }}>Antes do primeiro pedido (vazio)</DropdownItem>
      </Dropdown>
      <Button variant="neutral" size="sm" disabled={!painel.codigo} onClick={() => setJanela('codigo')} leftIcon={<Code2 className="w-3.5 h-3.5" aria-hidden />}>Ver código</Button>
      <Button variant="neutral" size="sm" iconOnly aria-label="Ler os números de novo" title="Ler os números de novo" disabled={!painel.codigo} onClick={() => setRecarga((r) => r + 1)}><RefreshCw className="w-3.5 h-3.5" aria-hidden /></Button>
      <Dropdown
        open={menu === 'painel'}
        onClose={() => setMenu(null)}
        align="right"
        className="w-56"
        anchor={<Button variant="neutral" size="sm" iconOnly aria-label="Opções do painel" aria-haspopup="menu" aria-expanded={menu === 'painel'} onClick={() => setMenu((m) => (m === 'painel' ? null : 'painel'))}><MoreHorizontal className="w-4 h-4" aria-hidden /></Button>}
      >
        <DropdownItem icon={Pencil} onClick={() => { setMenu(null); setNome(painel.titulo); setJanela('nome') }}>Renomear</DropdownItem>
        <DropdownItem icon={Trash2} danger disabled={escrevendo} onClick={() => { setMenu(null); const p = escritos.excluir(id); if (p) aoExcluir(p) }}>Excluir este painel</DropdownItem>
      </Dropdown>
    </>
  )

  const conteudo = (
    <div className="dv dv-a dv-zona">
      <div className="dv-painel">
        <header className="dv-painel-cab">
          <div className="dv-painel-tit">
            <span className="dv-sobretitulo">Painel pessoal · escrito pelo Copiloto · só você vê</span>
            <h2 className="dv-titulo">{painel.titulo}</h2>
            <p className="dv-sub">
              {versao ? `Versão ${n - painel.atual} de ${n} · “${versao.pedido}”` : n ? 'Antes do primeiro pedido: a tela está vazia.' : 'Ainda sem tela: descreva ao Copiloto ao lado o que você quer ver.'}
              {celular && ' · no celular o painel é só para consulta'}
            </p>
          </div>
        </header>

        {EM_DESENVOLVIMENTO && !celular && (
          <div className="esc-dev" role="group" aria-label="Modo de desenvolvimento">
            <span className="esc-dev-rotulo">Só em desenvolvimento</span>
            <label>Quem escreve
              <select className="dv-select" value={modo.gerador} disabled={escrevendo} onChange={(e) => mudar({ gerador: e.target.value as 'gateway' | 'exemplo' })}>
                <option value="gateway">Gateway do Copiloto</option>
                <option value="exemplo">Código de exemplo (sem gateway)</option>
              </select>
            </label>
            <label>Números
              <select className="dv-select" value={modo.dados} onChange={(e) => mudar({ dados: e.target.value as 'ponte' | 'exemplo' })}>
                <option value="ponte">Ponte do backend</option>
                <option value="exemplo">Dados de exemplo</option>
              </select>
            </label>
          </div>
        )}

        {modo.dados === 'exemplo' && painel.codigo && (
          <div className="esc-aviso" data-tom="exemplo" role="note">Dados de exemplo (modo de desenvolvimento): nenhum número abaixo é da sua conta.</div>
        )}
        {escrevendo && painel.codigo && (
          <div className="dv-faixa-aviso" role="status">O Copiloto está escrevendo a nova versão; esta continua na tela até ela ficar pronta.</div>
        )}

        {painel.codigo ? (
          <TelaEscrita
            key={`${recarga}-${modo.dados}`}
            codigo={painel.codigo}
            leitor={leitor}
            titulo={painel.titulo}
            aoCorrigir={celular ? undefined : (erro) => pedir(`A tela deu este erro ao abrir: “${erro}”. Corrija o código e mantenha o resto como está.`)}
          />
        ) : escrevendo ? (
          <div className="esc-planta" role="status" aria-live="polite">
            <p className="esc-planta-titulo"><span className="c5 dv-cop-marca"><Marca estado="vivo" tamanho={16} /></span>Escrevendo a tela…</p>
            {fluxo.secoes.length > 0 && <ol>{fluxo.secoes.map((s) => <li key={s}>{s}</li>)}</ol>}
          </div>
        ) : (
          <div className="dv-vazio">
            <p className="dv-vazio-titulo">Descreva a tela que você quer</p>
            <p className="dv-sub">{celular ? 'Escreva o painel no computador.' : 'O Copiloto escreve a tela inteira do jeito que você pedir: organização, tipos de gráfico e textos. Os números vêm sempre dos dados da sua conta.'}</p>
            {!celular && (
              <div className="dv-chips dv-vazio-chips">
                <button type="button" className="dv-chip-bt" onClick={() => pedir(PEDIDO_DO_ACEITE)}>Dois cartões ao meio, a semana por dia e outro gráfico</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )

  return (
    <div className="flex-1 flex min-h-0 min-w-0">
      <div className="flex-1 overflow-y-auto min-w-0">
        <div className="p-4 space-y-3.5">
          {topo}
          <CabecalhoDoPainel aba={aba} onAba={onAba} subtitulo={<span>{painel.titulo} · escrito pelo Copiloto, só você vê</span>} direita={controles || undefined} />
          {conteudo}
        </div>
      </div>

      {!celular && (lateral ? (
        <div className="dv dv-a dv-lateral dv-lateral-app">
          <CopilotoLateral
            fase={escrevendo ? 'lendo' : 'parado'}
            pedido={fluxo.pedido}
            passos={passos}
            atual={escrevendo ? fluxo.secoes.length : passos.length}
            resposta={fluxo.resposta ? { texto: fluxo.resposta.texto, tom: fluxo.resposta.tom } : null}
            aoFecharResposta={fluxo.fecharResposta}
            pedidosAnteriores={painel.versoes.map((v) => ({ id: v.id, em: v.em, pedido: v.pedido }))}
            aoVoltarAntesDe={(vid) => { const i = painel.versoes.findIndex((v) => v.id === vid); if (i >= 0) escritos.irPara(id, i + 1) }}
            contexto={null}
            aoLimparContexto={() => undefined}
            aoPedir={pedir}
            aoPausar={() => undefined}
            aoContinuar={() => undefined}
            aoPular={() => undefined}
            aoEncerrar={fluxo.cancelar}
            aoFechar={() => setLateral(false)}
            exemplos={painel.codigo ? EXEMPLOS_DE_AJUSTE : [PEDIDO_DO_ACEITE]}
            placeholder={painel.codigo ? `Peça um ajuste em “${painel.titulo}”…` : 'Descreva a tela que você quer…'}
            refCampo={campo}
            extra={extra}
          />
        </div>
      ) : (
        <button type="button" className="dv dv-a dv-trilho" onClick={focarCampo} aria-label="Abrir o Copiloto">
          <span className="c5 dv-cop-marca"><Marca estado={escrevendo ? 'vivo' : 'parado'} tamanho={18} /></span>
          <span className="dv-trilho-texto">Copiloto</span>
        </button>
      ))}

      <Modal
        open={janela === 'codigo'}
        onClose={() => setJanela(null)}
        title="O código desta versão"
        className="max-w-4xl"
        footer={
          <div className="flex justify-between items-center gap-2">
            <span className="text-xs text-surface-400">Roda isolado do app: sem rede, sem acesso à sua sessão; os números só pela ponte de dados.</span>
            <div className="flex gap-2">
              <Button variant="neutral" size="sm" onClick={() => { void navigator.clipboard?.writeText(painel.codigo).catch(() => undefined) }}>Copiar</Button>
              <Button size="sm" onClick={() => setJanela(null)}>Fechar</Button>
            </div>
          </div>
        }
      >
        <pre className="esc-codigo"><code>{painel.codigo}</code></pre>
      </Modal>

      <Modal
        open={janela === 'nome'}
        onClose={() => setJanela(null)}
        title="Renomear o painel"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="neutral" size="sm" onClick={() => setJanela(null)}>Cancelar</Button>
            <Button size="sm" disabled={!nome.trim()} onClick={() => { escritos.renomear(id, nome.trim()); setJanela(null) }}>Salvar</Button>
          </div>
        }
      >
        <form onSubmit={(e) => { e.preventDefault(); if (nome.trim()) { escritos.renomear(id, nome.trim()); setJanela(null) } }}>
          <label htmlFor="genui-nome-do-escrito" className="block text-xs font-medium text-surface-300 mb-1.5">Nome</label>
          <Input id="genui-nome-do-escrito" size="lg" value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} autoFocus />
        </form>
      </Modal>
    </div>
  )
}
