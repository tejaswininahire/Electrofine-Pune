import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/guards/ProtectedRoute';
import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { ServicesPage } from './pages/ServicesPage';
import { GalleryPage } from './pages/GalleryPage';
import { ContactPage } from './pages/ContactPage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { ResendVerificationPage } from './pages/auth/ResendVerificationPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { ChangePasswordPage } from './pages/auth/ChangePasswordPage';
import { DashboardPage } from './pages/user/DashboardPage';
import { ProfilePage } from './pages/user/ProfilePage';
import { RequestPickupPage } from './pages/user/RequestPickupPage';
import { MyRequestsPage } from './pages/user/MyRequestsPage';
import { NotificationsPage } from './pages/user/NotificationsPage';
import { FeedbackPage } from './pages/user/FeedbackPage';
import { useAuth } from './hooks/useAuth';
import { CollectorProvider } from './components/collector/CollectorContext';
import { CollectorLayout } from './components/layout/CollectorLayout';
import { ManagerDashboardPage } from './pages/manager/ManagerDashboardPage';
import { ManagerRequestsPage } from './pages/manager/ManagerRequestsPage';
import { ManagerInquiriesPage } from './pages/manager/ManagerInquiriesPage';
import { ManagerFeedbackPage } from './pages/manager/ManagerFeedbackPage';
import { ManagerLayout } from './components/layout/ManagerLayout';
import { AdminActivityLogsPage } from './pages/admin/AdminActivityLogsPage';
import { AdminStaffPage } from './pages/admin/AdminStaffPage';
import { AdminLayout } from './components/layout/AdminLayout';
import { SuperadminLayout } from './components/layout/SuperadminLayout';
import { ROLE_GROUPS, ROLES } from './utils/roles';

const CollectorDashboardPage = lazy(() =>
  import('./pages/collector/CollectorDashboardPage').then((m) => ({
    default: m.CollectorDashboardPage,
  }))
);
const CollectorPickupsPage = lazy(() =>
  import('./pages/collector/CollectorPickupsPage').then((m) => ({
    default: m.CollectorPickupsPage,
  }))
);
const CollectorPickupDetailsPage = lazy(() =>
  import('./pages/collector/CollectorPickupDetailsPage').then((m) => ({
    default: m.CollectorPickupDetailsPage,
  }))
);
const CollectorRoutePage = lazy(() =>
  import('./pages/collector/CollectorRoutePage').then((m) => ({
    default: m.CollectorRoutePage,
  }))
);
const CollectorReportsPage = lazy(() =>
  import('./pages/collector/CollectorReportsPage').then((m) => ({
    default: m.CollectorReportsPage,
  }))
);
const CollectorPerformancePage = lazy(() =>
  import('./pages/collector/CollectorPerformancePage').then((m) => ({
    default: m.CollectorPerformancePage,
  }))
);
const CollectorNotificationsPage = lazy(() =>
  import('./pages/collector/CollectorNotificationsPage').then((m) => ({
    default: m.CollectorNotificationsPage,
  }))
);
const CollectorProfilePage = lazy(() =>
  import('./pages/collector/CollectorProfilePage').then((m) => ({
    default: m.CollectorProfilePage,
  }))
);

function CollectorRouteShell() {
  const { user } = useAuth();
  return (
    <ProtectedRoute allowedRoles={[ROLES.COLLECTOR]}>
      <CollectorProvider key={user?.user_id || 'anon'}>
        <Suspense
          fallback={
            <CollectorLayout>
              <section className="col-skeleton-grid" aria-busy="true">
                <div className="col-skeleton-box" />
                <div className="col-skeleton-box" />
              </section>
            </CollectorLayout>
          }
        >
          <Outlet />
        </Suspense>
      </CollectorProvider>
    </ProtectedRoute>
  );
}

