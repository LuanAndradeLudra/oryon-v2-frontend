// ─── Formulário na conversa (onda 5, §8.1): o que não depende da biblioteca de apps ───
//
// O resultado de `abrir_formulario` chega como o evento `formulario { id, tipo, recurso, dados }`, e o turno segue.
// Aqui fica o lugar do formulário na conversa. O quadro isolado que o desenha (`iframe` com `sandbox="allow-scripts"`,
// sem `allow-same-origin`, pela ponte de apps do MCP) espera a biblioteca `@modelcontextprotocol/ext-apps`, que ainda
// não está instalada: até lá, a conversa mostra que há um formulário pronto, sem abrir nada. As chamadas do cartão
// vão sempre à rota do gateway (`chamarDoFormulario`), nunca direto ao backend.

import type { FormularioNaTela } from './estado'
import { IconeC5 } from './IconesDoCopiloto'

export function CartaoDoFormulario({ f }: { f: FormularioNaTela }) {
  return (
    <div className="c5-fim-turno c5-formulario" role="status">
      <IconeC5 nome="plano" tamanho={14} />
      <span>Preparei um formulário para você conferir e salvar{f.recurso ? <>: <bdi>{f.recurso}</bdi></> : ''}. Ele abre aqui assim que a tela dos formulários estiver pronta.{f.contaminada && ' Os valores vieram de texto de fora da empresa (mensagem, página ou arquivo): confira cada campo antes de salvar.'}</span>
    </div>
  )
}
