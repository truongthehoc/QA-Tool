import { Check, Copy, Download, Headphones, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SupportContactDTO } from '@it-tool/shared';
import { useTheme } from '../context/ThemeContext';
import { fetchSupportContact } from '../services/api';
import { getRecentLogs, isTauriRuntime } from '../services/tauri';
import type { LocalLogEntry, SystemInfoResponse } from '../types';

interface SupportReportModalProps {
  open: boolean;
  onClose: () => void;
  clientVersion: string;
  systemInfo: SystemInfoResponse | null;
}

export function SupportReportModal({
  open,
  onClose,
  clientVersion,
  systemInfo,
}: SupportReportModalProps) {
  const { config } = useTheme();
  const [logs, setLogs] = useState<LocalLogEntry[]>([]);
  const [copied, setCopied] = useState(false);
  const [remoteContact, setRemoteContact] = useState<SupportContactDTO | null>(null);

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    if (isTauriRuntime()) {
      getRecentLogs(20).then(setLogs).catch(() => setLogs([]));
    }
    void fetchSupportContact()
      .then((c) => {
        if (c) setRemoteContact(c);
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const primaryNet = systemInfo
    ? systemInfo.networks.find((n) => n.ipv4 === systemInfo.primary_ipv4) ?? systemInfo.networks[0]
    : null;

  const diskSummary = systemInfo
    ? systemInfo.disks
        .map((d) => `${d.mount_point} ${d.available_gb.toFixed(1)}/${d.total_gb.toFixed(0)}GB trống`)
        .join(', ')
    : 'N/A';

  const reportText = [
    '=== BÁO CÁO HỖ TRỢ IT (QA AIO TOOL) ===',
    `Thời gian: ${new Date().toLocaleString('vi-VN')}`,
    `Phiên bản Tool: v${clientVersion}`,
    '',
    '[Thông tin máy tính]',
    `Hostname: ${systemInfo?.hostname ?? 'UNKNOWN'}`,
    `Hệ điều hành: ${systemInfo ? `${systemInfo.windows_version} (Build ${systemInfo.windows_build}, ${systemInfo.architecture})` : 'N/A'}`,
    `IPv4: ${systemInfo?.primary_ipv4 ?? 'N/A'} | MAC: ${primaryNet?.mac_address ?? 'N/A'}`,
    `CPU: ${systemInfo ? `${systemInfo.cpu_name} (${systemInfo.cpu_cores}C/${systemInfo.cpu_threads}T)` : 'N/A'}`,
    `RAM: ${systemInfo ? `${systemInfo.ram_used_gb.toFixed(1)} / ${systemInfo.ram_total_gb.toFixed(1)} GB (${systemInfo.ram_used_percent.toFixed(0)}%)` : 'N/A'}`,
    `Ổ cứng: ${diskSummary}`,
    '',
    `[Nhật ký thao tác gần nhất (${logs.length})]`,
    ...(logs.length > 0
      ? logs.map((l) => `- [${l.level.toUpperCase()}] ${l.source}/${l.action}: ${l.message}`)
      : ['- Chưa có nhật ký lỗi cục bộ.']),
  ].join('\n');

  const handleCopy = async () => {
    await navigator.clipboard.writeText(reportText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([reportText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bao-cao-it-${systemInfo?.hostname ?? 'pc'}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const contactName = remoteContact?.name || config.it_contact_name || 'QA Solution Support';
  const contactPhone = remoteContact?.phone || config.it_contact_phone || '';
  const contactEmail = remoteContact?.email || config.it_contact_email || '';
  const contactNote = remoteContact?.note || config.it_contact_note || '';
  const hasContact = Boolean(contactName || contactPhone || contactEmail || contactNote);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Headphones className="h-4 w-4 text-sky-500" />
            Báo lỗi nhanh cho bộ phận IT
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 overflow-y-auto px-5 py-4">
          {hasContact && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-3 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
              <div className="font-semibold">
                Liên hệ hỗ trợ: {contactName}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px]">
                {contactPhone && <span>Hotline / Zalo: <strong>{contactPhone}</strong></span>}
                {contactEmail && <span>Email: <strong>{contactEmail}</strong></span>}
              </div>
              {contactNote && (
                <div className="mt-1 text-[11px] opacity-85">{contactNote}</div>
              )}
            </div>
          )}

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sao chép nội dung bên dưới và gửi qua Zalo / Teams cho IT, hoặc tải về file <code>.txt</code>.
          </p>

          <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
            {reportText}
          </pre>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            Tải file .txt
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Đã copy!' : 'Copy gửi IT'}
          </button>
        </div>
      </div>
    </div>
  );
}
