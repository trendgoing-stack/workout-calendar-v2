/**
 * 画面を使わないロジックのテスト（移行・検証・検索・合計）。
 *   npm test
 * 追加ライブラリは使わず、Node.js 標準の node:test で実行する（scripts/run-tests.mjs を参照）。
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { MASTER_EXERCISES } from '../src/data/exercises'
import { planFromJson } from '../src/lib/dataImport'
import { searchExercises } from '../src/lib/exerciseCatalog'
import { formatExerciseTotal, formatSeconds } from '../src/lib/format'
import { normalizeAppData, normalizeDraftSession } from '../src/lib/normalize'
import { invalidFieldsOf } from '../src/lib/setValidation'

const SETTINGS = {
  muscleGroups: [{ id: 'chest', name: '胸', color: '#ef4444', order: 0 }],
  weightUnit: 'kg',
  weekStartsOn: 1,
}

/** 旧アプリのエクスポート JSON（v1）を模したもの */
const V1 = {
  version: 1,
  app: 'workout-calendar',
  sessions: [
    {
      id: 's1',
      date: '2026-09-01',
      memo: '',
      createdAt: 'x',
      updatedAt: 'x',
      exercises: [
        { name: '腕立て伏せ', muscleGroupIds: ['chest'], sets: [{ weight: null, reps: 20 }, { weight: 0, reps: 15 }], memo: '' },
        { name: 'ﾌﾟﾗﾝｸ', muscleGroupIds: ['abs'], sets: [{ weight: null, reps: 60 }], memo: '' },
        { name: 'ベンチプレス', muscleGroupIds: ['chest'], sets: [{ weight: 60, reps: 10 }, { weight: 62.5, reps: 8 }], memo: 'BIG3' },
        { name: '懸垂', muscleGroupIds: ['back'], sets: [{ weight: 0, reps: 8 }, { weight: 5, reps: 6 }], memo: '' },
        { name: 'スクワット', muscleGroupIds: ['leg'], sets: [{ weight: 80, reps: 10 }], memo: '' },
        { name: 'ランニング', muscleGroupIds: [], sets: [{ weight: 0, reps: 0 }], memo: '' },
      ],
    },
    {
      id: 's2',
      date: '2026-08-28',
      memo: '',
      createdAt: 'x',
      updatedAt: 'x',
      exercises: [
        { name: 'ベンチ プレス', muscleGroupIds: ['chest', 'arm'], sets: [{ weight: 55, reps: 10 }], memo: '' },
        { name: '膝コロ', muscleGroupIds: ['abs'], sets: [{ weight: null, reps: 10 }], memo: '' },
      ],
    },
  ],
  routines: [
    {
      id: 'r1',
      name: '胸の日',
      description: '',
      createdAt: 'x',
      updatedAt: 'x',
      exercises: [{ name: 'ダンベルフライ', muscleGroupIds: ['chest'], sets: [{ weight: 16, reps: 12 }], memo: '' }],
    },
  ],
  settings: SETTINGS,
}

describe('v1 → v2 の移行', () => {
  const plan = planFromJson(JSON.stringify(V1))
  assert.ok(plan.ok)
  const { data, migratedFrom } = plan
  const s1 = data.sessions.find((s) => s.id === 's1')!
  const s2 = data.sessions.find((s) => s.id === 's2')!
  const custom = (exerciseId: string) => data.customExercises.find((e) => e.id === exerciseId)!

  it('v2 になり、移行結果が付く', () => {
    assert.equal(data.schemaVersion, 2)
    assert.deepEqual(migratedFrom?.report.created, ['ベンチプレス', '懸垂', 'ランニング'])
    assert.equal(migratedFrom?.report.linked.length, 5)
  })

  it('別名でマスタに紐付く', () => {
    assert.equal(s1.exercises[0].exerciseId, 'push-up')
    assert.equal(s2.exercises[1].exerciseId, 'ab-roller-knee')
    assert.equal(data.routines[0].exercises[0].exerciseId, 'dumbbell-fly-floor')
  })

  it('重量 0 は加重にしない', () => {
    const push = s1.exercises[0]
    assert.equal(push.weighted, undefined)
    assert.deepEqual(push.sets.map((s) => [s.reps, s.weight]), [[20, undefined], [15, undefined]])
  })

  it('半角カナのプランクは秒数の種目になり、回数が秒数に移る', () => {
    const plank = s1.exercises[1]
    assert.equal(plank.exerciseId, 'plank')
    assert.equal(plank.sets[0].seconds, 60)
    assert.equal(plank.sets[0].reps, undefined)
  })

  it('一致しない種目はカスタム種目になり、表記ゆれは1件にまとまる', () => {
    const bench = s1.exercises[2]
    assert.match(bench.exerciseId, /^custom-/)
    assert.equal(bench.recordTypeSnapshot, 'weightReps')
    assert.equal(bench.memo, 'BIG3')
    assert.equal(s2.exercises[0].exerciseId, bench.exerciseId)
    assert.equal(custom(bench.exerciseId).bodyPart, 'chest')
    assert.equal(data.customExercises.length, 3)
  })

  it('回数の種目に重量があれば、加重として数値を残す', () => {
    const chin = s1.exercises[3]
    assert.equal(custom(chin.exerciseId).recordType, 'reps')
    assert.equal(custom(chin.exerciseId).allowOptionalWeight, true)
    assert.equal(chin.weighted, true)
    assert.equal(chin.sets[1].weight, 5)

    const squat = s1.exercises[4]
    assert.equal(squat.exerciseId, 'squat')
    assert.equal(squat.weighted, true)
    assert.equal(squat.sets[0].weight, 80)
  })

  it('部位タグの無い種目は部位不明のカスタム種目になる', () => {
    const run = s1.exercises[5]
    assert.equal(custom(run.exerciseId).bodyPart, '__unknown__')
    assert.deepEqual(run.muscleGroupIds, [])
  })
})

