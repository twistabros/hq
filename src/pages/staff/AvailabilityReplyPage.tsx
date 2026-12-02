import { Navigate, useParams } from 'react-router-dom'

/** Old text links (/a/:week/:token) open the same availability screen as the staff app. */
export function AvailabilityReplyPage() {
  const { weekStart = '', staffToken = '' } = useParams()
  return <Navigate replace to={`/me/${staffToken}/availability${weekStart ? `?week=${weekStart}` : ''}`} />
}
