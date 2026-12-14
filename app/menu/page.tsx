'use client';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { ShoppingCart, Plus, Search, X, CreditCard, Clock, CheckCircle, Minus, User, UserCog, ThumbsUp, ChevronDown, ChevronUp, Eye, EyeOff, Phone, CreditCardIcon, DollarSign, MessageCircle, Send, AlertCircle, FileText, ZoomIn, ZoomOut, Maximize2, Package,
  Coffee, Utensils, Pizza, Sandwich, Cookie, IceCream, Apple, Beef, Fish, Wine, Beer, Sunrise, Sunset, Moon, Star, Heart, Flame, Zap, Droplets, Leaf, Wheat, Milk, Egg, ChefHat, Cake, Candy, Popcorn, IceCream2, Glasses, Martini, LayoutGrid, UtensilsCrossed,
  Bell, LogIn, UserCheck, Settings, Gift, Tag, Bookmark } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatCurrency } from '@/lib/formatUtils';
import { useVibrate } from '@/hooks/useVibrate';
import { useSound } from '@/hooks/useSound';
import { MessageAlert, InitiatedBy } from '@/lib/shared/types';
import { useRealtimeSubscription } from '@/lib/shared/hooks/useRealtimeSubscription';
import { ConnectionStatusIndicator } from '@/lib/shared/components/ConnectionStatus';
import { calculateResponseTime, formatResponseTime, type ResponseTimeResult, validateMpesaPhoneNumber, formatPhoneNumberInput } from '@/lib/shared';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/hooks/useAuth';
import { validatePaymentContext, logPaymentDebugInfo } from '@/lib/payment-debug';
import { TokenNotifications, useTokenNotifications } from '../../components/TokenNotifications';
import PWAInstallPrompt from '../../components/PWAInstallPrompt';
import PWAUpdateManager from '../../components/PWAUpdateManager';
import MessagePanel from './MessagePanel';
import { ReceiptModal } from '@/components/ReceiptModal';
import { playCustomerNotification } from '@/lib/notifications'; 
import { updateOrderInList, addOrderToList, removeOrderFromList, type TabOrder } from '@/lib/order-state-helpers';
import { CrewAvatar, CrewRatingModal, CrewProfileView, VenueCrewModal, type CrewMember } from '@/components/crew';
import CustomerMediaBox from '@/components/CustomerMediaBox';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

// Temporary format function to bypass import issue
const tempFormatCurrency = (amount: number | string, decimals = 0): string => {
  const number = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(number)) return 'KSh 0';
  return `KSh ${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(number)}`;
};

// Pulls a short, human subject (the actual item / scope) out of a promotion so
// the benefit line reads specifically. Returns '' unless a real noun remains:
// offer jargon like "3 for 1", "buy 3 get 1", "2 free", "50% off" is stripped
// so the benefit never repeats itself (e.g. "Buy 3, get 1 free on 3 for 1").
const promoSubject = (promo: any): string => {
  const candidates = [
    promo?.type_config?.free_item,
    promo?.message_template?.free_item,
    promo?.description,
    promo?.name,
    promo?.applies_to && promo.applies_to !== 'all' ? promo.applies_to : '',
  ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);

  for (const raw of candidates) {
    const cleaned = raw
      .replace(/buy\s+\d+\s+get\s+\d+/gi, ' ')
      .replace(/buy\s+one\s+get\s+one/gi, ' ')
      .replace(/\b\d+\s+for\s+\d+\b/gi, ' ')
      .replace(/\b\d+\s*[+x×]\s*\d+\b/gi, ' ')
      .replace(/\b\d+\s*free\b/gi, ' ')
      .replace(/\b\d+%?\s*off\b/gi, ' ')
      .replace(/\bpercent|percentage\b/gi, ' ')
      .replace(/\bfor\s+(the\s+)?one\b|\bfor\s+1\b/gi, ' ')
      .replace(/\bon\s+us\b|\bon\s+the\s+house\b|\bfree\b/gi, ' ')
      .replace(/^\s*on\s+/i, ' ')
      .replace(/^\s*(?:welcome|first\s*visit|house|special|grand\s*opening|save|deal|offer|promo|surprise|bonus|new|super)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const meaningful = cleaned.replace(/[^a-zA-Z]/g, '');
    if (meaningful.length >= 3) return cleaned.slice(0, 48);
  }
  return '';
};

// Human-readable benefit line for a promotion, derived from its type_config.
// favouriteDrink is the customer's top favourite drink resolved from
// customer_favorites — when the promo names no item, the favourite (a
// variable) stands in so the copy never hardcodes the phrase "favourite drinks".
const formatPromoBenefit = (promo: any, favouriteDrink?: string): string => {
  const cfg = promo?.type_config || {};
  switch (promo?.type) {
    case 'discount': {
      const subject = promoSubject(promo);
      const pct = cfg.percentage;
      if (!pct) return 'Percentage off';
      return subject ? `${pct}% off ${subject}` : `${pct}% off your order`;
    }
    case 'bogo': {
      const buy = cfg.buy_quantity;
      const get = cfg.get_quantity;
      const subject = promoSubject(promo) || favouriteDrink || '';
      if (!buy || !get) {
        return subject ? `Buy one, get one free on ${subject}` : 'Buy one, get one free on any drink';
      }
      return subject
        ? `Buy ${buy}, get ${get} free on ${subject}`
        : `Buy ${buy}, get ${get} free on any drink`;
    }
    case 'fixed_perk':
      return cfg.perk_name ? `Free ${cfg.perk_name}` : 'A free perk';
    case 'happy_hour':
      return cfg.fixed_price ? `Happy hour — ${tempFormatCurrency(cfg.fixed_price)} fixed price` : 'Fixed price during happy hour';
    case 'random_award': {
      const pool = Array.isArray(cfg.drink_pool) && cfg.drink_pool.length
        ? cfg.drink_pool.slice(0, 2).join(' or ')
        : '';
      return pool ? `Free ${pool} on us` : 'Enjoy a surprise on us';
    }
    default:
      return promo?.name || 'Special offer';
  }
};

const PromoChip = () => (
  <span
    className="inline-block ml-1.5 rounded px-1.5 py-0.5 align-middle text-[0.6rem] font-bold uppercase"
    style={{ backgroundColor: 'rgba(255,0,0,0.18)', color: '#FFB084', border: '1px solid rgba(255,0,0,0.4)' }}
  >
    Promo
  </span>
);

export const dynamic = 'force-dynamic';

// Guard against missing Supabase client during build
if (typeof window !== 'undefined' && !supabase) {
  throw new Error('Supabase client not initialized. Check environment variables.');
}

interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  image_url?: string;
}

interface BarProduct {
  id: string;
  bar_id: string;
  product_id: string;
  sale_price: number;
  active: boolean;
  is_promo?: boolean;
  product?: Product;
}

interface Tab {
  id: string;
  status: string;
  bar_id: string;
  tab_number?: number;
  notes?: string;
  customer_id?: string;
  notifications_enabled?: boolean;
  sound_enabled?: boolean;
  vibration_enabled?: boolean;
  opened_at?: string;
  device_identifier?: string | null;
  bar?: {
    id: string;
    name: string;
    location?: string;
    logo_url?: string;
  };
}

interface OrderResponseData {
  created_at: string;
  confirmed_at: string;
  status: string;
  initiated_by: string;
}

interface MessageResponseData {
  created_at: string;
  staff_acknowledged_at: string;
  status: string;
  initiated_by: string;
}

