pub mod commands;
pub mod utils;

use commands::{
    agent, audio_fix, backup, debloat, diagnostics, domain, drivers, installer, license,
    network_fix, office_fix, optimize, printer_fix, signing, system_info, tools, usb_boot,
    utilities, windows_fixes,
};
use utils::{config, logger, offline, shell};

#[tauri::command]
fn check_is_admin() -> bool {
    shell::is_elevated()
}

/// Prompts Windows UAC once and relaunches the app with full Administrator privileges for the session.
#[tauri::command]
fn relaunch_as_admin(app: tauri::AppHandle) -> Result<(), String> {
    if shell::is_elevated() {
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        let exe = std::env::current_exe()
            .map_err(|e| format!("Không xác định được đường dẫn ứng dụng: {}", e))?;
        let exe_str = exe.to_string_lossy().to_string();

        let out = shell::run_powershell_with_env(
            "Start-Process -FilePath $env:QA_RELAUNCH_EXE -Verb RunAs",
            &[("QA_RELAUNCH_EXE", &exe_str)],
        )?;

        if !out.success {
            let msg = if out.stderr.is_empty() {
                "Bạn đã hủy cấp quyền Administrator.".to_string()
            } else {
                format!("Không thể cấp quyền Administrator: {}", out.stderr)
            };
            return Err(msg);
        }

        app.exit(0);
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
        Err("Tính năng nâng quyền Administrator chỉ hỗ trợ Windows.".to_string())
    }
}

#[tauri::command]
fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
fn open_programs_and_features() -> Result<(), String> {
    std::process::Command::new("control.exe")
        .arg("appwiz.cpl")
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở Programs & Features: {}", e))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .manage(installer::InstallQueueState::default())
        .manage(usb_boot::IsoDownloadCancelState::default());

    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .invoke_handler(tauri::generate_handler![
            check_is_admin,
            relaunch_as_admin,
            get_app_version,
            system_info::get_system_info,
            diagnostics::get_quick_health_check,
            diagnostics::sync_windows_time,
            diagnostics::get_disk_smart_status,
            diagnostics::reset_windows_update,
            diagnostics::run_sfc_scan,
            diagnostics::run_dism_restore,
            diagnostics::get_remote_support_status,
            diagnostics::launch_remote_tool,
            diagnostics::set_rdp_enabled,
            domain::get_computer_identity,
            domain::rename_computer,
            domain::join_domain,
            domain::restart_computer,
            domain::open_system_properties,
            drivers::scan_system_drivers,
            drivers::check_driver_updates,
            drivers::install_driver_updates,
            drivers::get_driver_backup_info,
            drivers::backup_active_drivers,
            drivers::restore_drivers_from_folder,
            drivers::scan_cleanup_candidates,
            drivers::cleanup_old_drivers,
            drivers::remove_ghost_devices,
            drivers::set_driver_update_policy,
            drivers::open_driver_utility,
            drivers::restart_pnp_device,
            drivers::update_driver_via_catalog,
            usb_boot::list_usb_drives,
            usb_boot::inspect_iso_file,
            usb_boot::create_windows_boot_usb,
            usb_boot::list_usb_iso_files,
            usb_boot::copy_iso_to_usb,
            usb_boot::launch_ventoy_tool,
            usb_boot::get_iso_storage_info,
            usb_boot::fetch_ms_iso_languages,
            usb_boot::download_microsoft_iso,
            usb_boot::cancel_iso_download,
            usb_boot::open_microsoft_iso_page,
            backup::get_backup_overview,
            backup::create_restore_point,
            backup::create_standard_backup,
            backup::create_system_image_backup,
            backup::open_backup_utility,
            backup::get_windows_image_overview,
            backup::create_vhdx_backup,
            backup::export_wim_winpe_kit,
            backup::delete_windows_backup_file,
            backup::read_backup_metadata_apps,
            backup::open_disk2vhd_download,
            windows_fixes::fix_explorer_and_icon_cache,
            windows_fixes::fix_bluetooth_wifi,
            windows_fixes::check_and_fix_camera_mic,
            windows_fixes::reset_microsoft_store,
            windows_fixes::open_windows_utility,
            utilities::get_saved_wifi_profiles,
            utilities::scan_disk_usage,
            utilities::get_installed_apps,
            utilities::uninstall_app,
            utilities::open_folder_path,
            utilities::get_power_status,
            utilities::set_power_plan,
            utilities::set_hibernate_enabled,
            utilities::set_fast_startup_enabled,
            printer_fix::get_printer_service_status,
            printer_fix::reset_print_spooler,
            printer_fix::fix_lan_printer_errors,
            printer_fix::check_repair_services,
            printer_fix::open_devices_printers,
            printer_fix::restart_lan_services,
            printer_fix::fix_printer_error_code,
            audio_fix::get_audio_service_status,
            audio_fix::restart_audio_services,
            audio_fix::scan_audio_devices,
            audio_fix::run_audio_troubleshooter,
            audio_fix::open_audio_utility,
            signing::get_digital_certificates,
            signing::clean_browser_cache,
            signing::reset_proxy_and_tls,
            signing::open_cert_manager,
            signing::open_internet_options,
            network_fix::flush_dns,
            network_fix::renew_dhcp,
            network_fix::reset_winsock_tcpip,
            network_fix::check_network_connectivity,
            network_fix::open_network_connections,
            network_fix::get_active_network_details,
            network_fix::ping_host,
            network_fix::set_adapter_dns,
            network_fix::optimize_network,
            office_fix::close_hung_office_processes,
            office_fix::clean_office_cache,
            office_fix::check_folder_access,
            office_fix::open_office_safe_mode,
            agent::check_agents,
            offline::get_offline_status,
            offline::load_offline_manifest,
            offline::save_metadata_cache,
            offline::load_metadata_cache,
            offline::flush_pending_logs,
            offline::queue_pending_log,
            optimize::get_windows_toggles,
            optimize::set_windows_toggle,
            optimize::get_startup_items,
            optimize::set_startup_item_enabled,
            optimize::run_cleanup,
            optimize::open_disk_cleanup,
            optimize::open_defrag_gui,
            debloat::scan_bloatware_apps,
            debloat::remove_bloatware_apps,
            tools::get_netfx_status,
            tools::install_netfx,
            license::get_windows_license_info,
            license::get_office_license_info,
            license::activate_windows_key,
            license::backup_license_info,
            license::clear_current_product_key,
            license::open_activation_settings,
            license::upgrade_windows_home_to_pro,
            license::export_home_to_pro_script,
            open_programs_and_features,
            installer::start_install_queue,
            installer::cancel_install_queue,
            installer::get_install_queue_running,
            config::get_app_config,
            config::save_app_config,
            logger::get_recent_logs,
            logger::clear_local_logs,
            logger::open_appdata_dir,
            logger::open_backups_dir,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