describe('インポートの判定', () => {
  it('v2 はそのまま読み込む', () => {
    const plan = planFromJson(
      JSON.stringify({ schemaVersion: 2, sessions: [], routines: [], customExercises: [], settings: {} }),
    )
    assert.ok(plan.ok)
    assert.equal(plan.migratedFrom, undefined)
  })

  it('不正な形式は拒否する', () => {
    assert.equal(planFromJson('{oops').ok, false)
    assert.equal(planFromJson('{"foo":1}').ok, false)
    assert.equal(planFromJson('[1,2]').ok, false)
  })
})

describe('保存データの検証', () => {
  const entry = { id: 'e', exerciseId: 'squat', nameSnapshot: 'スクワット', recordTypeSnapshot: 'reps', muscleGroupIds: [], sets: [] }

  it('日付が不正な記録は読み込み時に除かれる（そのため保存前に日付を検証する）', () => {
    const data = normalizeAppData({
      schemaVersion: 2,
      sessions: [
        { id: 'a', date: '', exercises: [entry], memo: '' },
        { id: 'b', date: '2026-10-01', exercises: [entry], memo: '' },
      ],
    })
    assert.deepEqual(data.sessions.map((s) => s.id), ['b'])
  })

  it('下書きは日付が空でも内容を残す', () => {
    const draft = normalizeDraftSession({ id: 'a', date: '', exercises: [entry], memo: 'メモ' })
    assert.equal(draft?.date, '')
    assert.equal(draft?.exercises.length, 1)
    assert.equal(draft?.memo, 'メモ')
    assert.equal(normalizeDraftSession('x'), null)
  })
})

describe('セットの検証', () => {
  it('重量×回数は両方が必須で、範囲と 0.5 刻みを見る', () => {
    const bad = invalidFieldsOf(
      {
        recordTypeSnapshot: 'weightReps',
        sets: [
          { id: 'a', reps: 10 },
          { id: 'b', reps: 0, weight: 0.3 },
          { id: 'c', reps: 5, weight: 62.5 },
        ],
      },
      'kg',
    )
    assert.deepEqual(bad.get('a'), ['weight'])
    assert.equal(bad.get('b')?.length, 2)
    assert.equal(bad.has('c'), false)
  })

  it('加重 ON の回数種目は重量も必須', () => {
    const bad = invalidFieldsOf({ recordTypeSnapshot: 'reps', weighted: true, sets: [{ id: 'a', reps: 10 }] }, 'kg')
    assert.deepEqual(bad.get('a'), ['weight'])
  })

  it('秒数は 1〜3600、lb は 660 まで', () => {
    const time = invalidFieldsOf(
      { recordTypeSnapshot: 'time', sets: [{ id: 'a', seconds: 3601 }, { id: 'b', seconds: 90 }] },
      'kg',
    )
    assert.equal(time.has('a'), true)
    assert.equal(time.has('b'), false)
    const lb = invalidFieldsOf({ recordTypeSnapshot: 'weightReps', sets: [{ id: 'a', reps: 1, weight: 600 }] }, 'lb')
    assert.equal(lb.size, 0)
  })
})

describe('種目マスタと検索', () => {
  const ids = (query: string) => searchExercises(MASTER_EXERCISES, query).map((e) => e.id)

  it('34件で、id は重複せず、ヒントは60文字以内', () => {
    assert.equal(MASTER_EXERCISES.length, 34)
    assert.equal(new Set(MASTER_EXERCISES.map((e) => e.id)).size, 34)
    assert.ok(MASTER_EXERCISES.every((e) => /^[a-z]+(-[a-z]+)*$/.test(e.id)))
    assert.ok(MASTER_EXERCISES.every((e) => e.hint.length <= 60))
  })

  it('ひらがな・カタカナ・半角カナ・別名で探せる', () => {
    assert.ok(ids('すくわっと').includes('squat'))
    assert.ok(ids('プッシュ').includes('push-up'))
    assert.ok(ids('ﾌﾟﾗﾝｸ').includes('plank'))
    assert.ok(ids('ひざころ').includes('ab-roller-knee'))
    assert.ok(ids('ブルスク').includes('bulgarian-split-squat'))
    assert.ok(ids('rdl').includes('dumbbell-romanian-deadlift'))
  })

  it('「うでたて」で腕立ての仲間がすべて出る', () => {
    const found = ids('うでたて')
    for (const id of ['push-up', 'wide-push-up', 'decline-push-up', 'narrow-push-up', 'pike-push-up']) {
      assert.ok(found.includes(id), id)
    }
  })
})

describe('合計と秒数の表示', () => {
  it('秒数は 60 秒以上で m:ss', () => {
    assert.equal(formatSeconds(45), '45秒')
    assert.equal(formatSeconds(90), '1:30')
  })

  it('記録タイプ別の合計', () => {
    const sets = [
      { id: 'a', reps: 10, weight: 12.5 },
      { id: 'b', reps: 10, weight: 12.5 },
    ]
    assert.equal(formatExerciseTotal(sets, 'weightReps', undefined, 'kg'), '合計 20回 ・ ボリューム 250kg')
    assert.equal(formatExerciseTotal(sets, 'reps', undefined, 'kg', true), '合計 20回（片側）')
    assert.equal(
      formatExerciseTotal([{ id: 'a', seconds: 90 }, { id: 'b', seconds: 92 }], 'time', undefined, 'kg'),
      '合計 3:02',
    )
    assert.equal(formatExerciseTotal([{ id: 'a' }], 'reps', undefined, 'kg'), null)
  })
})
