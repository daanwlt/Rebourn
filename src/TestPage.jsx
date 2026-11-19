import { useState } from 'react'
import LegoScene from './LegoScene.jsx'
import { PART_DEFS } from './legoParts.js'

function TestPage({ onBack }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [placedParts, setPlacedParts] = useState([])

  const addPart = (id) => {
    setPlacedParts((current) => [
      ...current,
      { id, key: `${id}-${Date.now()}-${current.length}` },
    ])
    setMenuOpen(false)
  }

  return (
    <div className="test-page">
      <div className="atmosphere" aria-hidden="true">
        <span className="atmosphere__glow" />
        <span className="atmosphere__wash" />
      </div>

      <LegoScene placedParts={placedParts} />

      <div className="test-ui">
        <div className="test-top">
          <button type="button" className="back-button" onClick={onBack}>
            terug
          </button>

          <div className="parts-menu">
            <button
              type="button"
              className="back-button"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              onderdelen
            </button>

            {menuOpen ? (
              <div className="parts-picker" role="menu" aria-label="Onderdelen">
                {PART_DEFS.map((part) => (
                  <button
                    key={part.id}
                    type="button"
                    role="menuitem"
                    className="parts-picker__item"
                    onClick={() => addPart(part.id)}
                  >
                    {part.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <p className="test-hint">sleep om te draaien · scroll om te zoomen</p>
      </div>
    </div>
  )
}

export default TestPage
