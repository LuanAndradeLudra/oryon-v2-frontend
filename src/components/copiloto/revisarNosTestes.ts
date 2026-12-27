import { fireEvent, screen } from '@testing-library/react'

/** Do cartão curto para a folha de revisão, onde a prévia inteira e o botão de aprovar ficam (27/12). */
export const revisar = (): HTMLElement => {
  fireEvent.click(screen.getByRole('button', { name: /^Revisar/ }))
  return screen.getByRole('dialog')
}
export const revisarQuandoDer = async (): Promise<HTMLElement> => {
  await screen.findByRole('button', { name: /^Revisar (e|as) / })
  return revisar()
}
