import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { boardFor, isBoardId, type BoardId } from '../../boards.ts'
import { needsChromeMessage, problemFor, problemMessage } from '../../flash/copy.ts'
import { firmwareVersion, loadFirmware, olderVersion, playerPart } from '../../flash/firmware.ts'
import { busy as flashBusy, useFlash } from '../../flash/useFlash.ts'
import { mediaBudget } from '../../flashLayout.ts'
import type { Hub } from '../../link/hub.ts'
import type { HubMe, LinkedBoard } from '../../link/hubLines.ts'
import { setLinked, setSendTarget, useLinked } from '../../link/linked.ts'
import { navigate } from '../../route.ts'
import { SCREEN, SCREEN_ID } from '../../screens.ts'
import Footer from '../Footer.tsx'
import Header from '../Header.tsx'
import SerialPanel from '../SerialPanel.tsx'
import '../board-screen.css'
import '../flash-panel.css'
import './boards-page.css'

/** What each linked board shows, by media kind (firmware/main/media_format.h). */
const SHOWING: Record<number, string> = {
  1: 'A picture',
  2: 'A GIF',
  3: 'A text design',
  4: 'The shot counter',
  5: 'The digital clock',
}

/** A board's name fits 23 bytes on the hub (LINK_NAME_LEN): plain letters, about that many. */
const NAME_MAX = 23

function signal(rssi: number | null): string {
  if (rssi === null) return ''
  const words = rssi >= -55 ? 'Strong' : rssi >= -70 ? 'Good' : rssi >= -80 ? 'Weak' : 'Very weak'
  return `${words} signal (${rssi} dBm)`
}

