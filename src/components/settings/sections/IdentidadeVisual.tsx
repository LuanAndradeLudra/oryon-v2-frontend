import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ImageUp, Lightbulb, Trash2 } from 'lucide-react'
import { SectionHeader } from '../SectionHeader'
import { SettingsSection } from '../SettingsSection'
import { Banner } from '@/components/ui/Banner'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { ErrorState } from '@/components/ui/ErrorState'
import { SkeletonCard } from '@/components/ui/Skeleton'
import { Dica } from '@/components/planos/Dica'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/useToast'
import { isAdminTier } from '@/lib/roleHelpers'
import { cn, getApiErrorMessage } from '@/lib/utils'
import {
  CORES_NEUTRAS, ESTILOS_DA_MARCA, FONTES_DA_MARCA, TOM_MAXIMO, TIPOS_DO_LOGO,
  combinarRodape, corValida, marcaDaEmpresaApi, mensagemDoErroDoLogo, problemaDoLogo,
  type CoresDaMarca, type EstiloDaMarca, type FonteDaMarca, type MarcaDaEmpresa, type MarcaParaSalvar, type RodapeDaMarca,
} from '@/services/marcaDaEmpresa'
import { PreviaDoRelatorio } from './PreviaDoRelatorio'
import { useAvisoAoSair } from './useAvisoAoSair'

/**
 * Configurações → Identidade visual (kit da marca, Frente 3 do contrato MARCA-E-RELATORIOS).
 * O Copiloto usa este kit em todo PDF, HTML ou apresentação que criar. Qualquer papel lê;
 * só o papel admin altera (o backend recusa os demais). A prévia ao lado é HTML e CSS puro.
 */

const CAMPOS_DE_COR: Array<{ campo: keyof CoresDaMarca; rotulo: string; dica: string }> = [
  { campo: 'primaria', rotulo: 'Cor primária', dica: 'A cor principal da marca: títulos, cabeçalho e as barras dos gráficos. Exemplo: #1E3A8A.' },
  { campo: 'secundaria', rotulo: 'Cor secundária', dica: 'Apoio discreto: linhas, cabeçalho das tabelas e detalhes. Prefira um tom mais claro. Exemplo: #94A3B8.' },
  { campo: 'destaque', rotulo: 'Cor de destaque', dica: 'Só para chamar atenção: o número do mês atual, um alerta, a barra que importa. Use pouco. Exemplo: #0F766E.' },
]

const NOME_DO_ESTILO: Record<EstiloDaMarca, { nome: string; descricao: string }> = {
  sobrio: { nome: 'Sóbrio', descricao: 'Fundo branco, linhas finas, cor só no essencial.' },
  moderno: { nome: 'Moderno', descricao: 'Faixa colorida no cabeçalho e cantos arredondados.' },
  classico: { nome: 'Clássico', descricao: 'Centralizado, com filete duplo, jeito de papel timbrado.' },
}

/**
 * `ondeMuda`: a tela em que o dado do Perfil da empresa se edita. O endereço fica nos dados fiscais
 * do Perfil da empresa; site e Instagram, no Contexto da IA. O telefone da empresa não tem campo
 * no app (muda pelo Copiloto ou pela API), então fica sem link. O e-mail não tem padrão: o da
 * conta é do administrador, não um contato público.
 */
const CAMPOS_DO_RODAPE: Array<{
  campo: keyof RodapeDaMarca
  rotulo: string
  exemplo: string
  tipo?: string
  ondeMuda?: { tela: string; href: string }
}> = [
  { campo: 'endereco', rotulo: 'Endereço', exemplo: 'Rua do Imperador, 288, Centro, Petrópolis', ondeMuda: { tela: 'Perfil da empresa', href: '/settings/company' } },
  { campo: 'telefone', rotulo: 'Telefone', exemplo: '(24) 2242-0000', tipo: 'tel' },
  { campo: 'email', rotulo: 'E-mail', exemplo: 'contato@suaclinica.com.br', tipo: 'email' },
  { campo: 'site', rotulo: 'Site', exemplo: 'suaclinica.com.br', ondeMuda: { tela: 'Contexto da IA', href: '/settings/company-brain' } },
  { campo: 'instagram', rotulo: 'Instagram', exemplo: '@suaclinica', ondeMuda: { tela: 'Contexto da IA', href: '/settings/company-brain' } },
]

