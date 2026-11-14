import type { WorkoutSession } from '../types'
import { normalizeDraftSession } from './normalize'
import { readDraftRaw, removeDraft, writeDraftRaw } from './storage'

/**
 * 入力途中の記録（下書き）の自動保存。
 * iPhone ではアプリを切り替えている間にページが再読み込みされることがあるため、
 * 記録入力画面で変更があるたびに保存し、次に開いたときに復元する。
 * 保存・削除・破棄のどれかで消す。下書きは同時に1件だけ。
 */
export function loadDraft(): WorkoutSession | null {
  const raw = readDraftRaw()
  if (!raw) return null
  try {
    const draft = normalizeDraftSession(JSON.parse(raw))
    if (!draft) removeDraft()
    return draft
  } catch {
    removeDraft()
    return null
  }
}

export function saveDraft(session: WorkoutSession): void {
  writeDraftRaw(JSON.stringify(session))
}

export function clearDraft(): void {
  removeDraft()
}
