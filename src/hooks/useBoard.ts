import { useEffect, useState } from 'react'
import { loadBoard, BOARD_KEY, type BoardState } from '../data/tasks'
import { storeSet } from '../services/localStore'

export function useBoard() {
  const [board, setBoard] = useState<BoardState>(loadBoard)

  useEffect(() => {
    try {
      storeSet(BOARD_KEY, JSON.stringify(board))
    } catch {
      /* ignore */
    }
  }, [board])

  return [board, setBoard] as const
}