/** O ⓘ de cada campo do rodapé: de onde vem o dado quando o campo fica em branco. */
function dicaDoRodape(campo: keyof RodapeDaMarca, exemplo: string, doPerfil: string | undefined): string {
  const comoEscrito = `Sai no rodapé exatamente como escrito aqui. Exemplo: ${exemplo}.`
  if (campo === 'email') return `${comoEscrito} Em branco, não sai nenhum e-mail: o e-mail da conta não vai para os documentos.`
  if (!doPerfil) return `${comoEscrito} Em branco, o Copiloto usa o do Perfil da empresa, quando houver.`
  return `Em branco, o Copiloto usa o do Perfil da empresa (${doPerfil}). Escreva aqui para usar outro só nos documentos. Para não sair no documento, apague o dado no Perfil da empresa.`
}

const emailValido = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)

const doServidor = (m: MarcaDaEmpresa): MarcaParaSalvar => ({ cores: m.cores, fonte: m.fonte, estilo: m.estilo, tom: m.tom, rodape: m.rodape })

/** O que vai no PUT: textos aparados; vazio sai do rodapé; tom vazio vira null. */
function paraSalvar(r: MarcaParaSalvar): MarcaParaSalvar {
  const rodape: RodapeDaMarca = {}
  for (const { campo } of CAMPOS_DO_RODAPE) {
    const v = r.rodape?.[campo]?.trim()
    if (v) rodape[campo] = v
  }
  return { cores: r.cores, fonte: r.fonte, estilo: r.estilo, tom: r.tom?.trim() || null, rodape }
}

