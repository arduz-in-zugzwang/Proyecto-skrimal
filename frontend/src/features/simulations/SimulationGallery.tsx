import { useEffect, useRef, useState } from 'react'
import { SimulationDialog } from './SimulationDialog'
import { SimulationGrid } from './SimulationGrid'
import { SIMULATION_NAME_LIMIT, type Simulation } from './simulationStorage'

interface GalleryProps {
  simulations: readonly Simulation[]
  available: boolean
  loading: boolean
  onCreate: () => void
  onOpen: (simulation: Simulation) => void
  onRename: (id: string, name: string) => boolean
  onDelete: (ids: readonly string[]) => boolean
}

export function SimulationGallery({ simulations, available, loading, onCreate, onOpen, onRename, onDelete }: GalleryProps) {
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [menu, setMenu] = useState<string | null>(null)
  const [rename, setRename] = useState<{ id: string; name: string } | null>(null)
  const [deleting, setDeleting] = useState<readonly Simulation[]>([])
  const [dialogError, setDialogError] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const selection = simulations.filter(simulation => selected.has(simulation.id))

  useEffect(() => {
    if (!menu) return
    function handlePointer(event: PointerEvent) {
      if (event.target instanceof Node &&
          !menuRef.current?.contains(event.target) && !triggerRef.current?.contains(event.target)) setMenu(null)
    }
    document.addEventListener('pointerdown', handlePointer)
    return () => document.removeEventListener('pointerdown', handlePointer)
  }, [menu])

  function toggleSelection(id: string) {
    setSelected(previous => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function changeSelectionMode() {
    setMenu(null)
    setSelected(new Set())
    setSelecting(!selecting)
  }

  function askToDelete(items: readonly Simulation[]) {
    setMenu(null)
    setDialogError('')
    setDeleting(items)
  }

  return <>
    {available && !simulations.length && <p>Todavía no tienes simulaciones guardadas.</p>}
    {(simulations.length > 0 || selecting) && <div className="simulation-gallery-tools">
      <button type="button" className="secondary" aria-pressed={selecting} disabled={loading} onClick={changeSelectionMode}>
        <span aria-hidden="true">☑</span> {selecting ? 'Cancelar selección' : 'Seleccionar'}
      </button>
      {selecting && <>
        <span role="status">{selection.length} seleccionadas</span>
        <button type="button" className="simulation-delete" disabled={!selection.length || loading}
          onClick={() => askToDelete(selection)}>
          <span aria-hidden="true">🗑︎</span> Eliminar seleccionadas
        </button>
      </>}
    </div>}
    <div className="simulation-gallery">
      {simulations.map(simulation => {
        const isSelected = selected.has(simulation.id)
        const isOpen = menu === simulation.id
        return <div className="simulation-gallery-item" key={simulation.id}
          onContextMenu={event => {
            if (loading || selecting) return
            event.preventDefault()
            triggerRef.current = event.currentTarget.querySelector('.simulation-menu-toggle')
            setMenu(simulation.id)
          }}>
          <button type="button" className="simulation-tile" disabled={loading}
            aria-pressed={selecting ? isSelected : undefined}
            onClick={() => selecting ? toggleSelection(simulation.id) : onOpen(simulation)}>
            <strong>{selecting && <span aria-hidden="true">{isSelected ? '☑ ' : '☐ '}</span>}{simulation.name}</strong>
            <SimulationGrid simulation={simulation} />
          </button>
          {!selecting && <button type="button" className="simulation-menu-toggle secondary"
            aria-expanded={isOpen} aria-label={`Acciones de ${simulation.name}`} disabled={loading}
            onClick={event => {
              triggerRef.current = event.currentTarget
              setMenu(isOpen ? null : simulation.id)
            }}>⋯</button>}
          {isOpen && <div className="simulation-context-menu" ref={menuRef} role="group"
            aria-label={`Acciones de ${simulation.name}`}
            onKeyDown={event => {
              if (event.key !== 'Escape') return
              setMenu(null)
              triggerRef.current?.focus()
            }}>
            <button type="button" autoFocus onClick={() => {
              setMenu(null)
              setDialogError('')
              setRename({ id: simulation.id, name: simulation.name })
            }}><span aria-hidden="true">✎</span> Renombrar</button>
            <button type="button" onClick={() => { setMenu(null); onOpen(simulation) }}>
              <span aria-hidden="true">↗</span> Editar
            </button>
            <button type="button" onClick={() => askToDelete([simulation])}>
              <span aria-hidden="true">🗑︎</span> Eliminar
            </button>
          </div>}
        </div>
      })}
      <button type="button" className="simulation-tile simulation-create" disabled={loading || selecting || !available}
        onClick={onCreate}>
        <span aria-hidden="true">+</span>
        <strong>{loading ? 'Cargando malla y notas.' : 'Nueva simulación'}</strong>
      </button>
    </div>
    {rename && <SimulationDialog titleId="simulation-rename-title" onClose={() => setRename(null)}>
      <h2 id="simulation-rename-title">Renombrar simulación</h2>
      <form onSubmit={event => {
        event.preventDefault()
        const name = rename.name.trim()
        if (!name) return
        if (onRename(rename.id, name)) setRename(null)
        else setDialogError('No se pudo guardar el nombre.')
      }}>
        <label>Nombre de la simulación
          <input required autoFocus maxLength={SIMULATION_NAME_LIMIT} value={rename.name}
            onChange={event => setRename({ ...rename, name: event.target.value })} />
        </label>
        {dialogError && <p role="alert">{dialogError}</p>}
        <div className="simulation-actions">
          <button type="button" className="secondary" onClick={() => setRename(null)}>Cancelar</button>
          <button type="submit" disabled={!rename.name.trim()}>Guardar nombre</button>
        </div>
      </form>
    </SimulationDialog>}
    {deleting.length > 0 && <SimulationDialog titleId="simulation-delete-title" onClose={() => setDeleting([])}>
      <h2 id="simulation-delete-title">{deleting.length === 1 ? '¿Eliminar simulación?' : `¿Eliminar ${deleting.length} simulaciones?`}</h2>
      <ul>{deleting.map(simulation => <li key={simulation.id}>{simulation.name}</li>)}</ul>
      {dialogError && <p role="alert">{dialogError}</p>}
      <div className="simulation-actions">
        <button type="button" className="secondary" autoFocus onClick={() => setDeleting([])}>Cancelar</button>
        <button type="button" className="simulation-delete" onClick={() => {
          if (onDelete(deleting.map(simulation => simulation.id))) {
            setDeleting([])
            setSelecting(false)
            setSelected(new Set())
          } else setDialogError('Revisa los permisos de almacenamiento del navegador e inténtalo de nuevo.')
        }}>Eliminar</button>
      </div>
    </SimulationDialog>}
  </>
}
