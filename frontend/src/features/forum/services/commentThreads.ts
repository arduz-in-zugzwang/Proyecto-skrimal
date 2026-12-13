import type { ForumComment } from '../../../types/forum'

/** Raíces recientes primero; cada conversación se lee en orden cronológico. */
export function commentThreads(comments: ForumComment[]) {
  const ids = new Set(comments.map(comment => comment.id))
  const children = new Map<number, ForumComment[]>()
  const roots: ForumComment[] = []
  for (const comment of comments) {
    if (comment.parent_id && ids.has(comment.parent_id)) {
      const items = children.get(comment.parent_id) ?? []
      items.push(comment)
      children.set(comment.parent_id, items)
    } else roots.push(comment)
  }
  const chronological = (a: ForumComment, b: ForumComment) =>
    Date.parse(a.fecha) - Date.parse(b.fecha) || a.id - b.id
  roots.sort((a, b) => chronological(b, a))
  children.forEach(items => items.sort(chronological))
  const stack = roots.slice().reverse().map(comment => ({ comment, depth: 0 }))
  const visited = new Set<number>()
  const result: { comment: ForumComment; depth: number }[] = []
  while (stack.length) {
    const item = stack.pop()!
    if (visited.has(item.comment.id)) continue
    visited.add(item.comment.id)
    result.push(item)
    for (const child of (children.get(item.comment.id) ?? []).slice().reverse()) {
      stack.push({ comment: child, depth: item.depth + 1 })
    }
  }
  return result
}
