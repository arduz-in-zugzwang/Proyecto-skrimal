declare module 'ascii-magic-art/runtime/player.js' {
  interface PieceModule {
    meta: Record<string, unknown>
    default: () => unknown
  }

  export function play(
    target: HTMLElement,
    piece: PieceModule,
    options?: { look?: { look?: string } },
  ): () => void
}

declare module 'ascii-magic-art/pieces/thundering-falls-rainbow.js' {
  export const meta: Record<string, unknown>
  export default function create(): unknown
}
