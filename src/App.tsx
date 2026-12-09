import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Shell } from './components/Shell'
import { AuthGate } from './components/AuthGate'
import { WeekBoard } from './pages/admin/WeekBoard'
import { EventsPage } from './pages/admin/EventsPage'
import { EventDetailPage } from './pages/admin/EventDetailPage'
import { AvailabilityPage } from './pages/admin/AvailabilityPage'
import { ReportsPage } from './pages/admin/ReportsPage'
import { StaffPage } from './pages/admin/StaffPage'
import { FleetPage } from './pages/admin/FleetPage'
import { AutomationsPage } from './pages/admin/AutomationsPage'
import { AccountPage } from './pages/admin/AccountPage'
import { LeadsPage } from './pages/admin/sales/LeadsPage'
import { InboxPage } from './pages/admin/sales/InboxPage'
import { ShiftPage } from './pages/staff/ShiftPage'
import { StaffApp } from './pages/staff/app/StaffApp'
import { TodayPage } from './pages/staff/app/TodayPage'
import { ShiftsPage } from './pages/staff/app/ShiftsPage'
import { AvailabilityPage as StaffAvailabilityPage } from './pages/staff/app/AvailabilityPage'
import { MessagesPage } from './pages/staff/app/MessagesPage'
import { HoursPage } from './pages/staff/app/HoursPage'
import { AvailabilityReplyPage } from './pages/staff/AvailabilityReplyPage'
import { ReportSubmitPage } from './pages/staff/ReportSubmitPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* staff-facing, phone-first, no login: the token in the link is the key */}
        <Route path="s/:token" element={<ShiftPage />} />
        <Route path="r/:token" element={<ReportSubmitPage />} />
        <Route path="me/:staffToken" element={<StaffApp />}>
          <Route index element={<TodayPage />} />
          <Route path="shifts" element={<ShiftsPage />} />
          <Route path="availability" element={<StaffAvailabilityPage />} />
          <Route path="hours" element={<HoursPage />} />
          <Route path="messages" element={<MessagesPage />} />
        </Route>
        <Route path="a/:weekStart/:staffToken" element={<AvailabilityReplyPage />} />

        {/* admin */}
        <Route
          element={
            <AuthGate>
              <Shell />
            </AuthGate>
          }
        >
          <Route index element={<WeekBoard />} />
          <Route path="events" element={<EventsPage />} />
          <Route path="events/:id" element={<EventDetailPage />} />
          <Route path="availability" element={<AvailabilityPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="staff" element={<StaffPage />} />
          <Route path="fleet" element={<FleetPage />} />
          <Route path="fleet/:tab" element={<FleetPage />} />
          <Route path="automations" element={<AutomationsPage />} />
          <Route path="account" element={<AccountPage />} />
          <Route path="sales/leads" element={<LeadsPage />} />
          <Route path="sales/inbox" element={<InboxPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
