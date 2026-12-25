import type { ActionResult, CreateInstallLogRequest, SystemInfoResponse } from '../types';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim();

/**
 * Builds a payload matching `@it-tool/shared` `CreateInstallLogRequest`.
 * Used for Phase V0.5 when remote reporting to `POST /api/v1/logs` is enabled.
 */
export function buildPrinterFixLogPayload(
  result: ActionResult,
  clientVersion: string,
  systemInfo: SystemInfoResponse | null
): CreateInstallLogRequest {
  return {
    software_id: null,
    software_name: null,
    action_type: 'printer_fix',
    action_name: result.action_name,
    client_version: clientVersion,
    hostname: systemInfo?.hostname ?? 'UNKNOWN',
    os_version: systemInfo
      ? `${systemInfo.windows_version} (${systemInfo.windows_build})`
      : null,
    ipv4: systemInfo?.primary_ipv4 ?? null,
    status: result.ok ? 'success' : 'failed',
    exit_code: result.ok ? 0 : 1,
    duration_ms: result.duration_ms,
    error_message: result.ok ? null : result.message.slice(0, 4000),
  };
}

export function buildAudioFixLogPayload(
  result: ActionResult,
  clientVersion: string,
  systemInfo: SystemInfoResponse | null
): CreateInstallLogRequest {
  return {
    software_id: null,
    software_name: null,
    action_type: 'audio_fix',
    action_name: result.action_name,
    client_version: clientVersion,
    hostname: systemInfo?.hostname ?? 'UNKNOWN',
    os_version: systemInfo
      ? `${systemInfo.windows_version} (${systemInfo.windows_build})`
      : null,
    ipv4: systemInfo?.primary_ipv4 ?? null,
    status: result.ok ? 'success' : 'failed',
    exit_code: result.ok ? 0 : 1,
    duration_ms: result.duration_ms,
    error_message: result.ok ? null : result.message.slice(0, 4000),
  };
}
