import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { markRead, saidOf, textOf, THREADS, unread, useMessages, type Msg, type Thread } from '../messages'
import { Composer, Conversation } from '../conversation'
import { readMessage, type Reading } from '../triage/bangla'
import { clock } from '../voice'
import { useData } from './data'
import { ago, digits, num } from './format'
import { gestWeek } from './model'
import { Avatar, Icon, ICONS, Level, useCopy } from './ui'

const RANK = { red: 2, amber: 1 } as const

/* The clinic's inbox: what mothers sent from their page, newest first,
   and a reply box that goes back to her. */

export function Messages() {
  const { lang, c } = useCopy()
  const m = c.msgs
  const s = useMessages()
  const { store } = useData()
  const [params, setParams] = useSearchParams()

  // her week, from the clinic record when there is one
  const weekOf = (t: Thread) => {
    const p = store?.patients.find((x) => x.name_bn === t.name_bn)
    return p ? gestWeek(p.lmp) : t.week
  }
  // every message from a mother, read for danger signs
  const readings = useMemo(() => {
    const out = new Map<string, Reading>()
    for (const m of s.all) {
      const t = THREADS.find((x) => x.id === m.thread)
      if (m.from !== 'mother' || !t) continue
      const r = readMessage(saidOf(m), weekOf(t))
      if (r.result) out.set(m.id, r)
    }
    return out
    // weekOf only changes with the store
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.all, store])
  // the worst sign in what she sent since the clinic last wrote back
  const flagOf = (id: string) => {
    const msgs = s.all.filter((x) => x.thread === id)
    const lastReply = msgs.map((x) => x.from).lastIndexOf('clinic')
    let worst: 'red' | 'amber' | null = null
    for (const x of msgs.slice(lastReply + 1)) {
      const lvl = readings.get(x.id)?.result?.level
      if (lvl && (!worst || RANK[lvl] > RANK[worst])) worst = lvl
    }
    return worst
  }

  const last = (id: string) => [...s.all].reverse().find((x) => x.thread === id)
  // flagged conversations first, red before amber, then the newest
  const threads = THREADS.map((t) => ({ t, last: last(t.id), n: unread(s, t.id), flag: flagOf(t.id) }))
    .filter((x) => x.last)
    .sort((a, b) => (b.flag ? RANK[b.flag] : 0) - (a.flag ? RANK[a.flag] : 0) || b.last!.at.localeCompare(a.last!.at))
  const flagged = threads.filter((x) => x.flag).length
  const flagChip = (id: string) => {
    const f = threads.find((x) => x.t.id === id)?.flag
    return f ? <Level level={f} /> : null
  }
  const openId = params.get('m') ?? threads[0]?.t.id
  const open = THREADS.find((t) => t.id === openId)

  // reading a conversation clears its unread count, including replies that arrive while it is open
  const openUnread = open ? unread(s, open.id) : 0
  useEffect(() => {
    if (open && openUnread) markRead(open.id)
  }, [open, openUnread])

  const name = (t: (typeof THREADS)[number]) => (lang === 'bn' ? t.name_bn : t.name_en)
  const village = (t: (typeof THREADS)[number]) => (lang === 'bn' ? t.village_bn : t.village_en)
  const preview = (x: Msg) =>
    (x.from === 'clinic' ? m.you + ': ' : '') + (x.kind === 'voice' ? `${m.voice} · ${clock(x.secs ?? 0, lang)}` : textOf(x.text, lang))
  const patientId = open && store?.patients.find((p) => p.name_bn === open.name_bn)?.id

  return (
    <div className="cl-page">
      <header className="cl-head">
        <div>
          <h1>{m.title}</h1>
          <p className="cl-lede">{m.sub}</p>
          {flagged > 0 && <p className="cl-ai-count">{c.ai.flagged(num(lang, flagged))}</p>}
        </div>
      </header>

      <section className="cl-card cl-card-flush cl-inbox">
        <ul className="cl-threads" aria-label={m.title}>
          {threads.map(({ t, last, n }) => (
            <li key={t.id}>
              <button
                type="button"
                className={t.id === openId ? 'on' : undefined}
                aria-current={t.id === openId ? 'true' : undefined}
                onClick={() => setParams({ m: t.id }, { replace: true })}
              >
                <Avatar text={name(t)} />
                <span className="cl-thread-main">
                  <span className="cl-thread-top">
                    <strong>{name(t)}</strong>
                    {flagChip(t.id)}
                    <span className="cl-meta">{ago(lang, last!.at)}</span>
                  </span>
                  <span className="cl-thread-bottom">
                    <span className={'cl-thread-preview' + (n ? ' is-new' : '')}>{preview(last!)}</span>
                    {n > 0 && <span className="cl-unread">{num(lang, n)}</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        {open ? (
          <div className="cl-thread">
            <div className="cl-thread-head">
              <Avatar text={name(open)} />
              <div className="cl-thread-who">
                <strong>{name(open)}</strong>
                <span className="cl-meta">
                  {m.week(num(lang, open.week))} · {village(open)} · {digits(lang, open.phone)}
                </span>
              </div>
              {patientId && (
                <Link className="cl-btn cl-btn-sm" to={`/clinic/patients/${patientId}`}>
                  {m.open}
                </Link>
              )}
              <a className="cl-btn cl-btn-sm cl-btn-primary" href={'tel:+88' + open.phone}>
                <Icon d={ICONS.phone} size={16} />
                {m.call}
              </a>
            </div>
            <Conversation
              msgs={s.all.filter((x) => x.thread === open.id)}
              mine="clinic"
              lang={lang}
              labels={m}
              note={(x) => {
                const r = readings.get(x.id)
                return r ? <SignNote msg={x} reading={r} patientId={patientId || null} /> : null
              }}
            />
            <div className="cl-thread-compose">
              <Composer thread={open.id} from="clinic" lang={lang} labels={m} />
            </div>
          </div>
        ) : (
          <p className="cl-empty">{m.pick}</p>
        )}
      </section>
    </div>
  )
}

/* What the danger-sign check found in one message: the level, the rule,
   the words that triggered it, and a way to open an alert for the doctor. */
function SignNote({ msg, reading, patientId }: { msg: Msg; reading: Reading; patientId: string | null }) {
  const { lang, c } = useCopy()
  const { store, raiseAlert } = useData()
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')
  const r = reading.result!
  const already = !!patientId && !!store?.alerts.some((a) => a.patient_id === patientId && a.status === 'open' && a.rule === r.rule)
  const raise = async () => {
    if (!patientId) return
    setState('busy')
    try {
      await raiseAlert({
        patient_id: patientId,
        created_at: msg.at,
        level: r.level,
        path: null,
        symptoms: reading.signs.map((x) => x.code),
        bp: reading.bp ? `${reading.bp.systolic}/${reading.bp.diastolic}` : null,
        rule: r.rule,
        status: 'open',
      })
      setState('done')
    } catch {
      setState('failed')
    }
  }
  const evidence = [...reading.signs.map((x) => x.evidence), ...(reading.bp ? [`${reading.bp.systolic}/${reading.bp.diastolic}`] : [])]
  return (
    <div className={'cl-ai ' + r.level} aria-label={c.ai.label}>
      <div className="cl-ai-top">
        <Level level={r.level} />
        <strong>{c.rule[r.rule] ?? r.rule}</strong>
      </div>
      <p className="cl-ai-why">
        {reading.signs.map((x) => c.symptom[x.code] ?? x.code).join(', ')}
        {reading.bp && ` · BP ${digits(lang, `${reading.bp.systolic}/${reading.bp.diastolic}`)}`}
        <span>
          {c.ai.heard}: {evidence.map((e) => `“${e}”`).join(', ')}
        </span>
      </p>
      {patientId && (
        <div className="cl-ai-act">
          {state === 'done' ? (
            <span className="cl-ai-ok"><Icon d={ICONS.check} size={14} />{c.ai.raised}</span>
          ) : already ? (
            <Link to={`/clinic/patients/${patientId}`} className="cl-ai-link">{c.ai.open}</Link>
          ) : (
            <button type="button" className="cl-btn cl-btn-sm" onClick={raise} disabled={state === 'busy'}>
              {c.ai.raise}
            </button>
          )}
          {state === 'failed' && <span className="cl-ai-err" role="alert">{c.ai.failed}</span>}
        </div>
      )}
    </div>
  )
}
