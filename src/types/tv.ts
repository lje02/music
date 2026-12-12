export type TvCategory = '央媒海外' | '内地公开' | '台湾公共' | '新马国际' | '自定义源';

export interface TvChannel {
  id: string;
  name: string;
  subtitle: string;
  category: TvCategory;
  region: string;
  language: string;
  resolution?: string;
  streamUrl: string;
  description: string;
  isCustom?: boolean;
  subscriptionId?: string;
}

export interface TvM3uSubscription {
  id: string;
  name: string;
  url: string;
  refreshIntervalHours: number;
  lastUpdatedAt: number;
  channelCount: number;
  lastError?: string | null;
}
