/**
 * Feature Guard Hook
 *
 * Provides boolean flags for feature availability based on the venue's
 * authority mode (`pos` vs `tabeza`). The legacy `venue_mode` / `isBasic`
 * flags have been removed.
 */

'use client';

import { useMemo } from 'react';
import { useModeConfig } from '../contexts/ModeContext';

// CORE TRUTH: Manual service always exists.
// Digital authority is singular.
// Tabeza adapts to the venue — never the reverse.

export interface FeatureGuardFlags {
  // Staff features
  canManageMenus: boolean;
  canCreateOrders: boolean;
  canManagePromotions: boolean;
  canConfigurePrinter: boolean;
  canManageTimedAvailability: boolean;
  canViewRequests: boolean;
  canMessage: boolean;

  // Customer features
  canViewMenu: boolean;
  canPlaceOrders: boolean;
  canSubmitRequests: boolean;
  canViewPromotions: boolean;

  // Universal features (always available)
  canViewTab: boolean;
  canMakePayments: boolean;

  // Mode indicators
  isPOSAuthority: boolean;
  isTabezaAuthority: boolean;
  authority_mode: 'pos' | 'tabeza' | null;
}

/**
 * Hook that returns feature availability flags based on current mode
 * @returns Object with boolean flags for each feature
 */
export function useFeatureGuard(): FeatureGuardFlags {
  const { config } = useModeConfig();

  return useMemo(() => {
    if (!config) {
      // Return safe defaults when config is not loaded
      return {
        canManageMenus: false,
        canCreateOrders: false,
        canManagePromotions: false,
        canConfigurePrinter: false,
        canManageTimedAvailability: false,
        canViewRequests: false,
        canMessage: false,

        canViewMenu: false,
        canPlaceOrders: false,
        canSubmitRequests: false,
        canViewPromotions: false,

        canViewTab: true,
        canMakePayments: true,

        isPOSAuthority: false,
        isTabezaAuthority: false,
        authority_mode: null,
      };
    }

    const { isPOSAuthority, isTabezaAuthority, authority_mode } = config;

    return {
      // Staff features
      canManageMenus: true,
      canCreateOrders: isTabezaAuthority,
      canManagePromotions: isTabezaAuthority,
      canConfigurePrinter: isPOSAuthority,
      canManageTimedAvailability: true,
      canViewRequests: isPOSAuthority,
      canMessage: true,

      // Customer features
      canViewMenu: true,
      canPlaceOrders: isTabezaAuthority,
      canSubmitRequests: isPOSAuthority,
      canViewPromotions: isTabezaAuthority,

      // Universal features (always available)
      canViewTab: true,
      canMakePayments: true,

      // Mode indicators
      isPOSAuthority,
      isTabezaAuthority,
      authority_mode,
    };
  }, [config]);
}
