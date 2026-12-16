import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import type { MarcaDaEmpresa } from '@/services/marcaDaEmpresa'

/** Configurações → Identidade visual (contrato MARCA-E-RELATORIOS, Frente 3 → Frontend). */

const { get, put, del } = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), del: vi.fn() }))
vi.mock('@/services/api', () => ({ api: { get, put, delete: del } }))
const auth = vi.hoisted(() => ({ atual: { user: { id: 'u1', role: 'admin' } } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth.atual }))
const toast = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ toast }) }))
vi.mock('../SectionHeader', () => ({ SectionHeader: ({ title, action }: { title: string; action?: ReactNode }) => <div><h1>{title}</h1>{action}</div> }))

import { IdentidadeVisual } from './IdentidadeVisual'

const BASE: MarcaDaEmpresa = {
  cores: { primaria: '#1E3A8A', secundaria: '#94A3B8', destaque: '#DC2626' },
  fonte: 'Inter',
  estilo: 'sobrio',
  tom: 'acolhedor, sem jargão médico',
  rodape: { telefone: '(24) 2242-0000' },
  rodapeDoPerfil: null,
  logo: null,
  atualizadoEm: '2026-12-06T12:00:00.000Z',
}

const servir = (marca: MarcaDaEmpresa) => get.mockImplementation(async (url: string) => {
  if (url === '/workspace/marca') return { data: marca }
  throw new Error(`rota inesperada ${url}`)
})

beforeEach(() => {
  get.mockReset()
  put.mockReset()
  del.mockReset()
  toast.mockReset()
  auth.atual = { user: { id: 'u1', role: 'admin' } }
})

