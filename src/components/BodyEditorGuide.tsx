import { useProjectStore } from '../store/project'

/**
 * Initial outline instructions shown in the Bag body editor until the user has
 * placed the three-point minimum. Once there are enough points the Dimensions
 * section becomes the first thing in the editor.
 */
export function BodyEditorGuide() {
  const polygon = useProjectStore((s) => s.polygon)

  if (polygon.length >= 3) return null

  return (
    <div className="body-guide">
      <p className="sr-only" role="status">
        {`${polygon.length} of 3 minimum points placed.`}
      </p>

      <p className="guide-title">Trace the bag outline</p>
      <p className="guide-body">Click the photo at each corner of the bag's outline.</p>
      <div className="guide-progress">
        <div className="guide-dots" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className={i < polygon.length ? 'filled' : undefined} />
          ))}
        </div>
        <p className="guide-count">{polygon.length} of 3 minimum points</p>
      </div>
      <p className="guide-meta">
        {polygon.length === 0
          ? 'Add at least 3 points to continue.'
          : polygon.length === 1
            ? 'Add 2 more points to continue.'
            : 'Add 1 more point to continue.'}{' '}
        Click a line to insert, drag a point to move, right-click to delete, space-drag to pan.
      </p>
    </div>
  )
}
