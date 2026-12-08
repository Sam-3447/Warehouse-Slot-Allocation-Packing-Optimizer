import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useLayoutEffect } from 'react';
import { AuthProvider, destination, Protected, useAuth } from './lib/auth';
import { ErrorBoundary } from './components/Common';
import Landing from './pages/Landing';
import { SignIn, SignUp } from './pages/Auth';
import {
  ApplicationStatus,
  ForgotPassword,
  ResetPassword,
  VerifyEmail,
} from './pages/AccountPages';
import Company from './pages/Company';
import Platform from './pages/Platform';
import SelectWarehouse from './pages/SelectWarehouse';
import Warehouse from './pages/Warehouse';
import PageState from './components/PageState';
function NotFound() {
  const { user, ready } = useAuth();
  return (
    <PageState
      title="Page not found"
      description="This link does not match an OptiVault page. Use your workspace or return to the home page."
    >
      <Link to={user && ready ? destination(user.role) : '/signin'}>
        {user && ready ? 'Open workspace' : 'Sign in'}
      </Link>
    </PageState>
  );
}
function LegacyRedirect({ to }) {
  const location = useLocation();
  return <Navigate to={to + location.search} replace />;
}
function PagePosition() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    const page = document.scrollingElement || document.documentElement;
    if (typeof page.scrollTo === 'function')
      page.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    else {
      page.scrollTop = 0;
      page.scrollLeft = 0;
    }
  }, [pathname]);
  return null;
}
const gate = (roles, page) => <Protected roles={roles}>{page}</Protected>;
export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <PagePosition />
        <AuthProvider>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/signin" element={<SignIn />} />
            <Route path="/signup" element={<SignUp />} />
            <Route path="/platform/signin" element={<SignIn platform />} />
            <Route path="/application" element={<ApplicationStatus />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/company" element={gate(['company-admin'], <Company />)} />
            <Route path="/platform" element={gate(['platform-admin'], <Platform />)} />
            <Route path="/warehouses" element={gate(['supervisor'], <SelectWarehouse />)} />
            <Route
              path="/warehouses/:warehouseId"
              element={gate(['supervisor', 'company-admin', 'platform-admin'], <Warehouse />)}
            />
            <Route
              path="/warehouses/:warehouseId/3d"
              element={gate(
                ['supervisor', 'company-admin', 'platform-admin'],
                <Warehouse fullscreen />
              )}
            />
            {Object.entries({
              'index.html': '/',
              'signin.html': '/signin',
              'signup.html': '/signup',
              'company-dashboard.html': '/company',
              'platform-admin.html': '/platform',
              'warehouse-select.html': '/warehouses',
              'warehouse-floor.html': '/warehouses',
              'warehouse-3d.html': '/warehouses',
            }).map(([old, to]) => (
              <Route key={old} path={'/' + old} element={<LegacyRedirect to={to} />} />
            ))}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