function UnauthorizedPage() {
  return (
    <main className="app-shell">
      <section className="card">
        <h1 className="brand-title">Access Denied</h1>
        <p className="subtitle">You do not have permission to view this page.</p>
        <Link to="/" className="btn">
          Return Home
        </Link>
      </section>
    </main>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/gallery" element={<GalleryPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/resend-verification" element={<ResendVerificationPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route
            path="/change-password"
            element={
              <ProtectedRoute>
                <ChangePasswordPage />
              </ProtectedRoute>
            }
          />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.CUSTOMER}>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.CUSTOMER}>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/request-pickup"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.CUSTOMER}>
                <RequestPickupPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-requests"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.CUSTOMER}>
                <MyRequestsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/notifications"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.CUSTOMER}>
                <NotificationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/feedback"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.CUSTOMER}>
                <FeedbackPage />
              </ProtectedRoute>
            }
          />
          <Route element={<CollectorRouteShell />}>
            <Route path="/collector/dashboard" element={<CollectorDashboardPage />} />
            <Route path="/collector/pickups" element={<CollectorPickupsPage />} />
            <Route path="/collector/pickups/:requestId" element={<CollectorPickupDetailsPage />} />
            <Route path="/collector/route" element={<CollectorRoutePage />} />
            <Route path="/collector/reports" element={<CollectorReportsPage />} />
            <Route path="/collector/performance" element={<CollectorPerformancePage />} />
            <Route path="/collector/notifications" element={<CollectorNotificationsPage />} />
            <Route path="/collector/profile" element={<CollectorProfilePage />} />
          </Route>
          <Route
            path="/collector/scan"
            element={
              <ProtectedRoute>
                <Navigate to="/unauthorized" replace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/collector/qr/*"
            element={
              <ProtectedRoute>
                <Navigate to="/unauthorized" replace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/manager/dashboard"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.MANAGEMENT}>
                <ManagerDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/manager/requests"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.MANAGEMENT}>
                <ManagerRequestsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/manager/inquiries"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.MANAGEMENT}>
                <ManagerInquiriesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/manager/feedback"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.MANAGEMENT}>
                <ManagerFeedbackPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/manager/notifications"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.MANAGEMENT}>
                <NotificationsPage LayoutComponent={ManagerLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/manager/profile"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.MANAGEMENT}>
                <ProfilePage LayoutComponent={ManagerLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/dashboard"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.ADMIN}>
                <ManagerDashboardPage
                  LayoutComponent={AdminLayout}
                  basePath="/admin"
                  title="Admin Operations Dashboard"
                  subtitle="Administrative overview of e-waste pickups, trends, materials, and customer feedback"
                />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/requests"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.ADMIN}>
                <ManagerRequestsPage LayoutComponent={AdminLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/inquiries"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.ADMIN}>
                <ManagerInquiriesPage LayoutComponent={AdminLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/feedback"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.ADMIN}>
                <ManagerFeedbackPage LayoutComponent={AdminLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/activity-logs"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.ADMIN}>
                <AdminActivityLogsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/staff"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.ADMIN}>
                <AdminStaffPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/notifications"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.ADMIN}>
                <NotificationsPage LayoutComponent={AdminLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/profile"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.ADMIN}>
                <ProfilePage LayoutComponent={AdminLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/change-password"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.ADMIN}>
                <ChangePasswordPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/dashboard"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.SUPERADMIN}>
                <ManagerDashboardPage
                  LayoutComponent={SuperadminLayout}
                  basePath="/superadmin"
                  title="Superadmin Operations Dashboard"
                  subtitle="System-wide operational overview of e-waste pickups, trends, materials, and customer feedback"
                />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/requests"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.SUPERADMIN}>
                <ManagerRequestsPage LayoutComponent={SuperadminLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/inquiries"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.SUPERADMIN}>
                <ManagerInquiriesPage LayoutComponent={SuperadminLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/feedback"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.SUPERADMIN}>
                <ManagerFeedbackPage LayoutComponent={SuperadminLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/activity-logs"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.SUPERADMIN}>
                <AdminActivityLogsPage LayoutComponent={SuperadminLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/staff"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.SUPERADMIN}>
                <AdminStaffPage LayoutComponent={SuperadminLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/notifications"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.SUPERADMIN}>
                <NotificationsPage LayoutComponent={SuperadminLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/profile"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.SUPERADMIN}>
                <ProfilePage LayoutComponent={SuperadminLayout} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/change-password"
            element={
              <ProtectedRoute allowedRoles={ROLE_GROUPS.SUPERADMIN}>
                <ChangePasswordPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
