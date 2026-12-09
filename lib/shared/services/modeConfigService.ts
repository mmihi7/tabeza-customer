/**
 * Mode Configuration Service
 *
 * Fetches a venue's operating configuration from the database.
 *
 * The only meaningful axis is `authority_mode`:
 *   - 'tabeza' → Tabeza owns the order/tab flow (full menu + ordering)
 *   - 'pos'    → an external POS owns it (Tabeza shows messages / requests / payments)
 *
 * (`venue_mode` was a legacy basic-vs-venue flag that duplicated the plan and is
 * no longer read — the subscription tier lives on `bars.venue_plan`.)
 */

import { createClient } from '@supabase/supabase-js';

export type AuthorityMode = 'pos' | 'tabeza';

export interface ModeConfiguration {
  authority_mode: AuthorityMode;
  pos_integration_enabled: boolean;
  printer_required: boolean;
  onboarding_completed: boolean;

  // Computed flags for convenience
  isPOSAuthority: boolean;
  isTabezaAuthority: boolean;
}

export type FeatureFlag =
  | 'menu_management'
  | 'order_creation'
  | 'customer_ordering'
  | 'customer_requests'
  | 'messaging'
  | 'promotions'
  | 'printer_config'
  | 'timed_availability';

/**
 * Fetch mode configuration for a specific venue
 * @param barId - The venue's unique identifier
 * @returns Promise resolving to mode configuration
 * @throws Error if configuration cannot be fetched or is invalid
 */
export async function fetchModeConfig(barId: string): Promise<ModeConfiguration> {
  try {
    // Initialize Supabase client
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = typeof window !== 'undefined'
      ? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
      : process.env.SUPABASE_SECRET_KEY;

    if (!supabaseUrl || !supabaseKey) {
      throw new Error('Supabase configuration missing');
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    const { data, error } = await supabase
      .from('bars')
      .select('authority_mode, pos_integration_enabled, printer_required, onboarding_completed')
      .eq('id', barId)
      .single();

    if (error) {
      console.error('Failed to fetch mode config:', error);
      throw new Error(`Failed to fetch mode configuration: ${error.message}`);
    }

    if (!data) {
      throw new Error('Venue not found');
    }

    validateModeConfig(data);

    return {
      authority_mode: data.authority_mode,
      pos_integration_enabled: data.pos_integration_enabled,
      printer_required: data.printer_required,
      onboarding_completed: data.onboarding_completed,
      isPOSAuthority: data.authority_mode === 'pos',
      isTabezaAuthority: data.authority_mode === 'tabeza',
    };
  } catch (error) {
    console.error('Error in fetchModeConfig:', error);

    // Fail safe: default to Tabeza authority (most permissive mode) so the app
    // does not break if the config fetch fails.
    return {
      authority_mode: 'tabeza',
      pos_integration_enabled: false,
      printer_required: false,
      onboarding_completed: false,
      isPOSAuthority: false,
      isTabezaAuthority: true,
    };
  }
}

/**
 * Validate mode configuration against business rules
 * @param config - Configuration to validate
 * @returns true if valid, throws Error with message if invalid
 */
export function validateModeConfig(config: Partial<ModeConfiguration>): boolean {
  const errors: string[] = [];

  // POS authority must have integration enabled
  if (config.authority_mode === 'pos' && config.pos_integration_enabled !== true) {
    errors.push('POS authority requires integration enabled');
  }

  // Tabeza authority must have integration disabled
  if (config.authority_mode === 'tabeza' && config.pos_integration_enabled !== false) {
    errors.push('Tabeza authority requires integration disabled');
  }

  if (errors.length > 0) {
    throw new Error(`Invalid mode configuration: ${errors.join(', ')}`);
  }

  return true;
}

/**
 * Check whether a feature is available under the given authority.
 * @param config - Current mode configuration
 * @param feature - Feature identifier
 * @returns true if the feature is available
 */
export function isFeatureAvailable(config: ModeConfiguration, feature: FeatureFlag): boolean {
  const { isPOSAuthority, isTabezaAuthority } = config;

  switch (feature) {
    case 'menu_management':
      return true;

    case 'order_creation':
    case 'customer_ordering':
    case 'promotions':
      // Tabeza owns the ordering flow; a POS authority handles these itself.
      return isTabezaAuthority;

    case 'customer_requests':
      // Customer requests are surfaced to the POS-authority venue.
      return isPOSAuthority;

    case 'printer_config':
      return isPOSAuthority;

    case 'messaging':
    case 'timed_availability':
      return true;

    default:
      return false;
  }
}
