import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Shell } from './components/Shell'
import { WeekBoard } from './pages/admin/WeekBoard'
import { EventsPage } from './pages/admin/EventsPage'
import { EventDetailPage } from './pages/admin/EventDetailPage'
import { AvailabilityPage } from './pages/admin/AvailabilityPage'
import { ReportsPage } from './pages/admin/ReportsPage'
import { StaffPage } from './pages/admin/StaffPage'
import { FleetPage } from './pages/admin/FleetPage'
import { AutomationsPage } from './pages/admin/AutomationsPage'
import { ShiftPage } from './pages/staff/ShiftPage'
import { MyShiftsPage } from './pages/staff/MyShiftsPage'
import { AvailabilityReplyPage } from './pages/staff/AvailabilityReplyPage'
import { ReportSubmitPage } from './pages/staff/ReportSubmitPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<WeekBoard />} />
          <Route path="events" element={<EventsPage />} />
          <Route path="events/:id" element={<EventDetailPage />} />
          <Route path="availability" element={<AvailabilityPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="staff" element={<StaffPage />} />
          <Route path="fleet" element={<FleetPage />} />
          <Route path="fleet/:tab" element={<FleetPage />} />
          <Route path="automations" element={<AutomationsPage />} />
        </Route>
        {/* staff-facing, phone-first, no login: the link is the key */}
        <Route path="s/:eventId/:staffId" element={<ShiftPage />} />
        <Route path="me/:staffId" element={<MyShiftsPage />} />
        <Route path="a/:weekStart/:staffId" element={<AvailabilityReplyPage />} />
        <Route path="r/:eventId/:staffId" element={<ReportSubmitPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
