export interface ForumCourse {
  id: number
  nombre: string
  area: string
}

export interface ForumPost {
  id: number
  titulo: string | null
  contenido: string
  materia: ForumCourse
  autor: string
  fecha: string
}

export interface ForumComment {
  id: number
  parent_id?: number | null
  contenido: string
  autor: string
  fecha: string
  responde_a: string | null
}

export interface ForumPostDetail extends ForumPost {
  comentarios: ForumComment[]
}
