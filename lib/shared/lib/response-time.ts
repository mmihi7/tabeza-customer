export interface ResponseTimeOptions {
  timeframe?: '24h' | '7d' | '30d' | 'all';
  includeMessages?: boolean;
  includeOrders?: boolean;
  timezone?: string;
}

export interface ResponseTimeResult {
  averageMinutes: number;
  formattedString: string;
  sampleCount: number;
  breakdown: {
    orders: { count: number; avgMinutes: number };
    messages: { count: number; avgMinutes: number };
  };
  error?: string;
}

export interface ResponseTimeData {
  orders: Array<{
    created_at: string;
    confirmed_at: string;
    initiated_by: string;
  }>;
  messages: Array<{
    created_at: string;
    staff_acknowledged_at: string;
    initiated_by: string;
  }>;
}

/**
 * Calculate average response time for a bar
 * @param barId - The bar ID to calculate response time for
 * @param options - Configuration options
 * @returns Promise<ResponseTimeResult>
 */
export async function calculateResponseTime(
  barId: string,
  options: ResponseTimeOptions = {}
): Promise<ResponseTimeResult> {
  const {
    timeframe = 'all',
    includeMessages = true,
    includeOrders = true,
  } = options;

  try {
    const qs = new URLSearchParams({
      timeframe,
      includeMessages: includeMessages ? '1' : '0',
      includeOrders: includeOrders ? '1' : '0',
    });
    const res = await fetch(`/api/bars/${encodeURIComponent(barId)}/response-time?${qs}`, {
      cache: 'no-store',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) {
      return {
        averageMinutes: 0,
        formattedString: 'Error',
        sampleCount: 0,
        breakdown: { orders: { count: 0, avgMinutes: 0 }, messages: { count: 0, avgMinutes: 0 } },
        error: data?.error || 'Failed to fetch data',
      };
    }
    return data as ResponseTimeResult;
  } catch (error) {
    return {
      averageMinutes: 0,
      formattedString: 'Error',
      sampleCount: 0,
      breakdown: { orders: { count: 0, avgMinutes: 0 }, messages: { count: 0, avgMinutes: 0 } },
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Format response time in minutes to a human-readable string
 * @param minutes - Response time in minutes
 * @returns Formatted string (e.g., "2.5m", "<1m", "1h 30m")
 */
export function formatResponseTime(minutes: number): string {
  if (minutes === 0 || !isFinite(minutes) || isNaN(minutes)) {
    return '0m';
  }
  
  if (minutes < 1) {
    return '<1m';
  }
  
  if (minutes < 60) {
    return `${minutes.toFixed(1)}m`;
  }
  
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = Math.round(minutes % 60);
  
  if (remainingMinutes === 0) {
    return `${hours}h`;
  }
  
  return `${hours}h ${remainingMinutes}m`;
}

/**
 * Calculate response time from in-memory tab data (for performance)
 * @param tabs - Array of tab objects with orders and messages
 * @param options - Configuration options
 * @returns ResponseTimeResult
 */
export function calculateResponseTimeFromTabs(
  tabs: any[],
  options: ResponseTimeOptions = {}
): ResponseTimeResult {
  const {
    timeframe = 'all',
    includeMessages = true,
    includeOrders = true
  } = options;

  try {
    // Calculate time cutoff
    const now = new Date();
    let cutoffDate: Date | null = null;
    
    switch (timeframe) {
      case '24h':
        cutoffDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        break;
      case '7d':
        cutoffDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case '30d':
        cutoffDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
    }

    // Process orders
    let orderResponseTimes: number[] = [];
    if (includeOrders) {
      const confirmedOrders = tabs.flatMap(tab =>
        (tab.orders || []).filter((o: any) => {
          if (o.status !== 'confirmed' || !o.confirmed_at || !o.created_at || o.initiated_by !== 'customer') {
            return false;
          }
          
          if (cutoffDate) {
            const createdAt = new Date(o.created_at);
            if (createdAt < cutoffDate) return false;
          }
          
          return true;
        })
      );

      orderResponseTimes = confirmedOrders.map(order => {
        const created = new Date(order.created_at).getTime();
        const confirmed = new Date(order.confirmed_at).getTime();
        return Math.max(0, (confirmed - created) / (1000 * 60));
      }).filter(time => !isNaN(time) && isFinite(time));
    }

    // Process messages
    let messageResponseTimes: number[] = [];
    if (includeMessages) {
      const acknowledgedMessages = tabs.flatMap(tab =>
        (tab.messages || []).filter((m: any) => {
          if (m.status !== 'acknowledged' || !m.staff_acknowledged_at || !m.created_at || m.initiated_by !== 'customer') {
            return false;
          }
          
          if (cutoffDate) {
            const createdAt = new Date(m.created_at);
            if (createdAt < cutoffDate) return false;
          }
          
          return true;
        })
      );

      messageResponseTimes = acknowledgedMessages.map(message => {
        const created = new Date(message.created_at).getTime();
        const acknowledged = new Date(message.staff_acknowledged_at).getTime();
        return Math.max(0, (acknowledged - created) / (1000 * 60));
      }).filter(time => !isNaN(time) && isFinite(time));
    }

    // Combine and calculate
    const allResponseTimes = [...orderResponseTimes, ...messageResponseTimes];
    
    const orderAvg = orderResponseTimes.length > 0 
      ? orderResponseTimes.reduce((sum, time) => sum + time, 0) / orderResponseTimes.length 
      : 0;
    
    const messageAvg = messageResponseTimes.length > 0 
      ? messageResponseTimes.reduce((sum, time) => sum + time, 0) / messageResponseTimes.length 
      : 0;
    
    const overallAvg = allResponseTimes.length > 0 
      ? allResponseTimes.reduce((sum, time) => sum + time, 0) / allResponseTimes.length 
      : 0;

    return {
      averageMinutes: overallAvg,
      formattedString: formatResponseTime(overallAvg),
      sampleCount: allResponseTimes.length,
      breakdown: {
        orders: { count: orderResponseTimes.length, avgMinutes: orderAvg },
        messages: { count: messageResponseTimes.length, avgMinutes: messageAvg }
      }
    };

  } catch (error) {
    console.error('Error calculating response time from tabs:', error);
    return {
      averageMinutes: 0,
      formattedString: 'Error',
      sampleCount: 0,
      breakdown: { orders: { count: 0, avgMinutes: 0 }, messages: { count: 0, avgMinutes: 0 } },
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}