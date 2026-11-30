import {
  edgeAnglesFromHorizontal,
  edgeAnglesFromPrevious,
  edgeLengths,
} from '../geometry/polygon'
import type { Pt } from '../geometry/types'
import { round1 } from '../lib/format'
import { formatLength } from '../lib/units'
import { useUnits } from '../store/units'

interface BodyEdgeTableProps {
  polygon: Pt[]
  /** When set, lengths are shown in mm; otherwise they stay in photo pixels. */
  mmPerPx: number | null
}

function fmtAngle(deg: number): string {
  const rounded = round1(deg)
  if (rounded === 0) return '0.0°'
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}°`
}

export function BodyEdgeTable({ polygon, mmPerPx }: BodyEdgeTableProps) {
  const units = useUnits()
  if (polygon.length < 3) return null

  const lengths = edgeLengths(polygon)
  const horizontal = edgeAnglesFromHorizontal(polygon)
  const turns = edgeAnglesFromPrevious(polygon)

  return (
    <div className="edge-table-wrap">
      <table className="dims-table edge-table">
        <caption className="edge-table-caption">Edge lengths and angles</caption>
        <thead>
          <tr>
            <th scope="col">Edge</th>
            <th scope="col" className="num">
              Length
            </th>
            <th scope="col" className="num">
              Absolute
            </th>
            <th scope="col" className="num">
              Relative
            </th>
          </tr>
        </thead>
        <tbody>
          {lengths.map((length, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td className="num">
                {mmPerPx != null
                  ? formatLength(length * mmPerPx, units)
                  : `${Math.round(length)} px`}
              </td>
              <td className="num">{fmtAngle(horizontal[i])}</td>
              <td className="num">{fmtAngle(turns[i])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint edge-table-note">
        Absolute is positive when the edge rises to the right. Relative is the signed turn in
        the order the points were added (positive turns clockwise on screen); the outline is
        closed, so edge 1 follows the last edge.
      </p>
    </div>
  )
}
