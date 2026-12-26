// ─── O nome de um arquivo da conversa vira link (24/12) ──────────────────────
//
// O Copiloto cita o arquivo pelo nome ("serramed-1-capa.png"); a tela liga o nome ao arquivo gerado na conversa e
// abre a prévia no painel. Nome que a conversa não tem fica como texto: nunca um link para nada.

import { createContext, useContext } from 'react'
import { GLIFO_DO_ARQUIVO, visualizadorDoArquivo, type ArquivoDoCopiloto } from './arquivosGerados'
import { IconeC5 } from './IconesDoCopiloto'

export interface ArquivosNoTexto {
  porNome: ReadonlyMap<string, ArquivoDoCopiloto>
  abrir?: (a: ArquivoDoCopiloto) => void
  /** Sem prévia (planilha, documento, zip): o link baixa, como na lista de artefatos. */
  baixar?: (a: ArquivoDoCopiloto) => void
  /** Todas as versões de cada arquivo, pelo nome sem caixa, da mais antiga para a mais nova. */
  versoes?: ReadonlyMap<string, readonly ArquivoDoCopiloto[]>
  /** Os bytes do arquivo, para a peça que desenha a capa dele. */
  obter?: (id: string) => Promise<Blob>
}

export const ArquivosDaConversa = createContext<ArquivosNoTexto>({ porNome: new Map() })
/** Os arquivos que este turno entregou, e se ele já terminou: o "depois" de um antes e depois é o arquivo do próprio turno. */
export const ArquivosDoTurno = createContext<{ arquivos: readonly ArquivoDoCopiloto[]; fechado: boolean }>({ arquivos: [], fechado: true })

/** O nome, sem caixa: o mesmo arquivo em outra versão fica com o id da mais nova (a lista vem em ordem). */
export function mapaDeArquivos(arquivos: Iterable<ArquivoDoCopiloto>): Map<string, ArquivoDoCopiloto> {
  const m = new Map<string, ArquivoDoCopiloto>()
  for (const a of arquivos) m.set(a.nome.toLowerCase(), a)
  return m
}

/** Extensões que viram link quando o nome é de um arquivo da conversa. */
export const NOME_DE_ARQUIVO_NO_TEXTO = String.raw`(?<![\p{L}\p{N}_/.-])[\p{L}\p{N}_][\p{L}\p{N}_.-]{0,100}\.(?:png|jpe?g|webp|gif|svg|pdf|xlsx|xls|csv|docx|pptx|md|html?|txt|json|zip)(?![\p{L}\p{N}_])`

export function NomeDeArquivo({ nome }: { nome: string }) {
  const { porNome, abrir, baixar } = useContext(ArquivosDaConversa)
  const a = porNome.get(nome.toLowerCase())
  const tipo = a ? visualizadorDoArquivo(a.tipo, a.nome)?.tipo : undefined
  const agir = !a ? null : tipo ? abrir : baixar
  if (!a || !agir) return <>{nome}</>
  return (
    <button type="button" className="c5-arq-link" onClick={() => agir(a)} title={`${tipo ? 'Abrir' : 'Baixar'} ${a.nome}`}>
      <IconeC5 nome={GLIFO_DO_ARQUIVO[tipo ?? 'outro']} tamanho={14} />
      <span className="c5-arq-link-n">{a.nome}</span>
    </button>
  )
}
