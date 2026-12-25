use crate::utils::shell;

fn escape_xml(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

/// Sends a best-effort Windows Toast Notification via WinRT/PowerShell (hidden window).
/// Errors are intentionally swallowed so notifications never disrupt the install queue.
pub fn show_windows_toast(title: &str, body: &str) {
    #[cfg(target_os = "windows")]
    {
        let safe_title = escape_xml(title);
        let safe_body = escape_xml(body);
        let script = format!(
            r#"
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml(@"
<toast>
  <visual>
    <binding template="ToastGeneric">
      <text>{}</text>
      <text>{}</text>
    </binding>
  </visual>
</toast>
"@)
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('QA AIO Tool').Show($toast)
"#,
            safe_title, safe_body
        );
        let _ = shell::run_powershell(&script);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (title, body);
    }
}