export default function MenuPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { buzz } = useVibrate(); 
  const playAcceptanceSound = useSound();
  const { showToast } = useToast();
  
  // Authentication check
  useEffect(() => {
    if (!authLoading && !user) {
      console.log('🔐 Unauthenticated user - redirecting to login');
      router.push('/login');
      return;
    }
  }, [authLoading, user, router]);
  
  // State declarations
  const [tab, setTab] = useState<Tab | null>(null);
  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayName] = useState('Your Tab');
  const [barName, setBarName] = useState('Loading...');
  const [crewMember, setCrewMember] = useState<CrewMember | null>(null);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [showProfileView, setShowProfileView] = useState(false);
  const [showCrewModal, setShowCrewModal] = useState(false);
  const [showPayInstructions, setShowPayInstructions] = useState(false);

  const venueBarId = useMemo(
    () => tab?.bar?.id || (tab as any)?.bar_id || null,
    [tab],
  );


  // Local activity log (alerts, tips, ratings) — persisted to sessionStorage so
  // it survives scrolls/refreshes for the active tab.
  const [localLogs, setLocalLogs] = useState<{ id: string; time: string; kind: 'alert' | 'order' | 'tip' | 'rate' | 'like' }[]>([]);

  useEffect(() => {
    if (!tab?.id) return;
    try {
      const raw = sessionStorage.getItem(`tab-log-${tab.id}`);
      setLocalLogs(raw ? JSON.parse(raw) : []);
    } catch {}
  }, [tab?.id]);

  const pushLog = useCallback((kind: 'alert' | 'order' | 'tip' | 'rate' | 'like') => {
    if (!tab?.id) return;
    const entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, time: new Date().toISOString(), kind };
    const next = [...localLogs, entry].slice(-60);
    setLocalLogs(next);
    try {
      sessionStorage.setItem(`tab-log-${tab.id}`, JSON.stringify(next));
    } catch {}
  }, [tab?.id, localLogs]);

  // Shared "call / ask the waiter" action.
  const sendWaiterAlert = useCallback(async () => {
    try {
      if (tab?.id) {
        const response = await fetch(`/api/tabs/${tab.id}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: 'Customer needs assistance',
            customer_name: displayName,
          }),
        });
        if (!response.ok) throw new Error('Failed to send alert');
        pushLog('alert');
      }
      showToast({
        type: 'success',
        title: 'Alert Sent',
        message: 'A waiter has been notified and will assist you shortly.',
      });
    } catch {
      showToast({ type: 'error', title: 'Failed', message: 'Could not send alert.' });
    }
  }, [tab?.id, displayName, pushLog, showToast]);

  // Open pay instructions — always refresh the venue's current method first so
  // a change made in the staff app is shown immediately.
  const openPayInstructions = async () => {
    const barId = tab?.bar?.id || (tab as any)?.bar_id;
    if (barId) {
      try { await loadPaymentSettings(barId); } catch { /* keep current */ }
    }
    setShowPayInstructions(true);
  };

  // Send a tip to the crew member assigned to this tab (used in the payment receipt modal).
  const sendCrewTip = async (amount: number) => {
    if (!crewMember || !tab) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    const res = await fetch('/api/crew/tip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken || ''}` },
      body: JSON.stringify({
        crew_member_id: crewMember.id,
        tab_id: tab.id,
        amount,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to process tip');
    pushLog('tip');
    showToast({ type: 'success', title: 'Tip sent!', message: `You tipped KES ${amount} to ${crewMember.display_name}` });
  };

  // Tip / rate any crew member surfaced in the venue crew modal (manager, chef,
  // assigned waiter…). Reuses the same API routes as the tab-level flows.
  const sendTipTo = useCallback(async (crew: { id: string; display_name: string; kind?: 'crew' | 'key_staff' }, amount: number) => {
    if (!tab?.id) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    const recipient = crew.kind === 'key_staff'
      ? { key_staff_id: crew.id }
      : { crew_member_id: crew.id };
    const res = await fetch('/api/crew/tip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken || ''}` },
      body: JSON.stringify({ ...recipient, tab_id: tab.id, amount }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to process tip');
    pushLog('tip');
    showToast({ type: 'success', title: 'Tip sent!', message: `You tipped KES ${amount} to ${crew.display_name}` });
  }, [tab?.id, pushLog, showToast]);

  const rateCrewMember = useCallback(async (crew: { id: string; display_name: string }, rating: number, comment?: string) => {
    if (!tab?.id) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    const res = await fetch('/api/crew/rate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken || ''}` },
      body: JSON.stringify({ crew_member_id: crew.id, tab_id: tab.id, rating, comment }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to submit rating');
    pushLog('rate');
    showToast({ type: 'success', title: 'Rating submitted!', message: `Thank you for rating ${crew.display_name}` });
  }, [tab?.id, pushLog, showToast]);

  const [barProducts, setBarProducts] = useState<BarProduct[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [cart, setCart] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [approvingOrder, setApprovingOrder] = useState<string | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [scrollY, setScrollY] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [processedOrders, setProcessedOrders] = useState<Set<string>>(new Set());
  const [acceptanceModal, setAcceptanceModal] = useState<{
    show: boolean;
    orderTotal: string;
    message: string;
    items?: { name: string; quantity: number; total: number }[];
  }>({ show: false, orderTotal: '', message: '' });

  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectingOrderId, setRejectingOrderId] = useState<string | null>(null);
  const [selectedRejectionReason, setSelectedRejectionReason] = useState<string>('');

  const rejectionReasons = [
    { value: 'wrong_items', label: 'Wrong items ordered' },
    { value: 'already_ordered', label: 'Already ordered this' },
    { value: 'change_mind', label: 'Changed my mind' }
  ];

  const [activePaymentMethod, setActivePaymentMethod] = useState<'mpesa' | 'cards' | 'cash'>('mpesa');
  const [paymentSettings, setPaymentSettings] = useState({
    mpesa_enabled: false,
    card_enabled: false,
    cash_enabled: true,
    customer_payment_method: 'cash' as 'cash' | 'paybill' | 'till' | 'pochi' | 'send_money',
    mpesa_paybill: '',
    mpesa_account: '',
    mpesa_till: '',
    mpesa_pochi: '',
    mpesa_number: '',
  });
  const [loadingPaymentSettings, setLoadingPaymentSettings] = useState(true);
  const [currentBalance, setCurrentBalance] = useState<number | null>(null);
  const [venueControls, setVenueControls] = useState({
    showCustomerMenu: true,
    showCustomerPromos: true,
    showCustomerOrdering: true
  });
  const [showReceipt, setShowReceipt] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<any>(null);

  const handleBalanceChange = (newBalance: number, previousBalance: number) => {
    console.log('💰 Balance changed:', { newBalance, previousBalance });
    const change = previousBalance - newBalance;
    if (change > 0) {
      showToast({
        type: 'success',
        title: '💳 Payment Applied',
        message: `Balance reduced by ${tempFormatCurrency(change)}`,
        duration: 4000
      });
    }
  };

  const handleAutoClose = (tabId: string, finalBalance: number) => {
    console.log('🔒 Tab auto-closing:', { tabId, finalBalance });
    showToast({
      type: 'success',
      title: '🎉 Tab Closing!',
      message: 'Your tab has been paid in full and will close automatically',
      duration: 8000
    });
    if (notificationPrefs.soundEnabled) {
      playAcceptanceSound();
    }
    if (notificationPrefs.vibrationEnabled) {
      buzz([200, 100, 200, 100, 200]);
    }
  };

  const [showMessageModal, setShowMessageModal] = useState(false);
  const [messageInput, setMessageInput] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [messageSentModal, setMessageSentModal] = useState(false);
  const [telegramMessages, setTelegramMessages] = useState<any[]>([]);
  const [newMessageAlert, setNewMessageAlert] = useState<any>(null);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [showMessagePanel, setShowMessagePanel] = useState(false);
  
  const [menuType, setMenuType] = useState<'interactive' | 'static'>('interactive');
  const [staticMenuUrl, setStaticMenuUrl] = useState<string | null>(null);
  const [staticMenuType, setStaticMenuType] = useState<'pdf' | 'image' | 'slideshow' | null>(null);
  const [showStaticMenu, setShowStaticMenu] = useState(false);
  const [imageScale, setImageScale] = useState(1);
  const [menuCollapsed, setMenuCollapsed] = useState(false);

  // Product preview: first tap opens the item full-screen; a second tap (Add to
  // order) sends it to the cart. A one-time hint explains the interaction.
  const [productModal, setProductModal] = useState<{ bp: BarProduct; price: number; strikethrough: boolean } | null>(null);
  const [showMenuTapHint, setShowMenuTapHint] = useState(false);
  const [menuSearch, setMenuSearch] = useState('');
  const [showMenuSuggestions, setShowMenuSuggestions] = useState(false);

  const [barCategories, setBarCategories] = useState<{ id: string; name: string; kind: 'food' | 'drink'; sort_order: number }[]>([]);

  const [slideshowImages, setSlideshowImages] = useState<string[]>([]);
  const [slideshowSettings, setSlideshowSettings] = useState<Record<string, any> | null>(null);
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [isSlideshowPlaying, setIsSlideshowPlaying] = useState(false);

  const [averageResponseTime, setAverageResponseTime] = useState<string | null>(null);
  const [responseTimeLoading, setResponseTimeLoading] = useState(false);
  const [showConnectionStatus, setShowConnectionStatus] = useState(false);

  const [notificationPrefs, setNotificationPrefs] = useState({
    notificationsEnabled: true,
    soundEnabled: true,
    vibrationEnabled: true
  });

  const [isFavorited, setIsFavorited] = useState(false);
  const [venueRating, setVenueRating] = useState<{ average: number; count: number } | null>(null);
  const [showTableModal, setShowTableModal] = useState(false);
  const [selectedTable, setSelectedTable] = useState<number | null>(null);
  const [barTables, setBarTables] = useState<number[]>([]);
  const [tableSelectionRequired, setTableSelectionRequired] = useState(false);
  const [notColdPreferences, setNotColdPreferences] = useState<Record<string | number, boolean>>({});

  // ── Live promotions (known customer only) ─────────────────────────────
  const [eligiblePromos, setEligiblePromos] = useState<any[]>([]);
  const [promosLoading, setPromosLoading] = useState(false);
  // Customer's top favourite drink (from customer_favorites) — promo copy
  // references it as a variable, it is never hardcoded.
  const [favouriteDrink, setFavouriteDrink] = useState<string | null>(null);
  const [redeemingPromoId, setRedeemingPromoId] = useState<string | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  // Already-redeemed promos on this tab (for the Activity notice board).
  const [redemptions, setRedemptions] = useState<any[]>([]);
  // Promo modal open state + the applied promo discount on the cart.
  const [showPromoModal, setShowPromoModal] = useState(false);
  const [redeemedPromo, setRedeemedPromo] = useState<{ id: string; name: string; percentage: number } | null>(null);
  
  const drinkCategories = ['Beer & Cider', 'Wine & Champagne', 'Spirits', 'Liqueurs & Specialty', 'Non-Alcoholic'];

  // Venue-defined drink categories (bar_categories kind='drink') extend the
  // static list so staff-created drink categories classify correctly.
  const drinkCategorySet = useMemo(
    () => new Set([
      ...drinkCategories,
      ...barCategories.filter((c) => c.kind === 'drink').map((c) => c.name),
    ]),
    [barCategories, drinkCategories]
  );
  const loadAttempted = useRef(false);

  // Refs for scrolling
  const promoRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const ordersRef = useRef<HTMLDivElement>(null);
  const scrollToOrders = useCallback(() => {
    ordersRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);
  const announcedStaffOrderIdsRef = useRef<Set<string>>(new Set());
  const paymentRef = useRef<HTMLDivElement>(null);
  const scrollToPayment = useCallback(() => {
    paymentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);
  const cartRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);

  // Helper functions - memoized for performance
  const getDisplayImage = useCallback((product: any) => {
    if (!product || typeof product !== 'object') return null;
    if (product.image_url) {
      const imageUrl = product.image_url.trim();
      console.log('📸 Customer using product image:', imageUrl);
      return imageUrl;
    }
    console.log('❌ Customer no product image found for:', product.category);
    return null;
  }, []);

  const getCategoryIcon = useCallback((categoryName: string) => {
    const category = categoryName.toLowerCase();
    const iconMap: Record<string, any> = {
      'beer & cider': Beer,
      'beer': Beer,
      'cider': Beer,
      'wine & champagne': Wine,
      'wine': Wine,
      'champagne': Wine,
      'spirits': Glasses,
      'whiskey': Glasses,
      'gin': Glasses,
      'vodka': Glasses,
      'rum': Glasses,
      'tequila': Glasses,
      'liqueurs & specialty': Martini,
      'liqueur': Martini,
      'brandy': Martini,
      'cocktail': Martini,
      'non-alcoholic': Droplets,
      'soft drink': Droplets,
      'juice': Droplets,
      'water': Droplets,
      'energy': Droplets,
      'coffee': Droplets,
      'tea': Droplets,
      'pizza': Pizza,
      'bbq': Flame,
      'choma': Flame,
      'grill': Flame,
      'starters': Leaf,
      'appetizers': Leaf,
      'salad': Leaf,
      'main courses': Utensils,
      'main': Utensils,
      'meal': Utensils,
      'dish': Utensils,
      'side dishes': Wheat,
      'side': Wheat,
      'accompaniment': Wheat,
      'bakery': Egg,
      'breakfast': Egg,
      'bread': Egg,
      'egg': Egg,
      'desserts': Cake,
      'snacks': Cake,
      'cake': Cake,
      'ice cream': Cake,
      'popcorn': Cake,
      'convenience': Package,
      'other': Package,
      'traditional': Package,
      'smoking': Package,
      'tobacco': Package,
      'vape': Package,
    };
    
    const matchedKey = Object.keys(iconMap).find(key => category.includes(key));
    return matchedKey ? iconMap[matchedKey] : LayoutGrid;
  }, []);

  const isDrinkItem = useCallback((item: any): boolean => {
    return item.category ? drinkCategorySet.has(item.category) : false;
  }, [drinkCategorySet]);

  const isDrinkProduct = useCallback((product: any): boolean => {
    if (!product?.category) return false;
    return drinkCategorySet.has(product.category);
  }, [drinkCategorySet]);

  const isFoodProduct = useCallback((product: any): boolean => {
    if (!product?.category) return false;
    return !drinkCategorySet.has(product.category);
  }, [drinkCategorySet]);

  const isCocktailProduct = useCallback((product: any): boolean => {
    if (!product?.category) return false;
    const cat = product.category.toLowerCase();
    return cat.includes('cocktail') || cat.includes('mixology');
  }, []);

  const toggleNotCold = useCallback((itemId: string | number) => {
    setNotColdPreferences(prev => ({
      ...prev,
      [itemId]: !prev[itemId]
    }));
  }, []);

  // Timer for real-time updates
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // Handle scroll for parallax effect
  useEffect(() => {
    const handleScroll = () => {
      setScrollY(window.scrollY);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Load cart from sessionStorage
  useEffect(() => {
    const cartData = sessionStorage.getItem('cart');
    if (cartData) {
      try {
        const parsedCart = JSON.parse(cartData);
        setCart(parsedCart);
        console.log('🛒 Cart loaded from sessionStorage:', parsedCart);
      } catch (error) {
        console.error('Error parsing cart data:', error);
        setCart([]);
      }
    }
  }, []);

  // Load user's token balance - DISABLED (kept for future use)
  useEffect(() => {
    console.log('🪙 Token balance loading disabled');
    setCurrentBalance(null);
  }, [tab?.id]);

  // Calculate average response time
  const calculateAverageResponseTime = useCallback(async (barId: string) => {
    console.log('🔍 [CUSTOMER] Starting response time calculation for bar:', barId);
    setResponseTimeLoading(true);
    
    try {
      const result = await calculateResponseTime(barId, {
        timeframe: '24h',
        includeMessages: true,
        includeOrders: true
      });
      
      if (result.error || !result.sampleCount) {
        console.error('❌ [CUSTOMER] Error/no data calculating response time:', result.error ?? 'no samples');
        setAverageResponseTime(null);
        return;
      }

      setAverageResponseTime(formatResponseTime(result.averageMinutes));
      
      console.log('✅ [CUSTOMER] Average response time calculated:', {
        average: result.formattedString,
        totalSamples: result.sampleCount,
        breakdown: result.breakdown
      });
      
    } catch (error) {
      console.error('[CUSTOMER] Error calculating average response time:', error);
      setAverageResponseTime(null);
    } finally {
      setResponseTimeLoading(false);
    }
  }, []);


  // Check favorite status
  const checkFavorite = useCallback(async () => {
    if (!tab?.customer_id || !tab?.bar_id) return;
    try {
      const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
      const res = await fetch(`${baseUrl}/api/customer/saved-bars?customerId=${tab.customer_id}`);
      if (res.ok) {
        const { savedBars } = await res.json();
        setIsFavorited(savedBars?.some((s: any) => s.bar.id === tab.bar_id) ?? false);
      }
    } catch { /* ignore */ }
  }, [tab?.customer_id, tab?.bar_id]);

  // Toggle favorite with unsave warning
  const [unsaveConfirm, setUnsaveConfirm] = useState(false);
  const toggleFavorite = useCallback(async () => {
    if (!tab?.customer_id || !tab?.bar_id) return;
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
    try {
      if (isFavorited) {
        if (!unsaveConfirm) {
          setUnsaveConfirm(true);
          showToast({ type: 'warning', title: 'Unsave?', message: `Tap again to remove ${barName} from saved places`, duration: 3000 });
          setTimeout(() => setUnsaveConfirm(false), 3000);
          return;
        }
        await fetch(`${baseUrl}/api/customer/saved-bars?customerId=${tab.customer_id}&barId=${tab.bar_id}`, { method: 'DELETE' });
        setIsFavorited(false);
        setUnsaveConfirm(false);
        showToast({ type: 'info', title: 'Removed from Saved', message: `${barName} removed from your saved places` });
      } else {
        await fetch(`${baseUrl}/api/customer/saved-bars`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ customerId: tab.customer_id, barId: tab.bar_id }),
        });
        setIsFavorited(true);
        showToast({ type: 'success', title: 'Saved!', message: `${barName} added to your saved places` });
      }
    } catch { /* ignore */ }
  }, [tab?.customer_id, tab?.bar_id, isFavorited, barName, showToast, unsaveConfirm]);

  // Load data when tab changes
  useEffect(() => {
    if (!tab?.bar_id) return;
    calculateAverageResponseTime(tab.bar_id);
    checkFavorite();
  }, [tab?.bar_id, tab?.customer_id, calculateAverageResponseTime, checkFavorite]);

  // Load notification preferences
  const loadNotificationPrefs = useCallback(async () => {
    if (!tab) return;

    try {
      const tabData = tab as {
        sound_enabled?: boolean;
        vibration_enabled?: boolean;
        notes?: string;
      };

      const soundEnabled = tabData.sound_enabled ?? true;
      const vibrationEnabled = tabData.vibration_enabled ?? true;

      let notificationsEnabled = true;
      if (tabData.notes) {
        try {
          const notes = JSON.parse(tabData.notes);
          if (typeof notes.notifications_enabled !== 'undefined') {
            notificationsEnabled = notes.notifications_enabled;
          } else {
            notificationsEnabled = soundEnabled || vibrationEnabled;
          }
        } catch (e) {
          notificationsEnabled = soundEnabled || vibrationEnabled;
        }
      } else {
        notificationsEnabled = soundEnabled || vibrationEnabled;
      }

      setNotificationPrefs({
        notificationsEnabled,
        soundEnabled,
        vibrationEnabled
      });
      
      console.log('🔔 Loaded notification preferences:', {
        notificationsEnabled,
        soundEnabled,
        vibrationEnabled,
        fromNotes: !!tabData.notes
      });
    } catch (error) {
      console.error('Error loading notification preferences:', error);
      setNotificationPrefs({
        notificationsEnabled: true,
        soundEnabled: true,
        vibrationEnabled: true
      });
    }
  }, [tab]);

  useEffect(() => {
    if (tab?.id) {
      loadNotificationPrefs();
    }
  }, [tab?.id, loadNotificationPrefs]);

  // ── Live promotions ────────────────────────────────────────────────────────
  const fetchEligiblePromos = useCallback(async () => {
    if (!tab?.customer_id || !tab?.bar_id || !tab?.id || !venueControls.showCustomerPromos) {
      setEligiblePromos([]);
      setFavouriteDrink(null);
      return;
    }
    try {
      setPromosLoading(true);
      const res = await fetch(
        `/api/promotions/eligible?customerId=${tab.customer_id}&barId=${tab.bar_id}&tabId=${tab.id}`
      );
      if (!res.ok) throw new Error('Failed to load promotions');
      const body = await res.json();
      setEligiblePromos(body.promotions ?? []);
      setFavouriteDrink(body.favouriteDrink ?? null);
      setPromoError(null);
    } catch (err) {
      // Non-fatal — keep whatever we had; promotions are best-effort.
      console.error('Failed to fetch eligible promotions:', err);
    } finally {
      setPromosLoading(false);
    }
  }, [tab?.customer_id, tab?.bar_id, tab?.id, venueControls.showCustomerPromos]);

  // Poll eligible promotions every 30s (and on tab/venue change).
  useEffect(() => {
    fetchEligiblePromos();
    const timer = setInterval(fetchEligiblePromos, 30 * 1000);
    return () => clearInterval(timer);
  }, [fetchEligiblePromos]);

  // Fetch the promos already redeemed on this tab (activity notice board).
  const fetchRedemptions = useCallback(async () => {
    if (!tab?.id) {
      setRedemptions([]);
      return;
    }
    try {
      const res = await fetch(`/api/promotions/redemptions?tabId=${encodeURIComponent(tab.id)}`);
      if (!res.ok) return;
      const body = await res.json();
      setRedemptions(body.redemptions ?? []);
    } catch (err) {
      console.error('Failed to fetch redemptions:', err);
    }
  }, [tab?.id]);

  useEffect(() => {
    fetchRedemptions();
  }, [fetchRedemptions]);

  const handleRedeemPromo = useCallback(async (promotion: any) => {
    if (!tab?.customer_id || !tab?.bar_id || !tab?.id) return;
    setRedeemingPromoId(promotion.id);
    setPromoError(null);
    try {
      const res = await fetch('/api/promotions/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: tab.customer_id,
          barId: tab.bar_id,
          tabId: tab.id,
          promotionId: promotion.id,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? 'Failed to redeem promotion');
      }
      // Apply the promo discount to the cart (effects the offer at checkout).
      const pct = Number(promotion?.type_config?.percentage) || 0;
      if (pct > 0) {
        setRedeemedPromo({ id: promotion.id, name: promotion.name, percentage: pct });
      }
      // Refresh: the redeemed promo leaves the eligible list, and appears in
      // the activity notice board.
      await Promise.all([fetchEligiblePromos(), fetchRedemptions()]);
      setShowPromoModal(false);
      showToast({ type: 'success', title: 'Redeemed!', message: `${promotion.name} is now yours — enjoy!` });
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : 'Failed to redeem promotion');
      showToast({ type: 'error', title: 'Could not redeem', message: err instanceof Error ? err.message : 'Try again' });
    } finally {
      setRedeemingPromoId(null);
    }
  }, [tab?.customer_id, tab?.bar_id, tab?.id, fetchEligiblePromos, fetchRedemptions, showToast]);

  // Real-time subscription handlers
  const handleOrderUpdate = useCallback((payload: any) => {
    console.log('📦 [REALTIME] Order UPDATE received:', {
      eventType: payload.eventType,
      orderId: payload.new?.id,
      oldStatus: payload.old?.status,
      newStatus: payload.new?.status,
      initiatedBy: payload.new?.initiated_by,
      timestamp: new Date().toISOString()
    });

    try {
      if (!payload.new || !payload.new.id) {
        console.error('❌ [REALTIME] Invalid order update payload:', payload);
        return;
      }

      const updatedOrder = payload.new as TabOrder;

      setOrders(prevOrders => {
        console.log('🔄 [REALTIME] Updating orders state:', {
          previousCount: prevOrders.length,
          updatedOrderId: updatedOrder.id
        });

        const newOrders = updateOrderInList(prevOrders, updatedOrder);

        console.log('✅ [REALTIME] Orders state updated:', {
          newCount: newOrders.length,
          updatedOrder: {
            id: updatedOrder.id,
            status: updatedOrder.status,
            initiatedBy: updatedOrder.initiated_by
          }
        });

        return newOrders;
      });

      const isCustomerApproval = (
        payload.new?.status === 'confirmed' && 
        payload.old?.status === 'pending' && 
        payload.new?.initiated_by === 'staff'
      );

      if (isCustomerApproval && !processedOrders.has(payload.new.id)) {
        console.log('✅ [REALTIME] Customer approved staff order:', payload.new.id);
        setProcessedOrders(prev => new Set([...prev, payload.new.id]));
        
        showToast({
          type: 'success',
          title: 'Order Approved!',
          message: 'Staff order has been approved and will be prepared'
        });
        
        setShowRejectModal(false);
      }

      const isCustomerRejection = (
        payload.new?.status === 'cancelled' && 
        payload.old?.status === 'pending' && 
        payload.new?.initiated_by === 'staff' &&
        payload.new?.cancelled_by === 'customer'
      );

      if (isCustomerRejection && !processedOrders.has(payload.new.id)) {
        console.log('❌ [REALTIME] Customer rejected staff order:', payload.new.id);
        setProcessedOrders(prev => new Set([...prev, payload.new.id]));
        
        showToast({
          type: 'info',
          title: 'Order Rejected',
          message: 'Staff order has been rejected'
        });
        
        setShowRejectModal(false);
      }

      const isStaffAcceptance = (
        payload.new?.status === 'confirmed' && 
        payload.old?.status === 'pending' && 
        payload.new?.initiated_by === 'customer'
      );

      if (isStaffAcceptance && !processedOrders.has(payload.new.id)) {
        console.log('🎉 [REALTIME] Staff accepted customer order:', payload.new.id);
        setProcessedOrders(prev => new Set([...prev, payload.new.id]));
        
        buzz([200, 100, 200]);
        playAcceptanceSound();
        
        setAcceptanceModal({
          show: true,
          orderTotal: payload.new.total,
          message: 'Your order has been accepted and is being prepared',
          items: (() => {
            try {
              const items = typeof payload.new?.items === 'string' ? JSON.parse(payload.new.items) : payload.new?.items;
              return Array.isArray(items)
                ? items.map((it: any) => ({ name: it.name || 'Item', quantity: it.quantity || 1, total: parseFloat(it.total ?? it.price ?? 0) || 0 }))
                : [];
            } catch {
              return [];
            }
          })(),
        });
      }

    } catch (error) {
      console.error('❌ [REALTIME] Error handling order update:', error);
      if (tab?.id) {
        const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
        fetch(`${baseUrl}/api/tabs/${tab.id}/orders`)
          .then(res => res.ok ? res.json() : Promise.reject(res.status))
          .then(({ orders }) => {
            setOrders(orders || []);
            console.log('✅ [REALTIME] Orders refetched successfully via API route');
          })
          .catch(err => console.error('❌ [REALTIME] Fallback refetch failed:', err));
      }
    }
  }, [tab?.id, processedOrders, buzz, playAcceptanceSound, showToast]);

  const handleOrderInsert = useCallback((payload: any) => {
    console.log('➕ [REALTIME] Order INSERT received:', {
      eventType: payload.eventType,
      orderId: payload.new?.id,
      status: payload.new?.status,
      initiatedBy: payload.new?.initiated_by,
      timestamp: new Date().toISOString()
    });

    try {
      if (!payload.new || !payload.new.id) {
        console.error('❌ [REALTIME] Invalid order insert payload:', payload);
        return;
      }

      const newOrder = payload.new as TabOrder;

      setOrders(prevOrders => {
        console.log('🔄 [REALTIME] Adding order to state:', {
          previousCount: prevOrders.length,
          newOrderId: newOrder.id
        });

        const updatedOrders = addOrderToList(prevOrders, newOrder);

        console.log('✅ [REALTIME] Order added to state:', {
          newCount: updatedOrders.length,
          newOrder: {
            id: newOrder.id,
            status: newOrder.status,
            initiatedBy: newOrder.initiated_by
          }
        });

        return updatedOrders;
      });

      if (newOrder.initiated_by === 'staff' && newOrder.status === 'pending') {
        announcedStaffOrderIdsRef.current.add(newOrder.id);
        console.log('📢 [REALTIME] New staff order requires approval:', newOrder.id);
        
        showToast({
          type: 'info',
          title: 'New Order from Staff',
          message: 'Please review and approve the order',
          duration: 8000
        });

        buzz([200, 100, 200]);
        playAcceptanceSound();
      }

    } catch (error) {
      console.error('❌ [REALTIME] Error handling order insert:', error);
      if (tab?.id) {
        const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
        fetch(`${baseUrl}/api/tabs/${tab.id}/orders`)
          .then(res => res.ok ? res.json() : Promise.reject(res.status))
          .then(({ orders }) => {
            setOrders(orders || []);
            console.log('✅ [REALTIME] Orders refetched successfully via API route');
          })
          .catch(err => console.error('❌ [REALTIME] Fallback refetch failed:', err));
      }
    }
  }, [tab?.id, buzz, playAcceptanceSound, showToast]);

  const handleOrderDelete = useCallback((payload: any) => {
    console.log('🗑️ [REALTIME] Order DELETE received:', {
      eventType: payload.eventType,
      orderId: payload.old?.id,
      timestamp: new Date().toISOString()
    });

    try {
      if (!payload.old || !payload.old.id) {
        console.error('❌ [REALTIME] Invalid order delete payload:', payload);
        return;
      }

      const deletedOrderId = payload.old.id;

      setOrders(prevOrders => {
        console.log('🔄 [REALTIME] Removing order from state:', {
          previousCount: prevOrders.length,
          deletedOrderId
        });

        const updatedOrders = removeOrderFromList(prevOrders, deletedOrderId);

        console.log('✅ [REALTIME] Order removed from state:', {
          newCount: updatedOrders.length
        });

        return updatedOrders;
      });

    } catch (error) {
      console.error('❌ [REALTIME] Error handling order delete:', error);
      if (tab?.id) {
        const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
        fetch(`${baseUrl}/api/tabs/${tab.id}/orders`)
          .then(res => res.ok ? res.json() : Promise.reject(res.status))
          .then(({ orders }) => {
            setOrders(orders || []);
            console.log('✅ [REALTIME] Orders refetched successfully via API route');
          })
          .catch(err => console.error('❌ [REALTIME] Fallback refetch failed:', err));
      }
    }
  }, [tab?.id]);

  // Poll orders while the menu is visible. Customer-side realtime on tab_orders
  // relied on anon SELECT, which was revoked for security; API polling is what
  // delivers staff-initiated orders (Send to Tab) to the customer promptly.
  useEffect(() => {
    if (!tab?.id) return;
    let alive = true;
    const refreshOrders = async () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
      try {
        const res = await fetch(`/api/tabs/${tab.id}/orders`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (alive && Array.isArray(data?.orders)) setOrders(data.orders);
      } catch {
        /* transient network error - next tick will retry */
      }
    };
    const timer = setInterval(refreshOrders, 8000);
    const onWake = () => {
      if (document.visibilityState === 'visible') refreshOrders();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [tab?.id]);

  // Announce pending staff orders (e.g. Send to Tab) once: on initial load and
  // when polling discovers a new one while the customer already has the menu open.
  useEffect(() => {
    const fresh = orders.filter(
      (o: any) =>
        o?.status === 'pending' &&
        o?.initiated_by === 'staff' &&
        !announcedStaffOrderIdsRef.current.has(o.id)
    );
    if (fresh.length === 0) return;
    fresh.forEach((o: any) => announcedStaffOrderIdsRef.current.add(o.id));
    const order = fresh[0];
    let items: any = order.items;
    if (typeof items === 'string') {
      try { items = JSON.parse(items); } catch { items = []; }
    }
    const summary = Array.isArray(items)
      ? items.slice(0, 3).map((it: any) => `${it.quantity || 1}x ${it.name || 'Item'}`).join(', ')
      : '';
    showToast({
      type: 'info',
      title: 'Order awaiting your approval',
      message: summary
        ? `Staff added: ${summary}. Review and approve.`
        : 'Staff added an order to your tab. Please review and approve.',
      duration: 8000,
    });
    if (notificationPrefs.soundEnabled) playAcceptanceSound();
    if (notificationPrefs.vibrationEnabled) buzz([200, 100, 200]);
  }, [orders, showToast, playAcceptanceSound, buzz, notificationPrefs.soundEnabled, notificationPrefs.vibrationEnabled]);

  // Venue average rating — shown next to the venue name / like icon.
  useEffect(() => {
    const barId = tab?.bar?.id || (tab as any)?.bar_id;
    if (!barId) {
      setVenueRating(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/venue/reviews/${encodeURIComponent(barId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d?.summary) return;
        setVenueRating({
          average: Number(d.summary.average) || 0,
          count: Number(d.summary.count) || 0,
        });
      })
      .catch(() => { /* rating badge is best-effort */ });
    return () => { cancelled = true; };
  }, [tab?.bar?.id, (tab as any)?.bar_id]);

  // Set up real-time subscriptions
  const realtimeConfigs = useMemo(() => {
    if (!tab?.id) return [];
    
    return [
      {
        channelName: `tab-orders-${tab.id}`,
        table: 'tab_orders',
        filter: `tab_id=eq.${tab.id}`,
        event: '*' as const,
        handler: async (payload: any) => {
          if (payload.eventType === 'UPDATE') {
            handleOrderUpdate(payload);
          } else if (payload.eventType === 'INSERT') {
            handleOrderInsert(payload);
          } else if (payload.eventType === 'DELETE') {
            handleOrderDelete(payload);
          }
        }
      },
      {
        channelName: `tab-status-${tab.id}`,
        table: 'tabs',
        filter: `id=eq.${tab.id}`,
        event: '*' as const,
        handler: async (payload: any) => {
          console.log('📋 Real-time tab update:', payload);
          if (payload.eventType === 'UPDATE') {
            const updatedTab = payload.new as Tab;
            
            if (updatedTab.status === 'closed') {
              console.log('🛑 Tab was closed, redirecting to home');
              sessionStorage.removeItem('currentTab');
              sessionStorage.removeItem('cart');
              router.replace('/');
              return;
            }
            
            if (!supabase) return;
            
            // Server-side fetch: the anon key no longer has SELECT on tabs.
            let fullTab: any = null;
            try {
              const res = await fetch(`/api/tabs/${tab.id}`, { cache: 'no-store' });
              if (res.ok) fullTab = (await res.json()).tab;
            } catch {}

            if (fullTab) {
              setTab(fullTab as Tab);
              setBarName((fullTab as any).bar?.name || 'Bar');
              
              let name = 'Your Tab';
              if ((fullTab as any).notes) {
                try {
                  const notes = JSON.parse((fullTab as any).notes);
                  if (notes.has_nickname && notes.display_name) {
                    name = notes.display_name;
                  } else {
                    name = notes.display_name || `Tab ${(fullTab as any).tab_number || ''}`;
                  }
                } catch (e) {
                  name = (fullTab as any).tab_number ? `Tab ${(fullTab as any).tab_number}` : 'Your Tab';
                }
              } else if ((fullTab as any).tab_number) {
                name = `Tab ${(fullTab as any).tab_number}`;
              }
              setDisplayName(name);
            }
          }
        }
      },
      {
        channelName: `tab-payments-${tab.id}`,
        table: 'tab_payments',
        filter: `tab_id=eq.${tab.id}`,
        event: '*' as const,
        handler: async (payload: any) => {
          if (payload.eventType === 'SUBSCRIPTION_READY') {
            console.log('💳 Payment subscription established:', { 
              tabId: tab.id, 
              channelName: `tab-payments-${tab.id}`,
              timestamp: new Date().toISOString()
            });
          }
          
          console.log('💳 Real-time payment update:', payload);
          
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const payment = payload.new;
            const previousPayment = payload.old;
            
            console.log('💳 Customer payment subscription update:', {
              eventType: payload.eventType,
              paymentId: payment?.id,
              status: payment?.status,
              previousStatus: previousPayment?.status,
              amount: payment?.amount,
              method: payment?.method
            });
            
            if ((payment?.status === 'success' || payment?.status === 'completed') && 
                (!previousPayment || (previousPayment.status !== 'success' && previousPayment.status !== 'completed'))) {
              
              console.log('✅ Payment successful - processing customer confirmation:', payment);
              
              const paymentAmount = parseFloat(payment.amount);
              const paymentMethod = payment.method || 'unknown';
              let mpesaReceipt = null;
              let transactionDate = null;
              
              if (paymentMethod === 'mpesa' && payment.metadata) {
                try {
                  const metadata = payment.metadata;
                  if (metadata.Body?.stkCallback?.CallbackMetadata?.Item) {
                    const items = metadata.Body.stkCallback.CallbackMetadata.Item;
                    const receiptItem = items.find((item: any) => item.Name === 'MpesaReceiptNumber');
                    const dateItem = items.find((item: any) => item.Name === 'TransactionDate');
                    
                    if (receiptItem) mpesaReceipt = receiptItem.Value.toString();
                    if (dateItem) {
                      const dateStr = dateItem.Value.toString();
                      const year = parseInt(dateStr.substring(0, 4));
                      const month = parseInt(dateStr.substring(4, 6)) - 1;
                      const day = parseInt(dateStr.substring(6, 8));
                      const hour = parseInt(dateStr.substring(8, 10));
                      const minute = parseInt(dateStr.substring(10, 12));
                      const second = parseInt(dateStr.substring(12, 14));
                      transactionDate = new Date(year, month, day, hour, minute, second);
                    }
                  }
                } catch (error) {
                  console.error('Error parsing M-Pesa metadata:', error);
                }
              }
              
              console.log('Payment processed, balance will update via real-time subscriptions:', {
                paymentId: payment.id,
                tabId: tab.id,
                amount: paymentAmount,
                method: paymentMethod
              });
              
              const confirmationMessage = [
                `${tempFormatCurrency(paymentAmount)} payment successful`,
                mpesaReceipt ? `Receipt: ${mpesaReceipt}` : null
              ].filter(Boolean).join(' • ');
              
              showToast({
                type: 'success',
                title: '✅ Payment Confirmed!',
                message: confirmationMessage,
                duration: 8000
              });
              
              if (notificationPrefs.soundEnabled) {
                playAcceptanceSound();
              }
              if (notificationPrefs.vibrationEnabled) {
                buzz([200, 100, 200]);
              }
              
              setReceiptPayment({
                id: payment.id,
                amount: paymentAmount,
                method: paymentMethod,
                status: payment.status,
                reference: payment.reference,
                mpesa_receipt_number: mpesaReceipt,
                timestamp: payment.created_at || new Date().toISOString(),
              });
              setTimeout(() => setShowReceipt(true), 1500);
            }
            
            else if (payment?.status === 'failed' && 
                     (!previousPayment || previousPayment.status !== 'failed')) {
              
              console.log('❌ Payment failed - showing customer error:', payment);
              
              const paymentAmount = parseFloat(payment.amount);
              let failureReason = 'Payment was declined';
              
              if (payment.metadata) {
                try {
                  if (payment.metadata.Body?.stkCallback?.ResultDesc) {
                    failureReason = payment.metadata.Body.stkCallback.ResultDesc;
                  } else if (payment.metadata.failure_reason) {
                    failureReason = payment.metadata.failure_reason;
                  }
                } catch (error) {
                  console.error('Error parsing failure metadata:', error);
                }
              }
              
              showToast({
                type: 'error',
                title: '❌ Payment Failed',
                message: `${tempFormatCurrency(paymentAmount)} payment failed: ${failureReason}. Please try again or use a different payment method.`,
                duration: 10000
              });
              
              if (notificationPrefs.vibrationEnabled) {
                buzz([100, 50, 100, 50, 100]);
              }
            }
            
            else if (payment?.status === 'pending' && 
                     (!previousPayment || previousPayment.status !== 'pending')) {
              
              console.log('⏳ Payment processing - showing customer status:', payment);
              
              const paymentAmount = parseFloat(payment.amount);
              
              showToast({
                type: 'info',
                title: '⏳ Payment Processing',
                message: `${tempFormatCurrency(paymentAmount)} payment is being processed. Please wait for confirmation.`,
                duration: 5000
              });
            }
            
            else if ((payment?.status === 'cancelled' || payment?.status === 'timeout') && 
                     previousPayment && previousPayment.status !== payment.status) {
              
              console.log('⏰ Payment cancelled/timeout - showing customer notification:', payment);
              
              const paymentAmount = parseFloat(payment.amount);
              const statusText = payment.status === 'timeout' ? 'timed out' : 'was cancelled';
              
              showToast({
                type: 'error',
                title: '❌ Payment Not Completed',
                message: `${tempFormatCurrency(paymentAmount)} payment ${statusText}. Please try again.`,
                duration: 8000
              });
            }
          }
          
          const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
          const paymentsRes = await fetch(`${baseUrl}/api/tabs/${tab.id}/payments`);
          if (paymentsRes.ok) {
            const { payments: paymentsData } = await paymentsRes.json();
            setPayments(paymentsData || []);
          }
        }
      },
      {
        channelName: `tab-messages-${tab.id}`,
        table: 'tab_telegram_messages',
        filter: `tab_id=eq.${tab.id}`,
        event: '*' as const,
        handler: async (payload: any) => {
          console.log('📩 Telegram message real-time update:', {
            event: payload.eventType,
            new: payload.new,
            old: payload.old
          });

          const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
          try {
            const res = await fetch(`${baseUrl}/api/tabs/${tab.id}/messages`);
            if (!res.ok) return;
            const { messages } = await res.json();
            if (messages) {
              const messagesWithBarName = messages.map((msg: any) => ({
                ...msg,
                bar_name: msg.tab?.bars?.name || null
              }));
              setTelegramMessages(messagesWithBarName);

              const unreadCount = messages.filter((msg: any) => {
                if (msg.initiated_by !== 'staff') return false;
                const lastRead = sessionStorage.getItem('messages_last_read');
                if (!lastRead) return true;
                return new Date(msg.created_at) > new Date(lastRead);
              }).length;
              setUnreadMessagesCount(unreadCount);
            }
          } catch (err) {
            console.error('❌ Error refreshing messages after realtime event:', err);
          }

          if (payload.new?.initiated_by === 'staff' && 
              payload.eventType === 'INSERT') {
            playCustomerNotification(notificationPrefs.soundEnabled, notificationPrefs.vibrationEnabled);
            setNewMessageAlert({
              type: 'acknowledged',
              message: 'Staff responded to your message',
              timestamp: new Date().toISOString(),
              messageContent: payload.new.message
            });
            setTimeout(() => setNewMessageAlert(null), 5000);
          }

          if (payload.new?.status === 'acknowledged' && 
              payload.old?.status === 'pending' &&
              payload.new?.staff_acknowledged_at) {
            buzz([200, 100, 200]);
            playAcceptanceSound();
            setNewMessageAlert({
              type: 'acknowledged',
              message: 'Staff has acknowledged your message',
              timestamp: new Date().toISOString()
            });
            setTimeout(() => setNewMessageAlert(null), 5000);
          }
        }
      }
    ];
  }, [tab, handleOrderUpdate, handleOrderInsert, handleOrderDelete, router, showToast, playAcceptanceSound, buzz, notificationPrefs.soundEnabled, notificationPrefs.vibrationEnabled]);

  const { connectionStatus, retryCount, reconnect, isConnected } = useRealtimeSubscription(
    supabase ? realtimeConfigs : [],
    [tab?.id],
    {
      maxRetries: 10,
      retryDelay: [1000, 2000, 5000, 10000, 30000, 60000],
      debounceMs: 300,
      onConnectionChange: (status) => {
        console.log('📡 Connection status changed:', status);
        setShowConnectionStatus(status !== 'connected');
      }
    }
  );

  // Live bar-settings updates (payment method etc.) → reflect immediately
  useEffect(() => {
    const barId = tab?.bar?.id || (tab as any)?.bar_id;
    if (!barId || !supabase) return;
    const channel = supabase
      .channel(`bar-settings-${barId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'bars', filter: `id=eq.${barId}` }, (payload: any) => {
        const d = payload?.new || {};
        const method: any = ['cash', 'paybill', 'till', 'pochi', 'send_money'].includes(d.customer_payment_method)
          ? d.customer_payment_method
          : paymentSettings.customer_payment_method;
        setPaymentSettings({
          mpesa_enabled: typeof d.mpesa_enabled === 'boolean' ? d.mpesa_enabled : paymentSettings.mpesa_enabled,
          card_enabled: typeof d.payment_card_enabled === 'boolean' ? d.payment_card_enabled : paymentSettings.card_enabled,
          cash_enabled: method === 'cash',
          customer_payment_method: method,
          mpesa_paybill: typeof d.mpesa_paybill === 'string' ? d.mpesa_paybill : paymentSettings.mpesa_paybill,
          mpesa_account: typeof d.mpesa_account === 'string' ? d.mpesa_account : paymentSettings.mpesa_account,
          mpesa_till: typeof d.mpesa_till === 'string' ? d.mpesa_till : paymentSettings.mpesa_till,
          mpesa_pochi: typeof d.mpesa_pochi === 'string' ? d.mpesa_pochi : paymentSettings.mpesa_pochi,
          mpesa_number: typeof d.mpesa_number === 'string' ? d.mpesa_number : paymentSettings.mpesa_number,
        });
        setVenueControls({
          showCustomerMenu: typeof d.show_customer_menu === 'boolean' ? d.show_customer_menu : venueControls.showCustomerMenu,
          showCustomerPromos: typeof d.show_customer_promos === 'boolean' ? d.show_customer_promos : venueControls.showCustomerPromos,
          showCustomerOrdering: typeof d.show_customer_ordering === 'boolean' ? d.show_customer_ordering : venueControls.showCustomerOrdering,
        });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab?.bar?.id, (tab as any)?.bar_id]);

  // Image zoom handlers
  const handleImageZoomIn = useCallback(() => {
    setImageScale(prev => Math.min(prev + 0.25, 3));
  }, []);

  const handleImageZoomOut = useCallback(() => {
    setImageScale(prev => Math.max(prev - 0.25, 0.5));
  }, []);

  const handleImageFitWidth = useCallback(() => {
    setImageScale(1);
  }, []);

  const toggleCart = useCallback(() => {
    scrollToPayment();
  }, [scrollToPayment]);

  const toggleStaticMenu = useCallback(() => {
    setShowStaticMenu(prev => !prev);
  }, []);

  const getPendingOrderTime = useCallback(() => {
    const pendingCustomerOrders = orders.filter(o => o.status === 'pending' && o.initiated_by === 'customer');
    if (pendingCustomerOrders.length === 0) {
      sessionStorage.removeItem('oldestPendingCustomerOrderTime');
      return null;
    }
    const oldestPendingOrder = pendingCustomerOrders.reduce((oldest, current) => {
      return new Date(current.created_at) < new Date(oldest.created_at) ? current : oldest;
    }, pendingCustomerOrders[0]);
    const storedSubmissionTimeStr = sessionStorage.getItem('oldestPendingCustomerOrderTime');
    let orderTime;
    if (storedSubmissionTimeStr) {
      orderTime = new Date(storedSubmissionTimeStr).getTime();
    } else {
      orderTime = new Date(oldestPendingOrder.created_at).getTime();
      sessionStorage.setItem('oldestPendingCustomerOrderTime', new Date(orderTime).toISOString());
    }
    const currentTimeNow = Date.now();
    const elapsedSeconds = Math.floor((currentTimeNow - orderTime) / 1000);
    return {
      elapsed: elapsedSeconds,
      orderTime: orderTime,
      submissionTime: new Date(orderTime).toISOString()
    };
  }, [orders]);

  // Load payment settings
  const loadPaymentSettings = useCallback(async (barId: string) => {
    if (!supabase) return;
    
    try {
      console.log('💳 Loading payment settings for bar:', barId);
      const { data, error } = await supabase
        .from('bars')
        .select('mpesa_enabled, payment_cash_enabled, payment_card_enabled, show_customer_menu, show_customer_promos, show_customer_ordering, customer_payment_method, mpesa_paybill, mpesa_account, mpesa_till, mpesa_pochi, mpesa_number')
        .eq('id', barId)
        .single();

      if (error) {
        console.error('Error loading payment settings:', error);
        setPaymentSettings({
          mpesa_enabled: false,
          card_enabled: false,
          cash_enabled: true,
          customer_payment_method: 'cash',
          mpesa_paybill: '',
          mpesa_account: '',
          mpesa_till: '',
          mpesa_pochi: '',
          mpesa_number: '',
        });
      } else if (data) {
        console.log('✅ Payment settings loaded:', data);
        const paymentData = data as {
          mpesa_enabled?: boolean;
          payment_cash_enabled?: boolean;
          payment_card_enabled?: boolean;
          show_customer_menu?: boolean;
          show_customer_promos?: boolean;
          show_customer_ordering?: boolean;
          customer_payment_method?: 'cash' | 'paybill' | 'till' | 'pochi' | 'send_money';
          mpesa_paybill?: string;
          mpesa_account?: string;
          mpesa_till?: string;
          mpesa_pochi?: string;
          mpesa_number?: string;
        };
        const method: any = ['cash', 'paybill', 'till', 'pochi', 'send_money'].includes(paymentData.customer_payment_method as string)
          ? paymentData.customer_payment_method
          : 'cash';
        setPaymentSettings({
          mpesa_enabled: paymentData.mpesa_enabled ?? false,
          card_enabled: paymentData.payment_card_enabled ?? false,
          cash_enabled: method === 'cash',
          customer_payment_method: method,
          mpesa_paybill: paymentData.mpesa_paybill ?? '',
          mpesa_account: paymentData.mpesa_account ?? '',
          mpesa_till: paymentData.mpesa_till ?? '',
          mpesa_pochi: paymentData.mpesa_pochi ?? '',
          mpesa_number: paymentData.mpesa_number ?? '',
        });
        setVenueControls({
          showCustomerMenu: paymentData.show_customer_menu ?? true,
          showCustomerPromos: paymentData.show_customer_promos ?? true,
          showCustomerOrdering: paymentData.show_customer_ordering ?? true
        });

        if (paymentData.mpesa_enabled) {
          setActivePaymentMethod('mpesa');
        } else if (paymentData.payment_card_enabled) {
          setActivePaymentMethod('cards');
        } else if (paymentData.payment_cash_enabled ?? true) {
          setActivePaymentMethod('cash');
        }
      }
    } catch (error) {
      console.error('Error in loadPaymentSettings:', error);
      setPaymentSettings({
        mpesa_enabled: false,
        card_enabled: false,
        cash_enabled: true,
        customer_payment_method: 'cash',
        mpesa_paybill: '',
        mpesa_account: '',
        mpesa_till: '',
        mpesa_pochi: '',
        mpesa_number: '',
      });
    } finally {
      setLoadingPaymentSettings(false);
    }
  }, []);

  // Load menu configuration (menu plan + user-defined categories) — Redis-first via API route
  const loadMenuConfig = useCallback(async (barId: string) => {
    try {
      const response = await fetch(`/api/menu/config/${barId}`);
      if (!response.ok) {
        console.warn('Failed to load menu config:', response.status);
        return;
      }
      const data = await response.json();
      setBarCategories(data.bar_categories ?? []);
    } catch (error) {
      console.error('Error loading menu config:', error);
    }
  }, []);

  // Load tab data
  const loadTabData = useCallback(async () => {
    console.log('📋 Menu page: loadTabData called');
    const tabData = sessionStorage.getItem('currentTab');
    console.log('📦 Menu page: Retrieved tab data from sessionStorage:', tabData ? 'Found' : 'Not found');
    if (!tabData) {
      console.error('❌ Menu page: No tab data found in sessionStorage');
      router.replace('/');
      return;
    }
    let currentTab;
    try {
      currentTab = JSON.parse(tabData);
      console.log('✅ Menu page: Parsed tab data:', currentTab.id);
      if (!currentTab?.id) {
        throw new Error('Invalid tab data - missing ID');
      }
    } catch (error) {
      console.error('❌ Menu page: Invalid session data', error);
      sessionStorage.removeItem('currentTab');
      sessionStorage.removeItem('cart');
      router.replace('/');
      return;
    }
    try {
      console.log('🔍 Menu page: Fetching full tab data via API...');

      const tabResponse = await fetch(`/api/tabs/${currentTab.id}`);
      const tabBody = await tabResponse.json().catch(() => ({}));

      if (!tabResponse.ok && tabResponse.status !== 404) {
        throw new Error(tabBody.error || 'Failed to fetch tab');
      }

      const fullTab = tabResponse.ok ? (tabBody.tab ?? null) : null;

      if (!fullTab) {
        console.error('❌ Menu page: Tab not found in database');
        sessionStorage.removeItem('currentTab');
        sessionStorage.removeItem('cart');
        router.replace('/');
        return;
      }

      if (fullTab.status === 'closed') {
        console.log('🛑 Tab is closed, redirecting to home');
        sessionStorage.removeItem('currentTab');
        sessionStorage.removeItem('cart');
        router.replace('/');
        return;
      }

      console.log('✅ Menu page: Full tab loaded:', fullTab);
      setTab(fullTab as Tab);
      setBarName((fullTab as any).bar?.name || 'Bar');
      setCrewMember((fullTab as any).crew_member || null);
      
      if ((fullTab as any).bar?.id) {
        loadPaymentSettings((fullTab as any).bar.id);
        await loadMenuConfig((fullTab as any).bar.id);
      }
      
      let name = 'Your Tab';
      if ((fullTab as any).notes) {
        try {
          const notes = JSON.parse((fullTab as any).notes);
          if (notes.has_nickname && notes.display_name) {
            name = notes.display_name;
          } else {
            name = notes.display_name || `Tab ${(fullTab as any).tab_number || ''}`;
          }
        } catch (e) {
          name = (fullTab as any).tab_number ? `Tab ${(fullTab as any).tab_number}` : 'Your Tab';
        }
      } else if ((fullTab as any).tab_number) {
        name = `Tab ${(fullTab as any).tab_number}`;
      }
      setDisplayName(name);

      if ((fullTab as any).bar?.id) {
        try {
          const { data: categoriesData, error: categoriesError } = await supabase
            .from('categories')
            .select('name')
            .order('name');
          if (categoriesError) {
            console.error('Error loading categories:', categoriesError);
            const uniqueCategories = Array.from(new Set(
              barProducts.map(bp => bp.product?.category).filter(Boolean)
            )).sort().map(catName => ({ name: catName }));
            setCategories(uniqueCategories);
          } else {
            console.log('📊 Customer loaded categories:', categoriesData);
            setCategories(categoriesData || []);
          }
        } catch (error) {
          console.error('Error loading categories:', error);
        }

        try {
          const { data: barProductsData, error: barProductsError } = await supabase
            .from('bar_products')
            .select('id, bar_id, product_id, custom_product_id, name, description, category, image_url, sale_price, active, is_promo')
            .eq('bar_id', (fullTab as any).bar.id)
            .eq('active', true);

          if (barProductsError) {
            console.error('Error loading bar products:', barProductsError);
          } else if (barProductsData && barProductsData.length > 0) {
            const transformedProducts = barProductsData.map((bp: any) => ({
              id: bp.id,
              bar_id: bp.bar_id,
              product_id: bp.product_id || bp.custom_product_id,
              sale_price: bp.sale_price,
              active: bp.active,
              is_promo: bp.is_promo === true,
              product: {
                id: bp.product_id || bp.custom_product_id,
                name: bp.name,
                description: bp.description || '',
                category: bp.category || 'Uncategorized',
                image_url: bp.image_url
              }
            }));
            setBarProducts(transformedProducts as BarProduct[]);
          }
        } catch (error) {
          console.error('Error loading products:', error);
        }
        
        try {
          console.log('🏢 Loading bar table configuration for bar:', (fullTab as any).bar.id);
          const { data: barData, error: barError } = await supabase
            .from('bars')
            .select('table_count, table_setup_enabled')
            .eq('id', (fullTab as any).bar.id)
            .single();

          console.log('📊 Bar data result:', { barData, barError });

          if (!barError && barData) {
            const tableCount = (barData as any).table_count || 0;
            const tableSetupEnabled = (barData as any).table_setup_enabled || false;
            
            console.log('🔧 Table setup config:', { tableCount, tableSetupEnabled });
            
            if (tableSetupEnabled && tableCount > 0) {
              const tables = Array.from({ length: tableCount }, (_, i) => i + 1);
              console.log('🪑 Generated tables array:', tables);
              setBarTables(tables);
              setTableSelectionRequired(true);
              
              const tabNotes = (fullTab as any).notes;
              let hasTableAssigned = false;
              console.log('📝 Tab notes:', tabNotes);
              if (tabNotes) {
                try {
                  const notes = JSON.parse(tabNotes);
                  if (notes.table_number) {
                    console.log('✅ Table already assigned:', notes.table_number);
                    setSelectedTable(notes.table_number);
                    hasTableAssigned = true;
                  }
                } catch (e) {
                  console.log('❌ Error parsing tab notes:', e);
                }
              }
              
              const isNewTab = sessionStorage.getItem('just_created_tab') === 'true';
              if (!hasTableAssigned && isNewTab) {
                console.log('🪑 New tab — showing table selection modal immediately');
                setShowTableModal(true);
              }
            } else {
              console.log('❌ Table setup not enabled or no tables configured');
            }
          } else {
            console.log('❌ Error loading bar data or no data found');
          }
        } catch (error) {
          console.error('Error loading bar table configuration:', error);
        }
      }

      try {
        const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
        const ordersResponse = await fetch(`${baseUrl}/api/tabs/${currentTab.id}/orders`);
        if (ordersResponse.ok) {
          const { orders } = await ordersResponse.json();
          setOrders(orders || []);
        } else {
          console.error('Error loading orders via API route:', ordersResponse.status);
        }
      } catch (error) {
        console.error('Error loading orders:', error);
      }

      try {
        const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
        const paymentsResponse = await fetch(`${baseUrl}/api/tabs/${currentTab.id}/payments`);
        if (paymentsResponse.ok) {
          const { payments: paymentsData } = await paymentsResponse.json();
          setPayments(paymentsData || []);
        } else {
          console.error('Error loading payments via API route:', paymentsResponse.status);
        }
      } catch (error) {
        console.error('Error loading payments:', error);
      }
      
      if ((fullTab as any).bar?.id) {
        try {
          const { data: barData, error: barError } = await supabase
            .from('bars')
            .select('menu_type, static_menu_url, static_menu_type')
            .eq('id', (fullTab as any).bar.id)
            .single();

          if (!barError && barData) {
            setMenuType((barData as any).menu_type || 'interactive');
            setStaticMenuUrl((barData as any).static_menu_url);
            setStaticMenuType((barData as any).static_menu_type);
            
            if ((barData as any).menu_type === 'static' && ((barData as any).static_menu_url || (barData as any).static_menu_type === 'slideshow')) {
              setShowStaticMenu(true);
            }

            if ((barData as any).static_menu_type === 'slideshow') {
              try {
                const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
                const apiUrl = `${baseUrl}/api/get-slideshow?barId=${(fullTab as any).bar.id}`;
                console.log('🔄 Calling slideshow API:', apiUrl);

                const resp = await fetch(apiUrl);
                console.log('📊 API Response status:', resp.status, resp.ok);

                if (resp.ok) {
                  const json = await resp.json();
                  console.log('✅ Slideshow API response:', json);
                  setSlideshowImages(json.images || []);
                  setSlideshowSettings(json.settings ?? null);
                  setCurrentSlideIndex(0);
                  setIsSlideshowPlaying(false);

                  if (json.images && json.images.length > 0) {
                    setShowStaticMenu(true);
                  }
                  return;
                }

                console.warn('Failed to fetch slideshow images', resp.status, await resp.text());

                try {
                  const altUrl = `${baseUrl}/api/admin/slideshow-status?barId=${(fullTab as any).bar.id}`;
                  console.log('🔁 Trying admin fallback:', altUrl);
                  const altResp = await fetch(altUrl);
                  console.log('📊 Admin fallback status:', altResp.status, altResp.ok);
                  if (altResp.ok) {
                    const altJson = await altResp.json();
                    if (altJson?.images) {
                      setSlideshowImages(altJson.images.map((img: any) => img.image_url));
                      setShowStaticMenu(true);
                    }
                  }
                } catch (altErr) {
                  console.warn('Alternative fetch also failed:', altErr);
                }
              } catch (err) {
                console.warn('Error fetching slideshow images', err);

                try {
                  const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
                  const altUrl = `${baseUrl}/api/admin/slideshow-status?barId=${(fullTab as any).bar.id}`;
                  console.log('🔁 Trying admin fallback (catch):', altUrl);
                  const altResp = await fetch(altUrl);
                  if (altResp.ok) {
                    const altJson = await altResp.json();
                    if (altJson?.images) {
                      setSlideshowImages(altJson.images.map((img: any) => img.image_url));
                      setShowStaticMenu(true);
                    }
                  }
                } catch (altErr) {
                  console.warn('Alternative fetch also failed:', altErr);
                }
              }
            }
          }
        } catch (error) {
          console.error('Error loading bar settings:', error);
        }
      }
    } catch (error) {
      console.error('Error loading tab:', error);
    } finally {
      setLoading(false);
    }
    getPendingOrderTime();
  }, [router, loadPaymentSettings, loadMenuConfig, barProducts, getPendingOrderTime]);

  useEffect(() => {
    if (loadAttempted.current) {
      console.log('⏭️ Load already attempted, skipping...');
      return;
    }
    loadAttempted.current = true;
    console.log('🔄 Menu page: Starting loadTabData...');
    loadTabData();
  }, [loadTabData]);

  // Subscribe to push notifications when tab is loaded
  useEffect(() => {
    if (!tab?.id || !tab?.device_identifier) return;

    const subscribeToPush = async () => {
      try {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
        if (!('Notification' in window)) return;

        // Never auto-prompt for notification permission here. The first ask
        // happens once on /start; re-enabling lives in Settings. We only
        // register the push subscription when permission is already granted.
        if (Notification.permission !== 'granted') return;

        const registration = await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;

        const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
        if (!vapidKey) return;

        const applicationServerKey = urlBase64ToUint8Array(vapidKey);
        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey
        });

        await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: tab.device_identifier,
            subscription: subscription.toJSON()
          })
        });
        console.log('✅ Push subscription registered');
      } catch (err) {
        console.log('ℹ️ Push subscription skipped:', err);
      }
    };

    subscribeToPush();
  }, [tab?.id, tab?.device_identifier]);

  // Select table
  const selectTable = useCallback(async (tableNumber: number | null) => {
    console.log('🪑 selectTable called with:', tableNumber);
    if (!tab) {
      console.log('❌ No tab available');
      return;
    }
    
    try {
      const response = await fetch('/api/tabs/update-notes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tabId: tab.id,
          notes: { table_number: tableNumber }
        })
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        console.error('❌ Error updating table number:', body);
        showToast({
          type: 'error',
          title: 'Error',
          message: 'Failed to assign table number'
        });
        return;
      }

      const { notes: updatedNotes } = await response.json();
      
      console.log('✅ Table number updated successfully');
      setSelectedTable(tableNumber);
      setShowTableModal(false);
      
      setTab(prev => prev ? { ...prev, notes: JSON.stringify(updatedNotes) } : null);
      sessionStorage.removeItem('just_created_tab');
      
      const tableText = tableNumber ? `Table ${tableNumber}` : 'No table selected';
      showToast({
        type: 'success',
        title: 'Table Selected',
        message: `You've been assigned to ${tableText}`
      });
      
    } catch (error) {
      console.error('❌ Error in selectTable:', error);
      showToast({
        type: 'error',
        title: 'Error',
        message: 'Failed to assign table number'
      });
    }
  }, [tab, showToast]);

  // Handle close tab
  const handleCloseTab = useCallback(async () => {
    try {
      if (!tab) {
        console.error('No tab to close');
        showToast({
          type: 'error',
          title: 'Error',
          message: 'No active tab found'
        });
        return;
      }

      const tabTotal = orders
        .filter(order => order.status === 'confirmed')
        .reduce((sum, order) => sum + parseFloat(order.total), 0);
      const paidTotal = payments
        .filter(payment => payment.status === 'success')
        .reduce((sum, payment) => sum + parseFloat(payment.amount), 0);
      const currentBalance = tabTotal - paidTotal;

      if (currentBalance > 0) {
        showToast({
          type: 'error',
          title: 'Cannot Close Tab',
          message: `You have ${formatCurrency(currentBalance)} outstanding balance. Please pay at the bar before closing your tab.`
        });
        return;
      }

      const deviceId = document.cookie
        .split('; ')
        .find(row => row.startsWith('tabeza_device_id_v2=') || row.startsWith('tabeza_device_id='))
        ?.split('=')[1];

      console.log('🔒 Closing tab:', { tabId: tab.id, deviceId });

      const response = await fetch('/api/tabs/close', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Device-ID': deviceId || '',
        },
        body: JSON.stringify({
          tabId: tab.id,
        }),
      });

      const responseData = await response.json();

      if (!response.ok) {
        console.error('❌ Close tab failed:', { status: response.status, data: responseData });

        if (response.status === 400) {
          if (responseData.details?.balance) {
            showToast({
              type: 'error',
              title: 'Cannot Close Tab',
              message: `Outstanding balance: ${formatCurrency(responseData.details.balance)}. Please pay before closing.`
            });
          } else if (responseData.details?.pendingStaffOrders) {
            showToast({
              type: 'error',
              title: 'Cannot Close Tab',
              message: responseData.details.message || 'You have pending staff orders awaiting approval'
            });
          } else if (responseData.details?.pendingCustomerOrders) {
            showToast({
              type: 'error',
              title: 'Cannot Close Tab',
              message: responseData.details.message || 'You have pending orders not yet served'
            });
          } else {
            showToast({
              type: 'error',
              title: 'Cannot Close Tab',
              message: responseData.error || 'Please ensure all orders are confirmed and paid'
            });
          }
          return;
        }

        if (response.status === 401) {
          showToast({
            type: 'error',
            title: 'Unauthorized',
            message: 'This tab does not belong to your device'
          });
          return;
        }

        if (response.status === 404) {
          showToast({
            type: 'error',
            title: 'Tab Not Found',
            message: 'This tab no longer exists'
          });
          sessionStorage.removeItem('currentTab');
          sessionStorage.removeItem('cart');
          router.replace('/');
          return;
        }

        if (response.status === 503) {
          showToast({
            type: 'error',
            title: 'Connection Error',
            message: 'Unable to connect. Please check your internet connection and try again.'
          });
          return;
        }

        if (response.status === 500) {
          showToast({
            type: 'error',
            title: 'Server Error',
            message: responseData.message || 'An error occurred. Please try again or contact support.'
          });
          return;
        }

        showToast({
          type: 'error',
          title: 'Error',
          message: responseData.error || 'Failed to close tab. Please try again.'
        });
        return;
      }

      console.log('✅ Tab closed successfully');
      
      sessionStorage.removeItem('currentTab');
      sessionStorage.removeItem('cart');
      sessionStorage.removeItem('oldestPendingCustomerOrderTime');

      showToast({
        type: 'success',
        title: 'Tab Closed',
        message: responseData.message || 'Tab closed successfully. Thank you!'
      });

      router.replace('/');
      
    } catch (error: any) {
      console.error('❌ Error in handleCloseTab:', error);
      
      if (error.message?.includes('fetch') || error.name === 'TypeError') {
        showToast({
          type: 'error',
          title: 'Connection Error',
          message: 'Unable to connect. Please check your internet connection and try again.'
        });
      } else {
        showToast({
          type: 'error',
          title: 'Error',
          message: 'An unexpected error occurred while closing the tab'
        });
      }
    }
  }, [tab, orders, payments, showToast, router]);

  // Approve order
  const handleApproveOrder = useCallback(async (orderId: string) => {
    if (!tab?.id) return;

    setApprovingOrder(orderId);
    try {
      const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
      const response = await fetch(`${baseUrl}/api/tabs/${tab.id}/orders`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, status: 'confirmed' }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        console.error('Error approving order:', body.error);
        showToast({
          type: 'error',
          title: 'Failed to Approve Order',
          message: 'Please try again'
        });
        return;
      }

      showToast({
        type: 'success',
        title: 'Order Approved!',
        message: 'Staff order has been approved'
      });

      await loadTabData();

    } catch (error) {
      console.error('Error in handleApproveOrder:', error);
      showToast({
        type: 'error',
        title: 'Failed to Approve Order',
        message: 'An error occurred while approving the order'
      });
    } finally {
      setApprovingOrder(null);
    }
  }, [tab?.id, showToast, loadTabData]);

  // Reject order
  const handleRejectOrder = useCallback((orderId: string) => {
    console.log('🚫 handleRejectOrder called with orderId:', orderId);
    setRejectingOrderId(orderId);
    setSelectedRejectionReason('');
    setShowRejectModal(true);
  }, []);

  const confirmRejectOrder = useCallback(async () => {
    if (!rejectingOrderId || !selectedRejectionReason) {
      showToast({
        type: 'error',
        title: 'Missing Reason',
        message: 'Please select a reason for rejection'
      });
      return;
    }

    if (!tab?.id) return;

    setApprovingOrder(rejectingOrderId);
    try {
      const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
      const response = await fetch(`${baseUrl}/api/tabs/${tab.id}/orders`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: rejectingOrderId,
          status: 'cancelled',
          rejectionReason: selectedRejectionReason,
        }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to reject order');
      }

      showToast({
        type: 'success',
        title: 'Order Rejected',
        message: 'The staff order has been rejected'
      });

      setShowRejectModal(false);
      setRejectingOrderId(null);
      setSelectedRejectionReason('');
      setProcessedOrders(prev => new Set([...prev, rejectingOrderId]));

      await loadTabData();

    } catch (error) {
      console.error('Error in confirmRejectOrder:', error);
      showToast({
        type: 'error',
        title: 'Rejection Failed',
        message: 'An error occurred while rejecting order'
      });
    } finally {
      setApprovingOrder(null);
    }
  }, [rejectingOrderId, selectedRejectionReason, tab?.id, showToast, loadTabData]);

  // Add to cart
  const addToCart = useCallback((barProduct: BarProduct, priceOverride?: number) => {
    const product = barProduct.product;
    if (!product) return;

    if (!venueControls.showCustomerOrdering) {
      showToast({
        type: 'info',
        title: 'Menu viewing only',
        message: 'This venue has disabled customer ordering. Please ask staff to place your order.'
      });
      return;
    }
    
    const newItem = {
      bar_product_id: barProduct.id,
      product_id: barProduct.product_id,
      name: product.name,
      price: priceOverride ?? barProduct.sale_price,
      category: product.category,
      image_url: product.image_url,
      quantity: 1
    };
    
    setCart(prev => {
      const newCart = [...prev, newItem];
      sessionStorage.setItem('cart', JSON.stringify(newCart));
      return newCart;
    });
    
    showToast({
      type: 'success',
      title: 'Added to Cart! 🛒',
      message: `${product.name} has been added to your cart`
    });
  }, [showToast, venueControls.showCustomerOrdering]);

  // Add straight to cart and, when the cart was empty, draw the customer's eye
  // to the cart below. Used by drinks (no image → no preview flow) and food adds.
  const addToCartAndFocus = useCallback((barProduct: BarProduct, priceOverride?: number) => {
    const wasEmpty = cart.length === 0;
    addToCart(barProduct, priceOverride);
    if (wasEmpty) {
      setTimeout(() => cartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 200);
    }
  }, [cart.length, addToCart]);

  // Open a product full-screen (first tap). Shows the one-time hint pop-up.
  const openProductDetail = useCallback((bp: BarProduct, price: number, strikethrough: boolean) => {
    if (!venueControls.showCustomerOrdering) {
      // Venue disabled ordering — keep straight to a message, no modal flow.
      showToast({
        type: 'info',
        title: 'Menu viewing only',
        message: 'This venue has disabled customer ordering. Please ask staff to place your order.',
      });
      return;
    }
    setProductModal({ bp, price, strikethrough });
    try {
      if (!sessionStorage.getItem('tabeza_menu_tap_hint')) {
        sessionStorage.setItem('tabeza_menu_tap_hint', '1');
        setShowMenuTapHint(true);
      }
    } catch {
      /* ignore */
    }
  }, [showToast, venueControls.showCustomerOrdering]);

  // Add from the full-screen view (second tap) then close + focus cart.
  const addFromProductModal = useCallback(() => {
    if (!productModal) return;
    const { bp, price } = productModal;
    addToCartAndFocus(bp, price);
    setProductModal(null);
  }, [productModal, addToCartAndFocus]);

  // Update cart quantity
  const updateCartQuantity = useCallback((itemIndex: number, delta: number) => {
    setCart(prev => {
      const newCart = prev.map((item, idx) => {
        if (idx === itemIndex) {
          const newQty = item.quantity + delta;
          return newQty > 0 ? { ...item, quantity: newQty } : item;
        }
        return item;
      }).filter(item => item.quantity > 0);
      sessionStorage.setItem('cart', JSON.stringify(newCart));
      return newCart;
    });
  }, []);

  // Confirm order
  const confirmOrder = useCallback(async () => {
    if (cart.length === 0 || !tab?.id) return;

    setSubmittingOrder(true);
    try {
      const orderItems = cart.map((item, index) => ({
        product_id: item.product_id,
        name: item.name,
        quantity: item.quantity,
        price: item.price,
        total: item.price * item.quantity,
        category: item.category,
        ...(isDrinkItem(item) && notColdPreferences[`cart-item-${index}`] && { not_cold: true })
      }));
      const orderTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
      const orderSubmissionTime = new Date().toISOString();

      const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
      const response = await fetch(`${baseUrl}/api/tabs/${tab.id}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: orderItems, total: orderTotal, initiated_by: 'customer' }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        if (response.status === 402 && body.code === 'PAYMENT_REQUIRED') {
          // Venue soft-locked — a normal outcome for the guest, not their fault.
          showToast({
            type: 'error',
            title: 'Venue Unavailable',
            message: body.message || 'This venue is temporarily unavailable. Please ask a member of staff for help.',
          });
          return;
        }
        throw new Error(body.error || 'Failed to create order');
      }

      sessionStorage.setItem('oldestPendingCustomerOrderTime', orderSubmissionTime);
      sessionStorage.removeItem('cart');
      setCart([]);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error: any) {
      console.error('Error creating order:', error);
      showToast({
        type: 'error',
        title: 'Failed to Create Order',
        message: error.message || 'Please try again'
      });
    } finally {
      setSubmittingOrder(false);
    }
  }, [cart, tab?.id, isDrinkItem, notColdPreferences, showToast]);

  // These must be declared before processPayment which references them in its dependency array
  const tabTotal = useMemo(() => orders
    .filter(order => order.status === 'confirmed' && order.status !== 'cancelled')
    .reduce((sum, order) => sum + parseFloat(order.total), 0), [orders]);
  const paidTotal = useMemo(() => payments.filter(payment => payment.status === 'success').reduce((sum, payment) => sum + parseFloat(payment.amount), 0), [payments]);
  const balance = useMemo(() => tabTotal - paidTotal, [tabTotal, paidTotal]);

  // Computed values
  const cartTotal = useMemo(() => cart.reduce((sum, item) => sum + (item.price * item.quantity), 0), [cart]);
  // Promo discount (percentage off order total) when a promo was redeemed.
  const promoDiscountAmount = useMemo(
    () => (redeemedPromo?.percentage && redeemedPromo.percentage > 0 ? (cartTotal * redeemedPromo.percentage) / 100 : 0),
    [redeemedPromo?.percentage, cartTotal]
  );
  const cartTotalAfterPromo = useMemo(() => Math.max(0, cartTotal - promoDiscountAmount), [cartTotal, promoDiscountAmount]);
  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);
  const pendingStaffOrders = useMemo(() => orders.filter(o => o.status === 'pending' && o.initiated_by === 'staff').length, [orders]);

  // Process payment
  const processPayment = useCallback(async () => {
    if (activePaymentMethod === 'mpesa') {
      if (!tab?.id) {
        showToast({
          type: 'error',
          title: 'Tab Not Ready',
          message: 'Please wait for tab data to load before making payment'
        });
        return;
      }

      if (!phoneNumber.trim()) {
        showToast({
          type: 'error',
          title: 'Phone Number Required',
          message: 'Please enter your M-Pesa phone number'
        });
        return;
      }

      if (!paymentAmount || parseFloat(paymentAmount) <= 0) {
        showToast({
          type: 'error',
          title: 'Amount Required',
          message: 'Please enter a valid payment amount'
        });
        return;
      }

      if (parseFloat(paymentAmount) > balance) {
        showToast({
          type: 'error',
          title: 'Amount Too High',
          message: 'Payment amount cannot exceed outstanding balance'
        });
        return;
      }

      const validation = validateMpesaPhoneNumber(phoneNumber);
      if (!validation.isValid) {
        showToast({
          type: 'error',
          title: 'Invalid Phone Number',
          message: validation.error || 'Please enter a valid M-Pesa phone number'
        });
        return;
      }

      try {
        setIsProcessing(true);
        
        const contextValidation = await validatePaymentContext();
        if (!contextValidation.isValid) {
          console.error('Menu payment context validation failed:', contextValidation.error);
          await logPaymentDebugInfo();
          throw new Error(contextValidation.error || 'Unable to initialize payment. Please refresh and try again.');
        }
        
        const { resolveCustomerIdentifier } = await import('../../lib/database-customer-identifier');
        const identifierResult = await resolveCustomerIdentifier();
        
        if (!identifierResult.success) {
          console.error('Failed to resolve customer identifier:', identifierResult.error);
          await logPaymentDebugInfo();
          throw new Error(identifierResult.error || 'Unable to find your active tab. Please refresh and try again.');
        }
        
        const { customerIdentifier, barId } = identifierResult;
        
        const paymentAmountNum = parseFloat(paymentAmount);
        if (isNaN(paymentAmountNum) || paymentAmountNum <= 0) {
          throw new Error('Invalid payment amount. Please enter a valid number.');
        }
        
        const phoneNumberToUse = validation.normalized;
        if (!phoneNumberToUse) {
          throw new Error('Invalid phone number format. Please check and try again.');
        }
        
        const paymentData = {
          barId,
          customerIdentifier,
          phoneNumber: phoneNumberToUse,
          amount: paymentAmountNum
        };
        
        if (!paymentData.barId || !paymentData.customerIdentifier || !paymentData.phoneNumber || !paymentData.amount) {
          console.error('Missing required payment fields:', paymentData);
          await logPaymentDebugInfo();
          throw new Error('Payment data incomplete. Please check all fields and try again.');
        }
        
        console.log('Menu payment context (from database):', { 
          barId, 
          customerIdentifier, 
          phoneNumber: phoneNumberToUse,
          amount: paymentAmountNum,
          tabId: identifierResult.tabId,
          tabNumber: identifierResult.tabNumber
        });
        
        const response = await fetch('/api/payments/mpesa', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            tabId: identifierResult.tabId,
            phoneNumber: paymentData.phoneNumber,
            amount: paymentData.amount
          }),
        });

        let data;
        try {
          data = await response.json();
        } catch (jsonError) {
          console.error('Failed to parse menu payment API response:', jsonError);
          throw new Error('Invalid response from payment service. Please try again.');
        }

        if (!response.ok) {
          console.error('Menu payment API error:', {
            status: response.status,
            statusText: response.statusText,
            error: data.error,
            details: data.details,
            paymentData
          });
          
          if (response.status === 400 && data.error?.includes('Missing required fields')) {
            await logPaymentDebugInfo();
          }
          
          throw new Error(data.error || `Payment failed with status ${response.status}`);
        }

        showToast({
          type: 'success',
          title: 'Payment Initiated',
          message: 'Check your phone for M-Pesa prompt and enter your PIN',
          duration: 8000
        });

        setPhoneNumber('');
        setPaymentAmount('');
        
        setTimeout(() => {
          loadTabData();
        }, 3000);

      } catch (error: any) {
        console.error('M-Pesa payment error:', error);
        showToast({
          type: 'error',
          title: 'Payment Failed',
          message: error.message || 'Unable to process M-Pesa payment. Please try again.'
        });
      } finally {
        setIsProcessing(false);
      }
    } else if (activePaymentMethod === 'cash') {
      showToast({
        type: 'info',
        title: 'Cash Payment',
        message: `Please pay ${tempFormatCurrency(balance)} at the bar. Staff will update your tab.`,
        duration: 8000
      });
    } else {
      showToast({
        type: 'info',
        title: 'Payment Method',
        message: 'Please pay at the bar using your preferred method',
        duration: 5000
      });
    }
  }, [activePaymentMethod, tab?.id, phoneNumber, paymentAmount, balance, showToast, loadTabData]);

  // Send telegram message
  const sendTelegramMessage = useCallback(async () => {
    if (!messageInput.trim() || !tab) {
      console.error('❌ No message or tab');
      return;
    }
    
    if (!supabase) return;
    
    setSendingMessage(true);
    
    try {
      console.log('📤 Sending telegram message:', {
        tabId: tab.id,
        message: messageInput.trim(),
        length: messageInput.trim().length
      });
      
      // Sent through the API route: the browser key cannot write messages for a
      // tab it does not own, and the tab's existence is checked server-side.
      const response = await fetch(`/api/tabs/${tab.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: messageInput.trim(),
          customer_name: displayName,
        }),
      });

      if (!response.ok) {
        const failure = await response.json().catch(() => ({}));
        throw new Error(failure.error || 'Failed to send message');
      }

      console.log('✅ Message sent');
      
      setMessageInput('');
      setShowMessageModal(false);
      setMessageSentModal(true);
      
      buzz([100]);
      
      setTimeout(() => {
        setMessageSentModal(false);
      }, 3000);
      
      await loadTelegramMessages();
      
    } catch (error: any) {
      console.error('❌ Error sending message:', error);
      showToast({
        type: 'error',
        title: 'Failed to Send Message',
        message: error.message || 'Please try again.'
      });
    } finally {
      setSendingMessage(false);
    }
  }, [messageInput, tab, buzz, showToast]);

  // Load telegram messages
  const loadTelegramMessages = useCallback(async () => {
    if (!tab) return;

    try {
      const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
      const res = await fetch(`${baseUrl}/api/tabs/${tab.id}/messages`);
      if (!res.ok) {
        console.error('Error loading messages via API route:', res.status);
        return;
      }
      const { messages } = await res.json();
      if (messages) {
        const messagesWithBarName = messages.map((msg: any) => ({
          ...msg,
          bar_name: msg.tab?.bars?.name || null
        }));
        setTelegramMessages(messagesWithBarName);

        const unreadCount = messages.filter((msg: any) => {
          if (msg.initiated_by !== 'staff') return false;
          const lastRead = sessionStorage.getItem('messages_last_read');
          if (!lastRead) return true;
          return new Date(msg.created_at) > new Date(lastRead);
        }).length;
        setUnreadMessagesCount(unreadCount);
      }
    } catch (error) {
      console.error('Error loading messages:', error);
    }
  }, [tab]);

  useEffect(() => {
    if (tab?.id) {
      loadTelegramMessages();
    }
  }, [tab?.id, loadTelegramMessages]);

  // Format time
  const formatTime = useCallback((seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }, []);

  // Time ago
  const timeAgo = useCallback((dateStr: string) => {
    const date = new Date(dateStr);
    const seconds = Math.floor((currentTime - date.getTime()) / 1000);
    if (seconds < 60) return 'Just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    return `${Math.floor(seconds / 3600)}h ago`;
  }, [currentTime]);

    // Category options
  const categoryOptions = useMemo(() => {
    return ['All', ...new Set(
      barProducts
        .map(bp => bp.product?.category)
        .filter((cat): cat is string => cat !== undefined && cat !== null && cat.trim() !== '')
    )];
  }, [barProducts]);

  // Filtered products
  const filteredProducts = useMemo(() => {
    let products = selectedCategory === 'All'
      ? barProducts
      : barProducts.filter(bp => bp.product?.category === selectedCategory);

    if (searchQuery.trim()) {
      products = products.filter(bp =>
        bp.product?.name.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    return products.sort((a, b) => {
      const nameA = a.product?.name || '';
      const nameB = b.product?.name || '';
      return nameA.localeCompare(nameB);
    });
  }, [barProducts, selectedCategory, searchQuery]);

  // Sorted products (food first, then drinks)
  const sortedProducts = useMemo(() => {
return [...barProducts].sort((a, b) => {
        const aIsDrink = isDrinkProduct(a.product);
        const bIsDrink = isDrinkProduct(b.product);
        if (aIsDrink !== bIsDrink) return aIsDrink ? 1 : -1;
        return (a.product?.name ?? '').localeCompare(b.product?.name ?? '');
      });
    }, [barProducts, isDrinkProduct]);

    // Type-ahead matches for the search box, shown in a dropdown pinned directly
    // under the input so results land under the cursor instead of down in the
    // product grid behind the food images. Matches on name, description or
    // category, same rules as the grid below it, capped so the dropdown stays a
    // glanceable list rather than a second full menu.
    const menuSuggestions = useMemo(() => {
      const q = menuSearch.trim().toLowerCase();
      if (!q) return [];
      return sortedProducts
        .filter(bp =>
          (bp.product?.name || '').toLowerCase().includes(q) ||
          (bp.product?.description || '').toLowerCase().includes(q) ||
          (bp.product?.category || '').toLowerCase().includes(q)
        )
        .slice(0, 6);
    }, [sortedProducts, menuSearch]);

  // Auto-collapse the interactive menu block after ~30s idle while in view.
  // Collapses to a compact "Browse Menu" bar; re-expands on tap.
  const interactiveMenuShown = !showStaticMenu && sortedProducts.length > 0;
  useEffect(() => {
    if (!interactiveMenuShown || menuCollapsed) return;
    const el = menuRef.current;
    if (!el) return;

    let visible = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const clearTimer = () => { if (timer) { clearTimeout(timer); timer = null; } };
    const schedule = () => {
      clearTimer();
      if (!visible) return;
      timer = setTimeout(() => setMenuCollapsed(true), 30000);
    };

    const io = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? false;
      if (visible) schedule(); else clearTimer();
    }, { threshold: 0.2 });
    io.observe(el);

    const onActivity = () => { if (visible) schedule(); };
    const events: (keyof WindowEventMap)[] = ['scroll', 'touchstart', 'pointerdown', 'keydown'];
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));

    schedule();
    return () => {
      io.disconnect();
      events.forEach((ev) => window.removeEventListener(ev, onActivity));
      clearTimer();
    };
  }, [interactiveMenuShown, menuCollapsed, selectedCategory]);

  // Last order
  const lastOrder = useMemo(() => orders.filter(order => order.status !== 'cancelled')[0], [orders]);
  const lastOrderTotal = useMemo(() => lastOrder ? parseFloat(lastOrder.total).toFixed(0) : '0', [lastOrder]);
  const lastOrderTime = useMemo(() => lastOrder ? timeAgo(lastOrder.created_at) : '', [lastOrder, timeAgo]);

  // Pending order timer
  const pendingOrderTime = useMemo(() => getPendingOrderTime(), [getPendingOrderTime]);

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--ink)' }}>
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 mx-auto mb-4" style={{ borderColor: 'var(--amber)' }}></div>
          <p className="text-gray-600">Loading your tab...</p>
        </div>
      </div>
    );
  }

  if (!tab) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center p-8 max-w-md">
          <div className="text-5xl mb-4">🔒</div>
          <h2 className="text-2xl font-bold text-gray-800 mb-2">Tab Not Found</h2>
          <p className="text-gray-600 mb-6">This tab may have been closed, expired, or is no longer accessible.</p>
          <button
            onClick={() => router.push('/')}
            className="bg-[#FF0000] text-white px-6 py-3 rounded-lg font-semibold hover:bg-[#FF0000]"
          >
            Start New Tab
          </button>
        </div>
      </div>
    );
  }

  const parallaxOffset = scrollY * 0.5;

  return (
    <>
      <PWAInstallPrompt />
      <PWAUpdateManager />
      {process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_MPESA_MOCK_MODE === 'true' && (
        <div className="bg-yellow-400 text-yellow-900 px-4 py-2 text-center text-sm font-medium">
          🧪 M-Pesa Mock Mode Active - Payments will be simulated
        </div>
      )}
      <div className="min-h-screen" style={{ background: 'var(--ink)', paddingBottom: 285 }}>
      {/* Header */}
      <div className="bg-gradient-to-r from-[#FF0000] to-[#CC0000] text-white sticky top-0 z-20 shadow-lg">
        <div className="px-4 py-3 border-b border-white border-opacity-20">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold">{displayName}</h1>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={toggleFavorite}
                  className="p-1 rounded-full hover:bg-white hover:bg-opacity-10 transition-colors"
                  title={isFavorited ? 'Remove from saved' : 'Save this place'}
                  aria-label={isFavorited ? 'Remove from saved' : 'Save this place'}
                >
                  <Bookmark
                    size={20}
                    fill={isFavorited ? '#FFD700' : 'transparent'}
                    stroke={isFavorited ? '#FFD700' : '#fff'}
                    strokeWidth={2}
                  />
                </button>
                {/* Venue name, followed by the like icon — both open the key staff & reviews sheet. */}
                <button
                  onClick={() => setShowCrewModal(true)}
                  className="text-xs text-white text-opacity-90 hover:text-opacity-100 transition-colors inline-flex items-center gap-1"
                  title={barName}
                  aria-label={barName}
                >
                  {tab?.bar?.logo_url ? (
                    <img
                      src={tab.bar.logo_url}
                      alt=""
                      style={{ width: 20, height: 20, borderRadius: 5, objectFit: 'cover' }}
                    />
                  ) : null}
                  {barName}
                </button>
                <button
                  onClick={() => setShowCrewModal(true)}
                  className="p-1 rounded-full hover:bg-white hover:bg-opacity-10 transition-colors"
                  title="Like your visit"
                  aria-label="Like your visit"
                  style={{ marginLeft: '-0.35rem' }}
                >
                  <Heart size={16} stroke="#fff" strokeWidth={2} fill="transparent" />
                </button>
                {venueRating && venueRating.count > 0 && (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] text-white text-opacity-90"
                    title={`${venueRating.average.toFixed(1)} average rating from ${venueRating.count} like${venueRating.count === 1 ? '' : 's'}`}
                  >
                    <Star size={12} fill="#FFD700" stroke="#FFD700" />
                    {venueRating.average.toFixed(1)}
                  </span>
                )}
                {selectedTable && (
                  <>
                    <span className="text-xs text-white text-opacity-60">•</span>
                    <button
                      onClick={() => setShowTableModal(true)}
                      className="text-xs bg-white bg-opacity-20 px-2 py-0.5 rounded-full hover:bg-opacity-30 transition-colors"
                    >
                      Table {selectedTable}
                    </button>
                  </>
                )}

                {!selectedTable && selectedTable !== null && tableSelectionRequired && (
                  <>
                    <span className="text-xs text-white text-opacity-60">•</span>
                    <button
                      onClick={() => setShowTableModal(true)}
                      className="text-xs bg-yellow-400 bg-opacity-80 text-yellow-900 px-2 py-0.5 rounded-full hover:bg-opacity-90 transition-colors animate-pulse"
                    >
                      Select Table
                    </button>
                  </>
                )}
                {tableSelectionRequired && (
                  <button
                    onClick={() => setShowTableModal(true)}
                    className="text-xs text-white text-opacity-70 hover:text-white transition-colors ml-2"
                  >
                    Change Table
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2" style={{ marginLeft: 'auto' }}>
            {averageResponseTime !== null && !responseTimeLoading && (
              <div className="bg-white bg-opacity-20 backdrop-blur-sm px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5">
                <Clock size={14} />
                ~{averageResponseTime} response
              </div>
            )}
            {responseTimeLoading && (
              <div className="bg-white bg-opacity-20 backdrop-blur-sm px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5">
                <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-white"></div>
                Loading...
              </div>
            )}
            
            {showConnectionStatus && (
              <div className="bg-white bg-opacity-20 backdrop-blur-sm px-3 py-1.5 rounded-full">
                <ConnectionStatusIndicator 
                  status={connectionStatus} 
                  retryCount={retryCount}
                  className="text-xs"
                />
              </div>
            )}

            <button
              onClick={() => router.push('/settings')}
              className="p-1.5 rounded-full hover:bg-white hover:bg-opacity-10 transition-colors flex items-center justify-center"
              title="Settings"
              aria-label="Settings"
              style={{ flexShrink: 0 }}
            >
              <Settings size={18} />
            </button>
            </div>

          </div>
        </div>
      </div>

      {/* Crew + Call — assigned waiter, right under the header */}
      <div className="px-4 pt-3">
        <div
          style={{
            borderRadius: '1rem',
            background: 'rgba(12,12,22,0.92)',
            border: '1px solid rgba(0,0,0,0.10)',
            boxShadow: '0 10px 36px rgba(0,0,0,0.5)',
            padding: '0.625rem 0.875rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
            {crewMember ? (
              <div style={{ flexShrink: 0, minWidth: 0 }}>
                <CrewAvatar
                  crew={crewMember}
                  onOpenProfile={() => setShowProfileView(true)}
                  onRate={() => setShowRatingModal(true)}
                />
              </div>
            ) : (
              <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.72rem' }}>
                Tap the venue name to meet the team
              </span>
            )}
          </div>

          {/* Call button */}
          <button
            onClick={sendWaiterAlert}
            style={{
              padding: '0.625rem 1rem', borderRadius: '0.75rem',
              background: '#FF0000', border: 'none',
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem',
              flexShrink: 0,
              transition: 'background 0.15s',
            }}
            onMouseEnter={e => (e.currentTarget.style.background = '#CC0000')}
            onMouseLeave={e => (e.currentTarget.style.background = '#FF0000')}
          >
            <Bell size={16} style={{ color: 'white' }} />
            <span style={{ color: 'white', fontSize: '0.8rem', fontWeight: 600 }}>Call Waiter</span>
          </button>
        </div>
      </div>

      {/* Pending staff order banner */}
      {pendingStaffOrders > 0 && (
        <div className="px-4 pt-3">
          <button
            type="button"
            onClick={scrollToOrders}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              textAlign: 'left',
              borderRadius: '1rem',
              background: '#FBBF24',
              color: '#111827',
              border: 'none',
              padding: '0.875rem 1rem',
              cursor: 'pointer',
              boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
            }}
          >
            <UserCog size={20} style={{ flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700 }}>
                {pendingStaffOrders === 1
                  ? 'A staff order is waiting for your approval'
                  : `${pendingStaffOrders} staff orders are waiting for your approval`}
              </span>
              <span style={{ display: 'block', fontSize: '0.72rem', opacity: 0.8 }}>
                Tap to review and approve or reject
              </span>
            </span>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, whiteSpace: 'nowrap' }}>Review →</span>
          </button>
        </div>
      )}

      {/* Bottom navigation — fixed icon bar */}
      <nav
        style={{
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 50,
          background: 'rgba(12,12,22,0.96)',
          borderTop: '1px solid rgba(0,0,0,0.10)',
          boxShadow: '0 -6px 24px rgba(0,0,0,0.4)',
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          paddingTop: '0.5rem',
          paddingBottom: 'calc(0.5rem + env(safe-area-inset-bottom, 0px))',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-around',
        }}
      >
        {venueControls.showCustomerPromos && (
          <button
            onClick={() => setShowPromoModal(true)}
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.15rem',
              background: 'none', border: 'none', cursor: 'pointer', padding: '0.25rem 0.75rem',
              flex: 1, color: 'rgba(255,255,255,0.92)', position: 'relative',
            }}
          >
            <span style={{ position: 'relative', display: 'inline-flex' }}>
              <Gift size={22} />
              {eligiblePromos.length > 0 && (
                <span style={{
                  position: 'absolute', top: -4, right: -6, minWidth: 16, height: 16, padding: '0 3px',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 999,
                  fontSize: 10, fontWeight: 700, lineHeight: 1, background: '#FF0000', color: '#fff',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                }}>
                  {eligiblePromos.length}
                </span>
              )}
            </span>
            <span style={{ fontSize: '0.62rem', fontWeight: 600 }}>Promo</span>
          </button>
        )}
        {venueControls.showCustomerMenu && (
          <button
            onClick={() => menuRef.current?.scrollIntoView({ behavior: 'smooth' })}
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.15rem',
              background: 'none', border: 'none', cursor: 'pointer', padding: '0.25rem 0.75rem',
              flex: 1, color: 'rgba(255,255,255,0.92)',
            }}
          >
            <Utensils size={22} />
            <span style={{ fontSize: '0.62rem', fontWeight: 600 }}>Menu</span>
          </button>
        )}
        <button
          onClick={() => orders.length > 0 && scrollToOrders()}
          disabled={orders.length === 0}
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.15rem',
            background: 'none', border: 'none', cursor: orders.length === 0 ? 'not-allowed' : 'pointer',
            padding: '0.25rem 0.75rem', flex: 1,
            color: orders.length === 0 ? 'rgba(255,255,255,0.38)' : 'rgba(255,255,255,0.92)',
            position: 'relative',
          }}
        >
          <span style={{ position: 'relative', display: 'inline-flex' }}>
            <ShoppingCart size={22} />
            {(pendingStaffOrders > 0 || pendingOrderTime !== null) && (
              <span style={{
                position: 'absolute', top: -4, right: -6, minWidth: 14, height: 14, padding: '0 2px',
                display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 999,
                fontSize: 9, fontWeight: 700, lineHeight: 1,
                background: pendingStaffOrders > 0 ? '#FBBF24' : '#fff',
                color: pendingStaffOrders > 0 ? '#111827' : '#DC2626',
                boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
              }}>
                {pendingStaffOrders > 0 ? pendingStaffOrders : '!'}
              </span>
            )}
          </span>
          <span style={{ fontSize: '0.62rem', fontWeight: 600 }}>Orders</span>
        </button>
        <button
          onClick={() => balance > 0 && scrollToPayment()}
          disabled={balance <= 0 && tabTotal <= 0}
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.15rem',
            background: 'none', border: 'none', cursor: (balance <= 0 && tabTotal <= 0) ? 'not-allowed' : 'pointer',
            padding: '0.25rem 0.75rem', flex: 1,
            color: (balance <= 0 && tabTotal <= 0) ? 'rgba(255,255,255,0.38)' : 'rgba(255,255,255,0.92)',
          }}
        >
          <CreditCard size={22} />
          <span style={{ fontSize: '0.62rem', fontWeight: 600 }}>Pay</span>
        </button>
      </nav>
  
      {/* Promo notices live in the Activity Log below; the Promo button opens the modal. */}
      
      {/* Activity Log — shown across all menu plans */}
      <div ref={promoRef} className="px-4 pt-6 mb-4">
          <div className="mb-3">
            <h2 className="text-xs font-semibold" style={{ color: 'rgba(0,0,0,0.5)' }}>ACTIVITY</h2>
          </div>
          <div className="rounded-lg p-4 space-y-2 max-h-60 overflow-y-auto scrollbar-hide" style={{ backgroundColor: 'rgba(0,0,0,0.04)', border: '1px solid rgba(0,0,0,0.06)' }}>
            {(() => {
              const events: { id: string; time: Date; icon: React.ReactNode; message: React.ReactNode }[] = [];
              
              if (tab?.opened_at) {
                events.push({
                  id: 'tab-created',
                  time: new Date(tab.opened_at),
                  icon: <LogIn size={14} className="text-green-400" />,
                  message: <span className="text-xs" style={{ color: 'var(--muted)' }}>Connected to <span style={{ color: 'var(--cream)' }}>{tab.bar?.name || barName}</span></span>,
                });
              }

              // Promo notices (passive — no links/actions, just the notice board).
              // Offered: while a promo is eligible, show a small 'you have an offer' line.
              eligiblePromos.forEach((promo: any) => {
                const pct = Number(promo?.type_config?.percentage) || 0;
                events.push({
                  id: `promo-offered-${promo.id}`,
                  time: new Date(),
                  icon: <Gift size={14} className="text-amber-400" />,
                  message: (
                    <span className="text-xs" style={{ color: 'var(--amber)' }}>
                      {promo.name}{pct > 0 ? ` — ${pct}% off${promo.applies_to === 'all' ? ' your order' : ''}` : ''} is waiting for you
                    </span>
                  ),
                });
              });
              // Redeemed: a durable summary of promos already redeemed on this tab.
              redemptions.forEach((r: any) => {
                const pct = Number(r?.percentage) || 0;
                events.push({
                  id: `promo-redeemed-${r.id}`,
                  time: new Date(r.redeemed_at),
                  icon: <Tag size={14} className="text-orange-400" />,
                  message: (
                    <span className="text-xs" style={{ color: 'var(--muted)' }}>
                      You redeemed: <span style={{ color: 'var(--cream)' }}>{r.name}</span>
                      {pct > 0 ? ` · ${pct}% off your order` : ''}
                    </span>
                  ),
                });
              });

              if (typeof window !== 'undefined') {
                const alertLog = sessionStorage.getItem(`tab-alerts-${tab?.id}`);
                if (alertLog) {
                  try {
                    JSON.parse(alertLog).forEach((entry: any) => {
                      events.push({
                        id: `alert-${entry.time}`,
                        time: new Date(entry.time),
                        icon: <Bell size={14} className="text-red-400" />,
                        message: <span className="text-xs" style={{ color: 'var(--muted)' }}>Alert sent to waiter</span>,
                      });
                    });
                  } catch {}
                }
              }
              
              orders.filter(o => o.status !== 'cancelled').forEach(order => {
                const orderNumber = order.order_number || '?';
                if (order.status === 'served') {
                  events.push({
                    id: `served-${order.id}`,
                    time: new Date(order.updated_at || order.created_at),
                    icon: <CheckCircle size={14} className="text-green-400" />,
                    message: <span className="text-xs" style={{ color: 'var(--muted)' }}>Order #{orderNumber} served · {tempFormatCurrency(order.total)}</span>,
                  });
                } else if (order.status === 'pending') {
                  const isStaffOrder = order.initiated_by === 'staff';
                  events.push({
                    id: `pending-${order.id}`,
                    time: new Date(order.created_at),
                    icon: <Clock size={14} className="text-yellow-400" />,
                    message: isStaffOrder ? (
                      <span className="text-xs" style={{ color: 'var(--amber)' }}>
                        Order #{orderNumber} awaiting approval
                      </span>
                    ) : (
                      <span className="text-xs" style={{ color: 'var(--amber)' }}>
                        Order #{orderNumber} awaiting acceptance
                      </span>
                    ),
                  });
                } else if (order.status === 'confirmed') {
                  events.push({
                    id: `confirmed-${order.id}`,
                    time: new Date(order.approved_at || order.updated_at || order.created_at),
                    icon: <CheckCircle size={14} className="text-green-400" />,
                    message: <span className="text-xs" style={{ color: 'var(--muted)' }}>Order #{orderNumber} approved · {tempFormatCurrency(order.total)}</span>,
                  });
                }
              });

              payments.filter(p => p.status === 'success').forEach(payment => {
                events.push({
                  id: `payment-${payment.id}`,
                  time: new Date(payment.created_at),
                  icon: <CreditCard size={14} className="text-emerald-400" />,
                  message: <span className="text-xs" style={{ color: 'var(--muted)' }}>Payment received · {tempFormatCurrency(payment.amount)}</span>,
                });
              });
              
              telegramMessages.filter(m => m.initiated_by === 'staff').forEach(msg => {
                events.push({
                  id: `msg-${msg.id}`,
                  time: new Date(msg.created_at),
                  icon: <MessageCircle size={14} className="text-blue-400" />,
                  message: <span className="text-xs" style={{ color: 'var(--cream)' }}>Staff: {msg.message}</span>,
                });
              });

              // System messages: staff_assigned, acknowledged
              telegramMessages.filter(m => m.initiated_by === 'system').forEach(msg => {
                const meta = (msg as any).message_metadata || {};
                if (meta.event === 'staff_assigned') {
                  events.push({
                    id: `assigned-${msg.id}`,
                    time: new Date(msg.created_at),
                    icon: <UserCheck size={14} className="text-green-400" />,
                    message: <span className="text-xs" style={{ color: 'var(--muted)' }}>You are being served by <span style={{ color: 'var(--cream)' }}>{meta.staff_name || 'staff'}</span> 👋</span>,
                  });
                }
                if (msg.status === 'acknowledged') {
                  events.push({
                    id: `ack-${msg.id}`,
                    time: new Date(msg.created_at),
                    icon: <CheckCircle size={14} className="text-green-400" />,
                    message: <span className="text-xs" style={{ color: 'var(--muted)' }}>Waiter confirmed — help is on the way</span>,
                  });
                }
              });
              
              events.sort((a, b) => b.time.getTime() - a.time.getTime());
              
              if (events.length === 0) {
                return <div className="text-center py-4"><p className="text-xs" style={{ color: 'var(--muted)' }}>No activity yet</p></div>;
              }
              
              return events.map(event => (
                <div key={event.id} className="flex items-start gap-2 py-1">
                  <div className="mt-0.5 flex-shrink-0">{event.icon}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="text-xs font-mono" style={{ color: 'rgba(0,0,0,0.3)' }}>
                        {event.time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {event.message}
                    </div>
                  </div>
                </div>
              ));
            })()}
          </div>
        </div>

          {/* Menu Section */}
      {!venueControls.showCustomerMenu ? (
        <div ref={menuRef} className="px-4 mt-4 mb-4">
          <div className="flex items-center justify-center py-10">
            <div className="text-center max-w-xs">
              <UtensilsCrossed size={28} className="mx-auto mb-3 text-gray-400" />
              <p className="text-gray-600 text-sm">The menu for this venue is not shown in the app right now. Please ask staff for the menu.</p>
            </div>
          </div>
        </div>
      ) : loading ? (
        <div className="px-4 mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="text-center">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#FF0000] mx-auto mb-3"></div>
              <p className="text-gray-500 text-sm">Loading menu...</p>
            </div>
          </div>
        </div>
      ) : showStaticMenu ? (
        <div ref={menuRef} className="px-4 mt-4 mb-4">
          <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">MENU</h2>
          {staticMenuType === 'slideshow' && slideshowImages.length > 0 ? (
            <div className="flex flex-col gap-3">
              {slideshowImages.map((url, i) => (
                <div
                  key={i}
                  className="w-full overflow-hidden rounded-lg border border-gray-100 shadow-sm"
                  style={{ aspectRatio: '9 / 16', backgroundColor: '#000' }}
                >
                  <img src={url} alt={`Menu page ${i + 1}`} className="w-full h-full object-contain" />
                </div>
              ))}
            </div>
          ) : staticMenuUrl ? (
            staticMenuType === 'pdf' ? (
              <iframe src={staticMenuUrl} title="Venue menu" className="w-full h-[70vh] rounded-lg border border-gray-100" />
            ) : (
              <img src={staticMenuUrl} alt="Venue menu" className="w-full h-auto rounded-lg border border-gray-100 shadow-sm" />
            )
          ) : (
            <div className="flex items-center justify-center py-12">
              <div className="text-center max-w-xs">
                <UtensilsCrossed size={28} className="mx-auto mb-3 text-gray-400" />
                <p className="text-gray-600 text-sm">This venue&apos;s menu is available at the venue. Please ask staff for the menu.</p>
              </div>
            </div>
          )}
        </div>
      ) : sortedProducts.length === 0 ? (
        <div className="px-4 mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="text-center">
              <p className="text-gray-500 text-sm">No products available</p>
            </div>
          </div>
        </div>
      ) : (
        <div ref={menuRef} className="px-4 mt-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">MENU</h2>
          </div>

          {menuCollapsed ? (
            <button
              onClick={() => setMenuCollapsed(false)}
              className="w-full flex items-center justify-between rounded-xl px-4 py-3.5 transition-colors"
              style={{
                backgroundColor: 'rgba(0,0,0,0.04)',
                border: '1px solid rgba(0,0,0,0.08)',
              }}
            >
              <span className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--cream)' }}>
                <ChevronDown size={16} style={{ color: 'var(--amber)' }} />
                Browse Menu
              </span>
              <span className="text-xs" style={{ color: 'var(--muted)' }}>{barProducts.length} items</span>
            </button>
          ) : (
          <>
            {/* Search — quickly find a drink or dish by name */}
            <div className="relative mb-3">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'rgba(0,0,0,0.35)' }} />
              <input
                type="text"
                value={menuSearch}
                onChange={(e) => { setMenuSearch(e.target.value); setShowMenuSuggestions(true); }}
                onFocus={() => setShowMenuSuggestions(true)}
                onBlur={() => setTimeout(() => setShowMenuSuggestions(false), 150)}
                placeholder="Search drinks"
                className="w-full rounded-lg pl-9 pr-3 py-2 text-sm outline-none transition-colors"
                style={{
                  backgroundColor: 'rgba(0,0,0,0.05)',
                  border: '1px solid rgba(0,0,0,0.08)',
                  color: 'var(--cream)',
                }}
              />
              {menuSearch && (
                <button
                  onClick={() => setMenuSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-white/10"
                  aria-label="Clear search"
                >
                  <X size={14} style={{ color: 'rgba(0,0,0,0.5)' }} />
                </button>
              )}

              {/* Suggestions pinned under the search bar. Tapping one opens the
                  same product detail the card in the grid would. */}
              {showMenuSuggestions && menuSuggestions.length > 0 && (
                <div
                  className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl shadow-2xl"
                  style={{
                    backgroundColor: '#16162c',
                    border: '1px solid rgba(0,0,0,0.12)',
                  }}
                >
                  {menuSuggestions.map((bp) => {
                    const imageUrl = getDisplayImage(bp.product);
                    return (
                      <button
                        key={bp.id}
                        onClick={() => {
                          setShowMenuSuggestions(false);
                          openProductDetail(bp, bp.sale_price, false);
                        }}
                        className="flex w-full items-center gap-3 px-2.5 py-2 text-left transition-colors hover:bg-white/5 active:scale-[0.99]"
                        style={{ borderBottom: '1px solid rgba(0,0,0,0.06)' }}
                      >
                        <div
                          className="h-9 w-9 shrink-0 overflow-hidden rounded-lg"
                          style={{ backgroundColor: 'rgba(0,0,0,0.06)' }}
                        >
                          {imageUrl ? (
                            <img src={imageUrl} alt={bp.product?.name} className="h-full w-full object-cover" />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center">
                              <Martini size={14} style={{ color: 'rgba(0,0,0,0.25)' }} />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm" style={{ color: 'var(--cream)' }}>
                            {bp.product?.name}
                          </p>
                          {bp.product?.category && (
                            <p className="truncate text-[11px]" style={{ color: 'var(--muted)' }}>
                              {bp.product.category}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 text-sm font-semibold text-[#FF0000]">
                          {tempFormatCurrency(bp.sale_price)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {categoryOptions.length > 1 && (
              <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-2 -mx-1 px-1">
                {categoryOptions.map((cat) => {
                  const Icon = getCategoryIcon(cat);
                  return (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                        selectedCategory === cat
                          ? 'bg-[#FF0000] text-white'
                          : 'bg-white bg-opacity-10 text-gray-300 hover:bg-opacity-20'
                      }`}
                    >
                      <Icon size={12} />
                      {cat}
                    </button>
                  );
                })}
              </div>
            )}

            {(() => {
            // Group products by category. Food is grouped by the venue's
            // user-defined categories (bar_categories, in bar-defined order);
            // drinks keep their product category.
            const foodCategoryNames = barCategories
              .filter((c) => c.kind === 'food')
              .sort((a, b) => a.sort_order - b.sort_order)
              .map((c) => c.name);
            const hasDefinedFoodCategories = foodCategoryNames.length > 0;
            const foodCatSet = new Set(foodCategoryNames);

            // Apply search query, then category filter, preserving food-first order
            const q = menuSearch.trim().toLowerCase();
            const searched = q
              ? sortedProducts.filter(bp =>
                  (bp.product?.name || '').toLowerCase().includes(q) ||
                  (bp.product?.description || '').toLowerCase().includes(q) ||
                  (bp.product?.category || '').toLowerCase().includes(q))
              : sortedProducts;
            const displayProducts = selectedCategory === 'All'
              ? (q
                  // Searching: show matches across food AND drinks.
                  ? searched
                  // Not searching: hide drinks — they are found via the search box.
                  // (Drinks remain reachable by tapping a specific category chip.)
                  : searched.filter(bp => !isDrinkProduct(bp.product)))
              : searched.filter(bp => bp.product?.category === selectedCategory);

            if (displayProducts.length === 0) {
              return (
                <div className="text-center py-10" style={{ color: 'rgba(0,0,0,0.4)' }}>
                  <p className="text-sm">No matches{menuSearch.trim() ? ` for "${menuSearch.trim()}"` : ''}</p>
                  <p className="text-xs mt-1" style={{ color: 'rgba(0,0,0,0.35)' }}>
                    Can&apos;t find it? We may still have it — just ask your waiter.
                  </p>
                  <div className="mt-3 flex flex-col items-center gap-2">
                    {menuSearch.trim() && (
                      <button
                        onClick={() => setMenuSearch('')}
                        className="text-xs px-3 py-1.5 rounded-full"
                        style={{ backgroundColor: 'rgba(0,0,0,0.06)', color: 'var(--cream)', border: '1px solid rgba(0,0,0,0.1)' }}
                      >
                        Clear search
                      </button>
                    )}
                    <button
                      onClick={sendWaiterAlert}
                      className="text-xs px-4 py-2 rounded-full font-medium"
                      style={{ backgroundColor: 'var(--amber)', color: '#000000', border: 'none', cursor: 'pointer' }}
                    >
                      <Bell size={13} style={{ display: 'inline-block', verticalAlign: '-2px', marginRight: '0.3rem' }} />
                      Ask the waiter
                    </button>
                  </div>
                </div>
              );
            }

            const categoryGroups: Record<string, BarProduct[]> = {};
            const categoryOrder: string[] = [];
            displayProducts.forEach((bp) => {
              const isDrink = isDrinkProduct(bp.product);
              const rawCat = bp.product?.category || 'Other';
              const cat = (!isDrink && hasDefinedFoodCategories)
                ? (foodCatSet.has(rawCat) ? rawCat : 'Other')
                : rawCat;
              if (!categoryGroups[cat]) {
                categoryGroups[cat] = [];
                categoryOrder.push(cat);
              }
              categoryGroups[cat].push(bp);
            });

            // Reorder: user-defined food categories first (bar order),
            // then 'Other', then drink categories.
            if (hasDefinedFoodCategories) {
              const ordered: string[] = [];
              foodCategoryNames.forEach((name) => { if (categoryGroups[name]) ordered.push(name); });
              if (categoryGroups['Other']) ordered.push('Other');
              categoryOrder.forEach((cat) => { if (!ordered.includes(cat)) ordered.push(cat); });
              categoryOrder.splice(0, categoryOrder.length, ...ordered);
            }

            const computePrice = (bp: BarProduct) => {
              return { displayPrice: bp.sale_price, showStrikethrough: false, totalDiscountPct: 0 };
            };

            return (
              <div className="flex flex-col gap-4">
                {categoryOrder.map((cat) => {
                  const items = categoryGroups[cat];
                  const isBeverage = isDrinkProduct(items[0]?.product) && !isCocktailProduct(items[0]?.product);
                  const isCocktail = isCocktailProduct(items[0]?.product);
                  const IconComponent = getCategoryIcon(cat);

                  return (
                    <div key={cat}>
                      {/* Category header */}
                      <div className="flex items-center gap-2 mb-2">
                        <IconComponent size={14} className="text-gray-500" />
                        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{cat}</h3>
                      </div>

                      {/* Beverages (supplier drinks): compact list, no images */}
                      {isBeverage && (
                        <div className="flex flex-col divide-y divide-white/10 rounded-lg border border-white/10 overflow-hidden" style={{ backgroundColor: 'rgba(0,0,0,0.04)' }}>
                          {items.map((bp) => {
                            const { displayPrice, showStrikethrough } = computePrice(bp);
                            return (
                              <button
                                key={bp.id}
                                onClick={() => addToCartAndFocus(bp, displayPrice)}
                                className="flex items-center justify-between px-3 py-2.5 hover:bg-white/5 active:bg-white/10 transition-colors text-left"
                              >
                                <span className="flex-1 mr-2 min-w-0">
                                  <span className="flex items-center gap-1">
                                    <span className="text-sm text-black font-medium truncate">
                                      {bp.product?.name}
                                    </span>
                                    {bp.is_promo && <PromoChip />}
                                  </span>
                                  {bp.product?.description && (
                                    <span className="block text-xs text-gray-400 truncate mt-0.5">
                                      {bp.product.description}
                                    </span>
                                  )}
                                </span>
                                <div className="flex items-baseline gap-1.5 flex-shrink-0">
                                  {showStrikethrough && (
                                    <span className="text-gray-500 text-xs line-through">
                                      {tempFormatCurrency(bp.sale_price)}
                                    </span>
                                  )}
                                  <span className="text-[#FF0000] text-sm font-semibold">
                                    {tempFormatCurrency(displayPrice)}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Cocktails (crafted): treated as food — photo cards + preview */}
                      {isCocktail && (
                        <div className="flex flex-col gap-3">
                          {items.map((bp) => {
                            const { displayPrice, showStrikethrough } = computePrice(bp);
                            const imageUrl = getDisplayImage(bp.product);
                            return (
                              <button
                                key={bp.id}
                                onClick={() => openProductDetail(bp, displayPrice, showStrikethrough)}
                                className="flex flex-col overflow-hidden rounded-xl active:scale-95 transition-transform text-left"
                                style={{ backgroundColor: 'rgba(0,0,0,0.04)', border: '1px solid rgba(0,0,0,0.08)' }}
                              >
                                <div className="w-full overflow-hidden" style={{ backgroundColor: 'rgba(0,0,0,0.03)' }}>
                                  {imageUrl ? (
                                    <img src={imageUrl} alt={bp.product?.name} className="block w-full h-auto" loading="lazy" />
                                  ) : (
                                    <div className="w-full aspect-[3/2] flex items-center justify-center">
                                      <Martini size={32} style={{ color: 'rgba(0,0,0,0.18)' }} />
                                    </div>
                                  )}
                                </div>
                                <div className="p-3 flex flex-col gap-0.5">
                                  <span className="text-black text-base font-medium leading-tight line-clamp-2">
                                    {bp.product?.name}
                                    {bp.is_promo && <PromoChip />}
                                  </span>
                                  {bp.product?.description && (
                                    <p className="text-xs text-gray-400 line-clamp-3">{bp.product.description}</p>
                                  )}
                                  <div className="flex items-baseline gap-1.5 flex-wrap mt-1">
                                    {showStrikethrough && (
                                      <span className="text-gray-500 text-xs line-through">
                                        {tempFormatCurrency(bp.sale_price)}
                                      </span>
                                    )}
                                    <span className="text-[#FF0000] text-base font-semibold">
                                      {tempFormatCurrency(displayPrice)}
                                    </span>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Food: single-column cards, rectangular image */}
                      {!isBeverage && !isCocktail && (
                        <div className="flex flex-col gap-3">
                          {items.map((bp) => {
                            const { displayPrice, showStrikethrough } = computePrice(bp);
                            const imageUrl = getDisplayImage(bp.product);
                            return (
                              <button
                                key={bp.id}
                                onClick={() => openProductDetail(bp, displayPrice, showStrikethrough)}
                                className="flex flex-col overflow-hidden rounded-xl active:scale-95 transition-transform text-left"
                                style={{ backgroundColor: 'rgba(0,0,0,0.04)', border: '1px solid rgba(0,0,0,0.08)' }}
                              >
                                <div className="w-full overflow-hidden" style={{ backgroundColor: 'rgba(0,0,0,0.03)' }}>
                                  {imageUrl ? (
                                    <img src={imageUrl} alt={bp.product?.name} className="block w-full h-auto" loading="lazy" />
                                  ) : (
                                    <div className="w-full aspect-[3/2] flex items-center justify-center">
                                      <Package size={32} style={{ color: 'rgba(0,0,0,0.18)' }} />
                                    </div>
                                  )}
                                </div>
                                <div className="p-3 flex flex-col gap-0.5">
                                  <span className="text-black text-base font-medium leading-tight line-clamp-2">
                                    {bp.product?.name}
                                    {bp.is_promo && <PromoChip />}
                                  </span>
                                  {bp.product?.description && (
                                    <p className="text-xs text-gray-400 line-clamp-3">{bp.product.description}</p>
                                  )}
                                  <div className="flex items-baseline gap-1.5 flex-wrap mt-1">
                                    {showStrikethrough && (
                                      <span className="text-gray-500 text-xs line-through">
                                        {tempFormatCurrency(bp.sale_price)}
                                      </span>
                                    )}
                                    <span className="text-[#FF0000] text-base font-semibold">
                                      {tempFormatCurrency(displayPrice)}
                                    </span>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}
          </>
          )}
        </div>
      )}

      {/* Two-tap ordering guide — shown once per session */}
      {showMenuTapHint && (
        <div
          className="fixed inset-0 z-[9995] flex items-end justify-center"
          style={{ backgroundColor: 'rgba(0,0,0,0.65)', padding: '1rem' }}
          onClick={() => setShowMenuTapHint(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl p-5"
            style={{ backgroundColor: 'var(--ink2)', border: '1px solid var(--amber-border)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 mb-3">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-full" style={{ backgroundColor: 'var(--amber)', color: 'var(--ink)' }}>
                <ShoppingCart size={16} />
              </span>
              <h3 style={{ fontWeight: 700, color: 'var(--cream)' }}>Order in two taps</h3>
            </div>
            <ol style={{ margin: 0, paddingLeft: '1.1rem', color: 'var(--cream)', fontSize: '0.9rem', lineHeight: 1.9 }}>
              <li>Tap a <strong>dish</strong> to view it full screen — <strong>drinks add straight to your cart</strong>.</li>
              <li>Tap <strong>Add to order</strong> to send a dish to your cart.</li>
            </ol>
            <button
              onClick={() => setShowMenuTapHint(false)}
              style={{ width: '100%', marginTop: '1rem', padding: '0.75rem', border: 'none', borderRadius: '0.75rem', fontWeight: 600, color: 'var(--ink)', backgroundColor: 'var(--amber)', cursor: 'pointer' }}
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Full-screen product preview — Add to order button adds to cart */}
      {productModal && (() => {
        const { bp, price, strikethrough } = productModal;
        const p = bp.product;
        const imageUrl = getDisplayImage(p);
        const IconComponent = getCategoryIcon(p?.category || 'Other');
        return (
          <div
            className="fixed inset-0 z-[9996] flex flex-col"
            style={{ backgroundColor: 'rgba(0,0,0,0.96)' }}
          >
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-xs" style={{ color: 'rgba(255,255,255,0.6)' }}>
                {p?.category || 'Item'}
              </span>
              <button
                onClick={() => setProductModal(null)}
                className="p-1.5 rounded-full transition-colors"
                aria-label="Close preview"
                style={{ color: '#FFFFFF', backgroundColor: 'rgba(255,255,255,0.12)' }}
              >
                <X size={24} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto scrollbar-hide px-4 flex items-center justify-center">
              {imageUrl ? (
                <div className="w-full overflow-hidden rounded-2xl" style={{ height: '55vh' }}>
                  <img
                    src={imageUrl}
                    alt={p?.name}
                    className="block h-full w-full"
                    style={{ objectFit: 'contain' }}
                  />
                </div>
              ) : (
                <div className="w-full aspect-[16/9] rounded-2xl flex items-center justify-center" style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}>
                  {IconComponent ? <IconComponent size={64} style={{ color: 'rgba(255,255,255,0.35)' }} /> : <Package size={64} style={{ color: 'rgba(255,255,255,0.35)' }} />}
                </div>
              )}
            </div>

            <div
              className="px-5 pt-4 pb-6 text-center"
              style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.9), transparent)' }}
            >
              <h3 style={{ color: '#FFFFFF', fontSize: '1.25rem', fontWeight: 700 }}>
                {p?.name}
                {bp?.is_promo && <PromoChip />}
              </h3>
              {p?.description && (
                <p className="mt-1 text-sm" style={{ color: 'rgba(255,255,255,0.72)' }}>{p.description}</p>
              )}
              <div className="flex items-baseline justify-center gap-2 mt-2">
                {strikethrough && (
                  <span className="text-sm line-through" style={{ color: 'rgba(255,255,255,0.5)' }}>
                    {tempFormatCurrency(bp.sale_price)}
                  </span>
                )}
                <span style={{ color: 'var(--amber)', fontSize: '1.375rem', fontWeight: 800 }}>
                  {tempFormatCurrency(price)}
                </span>
              </div>
              <button
                onClick={addFromProductModal}
                className="w-full mt-4 py-3.5 rounded-xl font-semibold flex items-center justify-center gap-2 transition-colors"
                style={{ backgroundColor: 'var(--amber)', color: 'var(--ink)', cursor: 'pointer', border: 'none' }}
              >
                <ShoppingCart size={18} />
                Add to order
              </button>
            </div>
          </div>
        );
      })()}

      {/* Cart Section */}
      {cart.length > 0 && (
        <div ref={cartRef} className="p-4 mb-4">
          <div className="mb-3">
            <h2 className="text-xs font-semibold text-[#FF0000] uppercase tracking-wide">YOUR CART</h2>
          </div>

          <div className="rounded-xl shadow-sm overflow-hidden" style={{ backgroundColor: 'var(--ink)', border: '1px solid rgba(0,0,0,0.08)' }}>
            <div className="bg-gradient-to-r from-[#FF0000] to-[#CC0000] p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <ShoppingCart size={20} className="text-white" />
                  <div>
                    <h3 className="font-bold text-lg text-white">Cart Items</h3>
                    <p className="text-sm text-white/80">{cartCount} items • {tempFormatCurrency(cartTotal)}</p>
                  </div>
                </div>
                <button
                  onClick={() => setCart([])}
                  className="p-2 bg-black/25 rounded-lg hover:bg-black/40 transition-colors"
                  title="Clear cart"
                >
                  <X size={18} className="text-white" />
                </button>
              </div>
            </div>

            <div className="p-4 space-y-3 max-h-64 overflow-y-auto scrollbar-hide">
              {cart.map((item, index) => (
                <div key={`cart-item-${index}`} className="rounded-lg" style={{ backgroundColor: 'rgba(0,0,0,0.04)', border: '1px solid rgba(0,0,0,0.08)' }}>
                  <div className="flex items-center justify-between p-3">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium" style={{ color: 'var(--cream)' }}>{item.name}</span>
                      </div>
                      <p className="text-sm text-[#FF0000]">{tempFormatCurrency(item.price)} each</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-2 rounded-lg" style={{ backgroundColor: 'rgba(0,0,0,0.06)', border: '1px solid rgba(0,0,0,0.12)' }}>
                        <button
                          onClick={() => updateCartQuantity(index, -1)}
                          className="p-2 hover:bg-[rgba(0,0,0,0.1)] transition-colors"
                        >
                          <Minus size={16} className="text-[#CC0000]" />
                        </button>
                        <span className="font-bold w-8 text-center" style={{ color: 'var(--cream)' }}>{item.quantity}</span>
                        <button
                          onClick={() => updateCartQuantity(index, 1)}
                          className="p-2 hover:bg-[rgba(0,0,0,0.1)] transition-colors"
                        >
                          <Plus size={16} className="text-[#CC0000]" />
                        </button>
                      </div>
                      <button
                        onClick={() => {
                          const newCart = cart.filter((_, idx) => idx !== index);
                          setCart(newCart);
                          sessionStorage.setItem('cart', JSON.stringify(newCart));
                        }}
                        className="p-2 bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
                        title="Remove from cart"
                      >
                        <X size={18} className="text-white" />
                      </button>
                    </div>
                  </div>
                  
                  {isDrinkItem(item) && (
                    <div className="px-3 pb-3">
                      <div className="p-2 rounded-lg" style={{ backgroundColor: 'rgba(59,130,246,0.1)', border: '1px solid rgba(59,130,246,0.3)' }}>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={notColdPreferences[`cart-item-${index}`] || false}
                            onChange={() => toggleNotCold(`cart-item-${index}`)}
                            className="w-4 h-4 accent-[#FF0000]"
                          />
                          <span className="text-sm font-medium" style={{ color: '#93c5fd' }}>Not Cold</span>
                          <span className="text-xs" style={{ color: 'rgba(147,197,253,0.7)' }}>(serve at room temperature)</span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="p-4" style={{ borderTop: '1px solid rgba(0,0,0,0.08)', backgroundColor: 'rgba(0,0,0,0.02)' }}>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <p className="text-sm text-[#FF0000]">Total</p>
                  <p className="text-2xl font-bold" style={{ color: 'var(--cream)' }}>{tempFormatCurrency(cartTotal)}</p>
                </div>
                <button
                  onClick={confirmOrder}
                  disabled={submittingOrder || cart.length === 0}
                  className="bg-[#FF0000] text-white px-6 py-3 rounded-lg font-semibold hover:bg-[#CC0000] disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  {submittingOrder ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                      Sending...
                    </>
                  ) : (
                    <>
                      <Send size={18} />
                      Send Order
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Cart Button */}
      {cart.length > 0 && (
        <button
          onClick={toggleCart}
          className="fixed bottom-24 right-6 z-50 bg-gradient-to-br from-blue-600 to-indigo-700 text-white rounded-full w-14 h-14 flex items-center justify-center shadow-lg hover:from-blue-700 hover:to-indigo-800 hover:scale-110 active:scale-95 transition-all duration-200 animate-bounce-once"
          style={{ 
            animation: 'bounceOnce 0.5s ease-out',
            boxShadow: '0 10px 25px -5px rgba(59, 130, 246, 0.5), 0 10px 10px -5px rgba(79, 70, 229, 0.2)'
          }}
        >
          <div className="relative">
            <ShoppingCart size={24} />
            <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs font-bold rounded-full w-6 h-6 flex items-center justify-center border-2 border-white shadow-md">
              {cartCount}
            </span>
          </div>
        </button>
      )}

      {/* Orders Section */}
      {orders.length > 0 && (
      <div ref={ordersRef} className="p-4" style={{ scrollMarginTop: '112px' }}>
        <div className="mb-3">
          <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">ORDER HISTORY</h2>
        </div>
        
        {orders.length > 0 && (
          <div className="flex items-center justify-between mb-4 rounded-lg p-4" style={{ backgroundColor: 'rgba(0,0,0,0.04)', border: '1px solid rgba(0,0,0,0.06)' }}>
            <div>
              <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">Last Order</p>
              <p className="text-2xl font-bold text-black">{tempFormatCurrency(lastOrderTotal)}</p>
              <p className="text-xs text-gray-600 mt-1">{lastOrderTime}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">Total Orders</p>
              <p className="text-2xl font-bold text-[#FF0000]">{tempFormatCurrency(tabTotal)}</p>
              <p className="text-xs text-transparent mt-1">-</p>
            </div>
          </div>
        )}
        <div className="rounded-lg p-4 space-y-0" style={{ backgroundColor: 'rgba(0,0,0,0.04)', border: '1px solid rgba(0,0,0,0.06)' }}>
          {orders.length === 0 ? (
            <div className="text-center py-8 text-gray-500"><p>No orders yet</p></div>
          ) : (
            orders.filter(order => order.status !== 'cancelled').map((order, index) => {
              const items = typeof order.items === 'string' ? JSON.parse(order.items) : order.items;
              const initiatedBy = order.initiated_by || 'customer';
              const isStaffOrder = initiatedBy === 'staff';
              const needsApproval = order.status === 'pending' && isStaffOrder;
              const orderNumber = order.order_number || '?';
              
              return (
                <div key={order.id}>
                  <div className="py-4">
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-baseline gap-2">
                        <span className="text-sm font-medium" style={{ color: 'var(--cream)' }}>Order #{orderNumber}</span>
                        <span className="text-xs text-gray-400">{timeAgo(order.created_at)}</span>
                      </div>
                      <p className="text-sm font-medium" style={{ color: 'var(--cream)' }}>{tempFormatCurrency(order.total)}</p>
                    </div>
                    <div className="space-y-1">
                      {items.map((item: any, i: number) => (
                        <div key={i} className="flex justify-between">
                          <p className="text-xs" style={{ color: 'var(--muted)' }}>{item.quantity}x {item.name}</p>
                          <p className="text-xs" style={{ color: 'var(--muted)' }}>{tempFormatCurrency(item.total)}</p>
                        </div>
                      ))}
                    </div>
                    {needsApproval && (
                      <div className="bg-yellow-50 border-2 border-yellow-300 rounded-lg p-4 mt-3">
                        <div className="flex items-start gap-2 mb-3">
                          <UserCog size={20} className="text-yellow-700 flex-shrink-0 mt-0.5" />
                          <div>
                            <p className="text-sm font-semibold text-yellow-900 mb-1">Staff Member Added This Order</p>
                            <p className="text-xs text-yellow-800">Please review and approve or reject</p>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button onClick={() => handleApproveOrder(order.id)} disabled={approvingOrder === order.id} className="flex-1 bg-green-500 text-white py-3 rounded-lg text-sm font-semibold hover:bg-green-600 disabled:bg-gray-300 flex items-center justify-center gap-2">
                            <ThumbsUp size={16} />
                            {approvingOrder === order.id ? 'Approving...' : 'Approve'}
                          </button>
                          <button onClick={() => handleRejectOrder(order.id)} disabled={approvingOrder === order.id} className="flex-1 bg-red-500 text-white py-3 rounded-lg text-sm font-semibold hover:bg-red-600 disabled:bg-gray-300 flex items-center justify-center gap-2">
                            <X size={16} />
                            {approvingOrder === order.id ? 'Rejecting...' : 'Reject'}
                          </button>
                        </div>
                      </div>
                    )}
                    {order.status === 'pending' && !isStaffOrder && (
                      <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-2 mt-3">
                        <p className="text-xs text-yellow-700 flex items-center gap-1">
                          <Clock size={12} />
                          Waiting for staff confirmation...
                        </p>
                      </div>
                    )}
                  </div>
                  {index < orders.length - 1 && (
                    <div className="border-b" style={{ borderColor: 'rgba(0,0,0,0.06)' }}></div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
      )}

      {/* Payment Section */}
      {balance > 0 && (
        <div ref={paymentRef} className="p-4" style={{ scrollMarginTop: '112px' }}>
          <div className="mb-3">
            <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">PAYMENT</h2>
          </div>

          <div
            className="rounded-2xl p-5 text-center"
            style={{ backgroundColor: 'var(--amber)', color: '#000000' }}
          >
            <p className="text-xs font-semibold uppercase tracking-wide" style={{ opacity: 0.6 }}>Your bill</p>
            <p className="text-4xl font-bold my-2">{tempFormatCurrency(balance)}</p>
            <button
              onClick={() => openPayInstructions()}
              className="w-full py-3.5 rounded-xl font-semibold"
              style={{ backgroundColor: '#000000', color: 'var(--amber)', cursor: 'pointer', border: 'none' }}
            >
              Close tab & pay
            </button>
            <p className="text-[11px] mt-2" style={{ opacity: 0.6 }}>
              The venue confirms your payment and closes the tab.
            </p>
          </div>

          {payments.filter((p: any) => p.status === 'success').length > 0 && (
            <div className="mt-4 rounded-xl p-4" style={{ backgroundColor: 'rgba(0,0,0,0.04)', border: '1px solid rgba(0,0,0,0.06)' }}>
              {payments
                .filter((p: any) => p.status === 'success')
                .map((payment: any, i: number) => (
                  <div key={payment.id || i} className="flex items-center justify-between py-1 text-sm">
                    <span style={{ color: 'var(--muted)' }}>Payment · {payment.method}</span>
                    <span style={{ color: 'var(--cream)' }}>{tempFormatCurrency(payment.amount)}</span>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
      
      {balance === 0 && orders.filter(order => order.status === 'confirmed').length > 0 && (
        <div className="p-4">
          <h2 className="text-2xl font-bold mb-4" style={{ color: 'var(--cream)' }}>All Paid! 🎉</h2>
          <div className="rounded-xl p-6 mb-4 text-center" style={{ backgroundColor: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)' }}>
            <div className="text-5xl mb-3">✓</div>
            <p className="text-lg font-bold mb-2" style={{ color: '#34d399' }}>Your tab is fully paid!</p>
            <p className="text-sm" style={{ color: 'var(--muted)' }}>You can close your tab or continue ordering</p>
          </div>
          <div className="space-y-3">
            <button
              onClick={() => handleCloseTab()}
              className="w-full text-white py-4 rounded-xl font-semibold shadow-lg flex items-center justify-center gap-2"
              style={{ backgroundColor: '#16a34a' }}
            >
              <CheckCircle size={20} />
              Close My Tab
            </button>
            <button
              onClick={() => menuRef.current?.scrollIntoView({ behavior: 'smooth' })} 
              className="w-full py-4 rounded-xl font-semibold"
              style={{ backgroundColor: 'rgba(0,0,0,0.08)', color: 'var(--cream)' }}
            >
              Order More Food
            </button>
          </div>
          <p className="text-xs text-center mt-4" style={{ color: 'rgba(0,0,0,0.35)' }}>
            💡 Tip: Close your tab when you're done to avoid confusion on your next visit
          </p>
        </div>
      )}
      
      {/* Scroll room so tapping Orders can bring ORDER HISTORY under the header */}
      <div aria-hidden="true" style={{ height: '60vh' }} />

      {/* Pay & close — payment instructions modal */}
      {showPayInstructions && (
        <div className="fixed inset-0 z-[9999] flex items-end justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }} onClick={() => setShowPayInstructions(false)}>
          <div
            className="w-full max-w-lg mx-auto rounded-t-3xl p-6 max-h-[82vh] overflow-y-auto scrollbar-hide"
            style={{ backgroundColor: '#FF0000', color: '#ffffff' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-xl font-bold mb-1">Close your tab</h2>
            <p className="text-sm mb-3" style={{ color: 'rgba(0,0,0,0.92)' }}>
              {balance > 0
                ? <>Your bill is <strong>{tempFormatCurrency(balance)}</strong>.</>
                : <>Your bill is fully paid.</>}{' '}
              Settle up and the venue will close the tab here.
            </p>

            <div className="space-y-2 mb-4">
              {(() => {
                const method = paymentSettings.customer_payment_method || 'cash';
                const info: Record<string, { title: string; body: React.ReactNode }> = {
                  cash: { title: 'Cash', body: 'Hand cash to your waiter or at the till.' },
                  paybill: {
                    title: 'M-Pesa · Paybill',
                    body: (
                      <>
                        Business number: <strong>{paymentSettings.mpesa_paybill || '—'}</strong>
                        <br />
                        Account: <strong>{paymentSettings.mpesa_account || '—'}</strong>
                      </>
                    ),
                  },
                  till: { title: 'M-Pesa · Till', body: <>Till number: <strong>{paymentSettings.mpesa_till || '—'}</strong></> },
                  pochi: { title: 'M-Pesa · Pochi', body: <>Pochi number: <strong>{paymentSettings.mpesa_pochi || '—'}</strong></> },
                  send_money: { title: 'M-Pesa · Send money', body: <>Send to: <strong>{paymentSettings.mpesa_number || '—'}</strong></> },
                };
                const m = info[method] || info.cash;
                return (
                  <div className="rounded-xl p-3 text-sm" style={{ backgroundColor: 'rgba(0,0,0,0.18)', color: '#000000' }}>
                    <p className="font-semibold mb-0.5">{m.title}</p>
                    <p style={{ color: 'rgba(0,0,0,0.95)' }}>{m.body}</p>
                    <p className="mt-2 font-medium" style={{ color: 'rgba(0,0,0,0.6)' }}>
                      Your payment will be confirmed by the manager, who will then close your tab.
                    </p>
                  </div>
                );
              })()}
            </div>

            <p className="text-xs mb-4" style={{ color: 'rgba(0,0,0,0.9)' }}>
              Payment confirmation and closing is done by the venue once they receive it.
            </p>

            <button
              onClick={() => setShowPayInstructions(false)}
              className="w-full py-3.5 rounded-xl font-semibold"
              style={{ backgroundColor: '#000000', color: '#ffffff', cursor: 'pointer', border: 'none' }}
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Acceptance Modal — amber panel, reversed text, shows accepted order */}
      {acceptanceModal.show && (
        <div className="fixed inset-0 z-[9999] flex items-end justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}>
          <div
            className="w-full max-w-lg mx-auto rounded-t-3xl p-6 max-h-[82vh] overflow-y-auto scrollbar-hide"
            style={{ backgroundColor: 'var(--amber)', color: '#000000' }}
          >
            <div className="text-center">
              <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-3" style={{ backgroundColor: 'rgba(26,26,46,0.12)' }}>
                <CheckCircle size={30} style={{ color: '#000000' }} />
              </div>
              <h2 className="text-xl font-bold mb-1">Order Accepted!</h2>
              <p className="text-sm" style={{ opacity: 0.75 }}>{acceptanceModal.message}</p>
              <p className="text-3xl font-bold mt-3">{formatCurrency(parseFloat(acceptanceModal.orderTotal || '0'))}</p>
            </div>

            {acceptanceModal.items && acceptanceModal.items.length > 0 && (
              <div className="mt-5 mb-4">
                <h3 className="text-sm font-semibold uppercase tracking-wide mb-2" style={{ opacity: 0.6 }}>Order details</h3>
                <div style={{ borderTop: '1px solid rgba(26,26,46,0.2)' }}>
                  {acceptanceModal.items.map((item, i) => (
                    <div key={i} className="flex items-center justify-between py-2 text-sm" style={{ borderBottom: '1px solid rgba(26,26,46,0.12)' }}>
                      <span className="font-medium">
                        {item.quantity}× {item.name}
                      </span>
                      <span className="font-semibold">{formatCurrency(item.total)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              onClick={() => setAcceptanceModal({ show: false, orderTotal: '', message: '' })}
              className="w-full py-3.5 rounded-xl font-semibold mt-2"
              style={{ backgroundColor: '#000000', color: 'var(--amber)', cursor: 'pointer', border: 'none' }}
            >
              OK
            </button>
          </div>
        </div>
      )}
      
      {/* Message Modal */}
      {showMessageModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <MessageCircle size={24} className="text-blue-500" />
                <h2 className="text-xl font-bold text-gray-900">Message Staff</h2>
              </div>
              <button onClick={() => setShowMessageModal(false)}>
                <X size={24} className="text-gray-400 hover:text-gray-600" />
              </button>
            </div>
            
            <div className="mb-4">
              <p className="text-sm text-gray-600 mb-3">
                Send a message to the staff about special requests, questions, or anything else you need.
              </p>
              
              <div className="grid grid-cols-2 gap-2 mb-4">
                <button
                  onClick={() => setMessageInput('Can I get some extra napkins?')}
                  className="text-xs p-2 bg-gray-100 rounded-lg hover:bg-gray-200 text-left"
                >
                  Extra napkins
                </button>
                <button
                  onClick={() => setMessageInput('Can we have the bill split?')}
                  className="text-xs p-2 bg-gray-100 rounded-lg hover:bg-gray-200 text-left"
                >
                  Split bill
                </button>
                <button
                  onClick={() => setMessageInput('Table needs cleaning')}
                  className="text-xs p-2 bg-gray-100 rounded-lg hover:bg-gray-200 text-left"
                >
                  Clean table
                </button>
                <button
                  onClick={() => setMessageInput('Can I get a recommendation?')}
                  className="text-xs p-2 bg-gray-100 rounded-lg hover:bg-gray-200 text-left"
                >
                  Recommendations
                </button>
              </div>
              
              <textarea
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                placeholder="Type your message here... (e.g., 'Can we get more water?', 'Special dietary request', etc.)"
                className="w-full h-32 p-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none resize-none"
                maxLength={500}
              />
              <div className="text-right mt-1">
                <span className={`text-xs ${messageInput.length > 450 ? 'text-red-500' : 'text-gray-400'}`}>
                  {messageInput.length}/500
                </span>
              </div>
            </div>
            
            <div className="flex gap-3">
              <button
                onClick={() => setShowMessageModal(false)}
                className="flex-1 py-3 bg-gray-200 text-gray-700 rounded-xl font-medium hover:bg-gray-300"
              >
                Cancel
              </button>
              <button
                onClick={sendTelegramMessage}
                disabled={!messageInput.trim() || sendingMessage}
                className="flex-1 py-3 bg-blue-500 text-white rounded-xl font-medium hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {sendingMessage ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                    Sending...
                  </>
                ) : (
                  <>
                    <Send size={18} />
                    Send Message
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* Message Sent Confirmation Modal */}
      {messageSentModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-8 max-w-sm w-full mx-4 text-center animate-fadeIn">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle size={32} className="text-green-500" />
            </div>
            <h3 className="text-xl font-bold text-gray-900 mb-2">Message Sent!</h3>
            <p className="text-gray-600 mb-4">
              Your message has been sent to staff. They will respond shortly.
            </p>
            <button
              onClick={() => setMessageSentModal(false)}
              className="w-full bg-green-500 text-white py-3 rounded-xl font-medium hover:bg-green-600"
            >
              Close
            </button>
          </div>
        </div>
      )}
      
      {/* Rejection Reason Modal */}
      {showRejectModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[60]">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full mx-4 animate-fadeIn">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-900">Reject Order</h3>
              <button
                onClick={() => setShowRejectModal(false)}
                className="p-2 hover:bg-gray-100 rounded-lg"
              >
                <X size={20} className="text-gray-500" />
              </button>
            </div>
            
            <p className="text-sm text-gray-600 mb-4">
              Please select a reason for rejecting this staff order:
            </p>
            
            <div className="space-y-2 mb-6">
              {rejectionReasons.map((reason) => (
                <label
                  key={reason.value}
                  className="flex items-center gap-3 p-3 border-2 border-gray-200 rounded-lg cursor-pointer hover:border-[#FF9E7A] transition-colors"
                >
                  <input
                    type="radio"
                    name="rejectionReason"
                    value={reason.value}
                    checked={selectedRejectionReason === reason.value}
                    onChange={(e) => setSelectedRejectionReason(e.target.value)}
                    className="w-4 h-4 text-[#FFF3F0]0 focus:ring-[#FF0000]"
                  />
                  <span className="text-sm text-gray-700">{reason.label}</span>
                </label>
              ))}
            </div>
            
            <div className="flex gap-2">
              <button
                onClick={() => setShowRejectModal(false)}
                className="flex-1 px-4 py-3 border-2 border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmRejectOrder}
                disabled={!selectedRejectionReason || approvingOrder === rejectingOrderId}
                className="flex-1 bg-red-500 text-white px-4 py-3 rounded-lg font-medium hover:bg-red-600 disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {approvingOrder === rejectingOrderId ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                    Rejecting...
                  </>
                ) : (
                  'Reject Order'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* New Message Alert */}
      {newMessageAlert && (
        <div className="fixed top-4 right-4 z-50 animate-slideIn">
          <div className={`rounded-xl shadow-lg p-4 max-w-sm ${
            newMessageAlert.type === 'acknowledged' ? 'bg-blue-500 text-white' :
            newMessageAlert.type === 'completed' ? 'bg-green-500 text-white' :
            'bg-yellow-500 text-white'
          }`}>
            <div className="flex items-center gap-3">
              <div className="bg-white bg-opacity-20 rounded-full p-2">
                {newMessageAlert.type === 'acknowledged' ? (
                  <CheckCircle size={20} />
                ) : (
                  <AlertCircle size={20} />
                )}
              </div>
              <div className="flex-1">
                <p className="font-semibold">{newMessageAlert.message}</p>
                <p className="text-xs opacity-90">{timeAgo(newMessageAlert.timestamp)}</p>
              </div>
              <button
                onClick={() => setNewMessageAlert(null)}
                className="p-1 bg-white bg-opacity-20 rounded-lg hover:bg-opacity-30"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* Close Tab Section — removed (duplicate of payment success view Close My Tab) */}
      
      {/* Promo modal */}
      {showPromoModal && (
        <div className="fixed inset-0 z-[9999] flex items-end justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }} onClick={() => setShowPromoModal(false)}>
          <div
            className="w-full max-w-md rounded-t-2xl p-5 pb-8 scrollbar-hide"
            style={{ backgroundColor: '#15171c', maxHeight: '75vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Gift size={18} className="text-amber-400" />
                Offers for you
              </h2>
              <button
                onClick={() => setShowPromoModal(false)}
                aria-label="Close promotions"
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
                  padding: '0.35rem 0.65rem', borderRadius: '999px',
                  background: 'rgba(255,255,255,0.14)', border: 'none',
                  color: '#ffffff', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                }}
              >
                <X size={16} style={{ color: '#ffffff' }} /> Close
              </button>
            </div>

            {redeemedPromo && (
              <div className="mb-3 rounded-xl p-3 text-sm" style={{ backgroundColor: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.3)' }}>
                <p className="font-semibold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle size={14} />
                  {redeemedPromo.name} applied — {redeemedPromo.percentage}% off your order.
                </p>
              </div>
            )}

            {promoError && (
              <div className="mb-3 rounded-xl p-3 text-sm" style={{ backgroundColor: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.3)' }}>
                <p className="font-semibold" style={{ color: '#fca5a5' }}>{promoError}</p>
              </div>
            )}

            {promosLoading ? (
              <div className="flex items-center justify-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-amber-400"></div>
              </div>
            ) : eligiblePromos.length === 0 ? (
              <div className="text-center py-12">
                <Gift size={28} className="mx-auto mb-3" style={{ color: 'rgba(255,255,255,0.35)' }} />
                <p className="text-sm" style={{ color: 'rgba(255,255,255,0.7)' }}>No active offers right now — check back soon.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {eligiblePromos.map((promo: any) => (
                  <div key={promo.id} className="rounded-xl p-4" style={{ backgroundColor: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)' }}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-white text-sm">{promo.name}</p>
                        {promo.description ? (
                          <p className="text-xs mt-1" style={{ color: 'rgba(255,255,255,0.72)' }}>{promo.description}</p>
                        ) : null}
                        <p className="text-xs mt-1.5 font-medium text-amber-400">
                          <Tag size={12} className="inline mr-1" />
                          {formatPromoBenefit(promo, favouriteDrink ?? undefined)}
                        </p>
                      </div>
                      <button
                        onClick={() => handleRedeemPromo(promo)}
                        disabled={redeemingPromoId === promo.id}
                        className="shrink-0 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50"
                        style={{ backgroundColor: '#FF0000', color: 'white', border: 'none', cursor: redeemingPromoId === promo.id ? 'default' : 'pointer' }}
                      >
                        {redeemingPromoId === promo.id ? 'Applying…' : 'Redeem'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Table Selection Modal */}
      {showTableModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full max-h-[80vh] overflow-y-auto scrollbar-hide transform animate-slideUp">
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-[#FFE4DE] rounded-full flex items-center justify-center mx-auto mb-4">
                <Utensils size={32} className="text-[#FFF3F0]0" />
              </div>
              <h2 className="text-2xl font-bold text-gray-900 mb-2">What's your table number?</h2>
              <p className="text-gray-600">
                Please select your table number to help staff serve you better
              </p>
            </div>
            
            <div className="grid grid-cols-5 gap-3 mb-6">
              {barTables.map((tableNum) => (
                <button
                  key={tableNum}
                  onClick={() => {
                    console.log('🪑 Table button clicked:', tableNum);
                    selectTable(tableNum);
                  }}
                  className="aspect-square bg-[#FFF3F0] border-2 border-[#FFCDB8] rounded-lg hover:bg-[#FFE4DE] hover:border-[#FF9E7A] transition-all duration-200 flex items-center justify-center font-bold text-[#CC0000] hover:scale-105"
                >
                  {tableNum}
                </button>
              ))}
            </div>
            
            <button
              onClick={() => {
                console.log('🪑 Skip button clicked');
                setShowTableModal(false);
              }}
              className="w-full text-gray-500 py-2 text-sm hover:text-gray-700"
            >
              Skip for now
            </button>
          </div>
        </div>
      )}
    </div>

    {/* Platform customer media advert — outside the main body, pinned above the footer */}
    {tab?.bar?.id && (
      <div
        style={{
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: 'calc(64px + env(safe-area-inset-bottom, 0px))',
          zIndex: 45,
          pointerEvents: 'none',
        }}
      >
        <CustomerMediaBox
          barId={tab.bar.id}
          onActivate={venueControls.showCustomerPromos ? () => setShowPromoModal(true) : undefined}
        />
      </div>
    )}

    {/* Crew Rating Modal */}
    <CrewRatingModal
      isOpen={showRatingModal}
      onClose={() => setShowRatingModal(false)}
      crewName={crewMember?.display_name || 'your crew member'}
      onSubmit={async (rating, comment) => {
        const { data: sessionData } = await supabase.auth.getSession()
        const accessToken = sessionData.session?.access_token
        const res = await fetch('/api/crew/rate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken || ''}` },
          body: JSON.stringify({
            crew_member_id: crewMember?.id,
            tab_id: tab?.id,
            rating,
            comment,
          }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Failed to submit rating')
        pushLog('rate')
        showToast({ type: 'success', title: 'Rating submitted!', message: 'Thank you for your feedback' })
      }}
    />

    {/* Crew Profile View */}
    <CrewProfileView
      isOpen={showProfileView}
      onClose={() => setShowProfileView(false)}
      crewId={crewMember?.id || ''}
    />

    {/* Venue Crew modal — meet the team (manager, chef, assigned waiter…) */}
    <VenueCrewModal
      isOpen={showCrewModal}
      onClose={() => setShowCrewModal(false)}
      barId={tab?.bar?.id || (tab as any)?.bar_id}
      venueName={tab?.bar?.name || barName}
      tabId={tab?.id}
      assignedCrew={crewMember}
      onTip={sendTipTo}
    />

    <ReceiptModal
      isOpen={showReceipt}
      onClose={() => setShowReceipt(false)}
      tabNumber={tab?.tab_number ?? 0}
      tabId={tab?.id ?? ''}
      barId={tab?.bar?.id || (tab as any)?.bar_id}
      venueName={tab?.bar?.name ?? barName}
      venueLogo={tab?.bar?.logo_url ?? undefined}
      customerName={displayName}
      orders={orders}
      payment={receiptPayment || { id: '', amount: 0, method: '', status: '', timestamp: '' }}
      openedAt={tab?.opened_at ?? ''}
      crewName={crewMember?.display_name}
      tipPresets={receiptPayment?.amount ? [0.02, 0.03, 0.05]
        .map((p) => Math.round((parseFloat(String(receiptPayment.amount)) * p) / 50) * 50)
        .filter((v, i, arr) => v > 0 && arr.indexOf(v) === i) : undefined}
      onTip={sendCrewTip}
    />
    </>
  );
}