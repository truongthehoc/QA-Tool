export interface LandingScreenshotItem {
  id: string;
  label: string;
  src: string;
  caption: string;
}

export type SiteEventType = 'page_view' | 'download_click';

export interface TrackSiteEventRequest {
  event_type: SiteEventType;
  path?: string;
  version?: string | null;
}

export interface SiteDailyMetric {
  date: string; // YYYY-MM-DD
  visits: number;
  downloads: number;
}

export interface SiteAnalyticsSummaryDTO {
  total_visits: number;
  total_downloads: number;
  visits_today: number;
  downloads_today: number;
  visits_7d: number;
  downloads_7d: number;
  visits_30d: number;
  downloads_30d: number;
  conversion_rate: number;
  daily: SiteDailyMetric[];
}

export interface DonateQrItem {
  id: string;
  bank_name: string;
  account_name: string;
  account_number: string;
  qr_url: string;
  note?: string;
}

export interface DonateConfigDTO {
  title: string;
  message: string;
  items: DonateQrItem[];
}

export interface SupportContactDTO {
  name: string;
  phone: string;
  email: string;
  note: string;
}
