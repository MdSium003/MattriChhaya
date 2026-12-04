import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router'
import { markRead, textOf, THREADS, unread, useMessages, type Msg } from '../messages'
import { Composer, Conversation } from '../conversation'
import { clock } from '../voice'
import { useData } from './data'
import { ago, digits, num } from './format'
import { Avatar, Icon, ICONS, useCopy } from './ui'

/* The clinic's inbox: what mothers sent from their page, newest first,
   and a reply box that goes back to her. */

export function Messages() {
  const { lang, c } = useCopy()
  const m = c.msgs
  const s = useMessages()
  const { store } = useData()
  const [params, setParams] = useSearchParams()

  const last = (id: string) => [...s.all].reverse().find((x) => x.thread === id)
  const threads = THREADS.map((t) => ({ t, last: last(t.id), n: unread(s, t.id) }))
    .filter((x) => x.last)
    .sort((a, b) => b.last!.at.localeCompare(a.last!.at))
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
            <Conversation msgs={s.all.filter((x) => x.thread === open.id)} mine="clinic" lang={lang} labels={m} />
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
