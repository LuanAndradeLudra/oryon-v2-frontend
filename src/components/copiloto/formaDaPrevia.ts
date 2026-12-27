// O tamanho e o tipo do que a prévia traz: a tela decide por eles onde cada parte aparece.

import type { PreviaDaAcao } from './api'

const ehLongo = (v: string | null) => v !== null && (v.length > 60 || v.includes('\n'))
/**
 * Rótulo comprido vai em cima do valor. O nome do campo pode vir do modelo: lado a lado, ele empurrava o
 * valor curto (um preço, uma chave Pix) para fora do cartão, e a pessoa aprovava sem vê-lo.
 */
const ROTULO_CURTO = 40
export const emBloco = (rotulo: string, ...valores: Array<string | null>) => rotulo.length > ROTULO_CURTO || valores.some(ehLongo)

/** O que sai para uma pessoa pelo WhatsApp: o texto aparece como a mensagem que ela vai receber. */
export const ehMensagem = (p: PreviaDaAcao) => /_(envio|disparo)_/.test(p.ferramenta)

const LINHAS_NO_CARTAO = 4
/** Tudo o que a prévia traz cabe em poucas linhas curtas, sem nada escondido? */
export const cabeEmLinhas = (p: PreviaDaAcao) =>
  p.campos.length + p.mudancas.length + (p.alvo ? 1 : 0) <= LINHAS_NO_CARTAO && !ehLongo(p.alvo)
  && !p.campos.some((c) => emBloco(c.rotulo, c.valor)) && !p.mudancas.some((m) => emBloco(m.rotulo, m.antes, m.depois))
