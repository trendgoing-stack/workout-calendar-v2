import { useState } from 'react'
import type { ISODate, WorkoutSession } from '../types'
import { useApp } from '../store/useApp'
import { sessionFromRoutine } from '../lib/factories'
import { lastRecordOf } from '../lib/selectors'
import { entryDisplayName } from '../lib/exerciseCatalog'
import { MuscleTag } from './MuscleTag'
import { resolveGroup } from '../lib/colors'
import { Sheet } from './Sheet'

/**
 * 日付とルーティンを選ぶシート。
 * 選ぶと、ルーティンの内容を入れた記録（未保存）を onPick に渡す。
 * 呼び出し側が記録入力画面を開き、内容を確認・入力してから保存する。
 */
export function RoutinePicker({
  open,
  date,
  onPick,
  onClose,
}: {
  open: boolean
  date: ISODate
  onPick: (session: WorkoutSession) => void
  onClose: () => void
}) {
  const { routines, groupMap, sessions, exerciseById } = useApp()
  const [targetDate, setTargetDate] = useState<ISODate>(date)

  const apply = (routineId: string) => {
    const routine = routines.find((r) => r.id === routineId)
    if (!routine) return
    onPick(sessionFromRoutine(routine, targetDate, (id) => lastRecordOf(sessions, id)))
  }

  return (
    <Sheet open={open} onClose={onClose} title="ルーティンから記録">
      <label className="mb-4 block">
        <span className="mb-1 block text-xs font-medium text-slate-500">記録する日</span>
        <input
          type="date"
          value={targetDate}
          onChange={(e) => setTargetDate(e.target.value as ISODate)}
          className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-indigo-400"
        />
        <span className="mt-1 block text-xs text-slate-400">
          ルーティンを選ぶと入力画面が開きます。内容を確認して保存してください
        </span>
      </label>

      {routines.length === 0 ? (
        <p className="rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-400">
          ルーティンがまだありません。
          <br />
          「ルーティン」タブから作成できます。
        </p>
      ) : (
        <ul className="space-y-2">
          {routines.map((routine) => {
            const groupIds = [
              ...new Set(routine.exercises.flatMap((e) => e.muscleGroupIds)),
            ]
            return (
              <li key={routine.id}>
                <button
                  type="button"
                  onClick={() => apply(routine.id)}
                  className="w-full rounded-xl border border-slate-200 p-3 text-left active:bg-indigo-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">{routine.name}</span>
                    <span className="text-[11px] text-slate-400">
                      {routine.exercises.length}種目
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {groupIds.map((id) => (
                      <MuscleTag key={id} group={resolveGroup(groupMap, id)} size="sm" />
                    ))}
                  </div>
                  <p className="mt-1 truncate text-xs text-slate-500">
                    {routine.exercises.map((e) => entryDisplayName(exerciseById, e)).join(' / ')}
                  </p>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Sheet>
  )
}
