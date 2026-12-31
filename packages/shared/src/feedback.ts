export type FeedbackCategory = 'feature' | 'bug' | 'improvement' | 'other';

export type FeedbackStatus = 'new' | 'reviewing' | 'done' | 'dismissed';

export interface FeedbackDTO {
  id: number;
  category: FeedbackCategory;
  title: string;
  message: string;
  contact: string | null;
  client_version: string | null;
  hostname: string | null;
  os_version: string | null;
  status: FeedbackStatus;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateFeedbackRequest {
  category: FeedbackCategory;
  title: string;
  message: string;
  contact?: string | null;
  client_version?: string | null;
  hostname?: string | null;
  os_version?: string | null;
}

export interface UpdateFeedbackRequest {
  status?: FeedbackStatus;
  admin_note?: string | null;
}

export interface FeedbackCounts {
  total: number;
  new: number;
  reviewing: number;
  done: number;
  dismissed: number;
}
