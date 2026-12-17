// O documento da caixa isolada (contrato §7): CSP primeiro, depois o kit (CSS + JS) e o código escrito
// pelo Copiloto no corpo. A CSP do contrato mais `form-action` e `base-uri` (sem formulário nem base
// para fora). Uma segunda CSP que o código gerado trouxer só pode apertar, nunca afrouxar (as políticas
// se somam), e uma `<meta>` de CSP fora do `<head>` é ignorada pelo navegador.

import KIT_JS from './kit/kit.js?raw'
import { KIT_CSS } from './kit/kitCss'

export const CSP_DA_CAIXA = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'"

/** O sandbox da caixa: só scripts. Sem same-origin (origem opaca: nada de cookie, storage ou DOM do app). */
export const SANDBOX_DA_CAIXA = 'allow-scripts'

export type TemaDaCaixa = 'claro' | 'escuro'

/** Um canal novo por documento (o app só aceita mensagens com ele). */
export function novoCanal(): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Os valores já conferidos pelo gateway que o desenho usa pela posição (`window.oryonConferidos`): quem escreveu o código só
 * viu o nome deles. Só leitura, e sem como fechar a etiqueta do script.
 */
const scriptDosConferidos = (conferidos: readonly unknown[]): string =>
  `<script>Object.defineProperty(window, 'oryonConferidos', { value: Object.freeze(${JSON.stringify(conferidos).replace(/</g, '\\u003c')}), writable: false, configurable: false })</script>`

export function montarDocumento({ codigo, canal, tema, conferidos }: { codigo: string; canal: string; tema: TemaDaCaixa; conferidos?: readonly unknown[] }): string {
  if (!/^[0-9a-f]{8,64}$/.test(canal)) throw new Error('canal inválido')
  return [
    '<!doctype html>',
    `<html lang="pt-BR" data-canal="${canal}" data-tema="${tema === 'claro' ? 'claro' : 'escuro'}">`,
    '<head>',
    `<meta http-equiv="Content-Security-Policy" content="${CSP_DA_CAIXA}">`,
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<style>${KIT_CSS}</style>`,
    `<script>${KIT_JS}</script>`,
    ...(conferidos?.length ? [scriptDosConferidos(conferidos)] : []),
    '</head>',
    `<body><div id="oryon-raiz">${codigo}</div></body>`,
    '</html>',
  ].join('\n')
}
