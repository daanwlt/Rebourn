import { useState } from 'react'
import LegoScene from './LegoScene.jsx'
import {
  PART_DEFS,
  createStarterHouseParts,
  getNextShelfPosition,
  makePartKey,
} from './legoParts.js'

function TestPage({ onBack }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [parts, setParts] = useState(() => createStarterHouseParts())
  const [selectedKey, setSelectedKey] = useState(null)

  const addPart = (id) => {
    setParts((current) => {
      const pose = getNextShelfPosition(current)
      return [
        ...current,
        {
          key: makePartKey(id),
          id,
          ...pose,
        },
      ]
    })
    setMenuOpen(false)
    setSelectedKey(null)
  }

  const updatePartPose = (key, pose) => {
    setParts((current) =>
      current.map((part) => {
        if (part.key === key) {
          const { anchorKey, ...rest } = pose
          return { ...part, ...rest, key, shelved: false }
        }
        // Blokken waar je tegenaan snapt horen ook bij de build (tweede huis).
        if (pose.anchorKey && part.key === pose.anchorKey) {
          return { ...part, shelved: false }
        }
        return part
      }),
    )
  }

  const removeSelected = () => {
    if (!selectedKey) return
    setParts((current) => current.filter((part) => part.key !== selectedKey))
    setSelectedKey(null)
  }

  return (
    <div className="test-page">
      <div className="atmosphere" aria-hidden="true">
        <span className="atmosphere__glow" />
        <span className="atmosphere__wash" />
      </div>

      <LegoScene
        parts={parts}
        selectedKey={selectedKey}
        onSelect={setSelectedKey}
        onPartPoseChange={updatePartPose}
      />

      <div className="test-ui">
        <div className="test-top">
          <button type="button" className="back-button" onClick={onBack}>
            terug
          </button>

          <div className="parts-menu">
            {selectedKey ? (
              <button
                type="button"
                className="back-button back-button--danger"
                onClick={removeSelected}
              >
                verwijderen
              </button>
            ) : null}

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

        <p className="test-hint">
          klik om te selecteren · vasthouden om te slepen · shift+sleep of rechtermuisknop om te
          verschuiven
        </p>
      </div>
    </div>
  )
}

export default TestPage
