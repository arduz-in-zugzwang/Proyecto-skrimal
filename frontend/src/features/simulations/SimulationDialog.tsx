import { useEffect, useRef, type ReactNode } from 'react'

export function SimulationDialog({ titleId, onClose, children }: { titleId: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  return <dialog ref={dialog} className="simulation-reset-dialog" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose() }}>{children}</dialog>
}
