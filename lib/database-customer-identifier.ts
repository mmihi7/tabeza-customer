/**
 * Database-first customer identifier resolution
 * The database IS the source of truth - local storage is just caching
 */


export interface CustomerIdentifierFromDB {
  success: boolean;
  customerIdentifier?: string;
  barId?: string;
  tabNumber?: number;
  tabId?: string;
  error?: string;
}

/**
 * Get customer identifier directly from database using device ID
 * This is the PROPER way - database has the customer identifier as owner_identifier
 * UPDATED: Handle PWA device ID formats and Android PWA compatibility
 */
export async function getCustomerIdentifierFromDatabase(deviceId: string): Promise<CustomerIdentifierFromDB> {
  try {
    if (!deviceId || typeof deviceId !== 'string') {
      return { success: false, error: 'Device ID is required' };
    }

    const res = await fetch(`/api/tabs/identify?deviceId=${encodeURIComponent(deviceId)}`, {
      cache: 'no-store',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, error: data?.error || 'No open tab found for this device' };
    }
    return {
      success: true,
      customerIdentifier: data.customerIdentifier,
      barId: data.barId,
      tabNumber: data.tabNumber,
      tabId: data.tabId,
    };
  } catch (error) {
    console.error('Failed to get customer identifier from database:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown database error',
    };
  }
}

/**
 * Get device ID from localStorage with validation
 * UPDATED: Handle multiple device ID formats, storage locations, and PWA compatibility
 */
export function getDeviceId(): string | null {
  try {
    // Try multiple storage locations and formats
    const possibleKeys = [
      'Tabeza_device_id',         // Primary key (current)
      'tabeza_device_id_v2',      // Alternative format
      'device_id',                // Legacy format
    ];
    
    let deviceId = null;
    let foundInKey = null;
    
    // First try localStorage
    for (const key of possibleKeys) {
      try {
        const stored = localStorage.getItem(key);
        if (stored && typeof stored === 'string' && stored.length >= 10) {
          deviceId = stored;
          foundInKey = key;
          console.log(`📱 Found device ID in localStorage[${key}]:`, deviceId.substring(0, 12) + '...');
          break;
        }
      } catch (error) {
        console.warn(`⚠️ Failed to read from localStorage[${key}]:`, error);
      }
    }
    
    // If not found in localStorage, try sessionStorage (PWA fallback)
    if (!deviceId) {
      for (const key of possibleKeys) {
        try {
          const stored = sessionStorage.getItem(key);
          if (stored && typeof stored === 'string' && stored.length >= 10) {
            deviceId = stored;
            foundInKey = key;
            console.log(`📱 Found device ID in sessionStorage[${key}]:`, deviceId.substring(0, 12) + '...');
            
            // Try to migrate to localStorage if possible
            try {
              localStorage.setItem('Tabeza_device_id', deviceId);
              console.log('✅ Migrated device ID from sessionStorage to localStorage');
            } catch (migrateError) {
              console.warn('⚠️ Could not migrate device ID to localStorage:', migrateError);
            }
            break;
          }
        } catch (error) {
          console.warn(`⚠️ Failed to read from sessionStorage[${key}]:`, error);
        }
      }
    }
    
    if (!deviceId) {
      console.log('❌ No device ID found in any storage location');
      return null;
    }
    
    // Validate device ID format
    const validFormats = [
      /^device_\d+_[a-z0-9]+$/,           // Standard: device_1234567890_abc123
      /^pwa_\d+_[a-z0-9]+$/,              // PWA: pwa_1234567890_abc123
      /^pwa_android_\d+_[a-z0-9]+$/,      // Android PWA: pwa_android_1234567890_abc123
      /^dev_\d+_[a-z0-9]+$/,              // Legacy: dev_1234567890_abc123
    ];
    
    const isValidFormat = validFormats.some(pattern => pattern.test(deviceId));
    
    if (!isValidFormat) {
      console.warn('⚠️ Device ID has unexpected format:', deviceId.substring(0, 20) + '...');
      // Don't reject it - might be a valid legacy format
    }
    
    return deviceId;
  } catch (error) {
    console.error('Failed to get device ID:', error);
    return null;
  }
}

/**
 * Detect and repair corrupted tab data in session storage
 * This fixes the common issue where tab data exists but has undefined fields
 */
function detectAndRepairCorruptedTabData(deviceId: string): CustomerIdentifierFromDB | null {
  console.log('🔍 Checking for corrupted tab data...');
  
  try {
    const currentTabData = sessionStorage.getItem('currentTab');
    const currentBar = sessionStorage.getItem('Tabeza_current_bar');
    
    if (currentTabData && currentBar) {
      const currentTab = JSON.parse(currentTabData);
      
      // Check if tab data exists but has corrupted fields
      if (currentTab && currentTab.id && currentTab.tab_number) {
        const hasCorruptedBarId = !currentTab.bar_id || currentTab.bar_id === 'undefined';
        const hasCorruptedOwnerIdentifier = !currentTab.owner_identifier || currentTab.owner_identifier === 'undefined';
        
        if (hasCorruptedBarId || hasCorruptedOwnerIdentifier) {
          console.log('🔧 Detected corrupted tab data, attempting repair...');
          console.log(`   Corrupted bar_id: ${hasCorruptedBarId}`);
          console.log(`   Corrupted owner_identifier: ${hasCorruptedOwnerIdentifier}`);
          
          // Repair the corrupted data
          const repairedTab = {
            ...currentTab,
            bar_id: currentBar,
            owner_identifier: `${deviceId}_${currentBar}`
          };
          
          // Save the repaired data
          sessionStorage.setItem('currentTab', JSON.stringify(repairedTab));
          
          console.log('✅ Tab data repaired successfully');
          console.log(`   Fixed bar_id: ${repairedTab.bar_id}`);
          console.log(`   Fixed owner_identifier: ${repairedTab.owner_identifier.substring(0, 30)}...`);
          
          return {
            success: true,
            customerIdentifier: repairedTab.owner_identifier,
            barId: repairedTab.bar_id,
            tabNumber: repairedTab.tab_number,
            tabId: repairedTab.id
          };
        }
      }
    }
  } catch (error) {
    console.warn('⚠️ Failed to check/repair corrupted tab data:', error);
  }
  
  return null;
}

