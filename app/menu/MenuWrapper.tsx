/**
 * Menu Wrapper Component
 *
 * Gates the menu page on an open tab: if there is no current tab in session
 * storage, send the guest home. (The legacy venue-mode fetch was removed —
 * menu/ordering/payment behaviour is driven by the tab itself, not by a
 * separate venue mode.)
 */

'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

interface MenuWrapperProps {
  children: React.ReactNode;
}

export function MenuWrapper({ children }: MenuWrapperProps): React.JSX.Element {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const tabData = sessionStorage.getItem('currentTab');
    if (!tabData) {
      // No tab found, redirect to home
      router.replace('/');
      return;
    }
    setChecking(false);
  }, [router]);

  if (checking) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