const tamanhoEmKb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('pt-BR')} KB`

function Campo({ id, rotulo, dica, erro, ajuda, children }: { id: string; rotulo: string; dica: string; erro?: string | null; ajuda?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-[5px]">
      <div className="flex items-center gap-1">
        <label htmlFor={id} className="text-xs font-semibold text-surface-100">{rotulo}</label>
        <Dica texto={dica} rotulo={`Sobre ${rotulo.toLowerCase()}:`} />
      </div>
      {children}
      {erro ? <p role="alert" className="text-xs text-danger">{erro}</p> : ajuda ? <p className="text-xs text-surface-500">{ajuda}</p> : null}
    </div>
  )
}

/** A miniatura de cada estilo: o cabeçalho e duas linhas, nas cores atuais. */
function MiniaturaDoEstilo({ estilo, cores }: { estilo: EstiloDaMarca; cores: CoresDaMarca }) {
  const linhas = <><span className="block h-[3px] w-4/5 rounded-sm bg-[#D1D5DB]" /><span className="block h-[3px] w-3/5 rounded-sm bg-[#E5E7EB]" /></>
  return (
    <span aria-hidden="true" className={cn('flex h-14 w-full flex-col gap-1.5 overflow-hidden border border-[#E5E7EB] bg-white', estilo === 'moderno' ? 'rounded-[6px]' : 'rounded-[2px]')}>
      {estilo === 'moderno' && <span className="block h-4" style={{ background: cores.primaria }} />}
      {estilo === 'sobrio' && <span className="mx-2 mt-2 block h-2 border-b" style={{ borderColor: cores.secundaria }} />}
      {estilo === 'classico' && <span className="mx-2 mt-2 block h-2" style={{ borderBottom: `3px double ${cores.primaria}` }} />}
      <span className={cn('flex flex-col gap-1 px-2', estilo === 'classico' && 'items-center')}>{linhas}</span>
    </span>
  )
}

export function IdentidadeVisual() {
  const { user } = useAuth()
  const { toast } = useToast()
  const podeEditar = isAdminTier(user?.role)

  const [marca, setMarca] = useState<MarcaDaEmpresa | null>(null)
  const [erroDeCarga, setErroDeCarga] = useState(false)
  const [rascunho, setRascunho] = useState<MarcaParaSalvar | null>(null)
  // O texto de cada campo hex (pode estar incompleto enquanto a pessoa digita).
  const [hex, setHex] = useState<CoresDaMarca>(CORES_NEUTRAS)
  const [salvando, setSalvando] = useState(false)
  const [logo, setLogo] = useState<{ versao: string; url: string } | null>(null)
  const [logoOcupado, setLogoOcupado] = useState<'enviando' | 'removendo' | null>(null)
  const [erroDoLogo, setErroDoLogo] = useState<string | null>(null)
  const entradaDoLogo = useRef<HTMLInputElement>(null)

  const aplicar = useCallback((m: MarcaDaEmpresa) => {
    setMarca(m)
    setRascunho(doServidor(m))
    setHex(m.cores ?? CORES_NEUTRAS)
  }, [])

  const carregar = useCallback(async () => {
    try {
      aplicar(await marcaDaEmpresaApi.ler())
      setErroDeCarga(false)
    } catch {
      setErroDeCarga(true)
    }
  }, [aplicar])

  useEffect(() => { void carregar() }, [carregar])

  // O logo vem pela rota autenticada; vira uma URL de blob, liberada quando troca ou sai da tela.
  const versaoDoLogo = marca?.logo ? `${marca.logo.mime}:${marca.logo.tamanho}:${marca.atualizadoEm ?? ''}` : null
  useEffect(() => {
    if (!versaoDoLogo) return
    let vivo = true
    let url: string | null = null
    marcaDaEmpresaApi.baixarLogo()
      .then((blob) => {
        if (!vivo) return
        url = URL.createObjectURL(blob)
        setLogo({ versao: versaoDoLogo, url })
      })
      .catch(() => undefined)
    return () => {
      vivo = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [versaoDoLogo])
  const logoUrl = logo && logo.versao === versaoDoLogo ? logo.url : null

  const mudou = Boolean(marca && rascunho) && JSON.stringify(paraSalvar(rascunho!)) !== JSON.stringify(paraSalvar(doServidor(marca!)))
  useAvisoAoSair(podeEditar && mudou)

  const cabecalho = (acao?: ReactNode) => (
    <SectionHeader
      title="Identidade visual"
      description="Logo, cores, fonte e dados de contato que o Copiloto usa nos documentos que cria para a sua empresa."
      fixo={Boolean(acao)}
      action={acao}
    />
  )

  if (erroDeCarga) return <div>{cabecalho()}<ErrorState compact onRetry={() => { setErroDeCarga(false); void carregar() }} /></div>
  if (!marca || !rascunho) return <div aria-busy="true">{cabecalho()}<SkeletonCard lines={4} /></div>

  const erroDaCor = (campo: keyof CoresDaMarca) => (rascunho.cores && !corValida(hex[campo]) ? 'Use o formato #RRGGBB, por exemplo #0F766E.' : null)
  const coresComErro = CAMPOS_DE_COR.some(({ campo }) => erroDaCor(campo))
  const emailRodape = rascunho.rodape?.email?.trim() ?? ''
  const erroDoEmail = emailRodape && !emailValido(emailRodape) ? 'E-mail inválido. Exemplo: contato@suaclinica.com.br' : null
  const invalido = coresComErro || Boolean(erroDoEmail)

  const mudar = (m: Partial<MarcaParaSalvar>) => setRascunho((r) => (r ? { ...r, ...m } : r))
  const mudarCor = (campo: keyof CoresDaMarca, valor: string) => {
    setHex((h) => ({ ...h, [campo]: valor }))
    if (corValida(valor)) setRascunho((r) => (r?.cores ? { ...r, cores: { ...r.cores, [campo]: valor.toUpperCase() } } : r))
  }
  const mudarRodape = (campo: keyof RodapeDaMarca, valor: string) => setRascunho((r) => (r ? { ...r, rodape: { ...r.rodape, [campo]: valor } } : r))

  const salvar = async () => {
    if (invalido) return
    setSalvando(true)
    try {
      aplicar(await marcaDaEmpresaApi.salvar(paraSalvar(rascunho)))
      toast('Identidade visual salva. O Copiloto usa nos próximos documentos.', 'success')
    } catch (e) {
      toast(getApiErrorMessage(e, 'Não foi possível salvar. Tente de novo.'), 'error')
    } finally {
      setSalvando(false)
    }
  }

  const enviarLogo = async (arquivo: File) => {
    const problema = problemaDoLogo(arquivo)
    if (problema) { setErroDoLogo(problema); return }
    setErroDoLogo(null)
    setLogoOcupado('enviando')
    try {
      await marcaDaEmpresaApi.enviarLogo(arquivo)
      const atual = await marcaDaEmpresaApi.ler()
      // Só o logo muda: o resto do rascunho (ainda não salvo) fica como a pessoa deixou.
      setMarca(atual)
    } catch (e) {
      setErroDoLogo(mensagemDoErroDoLogo(e))
    } finally {
      setLogoOcupado(null)
    }
  }

  const removerLogo = async () => {
    setErroDoLogo(null)
    setLogoOcupado('removendo')
    try {
      await marcaDaEmpresaApi.removerLogo()
      setMarca((m) => (m ? { ...m, logo: null } : m))
    } catch (e) {
      setErroDoLogo(getApiErrorMessage(e, 'Não deu para remover o logo agora.'))
    } finally {
      setLogoOcupado(null)
    }
  }

  const cores = rascunho.cores ?? CORES_NEUTRAS

  return (
    <div>
      {cabecalho(podeEditar ? <Button onClick={() => void salvar()} loading={salvando} disabled={!mudou || invalido}>Salvar alterações</Button> : undefined)}

      <div className="flex flex-col gap-3">
        <Banner variant="info" icon={<Lightbulb className="h-3.5 w-3.5" />}>
          <div className="space-y-1">
            <p className="font-medium">Como funciona</p>
            <ul className="list-disc space-y-0.5 pl-4">
              <li>O Copiloto usa isto em todo PDF, HTML ou apresentação que criar: logo no cabeçalho, títulos na fonte, gráficos nas cores.</li>
              <li>Dados de contato saem do rodapé daqui. O que ficar em branco vem do Perfil da empresa; sem nenhum dos dois, o Copiloto não coloca e nunca inventa.</li>
              <li>Sem cores próprias, os documentos saem no padrão neutro: tons de cinza, com verde-petróleo só no que merece destaque.</li>
            </ul>
          </div>
        </Banner>
        {!podeEditar && <Banner variant="neutral">Só um administrador da empresa altera a identidade visual. Aqui você vê como ela está.</Banner>}
      </div>

      <SettingsSection title="Prévia" description="Uma página de relatório como o Copiloto montaria com o kit. Muda enquanto você edita; os números são de exemplo.">
        <PreviaDoRelatorio cores={rascunho.cores} fonte={rascunho.fonte} estilo={rascunho.estilo} rodape={combinarRodape(rascunho.rodape, marca.rodapeDoPerfil)} logoUrl={logoUrl} />
        <p className="mt-2 text-xs text-surface-500">A letra da prévia é aproximada quando a fonte não está instalada no aparelho; no documento sai a fonte escolhida.</p>
      </SettingsSection>

      <SettingsSection title="Logo" description="Aparece no cabeçalho de cada documento.">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-16 w-32 items-center justify-center rounded-[6px] border border-[var(--bd2)] bg-white p-2">
            {logoUrl
              ? <img src={logoUrl} alt="Logo atual da empresa" className="max-h-full max-w-full object-contain" />
              : <span className="text-xs text-[#6B7280]">Sem logo</span>}
          </div>
          <div className="flex flex-col gap-2">
            {podeEditar && (
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" leftIcon={<ImageUp className="h-3.5 w-3.5" />} loading={logoOcupado === 'enviando'} disabled={logoOcupado !== null} onClick={() => entradaDoLogo.current?.click()}>
                  {marca.logo ? 'Trocar logo' : 'Enviar logo'}
                </Button>
                {marca.logo && (
                  <Button variant="ghost" size="sm" leftIcon={<Trash2 className="h-3.5 w-3.5" />} loading={logoOcupado === 'removendo'} disabled={logoOcupado !== null} onClick={() => void removerLogo()}>
                    Remover
                  </Button>
                )}
                <input
                  ref={entradaDoLogo}
                  type="file"
                  accept={TIPOS_DO_LOGO.join(',')}
                  className="hidden"
                  aria-label="Arquivo do logo"
                  onChange={(e) => {
                    const arquivo = e.target.files?.[0]
                    e.target.value = ''
                    if (arquivo) void enviarLogo(arquivo)
                  }}
                />
              </div>
            )}
            <p className="text-xs text-surface-500">
              PNG, JPEG ou SVG, até 512 KB. Prefira fundo transparente.
              {marca.logo && ` Atual: ${marca.logo.mime.replace('image/', '').replace('svg+xml', 'svg').toUpperCase()}, ${tamanhoEmKb(marca.logo.tamanho)}.`}
            </p>
            {erroDoLogo && <p role="alert" className="text-xs text-danger">{erroDoLogo}</p>}
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title="Cores" description="Três cores bastam. O resto do documento fica em tons de cinza.">
        {rascunho.cores ? (
          <div className="flex flex-col gap-4">
            {CAMPOS_DE_COR.map(({ campo, rotulo, dica }) => (
              <Campo key={campo} id={`marca-cor-${campo}`} rotulo={rotulo} dica={dica} erro={erroDaCor(campo)}>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label={`Seletor da ${rotulo.toLowerCase()}`}
                    value={corValida(hex[campo]) ? hex[campo].toLowerCase() : rascunho.cores![campo].toLowerCase()}
                    disabled={!podeEditar}
                    onChange={(e) => mudarCor(campo, e.target.value.toUpperCase())}
                    className="h-9 w-11 flex-shrink-0 cursor-pointer rounded-[6px] border border-[var(--bd2)] bg-surface-800 p-1 disabled:cursor-not-allowed"
                  />
                  <Input
                    id={`marca-cor-${campo}`}
                    className="w-32 font-mono uppercase"
                    value={hex[campo]}
                    maxLength={7}
                    readOnly={!podeEditar}
                    error={erroDaCor(campo) ?? undefined}
                    onChange={(e) => mudarCor(campo, e.target.value.trim())}
                  />
                </div>
              </Campo>
            ))}
            {podeEditar && (
              <div>
                <Button variant="ghost" size="sm" onClick={() => { mudar({ cores: null }); setHex(CORES_NEUTRAS) }}>Voltar ao padrão neutro</Button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-surface-200">Sem cores próprias: os documentos saem no padrão neutro.</p>
            {podeEditar && (
              <div>
                <Button variant="secondary" size="sm" onClick={() => { mudar({ cores: CORES_NEUTRAS }); setHex(CORES_NEUTRAS) }}>Definir as cores da marca</Button>
              </div>
            )}
          </div>
        )}
      </SettingsSection>

      <SettingsSection title="Fonte" description="A letra dos títulos e do texto dos documentos.">
        <Campo id="marca-fonte" rotulo="Fonte" dica="Lista fechada de fontes livres, que o Copiloto tem certeza de conseguir usar no PDF. Inter e Roboto são neutras; Source Serif 4 e Merriweather têm serifa, com jeito mais tradicional.">
          <Select id="marca-fonte" className="max-w-xs" value={rascunho.fonte} disabled={!podeEditar} onChange={(e) => mudar({ fonte: e.target.value as FonteDaMarca })}>
            {FONTES_DA_MARCA.map((f) => <option key={f} value={f}>{f}</option>)}
          </Select>
        </Campo>
      </SettingsSection>

      <SettingsSection title="Estilo" description="O jeito da página: cabeçalho, linhas e alinhamento.">
        <div role="radiogroup" aria-label="Estilo dos documentos" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {ESTILOS_DA_MARCA.map((e) => {
            const marcado = rascunho.estilo === e
            return (
              <button
                key={e}
                type="button"
                role="radio"
                aria-checked={marcado}
                disabled={!podeEditar}
                onClick={() => mudar({ estilo: e })}
                className={cn(
                  'flex flex-col gap-2 rounded-[8px] border p-2.5 text-left transition-colors disabled:cursor-default',
                  marcado ? 'border-brand-500 shadow-[0_0_0_1px_var(--color-brand-500)]' : 'border-[var(--bd2)] enabled:hover:bg-[var(--rowhover)]',
                )}
              >
                <MiniaturaDoEstilo estilo={e} cores={cores} />
                <span className="text-sm font-semibold text-surface-100">{NOME_DO_ESTILO[e].nome}</span>
                <span className="text-xs text-surface-400">{NOME_DO_ESTILO[e].descricao}</span>
              </button>
            )
          })}
        </div>
      </SettingsSection>

      <SettingsSection title="Tom" description="Como os textos dos documentos devem soar.">
        <Campo
          id="marca-tom"
          rotulo="Tom dos textos"
          dica="Uma frase curta basta. O Copiloto segue este tom nos títulos, resumos e conclusões dos documentos."
          ajuda={`${(rascunho.tom ?? '').length}/${TOM_MAXIMO} caracteres`}
        >
          <Textarea
            id="marca-tom"
            rows={3}
            maxLength={TOM_MAXIMO}
            readOnly={!podeEditar}
            placeholder="Exemplo: acolhedor, sem jargão médico"
            value={rascunho.tom ?? ''}
            onChange={(e) => mudar({ tom: e.target.value })}
          />
        </Campo>
      </SettingsSection>

      <SettingsSection title="Rodapé" description="Os dados de contato do pé da página. Todos opcionais: o que ficar em branco usa o Perfil da empresa, e o que não estiver em nenhum dos dois não aparece.">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {CAMPOS_DO_RODAPE.map(({ campo, rotulo, exemplo, tipo, ondeMuda }) => {
            const doPerfil = marca.rodapeDoPerfil?.[campo]
            const herdado = Boolean(doPerfil) && !rascunho.rodape?.[campo]?.trim()
            return (
              <Campo
                key={campo}
                id={`marca-rodape-${campo}`}
                rotulo={rotulo}
                dica={dicaDoRodape(campo, exemplo, doPerfil)}
                erro={campo === 'email' ? erroDoEmail : null}
                ajuda={herdado ? (
                  <>
                    Do Perfil da empresa
                    {podeEditar && ondeMuda && <> · muda em <Link to={ondeMuda.href} className="font-semibold text-accent-dark hover:underline">{ondeMuda.tela}</Link></>}
                  </>
                ) : undefined}
              >
                <Input
                  id={`marca-rodape-${campo}`}
                  type={tipo ?? 'text'}
                  maxLength={200}
                  readOnly={!podeEditar}
                  placeholder={doPerfil ?? exemplo}
                  value={rascunho.rodape?.[campo] ?? ''}
                  error={campo === 'email' ? erroDoEmail ?? undefined : undefined}
                  onChange={(e) => mudarRodape(campo, e.target.value)}
                />
              </Campo>
            )
          })}
        </div>
      </SettingsSection>
    </div>
  )
}
