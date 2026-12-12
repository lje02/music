package com.xinghaifm.radio.data

import android.net.Uri
import com.xinghaifm.radio.model.TvChannel
import java.util.zip.CRC32

object M3uParser {
    fun normalizeHttpUrl(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null
        val uri = runCatching { Uri.parse(trimmed) }.getOrNull() ?: return null
        val scheme = uri.scheme?.lowercase() ?: return null
        if (scheme != "http" && scheme != "https") return null
        if (uri.host.isNullOrBlank()) return null
        return trimmed
    }

    private fun stableId(seed: String, prefix: String = "tv-custom"): String {
        val crc = CRC32()
        crc.update(seed.toByteArray(Charsets.UTF_8))
        return "$prefix-${crc.value.toString(36)}"
    }

    fun subscriptionIdForUrl(rawUrl: String): String {
        val normalized = normalizeHttpUrl(rawUrl) ?: rawUrl.trim()
        return stableId(normalized, prefix = "tv-sub")
    }

    fun defaultSubscriptionName(rawUrl: String): String {
        return runCatching {
            val uri = Uri.parse(rawUrl.trim())
            val lastSeg = uri.lastPathSegment
                ?.replace(Regex("""\.(m3u8|m3u|txt)$""", RegexOption.IGNORE_CASE), "")
                ?.takeIf { it.isNotBlank() }
            lastSeg ?: uri.host
        }.getOrNull().orEmpty().ifBlank { "M3U 订阅源" }.take(40)
    }

    fun createCustomChannel(name: String, rawUrl: String): TvChannel? {
        val url = normalizeHttpUrl(rawUrl) ?: return null
        val hostFallback = runCatching { Uri.parse(url).host }.getOrNull().orEmpty().ifBlank { "自定义频道" }
        val cleanName = name.trim().ifBlank { hostFallback }.take(80)
        return TvChannel(
            id = stableId("$cleanName\n$url"),
            name = cleanName,
            subtitle = "用户添加直播源（客户端直连）",
            category = "自定义源",
            region = "自定义",
            language = "中文 / 自选",
            resolution = if (url.contains(".m3u8", ignoreCase = true)) "HLS" else "LIVE",
            streamUrl = url,
            description = "由用户手动添加的自定义直播流地址，仅保存在本地设备。",
            isCustom = true,
            subscriptionId = null,
        )
    }

    fun parseM3uText(
        rawText: String,
        subscriptionId: String? = null,
        subscriptionName: String? = null,
        sourceUrl: String? = null,
    ): List<TvChannel> {
        val normalizedText = rawText.trimStart('\uFEFF')
        // Guard against subscribing directly to an HLS media segment playlist (.ts chunks)
        val isMediaSegmentPlaylist =
            normalizedText.contains("#EXT-X-TARGETDURATION", ignoreCase = true) &&
                !normalizedText.contains("#EXT-X-STREAM-INF", ignoreCase = true)
        if (isMediaSegmentPlaylist) {
            val validSource = sourceUrl?.let { normalizeHttpUrl(it) } ?: return emptyList()
            val singleName = subscriptionName?.takeIf { it.isNotBlank() } ?: defaultSubscriptionName(validSource)
            return listOf(
                TvChannel(
                    id = stableId("${subscriptionId.orEmpty()}\n$singleName\n$validSource"),
                    name = singleName.take(80),
                    subtitle = if (!subscriptionName.isNullOrBlank()) "订阅源 · $subscriptionName" else "用户导入直播源",
                    category = "自定义源",
                    region = "自定义",
                    language = "中文 / 自选",
                    resolution = "HLS",
                    streamUrl = validSource,
                    description = "来自远程订阅地址的单路 HLS 直播流。",
                    isCustom = true,
                    subscriptionId = subscriptionId,
                )
            )
        }

        val result = mutableListOf<TvChannel>()
        val seenUrls = mutableSetOf<String>()
        var pendingName = ""
        var pendingGroup = ""

        val groupRegex = Regex("""group-title="([^"]*)"""", RegexOption.IGNORE_CASE)

        normalizedText.lineSequence().forEach { rawLine ->
            val line = rawLine.trim()
            if (line.isEmpty()) return@forEach

            if (line.startsWith("#EXTINF", ignoreCase = true)) {
                val commaIdx = line.indexOf(',')
                pendingName = if (commaIdx >= 0) line.substring(commaIdx + 1).trim() else ""
                pendingGroup = groupRegex.find(line)?.groupValues?.getOrNull(1)?.trim().orEmpty()
                return@forEach
            }

            if (line.startsWith("#")) return@forEach

            val validUrl = normalizeHttpUrl(line)
            if (validUrl == null) {
                pendingName = ""
                pendingGroup = ""
                return@forEach
            }
            if (!seenUrls.add(validUrl)) {
                pendingName = ""
                pendingGroup = ""
                return@forEach
            }

            val fallbackName = runCatching {
                val uri = Uri.parse(validUrl)
                uri.lastPathSegment
                    ?.replace(Regex("""\.(m3u8|m3u|mp4|ts)$""", RegexOption.IGNORE_CASE), "")
                    ?.takeIf { it.isNotBlank() }
                    ?: uri.host
            }.getOrNull().orEmpty().ifBlank { "自定义频道" }

            val finalName = pendingName.ifBlank { fallbackName }.take(80)
            val subLabel = subscriptionName?.trim()?.takeIf { it.isNotBlank() }
            val subtitle = when {
                subLabel != null && pendingGroup.isNotBlank() -> "${subLabel.take(24)} · ${pendingGroup.take(30)}"
                subLabel != null -> "订阅源 · ${subLabel.take(32)}"
                pendingGroup.isNotBlank() -> "${pendingGroup.take(40)} · 用户自定义源"
                else -> "用户导入直播源（客户端直连）"
            }

            result.add(
                TvChannel(
                    id = stableId("${subscriptionId.orEmpty()}\n$finalName\n$validUrl"),
                    name = finalName,
                    subtitle = subtitle,
                    category = "自定义源",
                    region = if (pendingGroup.isNotBlank()) pendingGroup.take(24) else "自定义",
                    language = "中文 / 自选",
                    resolution = if (validUrl.contains(".m3u8", ignoreCase = true)) "HLS" else "LIVE",
                    streamUrl = validUrl,
                    description = if (subLabel != null) {
                        "来自远程订阅「$subLabel」的直播频道，支持定时刷新。"
                    } else {
                        "由用户手动导入的自定义直播流地址，仅保存在本地设备。"
                    },
                    isCustom = true,
                    subscriptionId = subscriptionId,
                )
            )

            pendingName = ""
            pendingGroup = ""
        }

        return result
    }
}
