import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData, docLink } from '../lib/data.jsx'
import { Page, Card, Empty, Avatar, Icon, userName } from '../components/ui.jsx'
import { limaDate, dfmt, TZ } from '../lib/calc.js'

const time = ts => new Date(ts).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
const DOC = /\b((?:WO|SO|POS|PO|RT|TR|ADJ)-\d{3,})\b/g

// Document numbers in a message (WO-00012, SO-00005, PO-00039…) become buttons that open the document
function Body({ text }) {
  const nav = useNavigate()
  return text.split(DOC).map((part, k) => {
    const to = k % 2 ? docLink(part) : null
    return to ? <button key={k} className="chat-doc" onClick={() => nav(to)}>{part}</button> : part
  })
}

// Team chat: staff message each other inside the ERP. Messages arrive live on every signed-in screen.
export default function Chat() {
  const { db, profile, online, sendChat, markChatSeen } = useData()
  const msgs = db.chat_messages || []
  const [text, setText] = useState('')
  const list = useRef(null), box = useRef(null), atBottom = useRef(true)
  const last = msgs[msgs.length - 1]

  // reading the page marks everything as read
  useEffect(() => { if (last) markChatSeen(last.id) }, [last?.id, markChatSeen])
  // stay at the newest message unless you've scrolled up to read older ones
  useLayoutEffect(() => {
    const el = list.current
    if (el && (atBottom.current || last?.user_id === profile.id)) el.scrollTop = el.scrollHeight
  }, [last?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const onScroll = () => { const el = list.current; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60 }
  // the box grows with the message, up to about 5 lines
  useLayoutEffect(() => { const el = box.current; if (el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 130) + 'px' } }, [text])

  const send = async () => {
    const body = text.trim()
    if (!body) return
    // clear the box right away so the next message can be typed; put the text back if it didn't send
    setText('')
    if (!(await sendChat(body))) setText(t => t || body)
    box.current?.focus()
  }

  const others = online.filter(u => !u.me)
  const today = limaDate()
  let prev = null
  return (
    <Page title="Team Chat" subtitle="Message your teammates without leaving the ERP"
      how={<>
        <p><b>Part of the multi-user side of the ERP.</b> Every staff login shares one chat. A message is saved in the database with who sent it and when, and appears on every signed-in screen within about a second (the same realtime connection that keeps the numbers live). Teammates on other pages get a short <b>Chat</b> notice, and the menu shows how many messages they haven't read.</p>
        <p>Type a document number like <b>WO-00012</b>, <b>SO-00005</b> or <b>PO-00039</b> and it becomes a button that opens that document. Customers can't see the chat. Resetting the demo data keeps it.</p>
      </>}>
      <Card className="chat">
        <div className="chat-online muted small">
          {others.length > 0 && <span className="online-dot" />} {others.length ? `${others.map(u => u.name.split(' ')[0]).join(', ')} ${others.length === 1 ? 'is' : 'are'} online` : 'Nobody else is online right now'}
        </div>
        <div className="chat-list" ref={list} onScroll={onScroll} aria-live="polite">
          {msgs.length === 0 && <Empty icon="chat" title="No messages yet">Say hi to your team. Everyone signed in sees it right away.</Empty>}
          {msgs.map(m => {
            const day = limaDate(m.at), mine = m.user_id === profile.id
            const newDay = !prev || limaDate(prev.at) !== day
            const head = newDay || prev.user_id !== m.user_id || new Date(m.at) - new Date(prev.at) > 5 * 60000
            prev = m
            const name = mine ? 'You' : userName(db, m.user_id) || 'Teammate'
            return <div key={m.id}>
              {newDay && <div className="chat-day">{day === today ? 'Today' : dfmt(day)}</div>}
              <div className={'chat-msg' + (mine ? ' mine' : '') + (head ? ' head' : '')}>
                {!mine && <div className="chat-av">{head && <Avatar id={m.user_id} name={name} size={30} />}</div>}
                <div className="chat-col">
                  {head && <div className="chat-meta">{!mine && <b>{name}</b>} <span>{time(m.at)}</span></div>}
                  <div className="chat-bubble" title={time(m.at)}><Body text={m.body} /></div>
                </div>
              </div>
            </div>
          })}
        </div>
        <div className="chat-compose">
          <textarea ref={box} rows={1} maxLength={1000} value={text} placeholder="Message the team…" title="Enter sends · Shift+Enter adds a new line"
            onChange={e => setText(e.target.value)} autoFocus
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
          <button className="btn primary" onClick={send} disabled={!text.trim()} aria-label="Send"><Icon name="send" /> Send</button>
        </div>
      </Card>
    </Page>
  )
}