describe('Identidade visual · admin edita', () => {
  it('mostra o "como funciona" e salva as cores no formato do contrato', async () => {
    servir(BASE)
    put.mockImplementation(async (_url: string, corpo: Partial<MarcaDaEmpresa>) => ({ data: { ...BASE, ...corpo } }))
    render(<IdentidadeVisual />)
    expect(await screen.findByText('Como funciona')).toBeTruthy()
    expect(screen.getByText(/o Copiloto usa isto em todo PDF, HTML ou apresentação/i)).toBeTruthy()

    const salvar = screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement
    expect(salvar.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Cor primária'), { target: { value: '#123abc' } })
    expect(salvar.disabled).toBe(false)
    fireEvent.click(salvar)
    await waitFor(() => expect(put).toHaveBeenCalledWith('/workspace/marca', {
      cores: { primaria: '#123ABC', secundaria: '#94A3B8', destaque: '#DC2626' },
      fonte: 'Inter',
      estilo: 'sobrio',
      tom: 'acolhedor, sem jargão médico',
      rodape: { telefone: '(24) 2242-0000' },
    }))
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Identidade visual salva'), 'success')
  })

  it('hex inválido mostra o formato certo e trava o Salvar', async () => {
    servir(BASE)
    render(<IdentidadeVisual />)
    fireEvent.change(await screen.findByLabelText('Cor de destaque'), { target: { value: '#12' } })
    expect(screen.getByText('Use o formato #RRGGBB, por exemplo #0F766E.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement).disabled).toBe(true)
    expect(put).not.toHaveBeenCalled()
  })

  it('sem cores próprias: padrão neutro até a pessoa definir as cores', async () => {
    servir({ ...BASE, cores: null })
    render(<IdentidadeVisual />)
    expect(await screen.findByText('Sem cores próprias: os documentos saem no padrão neutro.')).toBeTruthy()
    expect(screen.getByTestId('previa-barra-destaque').style.backgroundColor).toBe('rgb(15, 118, 110)')
    fireEvent.click(screen.getByRole('button', { name: 'Definir as cores da marca' }))
    expect((screen.getByLabelText('Cor de destaque') as HTMLInputElement).value).toBe('#0F766E')
  })
})

describe('Identidade visual · quem não é admin só lê', () => {
  it('supervisor vê os campos travados, sem Salvar nem envio de logo', async () => {
    auth.atual = { user: { id: 'u2', role: 'supervisor' } }
    servir(BASE)
    render(<IdentidadeVisual />)
    expect(await screen.findByText(/Só um administrador da empresa altera a identidade visual/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Salvar alterações' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Enviar logo|Trocar logo/ })).toBeNull()
    expect(screen.queryByLabelText('Arquivo do logo')).toBeNull()
    expect((screen.getByLabelText('Cor primária') as HTMLInputElement).readOnly).toBe(true)
    expect((screen.getByLabelText('Seletor da cor primária') as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByLabelText('Fonte') as HTMLSelectElement).disabled).toBe(true)
    expect((screen.getByRole('radio', { name: /Moderno/ }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('Identidade visual · logo', () => {
  const png = () => new File(['png'], 'logo.png', { type: 'image/png' })

  it('envia o arquivo cru com o Content-Type da imagem e mostra os limites', async () => {
    servir(BASE)
    put.mockResolvedValue({ data: {} })
    render(<IdentidadeVisual />)
    expect(await screen.findByText(/PNG, JPEG ou SVG, até 512 KB/)).toBeTruthy()
    const arquivo = png()
    fireEvent.change(screen.getByLabelText('Arquivo do logo'), { target: { files: [arquivo] } })
    await waitFor(() => expect(put).toHaveBeenCalledWith('/workspace/marca/logo', arquivo, { headers: { 'Content-Type': 'image/png' } }))
  })

  it('413 do servidor: avisa que passou de 512 KB', async () => {
    servir(BASE)
    put.mockRejectedValue({ response: { status: 413 } })
    render(<IdentidadeVisual />)
    fireEvent.change(await screen.findByLabelText('Arquivo do logo'), { target: { files: [png()] } })
    expect(await screen.findByText('O logo passa de 512 KB. Reduza a imagem e envie de novo.')).toBeTruthy()
  })

  it('415 do servidor: avisa os tipos aceitos', async () => {
    servir(BASE)
    put.mockRejectedValue({ response: { status: 415 } })
    render(<IdentidadeVisual />)
    fireEvent.change(await screen.findByLabelText('Arquivo do logo'), { target: { files: [png()] } })
    expect(await screen.findByText('Esse tipo de arquivo não serve. Envie o logo em PNG, JPEG ou SVG.')).toBeTruthy()
  })

  it('tipo errado ou grande demais nem chega a subir', async () => {
    servir(BASE)
    render(<IdentidadeVisual />)
    fireEvent.change(await screen.findByLabelText('Arquivo do logo'), { target: { files: [new File(['gif'], 'logo.gif', { type: 'image/gif' })] } })
    expect(await screen.findByText('O logo precisa ser PNG, JPEG ou SVG.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Arquivo do logo'), { target: { files: [new File([new Uint8Array(600 * 1024)], 'logo.png', { type: 'image/png' })] } })
    expect(await screen.findByText('O logo passa de 512 KB. Reduza a imagem e envie de novo.')).toBeTruthy()
    expect(put).not.toHaveBeenCalled()
  })
})

describe('Identidade visual · prévia ao vivo', () => {
  it('a página de exemplo usa as cores, o estilo e o rodapé do rascunho', async () => {
    servir(BASE)
    render(<IdentidadeVisual />)
    const destaque = await screen.findByTestId('previa-barra-destaque')
    expect(destaque.style.backgroundColor).toBe('rgb(220, 38, 38)')
    expect(screen.getAllByTestId('previa-barra')[0].style.backgroundColor).toBe('rgb(30, 58, 138)')
    expect(screen.getByTestId('previa-titulo').style.color).toBe('rgb(30, 58, 138)')

    fireEvent.change(screen.getByLabelText('Cor de destaque'), { target: { value: '#00FF00' } })
    expect(screen.getByTestId('previa-barra-destaque').style.backgroundColor).toBe('rgb(0, 255, 0)')

    fireEvent.click(screen.getByRole('radio', { name: /Moderno/ }))
    expect(screen.getByTestId('previa-cabecalho-da-tabela').style.backgroundColor).toBe('rgb(30, 58, 138)')

    expect(screen.getByTestId('previa-rodape-contato').textContent).toBe('Sua empresa · (24) 2242-0000')
    fireEvent.change(screen.getByLabelText('Site'), { target: { value: 'clinica.com.br' } })
    expect(screen.getByTestId('previa-rodape-contato').textContent).toBe('Sua empresa · (24) 2242-0000 · clinica.com.br')
  })
})

describe('Identidade visual · rodapé com o Perfil da empresa', () => {
  const COM_PERFIL: MarcaDaEmpresa = {
    ...BASE,
    rodapeDoPerfil: {
      endereco: 'Av. Paulo de Frontin, 455, Sala 2, Aterrado, Volta Redonda/RJ',
      telefone: '(24) 3348-1000',
      site: 'clinica.com.br',
      instagram: '@clinica.vida',
    },
  }
  const renderizar = () => render(<MemoryRouter><IdentidadeVisual /></MemoryRouter>)

  it('campo vazio mostra o valor do perfil como sugestão, com "Do Perfil da empresa" e onde ele muda', async () => {
    servir(COM_PERFIL)
    renderizar()
    const endereco = (await screen.findByLabelText('Endereço')) as HTMLInputElement
    expect(endereco.value).toBe('')
    expect(endereco.placeholder).toBe('Av. Paulo de Frontin, 455, Sala 2, Aterrado, Volta Redonda/RJ')
    expect((screen.getByLabelText('Site') as HTMLInputElement).placeholder).toBe('clinica.com.br')
    expect((screen.getByLabelText('Instagram') as HTMLInputElement).placeholder).toBe('@clinica.vida')
    // Telefone preenchido no kit: vale o do kit, sem a marca do perfil. E-mail não tem padrão.
    expect((screen.getByLabelText('Telefone') as HTMLInputElement).value).toBe('(24) 2242-0000')
    expect((screen.getByLabelText('E-mail') as HTMLInputElement).placeholder).toBe('contato@suaclinica.com.br')
    expect(screen.getAllByText(/^Do Perfil da empresa/)).toHaveLength(3)

    expect(screen.getByRole('link', { name: 'Perfil da empresa' }).getAttribute('href')).toBe('/settings/company')
    const contexto = screen.getAllByRole('link', { name: 'Contexto da IA' })
    expect(contexto).toHaveLength(2)
    expect(contexto[0].getAttribute('href')).toBe('/settings/company-brain')
    expect(screen.getByRole('button', { name: /Sobre endereço: Em branco, o Copiloto usa o do Perfil da empresa \(Av\. Paulo de Frontin/ })).toBeTruthy()

    // Escrever no campo tira a marca do perfil daquele campo.
    fireEvent.change(screen.getByLabelText('Site'), { target: { value: 'www.outra.com.br' } })
    expect(screen.getAllByText(/^Do Perfil da empresa/)).toHaveLength(2)
  })

  it('a prévia usa o combinado (kit por cima do perfil) e o Salvar manda só o que está no kit', async () => {
    servir(COM_PERFIL)
    put.mockImplementation(async (_url: string, corpo: Partial<MarcaDaEmpresa>) => ({ data: { ...COM_PERFIL, ...corpo } }))
    renderizar()
    const rodape = await screen.findByTestId('previa-rodape-contato')
    expect(rodape.textContent).toBe('Sua empresa · Av. Paulo de Frontin, 455, Sala 2, Aterrado, Volta Redonda/RJ · (24) 2242-0000 · clinica.com.br · @clinica.vida')

    fireEvent.change(screen.getByLabelText('Site'), { target: { value: 'www.outra.com.br' } })
    expect(screen.getByTestId('previa-rodape-contato').textContent).toBe('Sua empresa · Av. Paulo de Frontin, 455, Sala 2, Aterrado, Volta Redonda/RJ · (24) 2242-0000 · www.outra.com.br · @clinica.vida')

    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/workspace/marca', expect.objectContaining({
      rodape: { telefone: '(24) 2242-0000', site: 'www.outra.com.br' },
    })))
  })

  it('empresa sem kit, com perfil: a prévia já sai com os dados do perfil', async () => {
    servir({ ...COM_PERFIL, cores: null, tom: null, rodape: null })
    renderizar()
    expect((await screen.findByTestId('previa-rodape-contato')).textContent).toBe('Sua empresa · Av. Paulo de Frontin, 455, Sala 2, Aterrado, Volta Redonda/RJ · (24) 3348-1000 · clinica.com.br · @clinica.vida')
    expect((screen.getByLabelText('Telefone') as HTMLInputElement).placeholder).toBe('(24) 3348-1000')
    expect(screen.getAllByText(/^Do Perfil da empresa/)).toHaveLength(4)
  })

  it('supervisor vê a marca do perfil, sem link para editar', async () => {
    auth.atual = { user: { id: 'u2', role: 'supervisor' } }
    servir(COM_PERFIL)
    renderizar()
    expect(await screen.findAllByText(/^Do Perfil da empresa/)).toHaveLength(3)
    expect(screen.queryByRole('link', { name: 'Contexto da IA' })).toBeNull()
  })
})
