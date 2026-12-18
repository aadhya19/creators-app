import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom';
import { RequireAuth, RedirectIfAuthed } from './hooks/auth';
import { Landing } from './pages/auth/Landing';
import { ResetPassword } from './pages/auth/ResetPassword';
import { ProfileStep } from './pages/onboarding/ProfileStep';
import { WebsiteStep } from './pages/onboarding/WebsiteStep';
import { DashboardLayout } from './pages/dashboard/DashboardLayout';
import { Home } from './pages/dashboard/Home';
import { Bookings } from './pages/dashboard/Bookings';
import { Availability } from './pages/dashboard/Availability';
import { ComingSoon } from './pages/dashboard/ComingSoon';
import { CallRoom } from './pages/dashboard/CallRoom';
import { CreatorPage } from './pages/public/CreatorPage';
import { NotFound } from './pages/NotFound';

export const router = createBrowserRouter([
  {
    element: <RedirectIfAuthed />,
    children: [
      { path: '/', element: <Landing /> },
      { path: '/login', element: <Landing openAuth /> },
    ],
  },
  { path: '/reset-password', element: <ResetPassword /> },
  {
    element: <RequireAuth />,
    children: [
      {
        path: '/onboarding',
        element: <Outlet />,
        children: [
          { index: true, element: <Navigate to="profile" replace /> },
          { path: 'profile', element: <ProfileStep /> },
          { path: 'website', element: <WebsiteStep /> },
        ],
      },
      {
        path: '/dashboard',
        element: <DashboardLayout />,
        children: [
          { index: true, element: <Home /> },
          { path: 'bookings', element: <Bookings /> },
          { path: 'bookings/availability', element: <Availability /> },
          { path: 'brands', element: <Navigate to="/dashboard/bookings?tab=brands" replace /> },
          { path: ':section', element: <ComingSoon /> },
        ],
      },
      { path: '/call/:id', element: <CallRoom /> },
    ],
  },
  { path: '/:username', element: <CreatorPage /> },
  { path: '*', element: <NotFound /> },
]);
