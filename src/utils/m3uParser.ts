import type { TvChannel, TvM3uSubscription } from '../types/tv.ts';

const CUSTOM_TV_STORAGE_KEY = 'xinghaifm_custom_tv_v1';
const TV_SUBSCRIPTIONS_STORAGE_KEY = 'xinghaifm_tv_subs_v1';
const LAST_TV_CHANNEL_KEY = 'xinghaifm_last_tv_id_v1';

export function isValidStreamUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeStreamUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function stableHash(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function stableChannelId(seed: string): string {
  return `tv-custom-${stableHash(seed)}`;
}

export function subscriptionIdForUrl(rawUrl: string): string {
  const normalized = normalizeStreamUrl(rawUrl) || rawUrl.trim();
  return `tv-sub-${stableHash(normalized)}`;
}

export function defaultSubscriptionName(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    const lastSeg = (u.pathname.split('/').filter(Boolean).pop() || '')
      .replace(/\.(m3u8|m3u|txt)$/i, '');
    return (lastSeg || u.hostname || 'M3U 订阅源').slice(0, 40);
  } catch {
    return 'M3U 订阅源';
  }
}

export interface ParseM3uOptions {
  subscriptionId?: string;
  subscriptionName?: string;
  sourceUrl?: string;
}

export function parseM3uText(rawText: string, options?: ParseM3uOptions): TvChannel[] {
  const normalizedText = rawText.replace(/^\uFEFF/, '');
  const subId = options?.subscriptionId;
  const subName = options?.subscriptionName?.trim();

  // Guard against subscribing directly to an HLS media segment playlist (.ts chunks)
  const isMediaSegmentPlaylist =
    /#EXT-X-TARGETDURATION/i.test(normalizedText) &&
    !/#EXT-X-STREAM-INF/i.test(normalizedText);

  if (isMediaSegmentPlaylist) {
    const validSource = options?.sourceUrl ? normalizeStreamUrl(options.sourceUrl) : null;
    if (!validSource) return [];
    const singleName = (subName || defaultSubscriptionName(validSource)).slice(0, 80);
    return [
      {
        id: stableChannelId(`${subId || ''}\n${singleName}\n${validSource}`),
        name: singleName,
        subtitle: subName ? `订阅源 · ${subName}` : '用户导入直播源',
        category: '自定义源',
        region: '自定义',
        language: '中文 / 自选',
        resolution: 'HLS',
        streamUrl: validSource,
        description: '来自远程订阅地址的单路 HLS 直播流。',
        isCustom: true,
        ...(subId ? { subscriptionId: subId } : {}),
      },
    ];
  }

  const lines = normalizedText.split(/\r?\n/);
  const result: TvChannel[] = [];
  const seenUrls = new Set<string>();

  let pendingName = '';
  let pendingGroup = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF')) {
      const commaIdx = line.indexOf(',');
      pendingName = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : '';
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      pendingGroup = groupMatch ? groupMatch[1].trim() : '';
      continue;
    }

    if (line.startsWith('#')) {
      continue;
    }

    const validUrl = normalizeStreamUrl(line);
    if (!validUrl) {
      pendingName = '';
      pendingGroup = '';
      continue;
    }

    if (seenUrls.has(validUrl)) {
      pendingName = '';
      pendingGroup = '';
      continue;
    }
    seenUrls.add(validUrl);

    let fallbackName = '自定义频道';
    try {
      const u = new URL(validUrl);
      const lastSeg = u.pathname.split('/').filter(Boolean).pop() || u.hostname;
      fallbackName = lastSeg.replace(/\.(m3u8|m3u|mp4|ts)$/i, '') || u.hostname;
    } catch {
      fallbackName = '自定义频道';
    }

    const name = (pendingName || fallbackName).slice(0, 80);
    const subtitle = subName
      ? pendingGroup
        ? `${subName.slice(0, 24)} · ${pendingGroup.slice(0, 30)}`
        : `订阅源 · ${subName.slice(0, 32)}`
      : pendingGroup
        ? `${pendingGroup.slice(0, 40)} · 用户自定义源`
        : '用户导入直播源（客户端直连）';

    result.push({
      id: stableChannelId(`${subId || ''}\n${name}\n${validUrl}`),
      name,
      subtitle,
      category: '自定义源',
      region: pendingGroup ? pendingGroup.slice(0, 24) : '自定义',
      language: '中文 / 自选',
      resolution: validUrl.toLowerCase().includes('.m3u8') ? 'HLS' : 'LIVE',
      streamUrl: validUrl,
      description: subName
        ? `来自远程订阅「${subName}」的直播频道，支持定时刷新。`
        : '由用户手动导入的自定义直播流地址，仅保存在当前浏览器本地。',
      isCustom: true,
      ...(subId ? { subscriptionId: subId } : {}),
    });

    pendingName = '';
    pendingGroup = '';
  }

  return result;
}

