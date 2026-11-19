import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import HouseScene from './HouseScene.jsx'
import TestPage from './TestPage.jsx'

const PAGE_COUNT = 3

function HomeExperience() {
  const viewportRef = useRef(null)
  const uiRef = useRef(null)
  const homeUiRef = useRef(null)
  const progress = useRef(0)

  useEffect(() => {
    const viewport = viewportRef.current
    const ui = uiRef.current
    const homeUi = homeUiRef.current
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const state = { progress: 0 }

    let index = 0
    let animating = false
    let wheelDelta = 0
    let wheelTimer = 0
    let touchStartY = null

    const applyProgress = (value) => {
      state.progress = value
      progress.current = value
      const homeFade = Math.min(1, value)
      gsap.set(homeUi, {
        opacity: 1 - homeFade,
        y: -36 * homeFade,
      })
      gsap.set(ui, {
        y: `${-value * 100}vh`,
      })
    }

    applyProgress(0)

    const goTo = (next) => {
      const target = Math.max(0, Math.min(PAGE_COUNT - 1, next))
      if (target === index || animating) return

      animating = true
      index = target

      gsap.to(state, {
        progress: target,
        duration: motionQuery.matches ? 0 : 1.35,
        ease: 'power3.inOut',
        overwrite: true,
        onUpdate: () => applyProgress(state.progress),
        onComplete: () => {
          applyProgress(target)
          window.setTimeout(() => {
            animating = false
          }, motionQuery.matches ? 0 : 180)
        },
      })
    }

    const onWheel = (event) => {
      event.preventDefault()
      if (animating) return

      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
      wheelDelta += delta
      window.clearTimeout(wheelTimer)
      wheelTimer = window.setTimeout(() => {
        wheelDelta = 0
      }, 140)

      if (Math.abs(wheelDelta) < 40) return

      const direction = wheelDelta > 0 ? 1 : -1
      wheelDelta = 0
      goTo(index + direction)
    }

    const onKeyDown = (event) => {
      if (event.target.closest('button, a, input, textarea')) return

      if (event.key === 'ArrowDown' || event.key === 'PageDown' || event.key === ' ') {
        event.preventDefault()
        goTo(index + 1)
      }

      if (event.key === 'ArrowUp' || event.key === 'PageUp') {
        event.preventDefault()
        goTo(index - 1)
      }
    }

    const onTouchStart = (event) => {
      touchStartY = event.touches[0].clientY
    }

    const onTouchMove = (event) => {
      event.preventDefault()
    }

    const onTouchEnd = (event) => {
      if (touchStartY == null) return
      const distance = touchStartY - event.changedTouches[0].clientY
      touchStartY = null
      if (Math.abs(distance) < 48) return
      goTo(index + (distance > 0 ? 1 : -1))
    }

    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKeyDown)
    viewport.addEventListener('touchstart', onTouchStart, { passive: true })
    viewport.addEventListener('touchmove', onTouchMove, { passive: false })
    viewport.addEventListener('touchend', onTouchEnd)

    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKeyDown)
      viewport.removeEventListener('touchstart', onTouchStart)
      viewport.removeEventListener('touchmove', onTouchMove)
      viewport.removeEventListener('touchend', onTouchEnd)
      window.clearTimeout(wheelTimer)
      gsap.killTweensOf(state)
      gsap.killTweensOf(homeUi)
      gsap.killTweensOf(ui)
    }
  }, [])

  return (
    <div className="viewport" ref={viewportRef}>
      <div className="atmosphere" aria-hidden="true">
        <span className="atmosphere__glow" />
        <span className="atmosphere__wash" />
      </div>
      <HouseScene progressRef={progress} />

      <div className="ui-layer" ref={uiRef}>
        <section className="page page--home">
          <div className="home-ui" ref={homeUiRef}>
            <h1 className="wordmark">rebourne</h1>
            <div className="home-spacer" aria-hidden="true" />
            <div className="actions">
              <button type="button">video</button>
              <button type="button" data-nav="test">
                test
              </button>
            </div>
          </div>
        </section>
        <section className="page page--explode" aria-label="Exploded view" />
        <section className="page page--back" aria-label="Rear view">
          <div className="back-ui">
            <div className="actions actions--right">
              <button type="button">video</button>
              <button type="button" data-nav="test">
                test
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

function App() {
  const [view, setView] = useState('home')

  useEffect(() => {
    if (view !== 'home') return undefined

    const openTest = (event) => {
      const button = event.target.closest('[data-nav="test"]')
      if (!button) return
      event.preventDefault()
      setView('test')
    }

    document.addEventListener('click', openTest)
    return () => document.removeEventListener('click', openTest)
  }, [view])

  if (view === 'test') {
    return <TestPage onBack={() => setView('home')} />
  }

  return <HomeExperience />
}

export default App
