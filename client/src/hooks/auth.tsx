import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import type { User } from '../api/types';
import { FullPageSpinner } from '../components/ui';

const ME = ['me'] as const;

/** The signed-in user (null when signed out). Backed by GET /api/auth/me. */
export function useMe() {
  return useQuery({
    queryKey: ME,
    queryFn: async () => {
      try {
        return (await api<{ user: User }>('/auth/me')).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
  });
}

export function useSetUser() {
  const qc = useQueryClient();
  return (user: User | null) => {
    if (!user) {
      qc.clear();
    }
    qc.setQueryData(ME, user);
  };
}

/** Where a user belongs after signing in. */
export const homeFor = (user: User) => (user.profileComplete ? '/dashboard/bookings' : '/onboarding/profile');

export function RequireAuth() {
  const { data: user, isLoading } = useMe();
  const location = useLocation();
  if (isLoading) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  const onboarding = location.pathname.startsWith('/onboarding');
  if (!user.profileComplete && !onboarding) return <Navigate to="/onboarding/profile" replace />;
  return <Outlet />;
}

export function RedirectIfAuthed() {
  const { data: user, isLoading } = useMe();
  if (isLoading) return <FullPageSpinner />;
  if (user) return <Navigate to={homeFor(user)} replace />;
  return <Outlet />;
}

export function useUser() {
  const { data } = useMe();
  return data as User; // Only used under <RequireAuth>, where the user is loaded.
}
