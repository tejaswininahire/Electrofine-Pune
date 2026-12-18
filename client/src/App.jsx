import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/guards/ProtectedRoute';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { DashboardPage } from './pages/user/DashboardPage';
import { useAuth } from './hooks/useAuth';
import { CollectorProvider } from './components/collector/CollectorContext';
import { CollectorLayout } from './components/layout/CollectorLayout';
import { ManagerLayout } from './components/layout/ManagerLayout';
import { AdminLayout } from './components/layout/AdminLayout';
import { SuperadminLayout } from './components/layout/SuperadminLayout';
import { ROLE_GROUPS, ROLES } from './utils/roles';

const AboutPage = lazy(() =>
  import('./pages/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const ServicesPage = lazy(() =>
  import('./pages/ServicesPage').then((m) => ({ default: m.ServicesPage }))
);
const GalleryPage = lazy(() =>
  import('./pages/GalleryPage').then((m) => ({ default: m.GalleryPage }))
);
const ContactPage = lazy(() =>
  import('./pages/ContactPage').then((m) => ({ default: m.ContactPage }))
);
const VerifyEmailPage = lazy(() =>
  import('./pages/auth/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage }))
);
const VerifyMobilePage = lazy(() =>
  import('./pages/auth/VerifyMobilePage').then((m) => ({ default: m.VerifyMobilePage }))
);
const ResendVerificationPage = lazy(() =>
  import('./pages/auth/ResendVerificationPage').then((m) => ({
    default: m.ResendVerificationPage,
  }))
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  import('./pages/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);
const ChangePasswordPage = lazy(() =>
  import('./pages/auth/ChangePasswordPage').then((m) => ({ default: m.ChangePasswordPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/user/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const RequestPickupPage = lazy(() =>
  import('./pages/user/RequestPickupPage').then((m) => ({ default: m.RequestPickupPage }))
);
const MyRequestsPage = lazy(() =>
  import('./pages/user/MyRequestsPage').then((m) => ({ default: m.MyRequestsPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/user/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const FeedbackPage = lazy(() =>
  import('./pages/user/FeedbackPage').then((m) => ({ default: m.FeedbackPage }))
);
const ManagerDashboardPage = lazy(() =>
  import('./pages/manager/ManagerDashboardPage').then((m) => ({
    default: m.ManagerDashboardPage,
  }))
);
const ManagerRequestsPage = lazy(() =>
  import('./pages/manager/ManagerRequestsPage').then((m) => ({ default: m.ManagerRequestsPage }))
);
const ManagerInquiriesPage = lazy(() =>
  import('./pages/manager/ManagerInquiriesPage').then((m) => ({
    default: m.ManagerInquiriesPage,
  }))
);
const ManagerFeedbackPage = lazy(() =>
  import('./pages/manager/ManagerFeedbackPage').then((m) => ({ default: m.ManagerFeedbackPage }))
);
const AdminActivityLogsPage = lazy(() =>
  import('./pages/admin/AdminActivityLogsPage').then((m) => ({
    default: m.AdminActivityLogsPage,
  }))
);
const AdminStaffPage = lazy(() =>
  import('./pages/admin/AdminStaffPage').then((m) => ({ default: m.AdminStaffPage }))
);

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
        <Suspense
          fallback={
            <main className="app-shell">
              <section className="card" aria-busy="true">
                <p className="subtitle" style={{ margin: 0 }}>
                  Loading...
                </p>
              </section>
            </main>
          }
        >
          <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/gallery" element={<GalleryPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/verify-mobile" element={<VerifyMobilePage />} />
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
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
