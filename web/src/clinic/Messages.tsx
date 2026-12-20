import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { saidOf, unreadOf, type Msg } from '../messages'
import { Composer, Conversation } from '../conversation'
import { readMessage, type Reading } from '../triage/bangla'
import { clock } from '../voice'
import { useData } from './data'
import { ago, digits, name, num, village } from './format'
import { gestWeek, SYMPTOMS, type Patient } from './model'
import { Avatar, Icon, ICONS, Level, useCopy } from './ui'

const RANK = { red: 2, amber: 1 } as const

/* The clinic's inbox: what mothers sent, by text or voice, read for
   danger signs; flagged conversations first, and a reply that goes to
   her page and, through the gateway, to her phone. */

export function Messages() {
  const { lang, c } = useCopy()
  const m = c.msgs
  const { store, reply, markRead } = useData()
  const [params, setParams] = useSearchParams()
  const messages = useMemo(() => store?.messages ?? [], [store?.messages])
  const byId = useMemo(() => new Map(store?.patients.map((p) => [p.id, p])), [store?.patients])

  // every message from a mother, read for danger signs in the week she sent it
  const readings = useMemo(() => {
    const out = new Map<string, Reading>()
    for (const x of messages) {
      const p = byId.get(x.patient_id)
      if (x.sender !== 'mother' || !p) continue
      const r = readMessage(saidOf(x), gestWeek(p.lmp, Date.parse(x.created_at)))
      if (r.result) out.set(x.id, r)
    }
    return out
  }, [messages, byId])

  const threads = useMemo(() => {
    const ids = [...new Set(messages.map((x) => x.patient_id))]
    return ids
      .map((id) => {
        const own = messages.filter((x) => x.patient_id === id)
        // the worst sign in what she sent since the clinic last wrote back
        const lastReply = own.map((x) => x.sender).lastIndexOf('clinic')
        let flag: 'red' | 'amber' | null = null
        for (const x of own.slice(lastReply + 1)) {
          const lvl = readings.get(x.id)?.result?.level
          if (lvl && (!flag || RANK[lvl] > RANK[flag])) flag = lvl
        }
        return { p: byId.get(id), last: own[own.length - 1], n: unreadOf(messages, id), flag }
      })
      .filter((t): t is { p: Patient; last: Msg; n: number; flag: 'red' | 'amber' | null } => !!t.p)
      .sort((a, b) => (b.flag ? RANK[b.flag] : 0) - (a.flag ? RANK[a.flag] : 0) || b.last.created_at.localeCompare(a.last.created_at))
  }, [messages, readings, byId])

  const flagged = threads.filter((t) => t.flag).length
  const openId = params.get('m') ?? threads[0]?.p.id
  const open = openId ? byId.get(openId) : undefined
  const openUnread = open ? unreadOf(messages, open.id) : 0

  // reading a conversation clears its unread count, including messages that arrive while it is open
  useEffect(() => {
    if (open && openUnread) void markRead(open.id)
  }, [open, openUnread, markRead])

  const preview = (x: Msg) =>
    (x.sender === 'clinic' ? m.you + ': ' : '') + (x.kind === 'voice' ? `${m.voice} · ${clock(x.secs ?? 0, lang)}` : x.body ?? '')

  if (!store) return null

  return (
    <div className="cl-page">
      <header className="cl-head">
        <div>
          <h1>{m.title}</h1>
          <p className="cl-lede">{m.sub}</p>
          {flagged > 0 && <p className="cl-ai-count">{c.ai.flagged(num(lang, flagged))}</p>}
        </div>
      </header>

      {threads.length === 0 ? (
        <section className="cl-card"><p className="cl-empty">{m.none}</p></section>
      ) : (
        <section className="cl-card cl-card-flush cl-inbox">
          <ul className="cl-threads" aria-label={m.title}>
            {threads.map(({ p, last, n, flag }) => (
              <li key={p.id}>
                <button
                  type="button"
                  className={p.id === openId ? 'on' : undefined}
                  aria-current={p.id === openId ? 'true' : undefined}
                  onClick={() => setParams({ m: p.id }, { replace: true })}
                >
                  <Avatar text={name(lang, p)} />
                  <span className="cl-thread-main">
                    <span className="cl-thread-top">
                      <strong>{name(lang, p)}</strong>
                      {flag && <Level level={flag} />}
                      <span className="cl-meta">{ago(lang, last.created_at)}</span>
                    </span>
                    <span className="cl-thread-bottom">
                      <span className={'cl-thread-preview' + (n ? ' is-new' : '')}>{preview(last)}</span>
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
                <Avatar text={name(lang, open)} />
                <div className="cl-thread-who">
                  <strong>{name(lang, open)}</strong>
                  <span className="cl-meta">
                    {m.week(num(lang, gestWeek(open.lmp)))} · {village(lang, open.village)} · {digits(lang, open.phone)}
                  </span>
                </div>
                <Link className="cl-btn cl-btn-sm" to={`/clinic/patients/${open.id}`}>{m.open}</Link>
              </div>
              <Conversation
                msgs={messages.filter((x) => x.patient_id === open.id)}
                mine="clinic"
                lang={lang}
                labels={m}
                note={(x) => {
                  const r = readings.get(x.id)
                  const detected = new Set(r?.signs.map((sign) => sign.code))
                  const extra = x.model_signs?.filter((sign) => SYMPTOMS.includes(sign.code) && !detected.has(sign.code))
                  return (
                    <>
                      {r && <SignNote msg={x} reading={r} patientId={open.id} />}
                      {!!extra?.length && (
                        <p className="cl-meta">
                          {m.candidates} · {extra.map((sign) => `${c.symptom[sign.code] ?? sign.code} (“${sign.evidence}”)`).join(', ')}
                        </p>
                      )}
                    </>
                  )
                }}
              />
              <div className="cl-thread-compose">
                <Composer from="clinic" lang={lang} labels={m} onSend={(d) => {
                  // keep her conversation open after it moves down the list
                  setParams({ m: open.id }, { replace: true })
                  return reply(open.id, d)
                }} />
              </div>
            </div>
          ) : (
            <p className="cl-empty">{m.pick}</p>
          )}
        </section>
      )}
    </div>
  )
}

/* What the danger-sign check found in one message: the level, the rule,
   the words that triggered it, and a way to open an alert for the doctor. */
function SignNote({ msg, reading, patientId }: { msg: Msg; reading: Reading; patientId: string }) {
  const { lang, c } = useCopy()
  const { store, raiseAlert } = useData()
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')
  const r = reading.result!
  // an alert from this message, or one still open for the same rule
  const already = !!store?.alerts.some((a) => a.patient_id === patientId && a.rule === r.rule &&
    (a.status === 'open' || Math.abs(Date.parse(a.created_at) - Date.parse(msg.created_at)) < 60_000))
  const raise = async () => {
    setState('busy')
    try {
      await raiseAlert({
        patient_id: patientId,
        created_at: msg.created_at,
        level: r.level,
        path: msg.path,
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
  const confirmed = reading.signs.some((sign) => msg.model_signs?.some((candidate) => candidate.code === sign.code))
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
      {confirmed && <p className="cl-meta">{c.ai.agree}</p>}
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
    </div>
  )
}