function boardTitle(board: string | null): string {
  return board && isBoardId(board) ? boardFor(board).title : 'Unknown board'
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type Status = { kind: 'idle' } | { kind: 'working'; text: string } | { kind: 'ready' } | { kind: 'error'; text: string }

/** One board's update or removal under way, or how it ended. */
type Job = { what: 'update' | 'remove' | 'rename'; fraction: number | null; error?: string; done?: boolean }

function messageFor(error: unknown): string {
  const { problem, detail } = problemFor(error)
  return problemMessage(problem, detail)
}

/**
 * The Boards page: the board plugged in over USB adds others held right next to it, then sends them
 * pictures, commands and firmware by radio (firmware/main/link.h).
 */
export default function BoardsPage() {
  const flash = useFlash({
    screen: SCREEN,
    budget: mediaBudget(SCREEN_ID),
    source: async () => {
      throw new Error('Nothing to send from this page.')
    },
    identity: () => null,
  })
  const linked = useLinked()
  const me = linked.me
  const [shownStatus, setStatus] = useState<Status>({ kind: 'idle' })
  const [lookingFor, setAdding] = useState<{ until: number; added: string[] } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [jobs, setJobs] = useState<Record<string, Job>>({})
  const [versions, setVersions] = useState<Partial<Record<BoardId, string>>>({})
  const stopListening = useRef<(() => void) | null>(null)
  const connected = flash.monitoring
  // Unplugged or stopped: nothing is being done with it any more.
  const status: Status = !connected && (shownStatus.kind === 'ready' || shownStatus.kind === 'working') ? { kind: 'idle' } : shownStatus
  const adding = connected ? lookingFor : null

  // The version this site installs, for each kind of board in the list.
  const boardsInUse = [me?.board, ...linked.children.map((child) => child.board)].filter(
    (board): board is BoardId => typeof board === 'string' && isBoardId(board),
  )
  const boardsKey = [...new Set(boardsInUse)].sort().join(',')
  useEffect(() => {
    for (const board of boardsKey ? (boardsKey.split(',') as BoardId[]) : []) {
      firmwareVersion(board)
        .then((version) => setVersions((all) => ({ ...all, [board]: version })))
        .catch(() => {})
    }
  }, [boardsKey])

  // The countdown while adding.
  useEffect(() => {
    if (!adding) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [adding])

  // Unplugged or stopped: nothing to listen to.
  useEffect(() => {
    if (!connected) {
      stopListening.current?.()
      stopListening.current = null
    }
  }, [connected])

  useEffect(() => () => stopListening.current?.(), [])

  const setJob = useCallback((mac: string, job: Job | null) => {
    setJobs((all) => {
      const next = { ...all }
      if (job) next[mac] = job
      else delete next[mac]
      return next
    })
  }, [])

  async function refresh(hub: Hub, ping: boolean) {
    const list = await hub.list(ping)
    setLinked(list)
    return list
  }

  async function connect() {
    if (!flash.usbAvailable) {
      setStatus({ kind: 'error', text: needsChromeMessage() })
      return
    }
    setStatus({ kind: 'working', text: 'Asking the board plugged in which boards it has…' })
    try {
      const hub = await flash.connectHub()
      if (!hub) {
        setStatus({ kind: 'idle' })
        return
      }
      await refresh(hub, true)
      setStatus({ kind: 'ready' })
    } catch (error) {
      setStatus({ kind: 'error', text: messageFor(error) })
    }
  }

  async function check() {
    const hub = flash.hub()
    if (!hub) return void connect()
    setStatus({ kind: 'working', text: 'Asking each board how it is…' })
    try {
      await refresh(hub, true)
      setStatus({ kind: 'ready' })
    } catch (error) {
      setStatus({ kind: 'error', text: messageFor(error) })
    }
  }

  async function startAdding() {
    const hub = flash.hub()
    if (!hub) return
    stopListening.current?.()
    stopListening.current = hub.events((event) => {
      if (event.type === 'added') {
        setAdding((current) => (current ? { ...current, added: [...current.added, event.name] } : current))
        void refresh(hub, false).catch(() => {})
      }
      if (event.type === 'adding' && event.seconds === 0) {
        setAdding(null)
        stopListening.current?.()
        stopListening.current = null
      }
    })
    try {
      const seconds = await hub.startAdding()
      setNow(Date.now())
      setAdding({ until: Date.now() + seconds * 1000, added: [] })
    } catch (error) {
      stopListening.current?.()
      stopListening.current = null
      setStatus({ kind: 'error', text: messageFor(error) })
    }
  }

  async function stopAdding() {
    await flash.hub()?.stopAdding()
    setAdding(null)
  }

  async function rename(child: LinkedBoard, name: string) {
    const hub = flash.hub()
    if (!hub) return
    setJob(child.mac, { what: 'rename', fraction: null })
    try {
      await hub.rename(child.mac, name)
      await refresh(hub, false)
      setJob(child.mac, null)
    } catch (error) {
      setJob(child.mac, { what: 'rename', fraction: null, error: messageFor(error) })
    }
  }

  async function remove(child: LinkedBoard) {
    const hub = flash.hub()
    if (!hub) return
    setJob(child.mac, { what: 'remove', fraction: null })
    try {
      await hub.forget(child.mac)
      await refresh(hub, false)
      setJob(child.mac, null)
    } catch (error) {
      setJob(child.mac, { what: 'remove', fraction: null, error: messageFor(error) })
    }
  }

  /** The hub copies its own firmware when it can (same board, newest version); otherwise it comes from here. */
  async function update(child: LinkedBoard) {
    const hub = flash.hub()
    if (!hub || !me) return
    const progress = (fraction: number) => setJob(child.mac, { what: 'update', fraction })
    progress(0)
    try {
      const sameBoard = child.board === me.board
      const hubCurrent = isBoardId(me.board) && versions[me.board] === me.version
      if (sameBoard && hubCurrent) {
        await hub.copyFirmware(child.mac, progress)
      } else if (child.board && isBoardId(child.board)) {
        await hub.sendFirmware(child.mac, playerPart(await loadFirmware(child.board)), progress)
      } else {
        throw new Error("This board didn't say which kind it is. Plug it in and update it over USB.")
      }
      setJob(child.mac, { what: 'update', fraction: 1, done: true })
      // It restarts on the new firmware: ask again once it's back.
      await wait(6000)
      await refresh(hub, true).catch(() => {})
      setJob(child.mac, null)
    } catch (error) {
      setJob(child.mac, { what: 'update', fraction: null, error: messageFor(error) })
    }
  }

  async function updateAll() {
    for (const child of linked.children) {
      if (child.on && child.version && child.board && isBoardId(child.board)) {
        const latest = versions[child.board]
        if (latest && olderVersion(child.version, latest)) await update(child)
      }
    }
  }

  async function leave() {
    const hub = flash.hub()
    if (!hub) return
    setStatus({ kind: 'working', text: 'Leaving…' })
    try {
      const after = await hub.leave()
      setLinked({ me: after, children: [] })
      setStatus({ kind: 'ready' })
    } catch (error) {
      setStatus({ kind: 'error', text: messageFor(error) })
    }
  }

  function sendTo(child: LinkedBoard) {
    setSendTarget([child.mac])
    navigate('pictures')
  }

  const ready = connected && status.kind !== 'working'
  const hubLatest = me && isBoardId(me.board) ? versions[me.board] : undefined
  const hubOld = Boolean(me && hubLatest && olderVersion(me.version, hubLatest))
  const updatable = linked.children.filter(
    (child) => child.on && child.version && child.board && isBoardId(child.board) && versions[child.board] && olderVersion(child.version, versions[child.board]!),
  )
  const anyJob = Object.values(jobs).some((job) => !job.error && !job.done)
  const secondsLeft = adding ? Math.max(0, Math.round((adding.until - now) / 1000)) : 0

  return (
    <div className="page">
      <Header page="boards" />
      <main className="page-main boards-page">
        <section className="panel boards-hub" aria-labelledby="boards-hub-heading">
          <h2 id="boards-hub-heading">The board plugged in</h2>
          {me ? <HubSummary me={me} latest={hubLatest} connected={connected} /> : null}
          {!connected ? (
            <>
              <p className="helper">
                Plug in the board you want to run the others from, then connect. It stays plugged in: it sends to the others by radio,
                with no Wi-Fi network needed.
              </p>
              <button type="button" className="button button-primary boards-hub__connect" onClick={() => void connect()} disabled={status.kind === 'working'}>
                Connect to it
              </button>
            </>
          ) : (
            <div className="boards-hub__actions">
              <button type="button" className="button button-file" onClick={() => void check()} disabled={!ready || anyJob || Boolean(adding)}>
                Check the boards again
              </button>
            </div>
          )}
          {hubOld ? (
            <p className="boards-note" role="note">
              This board runs firmware {me!.version}; this site has {hubLatest}. Send anything to it over USB (on the Pictures page) to
              update it first, then update the others from here.
            </p>
          ) : null}
          <StatusLine status={status} />
        </section>

        {me?.role === 'child' ? (
          <section className="panel" aria-labelledby="boards-child-heading">
            <h2 id="boards-child-heading">It’s linked to another board</h2>
            <p>
              This board takes what <strong>{me.hubName ?? 'another board'}</strong> sends it, so it can’t add boards of its own. To run
              others from it, make it leave first.
            </p>
            <button type="button" className="button button-file" onClick={() => void leave()} disabled={!ready}>
              Leave {me.hubName ?? 'that board'}
            </button>
          </section>
        ) : (
          <>
            <section className="panel boards-list" aria-labelledby="boards-list-heading">
              <div className="boards-list__head">
                <h2 id="boards-list-heading">Boards it runs</h2>
                {updatable.length > 1 ? (
                  <button type="button" className="button button-file" onClick={() => void updateAll()} disabled={!ready || anyJob}>
                    Update all ({updatable.length})
                  </button>
                ) : null}
              </div>
              {linked.children.length === 0 ? (
                <p className="helper">None yet. Add one below.</p>
              ) : (
                <ul className="boards-list__items">
                  {linked.children.map((child) => (
                    <ChildRow
                      key={child.mac}
                      child={child}
                      latest={child.board && isBoardId(child.board) ? versions[child.board] : undefined}
                      job={jobs[child.mac] ?? null}
                      disabled={!ready || Boolean(adding) || (anyJob && !jobs[child.mac])}
                      hubOld={hubOld}
                      onRename={(name) => void rename(child, name)}
                      onRemove={() => void remove(child)}
                      onUpdate={() => void update(child)}
                      onSendTo={() => sendTo(child)}
                      onDismiss={() => setJob(child.mac, null)}
                    />
                  ))}
                </ul>
              )}
            </section>

            <section className="panel boards-add" aria-labelledby="boards-add-heading">
              <h2 id="boards-add-heading">Add a board</h2>
              <ol className="boards-add__steps">
                <li>Put the Kybernetics firmware on it once over USB, from any page, like any screen.</li>
                <li>Power it from any USB charger.</li>
                <li>Click “Look for boards”, then hold it right next to the board plugged in, a few centimetres apart.</li>
              </ol>
              {adding ? (
                <div className="boards-add__looking" aria-live="polite">
                  <p>
                    Looking for boards… {secondsLeft} s left. A board that joins flashes green.
                  </p>
                  {adding.added.length ? <p>Added: {adding.added.join(', ')}</p> : null}
                  <button type="button" className="button button-file" onClick={() => void stopAdding()}>
                    Stop looking
                  </button>
                </div>
              ) : (
                <button type="button" className="button button-primary" onClick={() => void startAdding()} disabled={!ready || anyJob}>
                  Look for boards
                </button>
              )}
              {!connected ? <p className="helper">Connect to the board plugged in first.</p> : null}
            </section>
          </>
        )}

        {flash.usbAvailable ? (
          <SerialPanel
            log={flash.log}
            expected={null}
            monitoring={flash.monitoring}
            busy={flashBusy(flash.state)}
            onWatch={flash.watchSerial}
            onRestart={flash.restartScreen}
            onStop={flash.stopSerial}
            knownUrl={null}
            onUseScreen={flash.useScreen}
            usbAvailable={flash.usbAvailable}
            wifiLog={flash.wifiLog}
            onWatchWifi={flash.startWifiLog}
            onStopWifi={flash.stopWifiLog}
          />
        ) : null}
      </main>
      <Footer />
    </div>
  )
}

function HubSummary({ me, latest, connected }: { me: HubMe; latest: string | undefined; connected: boolean }) {
  return (
    <dl className="boards-facts">
      <div>
        <dt>Board</dt>
        <dd>{boardTitle(me.board)}</dd>
      </div>
      <div>
        <dt>Firmware</dt>
        <dd>
          {me.version}
          {latest && olderVersion(me.version, latest) ? ` (${latest} available)` : ''}
        </dd>
      </div>
      <div>
        <dt>Connection</dt>
        <dd>{connected ? 'Connected over USB' : 'Not connected: plug it in and connect'}</dd>
      </div>
    </dl>
  )
}

function StatusLine({ status }: { status: Status }) {
  if (status.kind === 'working') {
    return (
      <div className="flash__status" aria-live="polite">
        <p>{status.text}</p>
        <div className="flash__bar flash__bar--busy" role="progressbar" aria-label={status.text} />
      </div>
    )
  }
  if (status.kind === 'error') {
    return (
      <p className="board-error" role="alert">
        {status.text}
      </p>
    )
  }
  return <p className="visually-hidden" aria-live="polite" />
}

function ChildRow({
  child,
  latest,
  job,
  disabled,
  hubOld,
  onRename,
  onRemove,
  onUpdate,
  onSendTo,
  onDismiss,
}: {
  child: LinkedBoard
  latest: string | undefined
  job: Job | null
  disabled: boolean
  hubOld: boolean
  onRename: (name: string) => void
  onRemove: () => void
  onUpdate: () => void
  onSendTo: () => void
  onDismiss: () => void
}) {
  const [renaming, setRenaming] = useState(false)
  const [draft, setDraft] = useState(child.name)
  const [confirming, setConfirming] = useState(false)
  const nameId = useId()
  const old = Boolean(child.version && latest && olderVersion(child.version, latest))
  const working = Boolean(job && !job.error && !job.done)

  function submit(event: FormEvent) {
    event.preventDefault()
    const name = draft.trim()
    if (!name) return
    setRenaming(false)
    if (name !== child.name) onRename(name)
  }

  return (
    <li className="boards-child">
      <div className="boards-child__head">
        <span className={`boards-child__dot${child.on ? ' boards-child__dot--on' : ''}`} aria-hidden="true" />
        {renaming ? (
          <form className="boards-child__rename" onSubmit={submit}>
            <label className="visually-hidden" htmlFor={nameId}>
              Name for {child.name}
            </label>
            <input id={nameId} value={draft} maxLength={NAME_MAX} onChange={(event) => setDraft(event.target.value)} autoFocus />
            <button type="submit" className="button button-file">
              Save
            </button>
            <button type="button" className="link-button" onClick={() => setRenaming(false)}>
              Cancel
            </button>
          </form>
        ) : (
          <h3 className="boards-child__name">{child.name}</h3>
        )}
      </div>
      <dl className="boards-facts">
        <div>
          <dt>State</dt>
          <dd>{child.on ? signal(child.rssi) || 'Answering' : 'Not answering: off, or out of range'}</dd>
        </div>
        <div>
          <dt>Showing</dt>
          <dd>{child.on ? (child.kind ? (SHOWING[child.kind] ?? 'Something') : 'Nothing yet (its test card)') : '—'}</dd>
        </div>
        <div>
          <dt>Board</dt>
          <dd>{boardTitle(child.board)}</dd>
        </div>
        <div>
          <dt>Firmware</dt>
          <dd>
            {child.version ?? '—'}
            {old ? ` (${latest} available)` : ''}
          </dd>
        </div>
      </dl>

      {job ? <JobLine job={job} onDismiss={onDismiss} /> : null}

      {confirming ? (
        <div className="boards-child__confirm" role="group" aria-label={`Remove ${child.name}?`}>
          <p>Remove {child.name}? It stops taking sends from this board until you add it again.</p>
          <div className="boards-child__actions">
            <button
              type="button"
              className="button button-file boards-child__danger"
              onClick={() => {
                setConfirming(false)
                onRemove()
              }}
            >
              Remove it
            </button>
            <button type="button" className="button button-file" onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <div className="boards-child__actions">
          <button type="button" className="button button-file" onClick={onSendTo} disabled={disabled || working}>
            Send to it
          </button>
          {old && child.on ? (
            <button type="button" className="button button-file" onClick={onUpdate} disabled={disabled || working || hubOld}>
              Update to {latest}
            </button>
          ) : null}
          <button
            type="button"
            className="button button-file"
            onClick={() => {
              setDraft(child.name)
              setRenaming(true)
            }}
            disabled={disabled || working || renaming}
          >
            Rename
          </button>
          <button type="button" className="button button-file" onClick={() => setConfirming(true)} disabled={disabled || working}>
            Remove
          </button>
        </div>
      )}
    </li>
  )
}

function JobLine({ job, onDismiss }: { job: Job; onDismiss: () => void }) {
  if (job.error) {
    return (
      <div className="flash__status flash__status--dismissable" aria-live="assertive">
        <button type="button" className="flash__dismiss" aria-label="Dismiss" title="Dismiss" onClick={onDismiss}>
          ×
        </button>
        <p className="board-error" role="alert">
          {job.error}
        </p>
      </div>
    )
  }
  const text =
    job.what === 'update'
      ? job.done
        ? 'Updated. It’s restarting on the new firmware…'
        : 'Updating its firmware by radio…'
      : job.what === 'remove'
        ? 'Removing…'
        : 'Renaming…'
  if (job.fraction === null || job.done) {
    return (
      <div className="flash__status" aria-live="polite">
        <p>{text}</p>
        <div className="flash__bar flash__bar--busy" role="progressbar" aria-label={text} />
      </div>
    )
  }
  const value = Math.round(job.fraction * 100)
  return (
    <div className="flash__status" aria-live="polite">
      <p>
        {text} {value}%
      </p>
      <div className="flash__bar" role="progressbar" aria-label={text} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
        <span style={{ width: `${value}%` }} />
      </div>
    </div>
  )
}
