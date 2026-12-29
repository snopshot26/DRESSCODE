import { LoginAlert } from './components/LoginAlert'
import { DeviceLock } from './components/Security'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Discover } from './components/Discover'
import {
  MapPin,
  Layers,
  Bookmark,
  CalendarDays,
  CircleUserRound,
  Plus,
  Shirt,
  UserRound,
  X,
} from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { useEdition } from './storage/editorial'
import { useSession } from './storage/session'
import { StorageIssue } from './components/Recover'
import { State, useApp, type Notice, type Tab, type Sheet } from './components/controller'
import { Confirm, IconButton, SheetFrame, useNetwork } from './components/common'
import { Context } from './components/Context'
import { LookDetails, Looks, Worn } from './components/Looks'
import { Profile, Preferences, DataSettings, Install } from './components/Profile'
import { Account } from './components/Account'
import { Today } from './components/Today'
import { Pick, Swap } from './components/Pick'
import { Closet, Details, Manual } from './components/Closet'

import './styles/fitting.css'
const Fitting = lazy(() => import('./components/Fitting'))
const Compose = lazy(() => import('./components/Compose'))
const Shop = lazy(() => import('./components/Shop').then((m) => ({ default: m.Shop })))
const BodyScan = lazy(() => import('./components/BodyScan'))
const SizeChart = lazy(() => import('./components/SizeChart'))
const Photos = lazy(() => import('./components/Photos'))
const Nearby = lazy(() => import('./components/Nearby'))
const pages = {
  today: { title: 'Today', icon: CalendarDays },
  ideas: { title: 'Ideas', icon: Layers },
  closet: { title: 'Wardrobe', icon: Shirt },
  looks: { title: 'Outfits', icon: Bookmark },
  map: { title: 'Map', icon: MapPin },
  profile: { title: 'Profile', icon: UserRound },
}
function urlTab(): Tab {
  const key = location.hash.slice(1)
  return Object.prototype.hasOwnProperty.call(pages, key) ? (key as Tab) : 'today'
}
function Header() {
  const { go, tab, open } = useApp()
  return (
    <header className="masthead">
      <button className="wordmark" aria-label="DRESSCODE — Today" onClick={() => go('today')}>
        DRESSCODE
      </button>
      <nav aria-label="Main navigation">
        {(Object.keys(pages) as Tab[]).map((k) => {
          const { title, icon: Icon } = pages[k]
          return (
            <button
              key={k}
              className={'nav-item nav-' + k}
              aria-current={tab === k ? 'page' : undefined}
              onClick={() => go(k)}
            >
              <Icon size={22} />
              <span>{title}</span>
            </button>
          )
        })}
      </nav>
      <div className="head-tools">
        <button
          type="button"
          className="head-add"
          aria-label="Add item to wardrobe"
          onClick={() => open({ kind: 'pick' })}
        >
          <Plus size={19} />
          <span>Add item</span>
        </button>
        <span className="separator" />
        <IconButton label="Profile" className="profile-link" onClick={() => go('profile')}>
          <CircleUserRound size={27} />
        </IconButton>
      </div>
    </header>
  )
}
function Overlay({ sheet }: { sheet: Sheet }) {
  switch (sheet.kind) {
    case 'context':
      return (
        <Context
          story={sheet.story}
          onSave={sheet.onSave}
          mode={sheet.mode}
          weatherFirst={sheet.weatherFirst}
        />
      )
    case 'look':
      return <LookDetails look={sheet.look} />
    case 'worn':
      return <Worn id={sheet.id} />
    case 'compose':
      return (
        <Suspense
          fallback={
            <SheetFrame title="Build an outfit">
              <p>Opening…</p>
            </SheetFrame>
          }
        >
          <Compose initial={sheet.initial} />
        </Suspense>
      )
    case 'fitting':
      return (
        <Suspense
          fallback={
            <SheetFrame title="Fitting room">
              <p>Opening…</p>
            </SheetFrame>
          }
        >
          <Fitting pieces={sheet.pieces} />
        </Suspense>
      )
    case 'shop':
      return (
        <Suspense
          fallback={
            <SheetFrame title="What’s missing?">
              <p>Opening…</p>
            </SheetFrame>
          }
        >
          <Shop market={sheet.market} candidate={sheet.candidate} anchor={sheet.anchor} />
        </Suspense>
      )
    case 'account':
      return <Account />
    case 'preferences':
      return <Preferences />
    case 'data':
      return <DataSettings />
    case 'scan':
      return (
        <Suspense
          fallback={
            <SheetFrame title="Measure from photos">
              <p>Opening…</p>
            </SheetFrame>
          }
        >
          <BodyScan {...sheet} />
        </Suspense>
      )
    case 'chart':
      return (
        <Suspense
          fallback={
            <SheetFrame title="Check size">
              <p>Opening…</p>
            </SheetFrame>
          }
        >
          <SizeChart {...sheet} />
        </Suspense>
      )
    case 'fit':
      return <Preferences fit />
    case 'install':
      return <Install />
    case 'confirm':
      return <Confirm sheet={sheet} />
    case 'custom':
      return <SheetFrame title={sheet.title}>{sheet.body}</SheetFrame>
    case 'photo':
      return (
        <Suspense
          fallback={
            <SheetFrame title="Add from photo">
              <div className="drawer-body">Opening camera and photo library…</div>
            </SheetFrame>
          }
        >
          <Photos
            restored={sheet.restored}
            returnToPicker={sheet.returnToPicker}
            onCheck={sheet.onCheck}
          />
        </Suspense>
      )
    case 'pick':
      return <Pick initial={sheet.initial} saveAs={sheet.saveAs} />
    case 'manual':
      return (
        <Manual existing={sheet.item} returnToPicker={sheet.returnToPicker} onCheck={sheet.onCheck} />
      )
    case 'wardrobeItem':
      return <Details id={sheet.id} />
    case 'swap':
      return <Swap sheet={sheet} />
    default:
      return null
  }
}
export function App() {
  const session = useSession()
  const edition = useEdition(!!session.cache?.vault.profile.trends)
  const [startTime, setTime] = useState(() => performance.now())
  const [target, shopFor] = useState<string>()
  const [tab, setTab] = useState<Tab>(urlTab)
  const [looksTab, setLooksTab] = useState<'saved' | 'diary'>()
  const [stack, setStack] = useState<Sheet[]>([])
  const [notice, setNotice] = useState<Notice>()
  const online = useNetwork()
  const close = useCallback(() => setStack((s) => s.slice(0, -1)), [])
  const dismiss = useCallback(() => setStack([]), [])
  const notify = useCallback(
    (message: string, action?: () => void, label?: string) => setNotice({ message, action, label }),
    [],
  )
  const open = useCallback((s: Sheet) => {
    setNotice(undefined)
    setStack((current) => [...current, s])
  }, [])
  const go = useCallback(
    (t: Tab, filter?: 'saved' | 'diary') => {
      shopFor(undefined)
      setLooksTab(filter)
      if (urlTab() !== t) history.pushState({}, '', t === 'today' ? location.pathname : '#' + t)
      setTab(t)
      if (t === 'today') setTime(performance.now())
      dismiss()
      setNotice(undefined)
      window.scrollTo(0, 0)
    },
    [dismiss],
  )
  useEffect(() => {
    if (!notice) return
    const timeout = setTimeout(() => setNotice(undefined), notice.action ? 6800 : 3400)
    return () => clearTimeout(timeout)
  }, [notice])
  useEffect(() => {
    const pop = () => {
      dismiss()
      setLooksTab(undefined)
      setTab(urlTab())
    }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [dismiss])
  useEffect(() => {
    document.title = pages[tab].title + ' — DRESSCODE'
  }, [tab])
  useEffect(() => {
    const refreshed = (e: Event) => notify('Update available', (e as CustomEvent).detail, 'Update')
    window.addEventListener('dresscode-update', refreshed)
    return () => window.removeEventListener('dresscode-update', refreshed)
  }, [notify])
  const hasModal = !!stack.length
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const event = import('@capacitor/app').then(({ App: NativeApp }) =>
      NativeApp.addListener('backButton', ({ canGoBack }) => {
        if (hasModal) {
          const dialogs = document.querySelectorAll('dialog[open]')
          const current = dialogs[dialogs.length - 1]
          if (current) current.dispatchEvent(new Event('cancel', { cancelable: true }))
          else close()
        } else if (canGoBack) history.back()
        else if (tab !== 'today') go('today')
        else void NativeApp.minimizeApp()
      }),
    )
    return () => {
      void event.then((handle) => handle.remove())
    }
  }, [tab, hasModal, close, go])
  const activeOwner = session.cache?.key
  useEffect(() => {
    if (!activeOwner || !Capacitor.isNativePlatform()) return
    let live = true
    const handle = Promise.all([import('@capacitor/app'), import('./vision/native')]).then(
      ([{ App: NativeApp }, { restoredCapture }]) => {
        if (!live) return
        return NativeApp.addListener('appRestoredResult', (event) => {
          void restoredCapture(event, activeOwner)
            .then((result) => {
              if (live && result)
                open({
                  kind: 'photo',
                  restored: result.files,
                  onCheck: result.compare ? (candidate) => open({ kind: 'shop', candidate }) : undefined,
                })
            })
            .catch(() => {
              if (live) notify('Couldn’t recover the photo. Please select it again.')
            })
        })
      },
    )
    return () => {
      live = false
      void handle.then((h) => h?.remove())
    }
  }, [activeOwner, open, notify])
  const main = useRef<HTMLElement>(null)
  if (!session.cache && session.problem) return <StorageIssue owner={session.damagedOwner} />
  if (!session.cache || (session.firstWrite && !hasModal))
    return (
      <div className="loading">
        <div className="wordmark">DRESSCODE</div>
      </div>
    )
  const v = session.cache.vault
  return (
    <State.Provider
      value={{
        v,
        edition,
        patch: session.patch,
        session,
        tab,
        go,
        nearby: (asset) => {
          go('map')
          shopFor(asset)
        },
        open,
        close,
        dismiss,
        notify,
        startTime,
      }}
    >
      <DeviceLock key={session.cache.key} owner={session.cache.key}>
        <div className="shell">
          <button className="skip" onClick={() => main.current?.focus()}>
            Skip to content
          </button>
          <Header />
          {!hasModal && session.limit && (
            <button className="limit-error" onClick={() => session.setLimit('')}>
              <span role="alert">{session.limit}</span>
              <X size={20} />
            </button>
          )}
          {!!session.cache.missingPhotos?.length && (
            <div role="alert" className="storage-error">
              Some photos are unavailable. Your items and outfits are safe.{' '}
              <button className="text-link" onClick={() => open({ kind: 'data' })}>
                Data and backups
              </button>
            </div>
          )}
          {session.problem && (
            <p className="error storage-error" role="alert">
              {session.problem}
            </p>
          )}
          {session.cache.key !== 'guest' && ['conflict', 'expired', 'error'].includes(session.sync) && (
            <button className="offline full" onClick={() => open({ kind: 'account' })}>
              Check sync →
            </button>
          )}
          {!online && <div className="offline">Offline · Your wardrobe is available on this device</div>}
          <main tabIndex={-1} ref={main}>
            <LoginAlert owner={session.cache.key} />
            {(tab === 'ideas' || (tab === 'today' && !v.items.length)) && <Discover />}
            {tab === 'map' && (
              <Suspense fallback={<p>Opening store finder…</p>}>
                <Nearby key={target} target={target} />
              </Suspense>
            )}
            {tab === 'today' && !!v.items.length && <Today />}
            {tab === 'closet' && <Closet />}
            {tab === 'looks' && <Looks initial={looksTab} key={looksTab} />}
            {tab === 'profile' && <Profile />}
          </main>
        </div>
        {stack.map((s, i) => (
          <Overlay key={i + '-' + s.kind} sheet={s} />
        ))}
        {notice && !hasModal && (
          <div role="status" className="toast">
            <span>{notice.message}</span>
            {notice.action && (
              <button
                className="text-link"
                onClick={() => {
                  notice.action?.()
                  setNotice(undefined)
                }}
              >
                {notice.label}
              </button>
            )}
            <IconButton label="Dismiss message" onClick={() => setNotice(undefined)}>
              <X size={17} />
            </IconButton>
          </div>
        )}
      </DeviceLock>
    </State.Provider>
  )
}
