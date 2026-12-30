import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  AppReleaseAdminDTO,
  InstallLogDTO,
  PaginatedResponse,
  SiteAnalyticsSummaryDTO,
  SoftwareAdminDTO,
  SoftwareBundleAdminDTO,
} from '@it-tool/shared';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  Globe,
  Layers,
  Package,
  RefreshCw,
  Rocket,
  ScrollText,
  TrendingUp,
} from 'lucide-react';
import { ApiError, apiFetch } from '../api/client';

export function DashboardPage() {
  const [softwares, setSoftwares] = useState<SoftwareAdminDTO[]>([]);
  const [bundles, setBundles] = useState<SoftwareBundleAdminDTO[]>([]);
  const [releases, setReleases] = useState<AppReleaseAdminDTO[]>([]);
  const [logs, setLogs] = useState<InstallLogDTO[]>([]);
  const [siteStats, setSiteStats] = useState<SiteAnalyticsSummaryDTO | null>(null);
  const [totalLogs, setTotalLogs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [swRes, bdRes, rlRes, lgRes, siteRes] = await Promise.all([
        apiFetch<PaginatedResponse<SoftwareAdminDTO>>('/admin/softwares?limit=100'),
        apiFetch<PaginatedResponse<SoftwareBundleAdminDTO>>('/admin/bundles?limit=100'),
        apiFetch<PaginatedResponse<AppReleaseAdminDTO>>('/admin/releases?limit=20'),
        apiFetch<PaginatedResponse<InstallLogDTO>>('/admin/logs?limit=100'),
        apiFetch<{ data: SiteAnalyticsSummaryDTO }>('/admin/site/analytics?days=14').catch(
          () => null
        ),
      ]);
      setSoftwares(swRes.data);
      setBundles(bdRes.data);
      setReleases(rlRes.data);
      setLogs(lgRes.data);
      setTotalLogs(lgRes.meta.total);
      if (siteRes?.data) {
        setSiteStats(siteRes.data);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải dữ liệu thống kê.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const stats = useMemo(() => {
    const enabledSoftwares = softwares.filter((s) => s.is_enabled).length;
    const autoAgents = softwares.filter((s) => s.is_auto_install).length;
    const enabledBundles = bundles.filter((b) => b.is_enabled).length;
    const latestRelease = releases.find((r) => r.is_published) ?? null;

    const statusCounts = {
      success: 0,
      reboot_required: 0,
      failed: 0,
      timeout: 0,
    };
    const actionCounts = {
      install: 0,
      update: 0,
      printer_fix: 0,
      audio_fix: 0,
    };
    const hosts = new Set<string>();

    for (const log of logs) {
      statusCounts[log.status] += 1;
      actionCounts[log.action_type] += 1;
      hosts.add(log.hostname);
    }

    const totalSample = logs.length;
    const okCount = statusCounts.success + statusCounts.reboot_required;
    const successRate = totalSample > 0 ? Math.round((okCount / totalSample) * 100) : 0;
    const recentFailures = logs
      .filter((l) => l.status === 'failed' || l.status === 'timeout')
      .slice(0, 6);

    return {
      enabledSoftwares,
      autoAgents,
      enabledBundles,
      latestRelease,
      statusCounts,
      actionCounts,
      uniqueHosts: hosts.size,
      totalSample,
      successRate,
      recentFailures,
    };
  }, [softwares, bundles, releases, logs]);

  const statusRows = [
    { label: 'Thành công', count: stats.statusCounts.success, color: 'bg-emerald-500' },
    { label: 'Cần Reboot', count: stats.statusCounts.reboot_required, color: 'bg-amber-500' },
    { label: 'Thất bại', count: stats.statusCounts.failed, color: 'bg-rose-500' },
    { label: 'Timeout', count: stats.statusCounts.timeout, color: 'bg-orange-500' },
  ];

  const actionRows = [
    { label: 'Cài đặt phần mềm', count: stats.actionCounts.install },
    { label: 'Cập nhật ngầm / Tool', count: stats.actionCounts.update },
    { label: 'Sửa lỗi máy in', count: stats.actionCounts.printer_fix },
    { label: 'Sửa lỗi âm thanh', count: stats.actionCounts.audio_fix },
  ];

  const maxDaily = useMemo(() => {
    if (!siteStats?.daily.length) return 1;
    let maxVal = 1;
    for (const d of siteStats.daily) {
      if (d.visits > maxVal) maxVal = d.visits;
      if (d.downloads > maxVal) maxVal = d.downloads;
    }
    return maxVal;
  }, [siteStats]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Tổng quan hệ thống</h1>
          <p className="text-sm text-slate-500">
            Thống kê nhanh lượt truy cập web, lượt tải tool, danh mục phần mềm và nhật ký cài đặt
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStats()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Website & App Download Analytics */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Globe className="h-4 w-4 text-blue-600" />
            <span>Website &amp; Lượt tải ứng dụng</span>
          </div>
          <Link
            to="/admin/website"
            className="text-xs font-medium text-blue-600 hover:underline"
          >
            Quản lý ảnh trang chủ →
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Tổng lượt truy cập</span>
              <Eye className="h-4 w-4 text-sky-600" />
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
              {siteStats ? siteStats.total_visits.toLocaleString('vi-VN') : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {siteStats
                ? `${siteStats.visits_7d.toLocaleString('vi-VN')} (7 ngày) · ${siteStats.visits_30d.toLocaleString('vi-VN')} (30 ngày)`
                : 'Chưa có dữ liệu'}
            </div>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Tổng lượt tải .exe</span>
              <Download className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
              {siteStats ? siteStats.total_downloads.toLocaleString('vi-VN') : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {siteStats
                ? `${siteStats.downloads_7d.toLocaleString('vi-VN')} (7 ngày) · ${siteStats.downloads_30d.toLocaleString('vi-VN')} (30 ngày)`
                : 'Chưa có dữ liệu'}
            </div>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Hôm nay</span>
              <Globe className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
              {siteStats ? siteStats.visits_today.toLocaleString('vi-VN') : '—'}
              <span className="ml-1.5 text-xs font-normal text-slate-500">truy cập</span>
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {siteStats
                ? `${siteStats.downloads_today.toLocaleString('vi-VN')} lượt tải hôm nay`
                : 'Chưa có dữ liệu'}
            </div>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Tỷ lệ chuyển đổi</span>
              <TrendingUp className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
              {siteStats ? `${siteStats.conversion_rate}%` : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-500">Lượt tải / Lượt truy cập</div>
          </div>
        </div>

        {/* 14-day comparative bar chart */}
        {siteStats && siteStats.daily.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-medium text-slate-700">Biểu đồ 14 ngày gần nhất</span>
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" />
                  Lượt truy cập
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                  Lượt tải (.exe)
                </span>
              </div>
            </div>
            <div className="flex h-36 items-end gap-1.5 overflow-x-auto pb-1 sm:gap-2">
              {siteStats.daily.map((day) => {
                const visitPct = Math.max(
                  day.visits > 0 ? 6 : 0,
                  Math.round((day.visits / maxDaily) * 100)
                );
                const dlPct = Math.max(
                  day.downloads > 0 ? 6 : 0,
                  Math.round((day.downloads / maxDaily) * 100)
                );
                const shortLabel = day.date.slice(5); // MM-DD
                return (
                  <div
                    key={day.date}
                    title={`${day.date}: ${day.visits} truy cập · ${day.downloads} lượt tải`}
                    className="group flex h-full min-w-[24px] flex-1 flex-col items-center justify-end"
                  >
                    <div className="flex h-[calc(100%-20px)] w-full max-w-[32px] items-end justify-center gap-0.5 sm:gap-1">
                      <div
                        className="w-1/2 rounded-t bg-sky-500/85 transition-colors group-hover:bg-sky-600"
                        style={{ height: `${visitPct}%` }}
                      />
                      <div
                        className="w-1/2 rounded-t bg-emerald-500/85 transition-colors group-hover:bg-emerald-600"
                        style={{ height: `${dlPct}%` }}
                      />
                    </div>
                    <span className="mt-1.5 text-[11px] font-medium tabular-nums text-slate-500">
                      {shortLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Phần mềm đang bật</span>
            <Package className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {stats.enabledSoftwares}
            <span className="ml-1 text-sm font-normal text-slate-400">/ {softwares.length}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">{stats.autoAgents} Agent tự cài ngầm</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Gói cài đặt (Bundles)</span>
            <Layers className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {stats.enabledBundles}
            <span className="ml-1 text-sm font-normal text-slate-400">/ {bundles.length}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Đang hiển thị trên Client</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Phiên bản Tool mới nhất</span>
            <Rocket className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {stats.latestRelease ? `v${stats.latestRelease.version}` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {stats.latestRelease?.force_update ? 'Đang bật Force Update' : `${releases.length} bản phát hành`}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Tỷ lệ thành công</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{stats.successRate}%</div>
          <div className="mt-1 text-xs text-slate-500">
            {totalLogs} log · {stats.uniqueHosts} máy gần đây
          </div>
        </div>
      </div>

      {/* Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ScrollText className="h-4 w-4 text-slate-500" />
            Trạng thái thực thi ({stats.totalSample} log gần nhất)
          </div>
          <div className="space-y-3">
            {statusRows.map((row) => {
              const pct =
                stats.totalSample > 0 ? Math.round((row.count / stats.totalSample) * 100) : 0;
              return (
                <div key={row.label}>
                  <div className="mb-1 flex justify-between text-xs text-slate-600">
                    <span>{row.label}</span>
                    <span className="font-mono font-medium">
                      {row.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${row.color}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Phân bố tác vụ &amp; Lỗi gần đây
            </div>
            <Link to="/admin/logs" className="text-xs font-medium text-blue-600 hover:underline">
              Xem tất cả logs →
            </Link>
          </div>
          <div className="mb-4 grid grid-cols-2 gap-2">
            {actionRows.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
              >
                <span className="text-slate-600">{item.label}</span>
                <span className="font-mono font-semibold text-slate-900">{item.count}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1.5 border-t border-slate-100 pt-3">
            {stats.recentFailures.length === 0 ? (
              <div className="py-2 text-xs text-slate-400">Không có lỗi nào trong 100 log gần nhất.</div>
            ) : (
              stats.recentFailures.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-rose-50/70 px-3 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-rose-800">{log.hostname}</span>
                    <span className="mx-1.5 text-rose-300">·</span>
                    <span className="truncate text-rose-700">
                      {log.software_name || log.action_name || log.action_type}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-rose-600">
                    {log.exit_code !== null ? `code ${log.exit_code}` : log.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
