import { expect, test } from '@playwright/test'
import { commentThreads } from '../../src/features/forum/services/commentThreads'
import type { ForumComment } from '../../src/types/forum'

test('ordena raíces recientes y respuestas cronológicas conservando la conversación', () => {
  const item = (id: number, parent_id: number | null, day: number): ForumComment => ({
    id, parent_id, autor: 'Demo', contenido: 'Texto', responde_a: parent_id ? 'Demo' : null,
    fecha: `2026-12-${String(day).padStart(2, '0')}T12:00:00Z`,
  })
  const comments = [item(5, 1, 15), item(4, 3, 14), item(3, 1, 13), item(2, null, 12), item(1, null, 11)]
  const result = commentThreads(comments)
  expect(result.map(row => [row.comment.id, row.depth])).toEqual([[2, 0], [1, 0], [3, 1], [4, 2], [5, 1]])
  expect(comments.map(comment => comment.id)).toEqual([5, 4, 3, 2, 1])
})

test('no oculta una respuesta si su padre ya no es visible', () => {
  const comment: ForumComment = { id: 2, parent_id: 1, autor: 'Demo', contenido: 'Texto', responde_a: 'Autor anterior', fecha: '2026-12-13T12:00:00Z' }
  expect(commentThreads([comment])).toEqual([{ comment, depth: 0 }])
})
