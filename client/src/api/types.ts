export interface User {
  id: string;
  email: string | null;
  phone: string | null;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  avatarUrl: string | null;
  profileComplete: boolean;
}

export type CallType = 'VIDEO' | 'VOICE';
export type RequesterType = 'FAN' | 'BRAND';
export type BookingStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED' | 'COMPLETED';
export type CallPhase = 'SCHEDULED' | 'JOIN_OPEN' | 'LIVE' | 'ENDED';
export type DeclineReason = 'NOT_AVAILABLE' | 'NOT_OFFERED' | 'FULLY_BOOKED' | 'OTHER';

export interface Booking {
  id: string;
  requesterType: RequesterType;
  requesterName: string;
  requesterHandle: string | null;
  callType: CallType;
  durationMinutes: number;
  startAt: string;
  endAt: string;
  amount: number;
  currency: string;
  message: string | null;
  isFirstBooking: boolean;
  status: BookingStatus;
  paymentStatus: 'PAID' | 'REFUND_PENDING' | 'REFUNDED';
  expiresAt: string;
  declineReason: DeclineReason | null;
  phase: CallPhase | null;
  otherRequestsForSlot: number;
  refundDueAt: string | null;
  createdAt: string;
}

interface Stat {
  total: number;
  lastWeek: number;
}

export interface BookingsOverview {
  needsResponse: Booking[];
  upcoming: Booking[];
  nextCall: Booking | null;
  stats: {
    videoCalls: Stat;
    voiceCalls: Stat;
    totalBookings: Stat;
    toRespond: number;
    upcomingThisWeek: number;
    earnedThisMonth: number;
    monthLabel: string;
  };
  setupComplete: boolean;
  timezone: string;
  serverTime: string;
}

export interface TimeRange {
  start: string;
  end: string;
}

export interface DayHours {
  weekday: number;
  enabled: boolean;
  ranges: TimeRange[];
}

export interface AvailabilitySettings {
  timezone: string;
  bufferMinutes: number;
  minNoticeHours: number;
  bookAheadDays: number;
  barterEnabled: boolean;
  setupComplete: boolean;
}

export interface UnavailableDays {
  id: string;
  startDate: string;
  endDate: string;
  note: string | null;
}

export interface PricingOption {
  callType: CallType;
  durationMinutes: number;
  priceAmount: number;
  active: boolean;
}

export interface Availability {
  settings: AvailabilitySettings;
  weeklyHours: DayHours[];
  unavailableDays: UnavailableDays[];
  pricing: PricingOption[];
}

export interface Website {
  themeColor: string;
  font: string;
  published: boolean;
}

export interface PublicCreator {
  username: string;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  themeColor: string;
  font: string;
  timezone: string;
  bookAheadDays: number;
  bookingsOpen: boolean;
  today: string;
  offers: { callType: CallType; durationMinutes: number; priceAmount: number }[];
}