export function createCustomTvChannel(name: string, rawUrl: string): TvChannel | null {
  const validUrl = normalizeStreamUrl(rawUrl);
  if (!validUrl) return null;
  let cleanName = name.trim();
  if (!cleanName) {
    try {
      const u = new URL(validUrl);
      cleanName = u.hostname;
    } catch {
      cleanName = '自定义电视频道';
    }
  }
  return {
    id: stableChannelId(`${cleanName}\n${validUrl}`),
    name: cleanName.slice(0, 80),
    subtitle: '用户添加直播源（客户端直连）',
    category: '自定义源',
    region: '自定义',
    language: '中文 / 自选',
    resolution: validUrl.toLowerCase().includes('.m3u8') ? 'HLS' : 'LIVE',
    streamUrl: validUrl,
    description: '由用户手动添加的自定义直播流地址，仅保存在当前设备本地。',
    isCustom: true,
  };
}

export function loadCustomTvChannels(): TvChannel[] {
  try {
    const raw = localStorage.getItem(CUSTOM_TV_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is TvChannel =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.streamUrl === 'string' &&
          isValidStreamUrl(item.streamUrl)
      )
      .map((item) => ({
        ...item,
        category: '自定义源',
        isCustom: true,
        ...(typeof item.subscriptionId === 'string' && item.subscriptionId
          ? { subscriptionId: item.subscriptionId }
          : {}),
      }));
  } catch {
    return [];
  }
}

export function saveCustomTvChannels(channels: TvChannel[]): void {
  try {
    localStorage.setItem(CUSTOM_TV_STORAGE_KEY, JSON.stringify(channels));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTvSubscriptions(): TvM3uSubscription[] {
  try {
    const raw = localStorage.getItem(TV_SUBSCRIPTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is TvM3uSubscription =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.url === 'string' &&
          isValidStreamUrl(item.url)
      )
      .map((item) => ({
        id: item.id,
        name: item.name,
        url: item.url,
        refreshIntervalHours:
          typeof item.refreshIntervalHours === 'number'
            ? Math.max(0, Math.min(168, item.refreshIntervalHours))
            : 2,
        lastUpdatedAt:
          typeof item.lastUpdatedAt === 'number' && item.lastUpdatedAt > 0
            ? item.lastUpdatedAt
            : 0,
        channelCount:
          typeof item.channelCount === 'number' && item.channelCount >= 0
            ? item.channelCount
            : 0,
        lastError: typeof item.lastError === 'string' ? item.lastError : null,
      }));
  } catch {
    return [];
  }
}

export function saveTvSubscriptions(subs: TvM3uSubscription[]): void {
  try {
    localStorage.setItem(TV_SUBSCRIPTIONS_STORAGE_KEY, JSON.stringify(subs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLastTvChannelId(): string | null {
  try {
    return localStorage.getItem(LAST_TV_CHANNEL_KEY);
  } catch {
    return null;
  }
}

export function saveLastTvChannelId(id: string): void {
  try {
    localStorage.setItem(LAST_TV_CHANNEL_KEY, id);
  } catch {
    // Ignore storage errors
  }
}
