import { BAG_TYPE_ORDER, BAG_TYPES } from '../bagTypes'
import type { BagType } from '../model'

export function BagTypeIntro({ onChoose }: { onChoose: (type: BagType) => void }) {
  return (
    <main className="intro-page">
      <div className="intro-inner">
        <div className="intro-head">
          <p className="intro-kicker">Bag Builder</p>
          <h1>What are you making?</h1>
          <p>
            Choose a bag type to start. Each type has its own shape, pattern pieces
            and assembly guide.
          </p>
        </div>

        <div className="bag-type-grid">
          {BAG_TYPE_ORDER.map((type) => {
            const definition = BAG_TYPES[type]
            return (
              <button
                key={type}
                type="button"
                className="bag-type-card"
                onClick={() => onChoose(type)}
              >
                <span className="bag-type-copy">
                  <span className="bag-type-title">{definition.label}</span>
                  <span className="bag-type-description">{definition.description}</span>
                </span>
                <span className="bag-type-cta">
                  Start <span aria-hidden="true">→</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </main>
  )
}