/**
 * Complete customer identifier resolution - database first approach
 * This replaces all the complex fallback logic with a simple database query
 * UPDATED: Enhanced fallback strategies, corruption detection, and better error handling
 */
export async function resolveCustomerIdentifier(): Promise<CustomerIdentifierFromDB> {
  console.log('🔍 Starting customer identifier resolution...');
  
  // Step 1: Get device ID
  const deviceId = getDeviceId();
  
  if (!deviceId) {
    console.log('⚠️ No device ID found, trying fallback strategies...');
    
    // Fallback 1: Try to use current tab from session storage
    try {
      const currentTabData = sessionStorage.getItem('currentTab');
      if (currentTabData) {
        const currentTab = JSON.parse(currentTabData);
        if (currentTab && currentTab.id && currentTab.bar_id && currentTab.owner_identifier) {
          console.log('✅ Using current tab from session storage as fallback');
          return {
            success: true,
            customerIdentifier: currentTab.owner_identifier,
            barId: currentTab.bar_id,
            tabNumber: currentTab.tab_number,
            tabId: currentTab.id
          };
        }
      }
    } catch (error) {
      console.warn('Failed to parse current tab from session storage:', error);
    }
    
    // Fallback 2: Try to find any recent open tab (last resort)
    try {
      console.log('🔍 Trying to find any recent open tab as last resort...');
      const res = await fetch('/api/tabs/identify?recent=1', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && data.tabId) {
        return {
          success: true,
          customerIdentifier: data.customerIdentifier ?? undefined,
          barId: data.barId ?? undefined,
          tabNumber: data.tabNumber ?? undefined,
          tabId: data.tabId,
        };
      }
    } catch (error) {
      console.error('Fallback tab search failed:', error);
    }

    return {
      success: false,
      error: 'Device ID not found and no fallback tab available. Please refresh the page to register your device.'
    };
  }

  console.log('📱 Device ID found:', deviceId.substring(0, 20) + '...');

  // Step 1.5: Check for and repair corrupted tab data BEFORE database query
  const repairedData = detectAndRepairCorruptedTabData(deviceId);
  if (repairedData) {
    console.log('✅ Customer identifier resolved from repaired session data');
    return repairedData;
  }

  // Step 2: Query database for customer identifier with enhanced search
  const result = await getCustomerIdentifierFromDatabase(deviceId);
  
  if (result.success && result.customerIdentifier && result.barId) {
    console.log('✅ Customer identifier resolved successfully');
    
    // Step 3: Update local cache for performance (optional)
    try {
      const tabData = {
        id: result.tabId,
        bar_id: result.barId,
        tab_number: result.tabNumber,
        owner_identifier: result.customerIdentifier
      };
      
      sessionStorage.setItem('currentTab', JSON.stringify(tabData));
      sessionStorage.setItem('Tabeza_current_bar', result.barId);
      
      console.log('✅ Updated local cache from database');
    } catch (cacheError) {
      // Cache update failure is not critical
      console.warn('⚠️ Failed to update cache, but payment can proceed:', cacheError);
    }
    
    return result;
  }

  // Step 4: Enhanced fallback - try to find tab by partial device ID match
  if (!result.success) {
    console.log('⚠️ Primary resolution failed, trying enhanced fallback...');
    
    try {
      // Extract timestamp from device ID for partial matching
      const deviceIdParts = deviceId.split('_');
      if (deviceIdParts.length >= 2) {
        const timestamp = deviceIdParts[deviceIdParts.length - 2]; // Second to last part
        
        console.log('🔍 Trying partial match with timestamp:', timestamp);
        
        let tab: any = null;
        try {
          const res = await fetch(`/api/tabs/identify?timestamp=${encodeURIComponent(timestamp)}`, { cache: 'no-store' });
          const data = await res.json().catch(() => null);
          if (res.ok && data?.success && data.tabId) {
            tab = {
              id: data.tabId,
              bar_id: data.barId,
              owner_identifier: data.customerIdentifier,
              tab_number: data.tabNumber,
            };
          }
        } catch {}

        if (tab) {
          console.log('✅ Found tab using partial timestamp match');
          console.log(`   Tab #${tab.tab_number} - ${tab.owner_identifier?.substring(0, 30)}...`);
          
          // Update cache with found tab
          try {
            const tabData = {
              id: tab.id,
              bar_id: tab.bar_id,
              tab_number: tab.tab_number,
              owner_identifier: tab.owner_identifier
            };
            
            sessionStorage.setItem('currentTab', JSON.stringify(tabData));
            sessionStorage.setItem('Tabeza_current_bar', tab.bar_id);
          } catch (cacheError) {
            console.warn('⚠️ Failed to update cache:', cacheError);
          }
          
          return {
            success: true,
            customerIdentifier: tab.owner_identifier ?? undefined,
            barId: tab.bar_id,
            tabNumber: tab.tab_number ?? undefined,
            tabId: tab.id
          };
        }
      }
    } catch (error) {
      console.error('Enhanced fallback failed:', error);
    }
  }

  // Step 5: Final fallback - provide helpful error message
  console.log('❌ All resolution strategies failed');
  
  return {
    success: false,
    error: result.error || 'Unable to find your tab. Please scan the QR code again or refresh the page.'
  };
}