// O menu de toda peça de dado (onda 5): ver os dados na tela de onde vieram, ampliar, copiar em texto ou como tabela, baixar a
// planilha ou a imagem, e fixar no Dashboard como foto com data (decisão de 22/12/2026: não atualiza, e o rodapé diz isso). Um
// menu só, o mesmo em todas: o que a peça não tem (uma tabela, uma fonte com tela) simplesmente não aparece.

import { useContext, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { avisar } from '../avisos'
import { baixarBlob } from '../arquivosGerados'
import { MenuC5 } from '../Camada'
import { destinoDaFonte } from '../fontes'
import { FontesDoTurno } from '../SeloDeFonte'
import { useDesenhosDaConversa } from '../blocos/desenhos'
import { fotografar } from './foto'
import { codigoDaFoto, emCsv, emTsv, nomeDoArquivo, tabelaDaPeca } from './levar'
import type { Peca } from './motor'
import { pecaEmPalavras } from './palavras'

const copiar = (texto: string, aviso: string) => void navigator.clipboard?.writeText(texto).then(() => avisar(aviso), () => avisar('Não deu para copiar agora'))

export function MenuDaPeca({ n, titulo, fonte, painel, aoAmpliar }: {
  n: Exclude<Peca, { m: string }>
  titulo: string
  fonte: string | null
  /** A moldura inteira: é ela que vira imagem. */
  painel: RefObject<HTMLElement | null>
  /** Sem ela (a peça já está ampliada), o item não aparece. */
  aoAmpliar?: () => void
}) {
  const [aberto, setAberto] = useState(false)
  const [fixado, setFixado] = useState<string | null>(null)
  const { dono } = useDesenhosDaConversa()
  const ancora = useRef<HTMLButtonElement>(null)
  const { porCodigo } = useContext(FontesDoTurno)
  const destino = fonte && porCodigo[fonte] ? destinoDaFonte(porCodigo[fonte]).href : null
  const tabela = tabelaDaPeca(n)
  const nome = titulo || 'Peça da resposta'
  const fazer = (f: () => void) => () => { setAberto(false); f() }
  const item = (rotulo: string, f: () => void) => <button type="button" role="menuitem" className="c5-opcao c5-uma" onClick={fazer(f)}><span className="c5-txt"><span className="c5-nm">{rotulo}</span></span></button>
  const foto = dono ? codigoDaFoto(n) : null
  const fixar = async () => {
    const { fixarEscrito } = await import('@/components/genui/escrita/armazenamento')
    const r = fixarEscrito(dono!, nome, foto!)
    if (r.ok) { setFixado(r.painel); avisar('Fixado no Dashboard como foto de hoje') } else avisar(r.motivo === 'cheio' ? 'Você já tem o máximo de painéis. Exclua um no Dashboard para fixar outro.' : 'Não coube no armazenamento deste navegador.', 'fechar', true)
  }
  const imagem = async () => {
    const el = painel.current
    const blob = el ? await fotografar(el) : null
    if (blob) baixarBlob(blob, nomeDoArquivo(nome, 'png'))
    else avisar('Não deu para gerar a imagem neste navegador. Use Copiar.', 'fechar', true)
  }
  return (
    <>
      <button ref={ancora} type="button" className="c5-ui-menu-da-peca" data-fora-da-foto aria-haspopup="menu" aria-expanded={aberto} aria-label={`Ações: ${nome}`} onClick={() => setAberto((v) => !v)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
      </button>
      <MenuC5 aberto={aberto} aoFechar={() => setAberto(false)} ancora={ancora} lado="baixo" alinhar="direita" largura={220} rotulo={`Ações de ${nome}`}>
        {destino && <Link role="menuitem" className="c5-opcao c5-uma" to={destino} onClick={() => setAberto(false)}><span className="c5-txt"><span className="c5-nm">Ver os dados no app</span></span></Link>}
        {aoAmpliar && item('Ampliar', aoAmpliar)}
        {item('Copiar texto', () => copiar(pecaEmPalavras(n), 'Texto copiado'))}
        {tabela && item('Copiar como tabela', () => copiar(emTsv(tabela), 'Tabela copiada: cole na planilha'))}
        {tabela && item('Baixar planilha', () => baixarBlob(new Blob([emCsv(tabela)], { type: 'text/csv;charset=utf-8' }), nomeDoArquivo(nome, 'csv')))}
        {item('Baixar imagem', () => void imagem())}
        {fixado ? <Link role="menuitem" className="c5-opcao c5-uma" to={`/dashboard?painel=${fixado}`} onClick={() => setAberto(false)}><span className="c5-txt"><span className="c5-nm">Abrir no Dashboard</span></span></Link>
          : foto && item('Fixar no Dashboard (foto de hoje)', () => void fixar())}
      </MenuC5>
    </>
  )
}
